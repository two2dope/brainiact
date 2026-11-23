#!/usr/bin/env python3
"""Antigravity lifecycle hook dispatcher for Brainiact.

Entry point invoked via hooks.json:
    python hooks/dispatch.py <EventName>

Zero external dependencies (Python stdlib only), target latency < 50 ms,
strict fail-open guarantee (never raises or exits non-zero; fallback stdout `{}`).
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path
from typing import Any

_PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(_PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(_PLUGIN_ROOT))

from core.context_meter import update_context_from_transcript
from core.platform_compat import get_utf8_stdin, normalize_path, resolve_plugin_data_dir
from core.state import SYNAPTIC_STATES, StateStore

RISKY_CMD_REGEX = re.compile(
    r"\brm\s+(-[a-z]*r|-[a-z]*f)|git\s+push\b.*(--force|\s-f\b)|git\s+reset\s+--hard|"
    r"git\s+clean\s+-[a-z]*f|drop\s+(table|database)|remove-item\b.*-recurse|"
    r"\bdel\s+\/[sq]|\bformat\s+[a-z]:|mkfs|:\(\)\s*\{",
    re.IGNORECASE,
)

_RUN_EXIT_ERR_RE = re.compile(
    r"(?:Command exited with code|exit (?:code|status))\s*[:=]?\s*([1-9]\d*)",
    re.IGNORECASE,
)

READ_TOOLS = frozenset(
    {
        "read_file",
        "view_file",
        "grep_search",
        "find_by_name",
        "list_dir",
        "search_web",
        "read_resource",
        "list_resources",
    }
)

CODE_TOOLS = frozenset(
    {
        "write_file",
        "edit_file",
        "write_to_file",
        "replace_file_content",
        "multi_replace_file_content",
    }
)

RUN_TOOLS = frozenset({"run_command"})
FILE_TOOLS = READ_TOOLS | CODE_TOOLS

_PROFILE_MESSAGES: dict[str, str] = {
    "adhd": (
        "[Brainiact Perfil ADHD] Uma única próxima ação clara no topo. "
        "Use listas curtas (máx. 5 itens) e destaque termos-chave em negrito."
    ),
    "pts": (
        "[Brainiact Perfil PTS-STE] Português Técnico Simplificado: uma ideia por frase, "
        "ordem direta (S-V-O), voz ativa e zero prolixidade."
    ),
}

_PROFILE_RESET_MESSAGE = (
    "[Brainiact] Perfil cognitivo restaurado para Padrão. "
    "Desconsidere a diretriz anterior de perfil."
)


def _system_message_response(text: str) -> dict[str, Any]:
    return {"injectSteps": [{"systemMessage": {"systemMessage": text}}]}


def _resolve_session_id(payload: dict[str, Any]) -> str:
    raw = payload.get("conversationId")
    if isinstance(raw, str) and raw.strip():
        return raw.strip()
    return "default"


def _normalize_workspace_paths(raw: Any) -> list[str] | None:
    if not isinstance(raw, list):
        return None
    paths: list[str] = []
    for item in raw:
        text = str(item or "").strip()
        if not text:
            continue
        try:
            paths.append(normalize_path(text))
        except Exception:
            paths.append(text.replace("\\", "/"))
    return paths


def _apply_common_fields(session: dict[str, Any], payload: dict[str, Any]) -> None:
    ws = _normalize_workspace_paths(payload.get("workspacePaths"))
    if ws is not None and (ws or not session.get("workspace_paths")):
        session["workspace_paths"] = ws
    raw_tp = payload.get("transcriptPath")
    if isinstance(raw_tp, str) and raw_tp.strip():
        session["transcript_path"] = raw_tp.strip()


def _extract_tool_parts(payload: dict[str, Any]) -> tuple[str, str, dict[str, Any]]:
    raw_tc = payload.get("toolCall")
    tool_call = raw_tc if isinstance(raw_tc, dict) else {}
    tool_name = str(tool_call.get("name") or "").strip()
    tool_id = str(tool_call.get("id") or "").strip()
    raw_args = tool_call.get("args")
    args = raw_args if isinstance(raw_args, dict) else {}
    return tool_name, tool_id, args


def _extract_file_arg(args: dict[str, Any]) -> str:
    for key in (
        "TargetFile",
        "AbsolutePath",
        "Path",
        "path",
        "DirectoryPath",
        "SearchPath",
    ):
        val = args.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return ""


def _extract_target(tool_name: str, args: dict[str, Any]) -> str:
    if tool_name in RUN_TOOLS:
        cmd = str(args.get("CommandLine") or args.get("command") or args.get("toolSummary") or "").strip()
        return cmd[:48]
    if tool_name in FILE_TOOLS:
        raw = _extract_file_arg(args)
        if raw:
            name = Path(raw).name if ("\\" in raw or "/" in raw) else raw
            return name[:48]
    for key in ("Query", "query", "Url", "Role", "TypeName", "toolSummary"):
        val = args.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()[:48]
    return tool_name[:48]


def _map_tool_state(tool_name: str) -> str:
    if tool_name in READ_TOOLS:
        return "read"
    if tool_name in CODE_TOOLS:
        return "code"
    if tool_name in RUN_TOOLS:
        return "run"
    return "think"


def _extract_error(payload: dict[str, Any], tool_name: str) -> str | None:
    err = payload.get("error")
    if isinstance(err, str) and err.strip():
        return err.strip()
    if err and not isinstance(err, bool):
        return str(err).strip() or None

    raw_tc = payload.get("toolCall")
    if isinstance(raw_tc, dict):
        tc_err = raw_tc.get("error")
        if isinstance(tc_err, str) and tc_err.strip():
            return tc_err.strip()

    res = payload.get("result")
    if isinstance(res, dict):
        if res.get("error"):
            return str(res.get("error")).strip() or "Tool error"
        if res.get("isError"):
            return "Tool execution error"
        exit_code = res.get("exit_code")
        if exit_code is not None and exit_code != 0:
            return f"Exit code {exit_code}"
    elif isinstance(res, str) and tool_name in RUN_TOOLS:
        match = _RUN_EXIT_ERR_RE.search(res)
        if match:
            return f"Exit code {match.group(1)}"
    return None


def _sync_transcript(
    session: dict[str, Any],
    payload: dict[str, Any],
    prefs: dict[str, Any],
) -> None:
    raw_tp = payload.get("transcriptPath")
    tp = raw_tp.strip() if isinstance(raw_tp, str) and raw_tp.strip() else str(session.get("transcript_path") or "").strip()
    if not tp:
        return
    session["transcript_path"] = tp
    preset = str(prefs.get("context_preset") or "50/70/85")
    overrides = prefs.get("model_limits") if isinstance(prefs.get("model_limits"), dict) else None
    update_context_from_transcript(tp, session, preset=preset, overrides=overrides)


_MAX_FLEET_ITEMS = 50
_FLEET_STATUS_MAP = {
    "spawn": "running",
    "start": "running",
    "running": "running",
    "tool": "running",
    "progress": "running",
    "waiting": "waiting",
    "wait": "waiting",
    "done": "done",
    "complete": "done",
    "completed": "done",
    "fail": "failed",
    "failed": "failed",
    "error": "failed",
}


def _apply_synaptic_state(
    session: dict[str, Any],
    state_name: str,
    *,
    tool: str | None = None,
    target: str | None = None,
    detail: str | None = None,
    error_lock: bool | None = None,
) -> dict[str, Any]:
    """Update `session['synaptic']` in-memory matching `StateStore.set_synaptic_state` rules."""
    current = session.get("synaptic") if isinstance(session.get("synaptic"), dict) else {}
    resolved_name = state_name if state_name in SYNAPTIC_STATES else "idle"
    defaults = SYNAPTIC_STATES[resolved_name]
    now = time.time()

    if error_lock is not None:
        is_locked = bool(error_lock)
    elif resolved_name == "bug_lock":
        is_locked = True
    elif resolved_name in ("harmonic_success", "idle"):
        is_locked = False
    else:
        is_locked = bool(current.get("error_lock", False))

    pulse = defaults["pulse_hz"]
    updated: dict[str, Any] = {
        "state": resolved_name,
        "color": defaults["color"],
        "pulse_hz": pulse,
        "pulse_rate": pulse,
        "label": defaults["label"],
        "detail": detail if detail else defaults["detail"],
        "tool": tool if tool is not None else current.get("tool"),
        "target": target if target is not None else current.get("target"),
        "error_lock": is_locked,
        "timestamp": now,
        "last_transition": int(now * 1000),
    }
    session["synaptic"] = updated
    return updated


def _apply_fleet_event(
    session: dict[str, Any],
    event: str,
    agent_id: str,
    *,
    agent_type: str = "",
    description: str = "",
    model: str | None = None,
    tool_name: str | None = None,
    error: str | None = None,
) -> list[dict[str, Any]]:
    """Update `session['fleet']` in-memory matching `StateStore.record_fleet_event` rules."""
    ev = event.strip().lower()
    next_status = _FLEET_STATUS_MAP.get(ev, "running")
    now_ms = int(time.time() * 1000)

    fleet: list[dict[str, Any]] = list(session.get("fleet") or [])
    entry = next((item for item in fleet if item.get("agent_id") == agent_id), None)

    if entry is None:
        entry = {
            "agent_id": agent_id,
            "agent_type": agent_type,
            "description": description,
            "model": model,
            "status": next_status,
            "tools": 0,
            "last_tool": tool_name,
            "error": None,
            "started_at_ms": now_ms,
            "updated_at_ms": now_ms,
            "finished_at_ms": None,
        }
        fleet.append(entry)
    else:
        if agent_type:
            entry["agent_type"] = agent_type
        if description:
            entry["description"] = description
        if model is not None:
            entry["model"] = model
        entry["status"] = next_status
        entry["updated_at_ms"] = now_ms

    if ev in ("tool", "progress") or (tool_name is not None and ev not in ("spawn", "start")):
        entry["tools"] = int(entry.get("tools", 0) or 0) + 1
        if tool_name is not None:
            entry["last_tool"] = tool_name
    elif tool_name is not None:
        entry["last_tool"] = tool_name

    if next_status in ("done", "failed"):
        entry["finished_at_ms"] = now_ms
    if next_status == "failed" and error is not None:
        entry["error"] = error
    elif next_status == "done":
        entry["error"] = None

    if len(fleet) > _MAX_FLEET_ITEMS:
        fleet = fleet[-_MAX_FLEET_ITEMS:]
    session["fleet"] = fleet
    return fleet


def _commit_session(
    store: StateStore,
    session_id: str,
    session: dict[str, Any],
    *,
    force_active: bool = False,
) -> None:
    """Persist `session` once and refresh `active_session.json` only when needed."""
    store.save_session(session_id, session)
    if force_active or store.get_active_session_id() != session_id:
        store.set_active_session(session_id, session.get("workspace_paths"))


def _handle_session_start(store: StateStore, session_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    with store._lock:
        session = store.load_session(session_id)
        _apply_common_fields(session, payload)
        session["turn_errors"] = 0
        session["turn_tools"] = 0
        session["last_error"] = None
        _apply_synaptic_state(
            session,
            "idle",
            detail="Aguardando seu comando inicial.",
            error_lock=False,
        )
        _commit_session(store, session_id, session, force_active=True)
    return {}


def _handle_pre_invocation(store: StateStore, session_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    with store._lock:
        session = store.load_session(session_id)
        prefs = store.load_prefs()
        _apply_common_fields(session, payload)

        raw_input = payload.get("lastUserInput")
        user_input = raw_input.strip() if isinstance(raw_input, str) else ""
        prev_input = str(session.get("last_user_input") or "")
        invocation_num = payload.get("invocationNum")

        is_new_turn = (bool(user_input) and user_input != prev_input) or (invocation_num == 1)
        if is_new_turn:
            session["turn_errors"] = 0
            session["turn_tools"] = 0
            session["last_error"] = None
            if user_input:
                session["last_user_input"] = user_input

        profile = str(prefs.get("cognitive_profile") or "padrao").strip().lower()
        if profile not in ("padrao", "adhd", "pts"):
            profile = "padrao"
        injected = session.get("injected_profile")

        response: dict[str, Any] = {}
        if profile == "padrao":
            if injected in ("adhd", "pts"):
                session["injected_profile"] = "padrao"
                response = _system_message_response(_PROFILE_RESET_MESSAGE)
        elif injected != profile:
            session["injected_profile"] = profile
            response = _system_message_response(_PROFILE_MESSAGES[profile])

        turn_errors = int(session.get("turn_errors") or 0)
        current_syn = session.get("synaptic") or {}
        current_state = current_syn.get("state")

        if is_new_turn:
            _apply_synaptic_state(
                session,
                "think",
                detail="Analisando contexto...",
                error_lock=False,
            )
        elif turn_errors > 0:
            if current_state != "bug_lock" or not current_syn.get("error_lock"):
                _apply_synaptic_state(
                    session,
                    "bug_lock",
                    detail=str(session.get("last_error") or "Falha detectada no turno"),
                    error_lock=True,
                )
        elif current_state != "bug_lock":
            _apply_synaptic_state(
                session,
                "think",
                detail="Analisando contexto...",
                error_lock=False,
            )

        _commit_session(store, session_id, session)
        return response


def _handle_pre_tool_use(store: StateStore, session_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    tool_name, tool_id, args = _extract_tool_parts(payload)
    target = _extract_target(tool_name, args)

    with store._lock:
        session = store.load_session(session_id)
        _apply_common_fields(session, payload)

        is_risky = False
        cmd = ""
        if tool_name in RUN_TOOLS:
            cmd = str(args.get("CommandLine") or args.get("command") or "").strip()
            is_risky = bool(cmd and RISKY_CMD_REGEX.search(cmd))

        if is_risky:
            _apply_synaptic_state(
                session,
                "alert",
                tool=tool_name,
                target=target or cmd[:48],
                detail=f"Comando de risco detectado: {cmd[:32]}",
            )
            _commit_session(store, session_id, session)
            return {
                "decision": "force_ask",
                "reason": f"Brainiact detectou comando potencialmente destrutivo: {cmd[:80]}",
            }

        turn_errors = int(session.get("turn_errors") or 0)
        is_locked = bool((session.get("synaptic") or {}).get("error_lock"))
        if turn_errors == 0 and not is_locked:
            next_state = _map_tool_state(tool_name)
            _apply_synaptic_state(
                session,
                next_state,
                tool=tool_name or None,
                target=target or None,
                error_lock=False,
            )

        if tool_name == "invoke_subagent":
            agent_id = tool_id or f"subagent-{int(time.time() * 1000)}"
            raw_model = args.get("Model")
            model = str(raw_model).strip() if isinstance(raw_model, str) and raw_model.strip() else None
            _apply_fleet_event(
                session,
                "spawn",
                agent_id=agent_id,
                agent_type=str(args.get("TypeName") or ""),
                description=str(args.get("Role") or ""),
                model=model,
            )

        _commit_session(store, session_id, session)
        return {}


def _handle_post_tool_use(store: StateStore, session_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    tool_name, tool_id, args = _extract_tool_parts(payload)
    target = _extract_target(tool_name, args)
    error_msg = _extract_error(payload, tool_name)

    with store._lock:
        session = store.load_session(session_id)
        prefs = store.load_prefs()
        _apply_common_fields(session, payload)

        session["turn_tools"] = int(session.get("turn_tools") or 0) + 1
        if tool_name in RUN_TOOLS:
            cmd = str(args.get("CommandLine") or args.get("command") or "").strip()
            if cmd:
                session["last_cmd"] = cmd
        elif tool_name in FILE_TOOLS:
            file_arg = _extract_file_arg(args)
            if file_arg:
                session["last_file"] = file_arg

        if error_msg:
            session["turn_errors"] = int(session.get("turn_errors") or 0) + 1
            session["last_error"] = error_msg

        _sync_transcript(session, payload, prefs)

        if error_msg:
            _apply_synaptic_state(
                session,
                "bug_lock",
                tool=tool_name or None,
                target=target or error_msg[:48],
                detail=f"Falha em {tool_name or 'tool'}: {error_msg[:40]}",
                error_lock=True,
            )
        else:
            turn_errors = int(session.get("turn_errors") or 0)
            is_locked = bool((session.get("synaptic") or {}).get("error_lock"))
            if turn_errors == 0 and not is_locked:
                next_state = _map_tool_state(tool_name)
                _apply_synaptic_state(
                    session,
                    next_state,
                    tool=tool_name or None,
                    target=target or None,
                    error_lock=False,
                )

        if tool_name == "invoke_subagent":
            agent_id = tool_id or f"subagent-{int(time.time() * 1000)}"
            _apply_fleet_event(
                session,
                "fail" if error_msg else "done",
                agent_id=agent_id,
                error=error_msg,
            )

        _commit_session(store, session_id, session)

    return {}


def _handle_stop(store: StateStore, session_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    with store._lock:
        session = store.load_session(session_id)
        prefs = store.load_prefs()
        _apply_common_fields(session, payload)

        raw_err = payload.get("error")
        if isinstance(raw_err, str) and raw_err.strip():
            session["turn_errors"] = int(session.get("turn_errors") or 0) + 1
            session["last_error"] = raw_err.strip()

        _sync_transcript(session, payload, prefs)

        turn_errors = int(session.get("turn_errors") or 0)
        if turn_errors == 0:
            _apply_synaptic_state(
                session,
                "harmonic_success",
                detail="Turno concluído com sincronia",
                error_lock=False,
            )
        else:
            current_syn = session.get("synaptic") or {}
            if current_syn.get("state") != "bug_lock" or not current_syn.get("error_lock"):
                _apply_synaptic_state(
                    session,
                    "bug_lock",
                    detail=str(session.get("last_error") or "Falha no turno"),
                    error_lock=True,
                )

        _commit_session(store, session_id, session)

    return {}


_EVENT_HANDLERS = {
    "SessionStart": _handle_session_start,
    "PreInvocation": _handle_pre_invocation,
    "PreToolUse": _handle_pre_tool_use,
    "PostToolUse": _handle_post_tool_use,
    "Stop": _handle_stop,
}


def dispatch_event(
    event_name: str,
    payload: dict[str, Any],
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Dispatch a single Antigravity lifecycle hook event with strict fail-open semantics."""
    try:
        handler = _EVENT_HANDLERS.get(str(event_name or "").strip())
        if handler is None:
            return {}
        safe_payload = payload if isinstance(payload, dict) else {}
        resolved_dir = Path(data_dir) if data_dir is not None else resolve_plugin_data_dir()
        store = StateStore(resolved_dir)
        session_id = _resolve_session_id(safe_payload)
        return handler(store, session_id, safe_payload)
    except Exception:
        return {}


def _write_stdout_json(data: dict[str, Any]) -> None:
    encoded = json.dumps(data, ensure_ascii=False).encode("utf-8")
    if hasattr(sys.stdout, "buffer"):
        sys.stdout.buffer.write(encoded)
        sys.stdout.buffer.flush()
    else:
        sys.stdout.write(encoded.decode("utf-8", errors="replace"))
        sys.stdout.flush()


def main() -> int:
    """CLI entrypoint reading UTF-8 JSON from stdin and writing fail-open JSON to stdout."""
    event_name = sys.argv[1] if len(sys.argv) > 1 else "Unknown"
    response: dict[str, Any] = {}
    try:
        raw = get_utf8_stdin()
        if raw.strip():
            parsed = json.loads(raw)
            payload = parsed if isinstance(parsed, dict) else {}
        else:
            payload = {}
        response = dispatch_event(event_name, payload)
    except Exception:
        response = {}

    try:
        _write_stdout_json(response)
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except BaseException:
        code = 0
    sys.exit(code)
