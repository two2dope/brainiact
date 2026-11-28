#!/usr/bin/env python3
"""Pure Python stdlib MCP App stdio server (JSON-RPC 2.0 NDJSON) for Brainiact."""
from __future__ import annotations

import argparse
import base64
import copy
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

_PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(_PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(_PLUGIN_ROOT))

from core.agenda import manage_agenda, manage_timers
from core.cola import read_cola, resolve_cola_path
from core.context_meter import read_context_breakdown
from core.memory import capture_cofre_note, read_cofre, read_memory_bundle, resolve_cofre_root
from core.platform_compat import normalize_path, resolve_plugin_data_dir
from core.state import StateStore

PROTOCOL_VERSION = "2025-03-26"
SERVER_INFO: dict[str, str] = {"name": "brainiact", "version": "1.0.0"}
UI_RESOURCE_URI = "ui://brainiact/app.html"
UI_RESOURCE_MIME = "text/html;profile=mcp-app"
UI_RESOURCE_META: dict[str, Any] = {"ui": {"prefersBorder": False}}

_MAX_UI_HTML_BYTES = 10 * 1024 * 1024
_MAX_OPEN_BYTES = 1024 * 1024

_FALLBACK_UI_HTML = """<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Brainiact</title>
  <style>
    body {
      margin: 0;
      padding: 20px;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0b1020;
      color: #e2e8f0;
    }
    .card {
      border: 1px solid #1e293b;
      border-radius: 10px;
      padding: 16px;
      background: #111827;
    }
    code { color: #38bdf8; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Brainiact MCP App</h1>
    <p>Interface ainda não compilada: <code>ui/dist/index.html</code> será construído na etapa M3.</p>
  </div>
</body>
</html>
"""

_APP_ONLY_META: dict[str, Any] = {"ui": {"visibility": ["app"]}}

_TOOLS: list[dict[str, Any]] = [
    {
        "name": "open_brainiact",
        "description": "Abre o painel interativo Brainiact (HUD sináptico, contexto, memória, cola, timer e agenda).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "view": {
                    "type": "string",
                    "description": "Aba inicial opcional (hud, context, memory, cola, agenda).",
                },
                "session_id": {
                    "type": "string",
                    "description": "ID da sessão alvo opcional.",
                },
            },
            "additionalProperties": False,
        },
        "_meta": {
            "ui": {"resourceUri": UI_RESOURCE_URI},
            "com.google.antigravity/ui": {
                "entrypoints": [
                    {"type": "aux_pane", "title": "Brainiact"},
                    {"type": "global", "title": "Brainiact"},
                ]
            },
        },
    },
    {
        "name": "app_poll_state",
        "description": "Consulta snapshot atual da sessão com curto-circuito por mtime.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "session_id": {"type": "string"},
                "since_mtime": {"type": "number"},
            },
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_read_context_breakdown",
        "description": "Calcula breakdown detalhado de contexto (/context) da sessão.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "session_id": {"type": "string"},
            },
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_set_prefs",
        "description": "Atualiza preferências globais e, opcionalmente, a skin da sessão.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "patch": {"type": "object"},
            },
            "required": ["patch"],
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_clear_bug_lock",
        "description": "Limpa trava cirúrgica (bug_lock) da sessão ativa ou informada.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "session_id": {"type": "string"},
            },
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_manage_timers",
        "description": "Gerencia timers e Pomodoro sem drift.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "action": {"type": "string"},
                "payload": {"type": "object"},
            },
            "required": ["action"],
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_manage_agenda",
        "description": "Gerencia prazos deduplicados com o Cofre e lembretes recorrentes.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "action": {"type": "string"},
                "payload": {"type": "object"},
            },
            "required": ["action"],
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_read_memory",
        "description": "Lê bundle somente-leitura do Cofre e Dream memory.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "workspace_path": {"type": "string"},
            },
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_capture_note",
        "description": "Captura nova nota append-only em <Cofre>/Raw/Notas/.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "body": {"type": "string"},
            },
            "required": ["title", "body"],
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_read_cola",
        "description": "Lê catálogo da Oficina de Skills filtrado para Antigravity (1A).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
            },
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_open_folder",
        "description": "Abre um caminho existente no gerenciador de arquivos do sistema.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "dry_run": {"type": "boolean"},
            },
            "required": ["path"],
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
    {
        "name": "app_get_mascot_atlas",
        "description": "Carrega sob demanda as tiras de animação 8 fps (WebP base64) da skin ativa.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "skin": {"type": "string"},
            },
            "additionalProperties": False,
        },
        "_meta": _APP_ONLY_META,
    },
]


def build_tools_list() -> list[dict[str, Any]]:
    """Return MCP tool descriptors (1 visible entrypoint + 10 app-only tools)."""
    return copy.deepcopy(_TOOLS)


def _jsonrpc_result(msg_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _jsonrpc_error(msg_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


def _tool_ok(data: dict[str, Any], *, text: str | None = None, is_error: bool = False) -> dict[str, Any]:
    payload_text = text if text is not None else json.dumps(data, ensure_ascii=False)
    res: dict[str, Any] = {
        "content": [{"type": "text", "text": payload_text}],
        "structuredContent": data,
    }
    if is_error:
        res["isError"] = True
    return res


def _tool_error(message: str) -> dict[str, Any]:
    return {
        "content": [{"type": "text", "text": message}],
        "structuredContent": {"ok": False, "error": message},
        "isError": True,
    }


def _opt_str(value: Any) -> str | None:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned if cleaned else None
    return None


def _resolve_session_id(store: StateStore, raw_session_id: Any) -> str | None:
    explicit = _opt_str(raw_session_id)
    if explicit is not None:
        return explicit
    return store.get_active_session_id()


def _read_ui_html(plugin_root: Path | None) -> str:
    env_override = os.environ.get("BRAINIACT_APP_HTML", "").strip()
    candidates: list[Path] = []
    if env_override:
        candidates.append(Path(env_override).expanduser())
    root = plugin_root if plugin_root is not None else _PLUGIN_ROOT
    candidates.append(root / "ui" / "dist" / "index.html")

    for path in candidates:
        try:
            if path.is_file() and path.stat().st_size < _MAX_UI_HTML_BYTES:
                content = path.read_text(encoding="utf-8", errors="replace")
                if content.strip():
                    return content
        except OSError:
            continue
    return _FALLBACK_UI_HTML


def _truncate_str(value: Any, max_chars: int) -> Any:
    if isinstance(value, str) and len(value) > max_chars:
        return value[: max_chars - 3] + "..."
    return value


def _tool_open_brainiact(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    session_id = _opt_str(args.get("session_id"))
    view = _opt_str(args.get("view"))
    snapshot = store.get_poll_snapshot(session_id=session_id)
    if view is not None:
        snapshot["view"] = view

    # Keep structuredContent strictly under 1 MiB.
    if len(json.dumps(snapshot, ensure_ascii=False).encode("utf-8")) >= _MAX_OPEN_BYTES:
        trimmed_fleet: list[Any] = []
        for item in list(snapshot.get("fleet") or [])[-10:]:
            if isinstance(item, dict):
                trimmed_item = dict(item)
                if "error" in trimmed_item:
                    trimmed_item["error"] = _truncate_str(trimmed_item.get("error"), 1024)
                trimmed_fleet.append(trimmed_item)
            else:
                trimmed_fleet.append(item)

        snapshot = {
            **snapshot,
            "recent_sessions": [],
            "fleet": trimmed_fleet,
            "last_error": _truncate_str(snapshot.get("last_error"), 8192),
            "last_cmd": _truncate_str(snapshot.get("last_cmd"), 2048),
        }
        if len(json.dumps(snapshot, ensure_ascii=False).encode("utf-8")) >= _MAX_OPEN_BYTES:
            snapshot = {**snapshot, "shortcuts": [], "fleet": []}

    syn = snapshot.get("synaptic") or {}
    state_name = syn.get("state") or "idle"
    label = syn.get("label") or ""
    model = snapshot.get("model_name") or "desconhecido"
    pct = snapshot.get("context_pct", 0.0)
    summary = f"Brainiact [{state_name}] {label} | Modelo: {model} | Contexto: {pct}%"
    return _tool_ok(snapshot, text=summary)


def _tool_app_poll_state(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    session_id = _opt_str(args.get("session_id"))
    raw_mtime = args.get("since_mtime")
    since_mtime: float | None = None
    if raw_mtime is not None:
        if isinstance(raw_mtime, bool):
            return _tool_error("Argument 'since_mtime' must be a number.")
        try:
            since_mtime = float(raw_mtime)
        except (TypeError, ValueError):
            return _tool_error("Argument 'since_mtime' must be a number.")
    return _tool_ok(store.get_poll_snapshot(session_id=session_id, since_mtime=since_mtime))


def _tool_app_read_context_breakdown(
    args: dict[str, Any], store: StateStore, data_dir: Path
) -> dict[str, Any]:
    sid = _resolve_session_id(store, args.get("session_id"))
    session = store.load_session(sid) if sid else {}
    transcript_path = str(session.get("transcript_path") or "")
    prefs = store.load_prefs()
    overrides = prefs.get("model_limits") if isinstance(prefs.get("model_limits"), dict) else None
    return _tool_ok(read_context_breakdown(transcript_path, overrides=overrides))


def _tool_app_set_prefs(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    patch = args.get("patch")
    if not isinstance(patch, dict):
        return _tool_error("Argument 'patch' must be an object.")
    target_sid = _opt_str(patch.get("session_id")) or _opt_str(args.get("session_id"))
    excluded = {"session_id", "skin"} if target_sid else {"session_id"}
    prefs_patch = {k: v for k, v in patch.items() if k not in excluded}
    updated_prefs = store.save_prefs(prefs_patch) if prefs_patch else store.load_prefs()
    result: dict[str, Any] = {"ok": True, "prefs": updated_prefs}

    if "skin" in patch and target_sid:
        raw_skin = patch["skin"]
        session_skin = _opt_str(raw_skin) if isinstance(raw_skin, str) else None
        session = store.load_session(target_sid)
        session["skin"] = session_skin
        store.save_session(target_sid, session)
        result["session_id"] = target_sid
        result["session_skin"] = session_skin

    return _tool_ok(result)


def _tool_app_clear_bug_lock(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    sid = _resolve_session_id(store, args.get("session_id"))
    if not sid:
        return _tool_error("Nenhuma sessão ativa encontrada.")
    synaptic = store.clear_bug_lock(sid)
    return _tool_ok({"ok": True, "session_id": sid, "synaptic": synaptic})


def _validate_action_payload(args: dict[str, Any]) -> tuple[str | None, dict[str, Any] | None, dict[str, Any] | None]:
    action = _opt_str(args.get("action"))
    if not action:
        return None, None, _tool_error("Argument 'action' must be a non-empty string.")
    payload = args.get("payload")
    if payload is not None and not isinstance(payload, dict):
        return None, None, _tool_error("Argument 'payload' must be an object.")
    return action, payload, None


def _tool_app_manage_timers(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    action, payload, err = _validate_action_payload(args)
    if err is not None or action is None:
        return err  # type: ignore[return-value]
    res = manage_timers(data_dir, action, payload)
    return _tool_ok(res, is_error=not bool(res.get("ok", True)))


def _tool_app_manage_agenda(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    action, payload, err = _validate_action_payload(args)
    if err is not None or action is None:
        return err  # type: ignore[return-value]
    cofre_deadlines: list[dict[str, Any]] | None = None
    cofre_root = resolve_cofre_root(data_dir)
    if cofre_root is not None:
        cofre_data = read_cofre(cofre_root)
        if isinstance(cofre_data.get("deadlines"), list):
            cofre_deadlines = cofre_data["deadlines"]
    res = manage_agenda(data_dir, action, payload, cofre_deadlines)
    return _tool_ok(res, is_error=not bool(res.get("ok", True)))


def _tool_app_read_memory(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    ws = _opt_str(args.get("workspace_path"))
    if ws is None:
        sid = store.get_active_session_id()
        if sid:
            paths = store.load_session(sid).get("workspace_paths") or []
            if paths and isinstance(paths[0], str) and paths[0].strip():
                ws = paths[0]
    return _tool_ok(read_memory_bundle(data_dir, ws))


def _tool_app_capture_note(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    title = args.get("title")
    body = args.get("body")
    if not isinstance(title, str) or not isinstance(body, str):
        return _tool_error("Arguments 'title' and 'body' must be strings.")
    cofre_root = resolve_cofre_root(data_dir)
    if cofre_root is None:
        return _tool_error("Cofre não configurado ou diretório inexistente.")
    try:
        note_path = capture_cofre_note(cofre_root, title, body)
    except Exception as exc:
        return _tool_error(f"Falha ao capturar nota: {exc}")
    return _tool_ok({"path": normalize_path(note_path)})


def _tool_app_read_cola(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    raw_query = args.get("query")
    if raw_query is not None and not isinstance(raw_query, str):
        return _tool_error("Argument 'query' must be a string.")
    query = raw_query or ""
    cola_path = resolve_cola_path(data_dir)
    if cola_path is None:
        return _tool_ok(
            {
                "available": False,
                "path": None,
                "platform": "antigravity",
                "query": query,
                "groups": [],
                "scripts": [],
                "total_skills": 0,
            }
        )
    return _tool_ok(read_cola(cola_path, query, platform="antigravity"))


def _tool_app_open_folder(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    raw_path = _opt_str(args.get("path"))
    if not raw_path:
        return _tool_error("Argument 'path' must be a non-empty string.")
    try:
        resolved = Path(raw_path).expanduser().resolve()
    except OSError as exc:
        return _tool_error(f"Caminho inválido: {exc}")
    if not resolved.is_dir():
        return _tool_error(f"Diretório inexistente ou inválido: {resolved}")

    dry_run = bool(args.get("dry_run", False))
    if not dry_run:
        try:
            if sys.platform == "win32" and hasattr(os, "startfile"):
                os.startfile(str(resolved))  # type: ignore[attr-defined]
            else:
                cmd = ["open", str(resolved)] if sys.platform == "darwin" else ["xdg-open", str(resolved)]
                subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as exc:
            return _tool_error(f"Não foi possível abrir o caminho: {exc}")

    return _tool_ok({"ok": True, "path": normalize_path(resolved), "dry_run": dry_run})


_VALID_MASCOT_SKINS: frozenset[str] = frozenset(
    {
        "brainiact-neon",
        "aero-glass",
        "milspec-radar",
        "obsidian-gold",
        "industrial",
        "cyber-crab",
    }
)


def _tool_app_get_mascot_atlas(args: dict[str, Any], store: StateStore, data_dir: Path) -> dict[str, Any]:
    raw_skin = _opt_str(args.get("skin"))
    if not raw_skin:
        sid = store.get_active_session_id()
        sess = store.load_session(sid) if sid else {}
        raw_skin = _opt_str(sess.get("skin")) or _opt_str(store.load_prefs().get("skin")) or "brainiact-neon"
    skin = raw_skin if raw_skin in _VALID_MASCOT_SKINS else "brainiact-neon"

    candidates = [
        _PLUGIN_ROOT / "assets" / "spritesheets" / skin,
        _PLUGIN_ROOT / "ar-board" / "spritesheets" / skin,
    ]
    skin_dir: Path | None = None
    for cand in candidates:
        if (cand / "manifest.json").is_file():
            skin_dir = cand
            break

    if skin_dir is None:
        return _tool_ok({"ok": False, "skin": skin, "fps": 8, "frame_size": 160, "clips": {}})

    try:
        manifest = json.loads((skin_dir / "manifest.json").read_text(encoding="utf-8"))
    except Exception as exc:
        return _tool_error(f"Falha ao ler manifest de spritesheet ({skin}): {exc}")

    clips_out: dict[str, dict[str, Any]] = {}
    for clip_name, cmeta in (manifest.get("clips") or {}).items():
        if not isinstance(cmeta, dict):
            continue
        atlas_file = str(cmeta.get("atlas_file") or f"{clip_name}.webp")
        atlas_path = skin_dir / atlas_file
        if not atlas_path.is_file():
            continue
        try:
            raw_bytes = atlas_path.read_bytes()
        except OSError:
            continue
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        clips_out[clip_name] = {
            "frame_count": int(cmeta.get("frame_count", 1)),
            "frame_size": int(cmeta.get("frame_size", manifest.get("frame_size", 160))),
            "atlas_uri": f"data:image/webp;base64,{b64}",
        }

    return _tool_ok(
        {
            "ok": True,
            "skin": skin,
            "fps": float(manifest.get("fps", 8.0)),
            "frame_size": int(manifest.get("frame_size", 160)),
            "clips": clips_out,
        }
    )


_TOOL_HANDLERS: dict[str, Callable[[dict[str, Any], StateStore, Path], dict[str, Any]]] = {
    "open_brainiact": _tool_open_brainiact,
    "app_poll_state": _tool_app_poll_state,
    "app_read_context_breakdown": _tool_app_read_context_breakdown,
    "app_set_prefs": _tool_app_set_prefs,
    "app_clear_bug_lock": _tool_app_clear_bug_lock,
    "app_manage_timers": _tool_app_manage_timers,
    "app_manage_agenda": _tool_app_manage_agenda,
    "app_read_memory": _tool_app_read_memory,
    "app_capture_note": _tool_app_capture_note,
    "app_read_cola": _tool_app_read_cola,
    "app_open_folder": _tool_app_open_folder,
    "app_get_mascot_atlas": _tool_app_get_mascot_atlas,
}


def handle_jsonrpc_message(
    msg: dict[str, Any],
    data_dir: Path,
    plugin_root: Path | None = None,
) -> dict[str, Any] | None:
    """Handle one parsed JSON-RPC 2.0 request/notification dict and return response dict or None."""
    if not isinstance(msg, dict) or not isinstance(msg.get("method"), str):
        msg_id = msg.get("id") if isinstance(msg, dict) else None
        return _jsonrpc_error(msg_id, -32600, "Invalid Request")

    method = msg["method"]
    if method == "notifications/initialized" or "id" not in msg:
        return None

    msg_id = msg.get("id")
    raw_params = msg.get("params")
    if raw_params is None:
        params: dict[str, Any] = {}
    elif isinstance(raw_params, dict):
        params = raw_params
    else:
        return _jsonrpc_error(msg_id, -32602, "Invalid params: expected object")

    if method == "initialize":
        return _jsonrpc_result(
            msg_id,
            {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}, "resources": {}},
                "serverInfo": dict(SERVER_INFO),
            },
        )

    if method == "ping":
        return _jsonrpc_result(msg_id, {})

    if method == "resources/list":
        return _jsonrpc_result(
            msg_id,
            {
                "resources": [
                    {
                        "uri": UI_RESOURCE_URI,
                        "name": "Brainiact UI",
                        "description": "Painel interativo MCP App do Brainiact.",
                        "mimeType": UI_RESOURCE_MIME,
                        "_meta": copy.deepcopy(UI_RESOURCE_META),
                    }
                ]
            },
        )

    if method == "resources/read":
        uri = params.get("uri")
        if uri != UI_RESOURCE_URI:
            return _jsonrpc_error(msg_id, -32602, f"Unknown resource URI: {uri}")
        html = _read_ui_html(plugin_root)
        return _jsonrpc_result(
            msg_id,
            {
                "contents": [
                    {
                        "uri": UI_RESOURCE_URI,
                        "mimeType": UI_RESOURCE_MIME,
                        "_meta": copy.deepcopy(UI_RESOURCE_META),
                        "text": html,
                    }
                ]
            },
        )

    if method == "tools/list":
        return _jsonrpc_result(msg_id, {"tools": build_tools_list()})

    if method == "tools/call":
        tool_name = params.get("name")
        if not isinstance(tool_name, str) or tool_name not in _TOOL_HANDLERS:
            return _jsonrpc_error(msg_id, -32602, f"Unknown tool: {tool_name}")
        raw_args = params.get("arguments")
        if raw_args is None:
            args: dict[str, Any] = {}
        elif isinstance(raw_args, dict):
            args = raw_args
        else:
            return _jsonrpc_error(msg_id, -32602, "Invalid tool arguments: expected object")

        resolved_data_dir = Path(data_dir)
        store = StateStore(resolved_data_dir)
        try:
            result = _TOOL_HANDLERS[tool_name](args, store, resolved_data_dir)
        except Exception as exc:
            result = _tool_error(f"Erro interno ao executar {tool_name}: {exc}")
        return _jsonrpc_result(msg_id, result)

    return _jsonrpc_error(msg_id, -32601, f"Method not found: {method}")


def _write_jsonrpc_line(payload: dict[str, Any]) -> None:
    encoded = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def main(argv: list[str] | None = None) -> int:
    """Run the NDJSON MCP stdio loop until stdin reaches EOF."""
    parser = argparse.ArgumentParser(description="Brainiact MCP App stdio server")
    parser.add_argument("--data-dir", default=None, help="Override Brainiact data directory")
    parser.add_argument("--plugin-root", default=None, help="Override plugin root directory")
    ns = parser.parse_args(argv)

    data_dir = Path(ns.data_dir).expanduser() if ns.data_dir else resolve_plugin_data_dir()
    plugin_root = Path(ns.plugin_root).expanduser() if ns.plugin_root else _PLUGIN_ROOT

    for raw_line in sys.stdin.buffer:
        line = raw_line.decode("utf-8-sig", errors="replace").strip()
        if not line:
            continue
        try:
            parsed = json.loads(line)
        except Exception:
            _write_jsonrpc_line(_jsonrpc_error(None, -32700, "Parse error"))
            continue

        response = handle_jsonrpc_message(parsed, data_dir=data_dir, plugin_root=plugin_root)
        if response is not None:
            _write_jsonrpc_line(response)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
