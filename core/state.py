"""Multi-session state machine and persistence store for Brainiact."""
from __future__ import annotations

import copy
import math
import re
import threading
import time
from pathlib import Path
from typing import Any

from .platform_compat import atomic_json_save, normalize_path, safe_json_load

SYNAPTIC_STATES: dict[str, dict[str, Any]] = {
    "idle": {
        "color": "#00f0ff",
        "pulse_hz": 0.8,
        "label": "STANDBY CÓSMICO",
        "detail": "Aguardando seu comando",
        "error_lock": False,
    },
    "think": {
        "color": "#f59e0b",
        "pulse_hz": 2.5,
        "label": "CÓRTEX NEURAL ATIVO",
        "detail": "Analisando contexto...",
        "error_lock": False,
    },
    "read": {
        "color": "#38bdf8",
        "pulse_hz": 1.4,
        "label": "VARREDURA SINÁPTICA",
        "detail": "Lendo recurso...",
        "error_lock": False,
    },
    "code": {
        "color": "#a855f7",
        "pulse_hz": 2.0,
        "label": "RECONSTITUIÇÃO DE CÓDIGO",
        "detail": "Editando código...",
        "error_lock": False,
    },
    "run": {
        "color": "#06b6d4",
        "pulse_hz": 3.0,
        "label": "DISPARO ORBITAL (RUN)",
        "detail": "Executando comando...",
        "error_lock": False,
    },
    "bug_lock": {
        "color": "#ef4444",
        "pulse_hz": 4.0,
        "label": "TRAVA CIRÚRGICA (BUG LOCK)",
        "detail": "Falha na execução detectada",
        "error_lock": True,
    },
    "alert": {
        "color": "#eab308",
        "pulse_hz": 5.0,
        "label": "ALERTA TÁTICO ESTROBOSCÓPICO",
        "detail": "Comando de alto risco detectado",
        "error_lock": False,
    },
    "harmonic_success": {
        "color": "#10b981",
        "pulse_hz": 1.2,
        "label": "SINCRONIA HARMÔNICA",
        "detail": "Turno concluído com sincronia",
        "error_lock": False,
    },
}

DEFAULT_PREFS: dict[str, Any] = {
    "cognitive_profile": "padrao",
    "silence_mode": "normal",
    "skin": "brainiact-neon",
    "context_preset": "50/70/85",
    "sound_enabled": True,
    "model_limits": {},
}

DEFAULT_SHORTCUTS: list[dict[str, str]] = [
    {
        "id": "triz",
        "label": "TRIZ (IFR + Separação)",
        "prompt": "Aplique a skill triz para destravar este problema.",
        "category": "builtin",
    },
    {
        "id": "review",
        "label": "Revisar diff",
        "prompt": "Revise o diff atual focando em regressões e casos de borda.",
        "category": "builtin",
    },
    {
        "id": "compact",
        "label": "Compactar sessão",
        "prompt": "/compact",
        "category": "builtin",
    },
    {
        "id": "handoff",
        "label": "Gerar handoff",
        "prompt": "Resuma estado atual, decisões e próximo passo para continuidade.",
        "category": "builtin",
    },
]

_SAFE_ID_RE = re.compile(r"[^A-Za-z0-9_.-]+")
_DIR_LOCKS: dict[str, threading.RLock] = {}
_DIR_LOCKS_GUARD = threading.Lock()
_MAX_FLEET_ITEMS = 50


def _get_dir_lock(data_dir: Path) -> threading.RLock:
    key = normalize_path(data_dir)
    with _DIR_LOCKS_GUARD:
        lock = _DIR_LOCKS.get(key)
        if lock is None:
            lock = threading.RLock()
            _DIR_LOCKS[key] = lock
        return lock


def _safe_session_id(session_id: str) -> str:
    cleaned = _SAFE_ID_RE.sub("_", str(session_id or "")).lstrip(".")
    return cleaned or "default"


def _safe_int(value: Any, default: int = 0) -> int:
    if isinstance(value, bool) or value is None:
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _safe_float(value: Any, default: float = 0.0) -> float:
    if isinstance(value, bool) or value is None:
        return default
    try:
        num = float(value)
    except (TypeError, ValueError):
        return default
    return num if math.isfinite(num) else default


def _default_synaptic(now: float | None = None) -> dict[str, Any]:
    ts = 0.0 if now is None else now
    idle = SYNAPTIC_STATES["idle"]
    return {
        "state": "idle",
        "color": idle["color"],
        "pulse_hz": idle["pulse_hz"],
        "pulse_rate": idle["pulse_hz"],
        "label": idle["label"],
        "detail": idle["detail"],
        "tool": None,
        "target": None,
        "error_lock": False,
        "timestamp": ts,
        "last_transition": int(ts * 1000) if ts else 0,
    }


def _default_session(session_id: str) -> dict[str, Any]:
    return {
        "session_id": session_id,
        "workspace_paths": [],
        "transcript_path": "",
        "model_name": "",
        "context_tokens": 0,
        "context_limit": 1_000_000,
        "context_pct": 0.0,
        "cache_hit_pct": 0.0,
        "session_totals": {"input": 0, "cache_read": 0, "output": 0},
        "transcript_offset": 0,
        "warned_level": 0,
        "last_user_input": "",
        "injected_profile": None,
        "turn_errors": 0,
        "turn_tools": 0,
        "last_error": None,
        "last_cmd": "",
        "last_file": "",
        "skin": None,
        "fleet": [],
        "synaptic": _default_synaptic(),
        "updated_at_ms": 0,
    }


def _normalize_session_dict(session_id: str, raw: Any) -> dict[str, Any]:
    base = _default_session(session_id)
    if not isinstance(raw, dict):
        return base
    merged = {**base, **raw}
    merged["session_id"] = session_id
    if not isinstance(merged.get("workspace_paths"), list):
        merged["workspace_paths"] = []
    merged["context_tokens"] = max(0, _safe_int(merged.get("context_tokens")))
    merged["context_limit"] = max(1, _safe_int(merged.get("context_limit"), 1_000_000))
    merged["context_pct"] = _safe_float(merged.get("context_pct"))
    merged["cache_hit_pct"] = _safe_float(merged.get("cache_hit_pct"))
    merged["transcript_offset"] = max(0, _safe_int(merged.get("transcript_offset")))
    merged["warned_level"] = max(0, _safe_int(merged.get("warned_level")))
    merged["turn_errors"] = max(0, _safe_int(merged.get("turn_errors")))
    merged["turn_tools"] = max(0, _safe_int(merged.get("turn_tools")))
    merged["updated_at_ms"] = max(0, _safe_int(merged.get("updated_at_ms")))
    totals = merged.get("session_totals")
    if not isinstance(totals, dict):
        merged["session_totals"] = {"input": 0, "cache_read": 0, "output": 0}
    else:
        merged["session_totals"] = {
            "input": _safe_int(totals.get("input")),
            "cache_read": _safe_int(totals.get("cache_read")),
            "output": _safe_int(totals.get("output")),
        }
    if not isinstance(merged.get("fleet"), list):
        merged["fleet"] = []
    syn = merged.get("synaptic")
    if not isinstance(syn, dict) or not syn.get("state"):
        merged["synaptic"] = _default_synaptic()
    else:
        merged["synaptic"] = {**_default_synaptic(), **syn}
    return merged


_FLEET_STATUS_MAP: dict[str, str] = {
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


def apply_synaptic_state(
    session: dict[str, Any],
    state_name: str,
    *,
    tool: str | None = None,
    target: str | None = None,
    detail: str | None = None,
    error_lock: bool | None = None,
) -> dict[str, Any]:
    """Update `session['synaptic']` in-place preserving bug lock unless cleared."""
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


def apply_fleet_event(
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
    """Update `session['fleet']` in-place (`running` / `waiting` / `done` / `failed`)."""
    ev = event.strip().lower()
    next_status = _FLEET_STATUS_MAP.get(ev, "running")
    now_ms = int(time.time() * 1000)

    raw_fleet = session.get("fleet")
    fleet: list[dict[str, Any]] = list(raw_fleet) if isinstance(raw_fleet, list) else []
    entry = next((item for item in fleet if isinstance(item, dict) and item.get("agent_id") == agent_id), None)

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
        entry["tools"] = _safe_int(entry.get("tools")) + 1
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


class StateStore:
    """Manages persistent prefs, active session pointer, per-session state, and fleet events."""

    def __init__(self, data_dir: Path | str) -> None:
        self.data_dir = Path(data_dir)
        self.sessions_dir = self.data_dir / "sessions"
        self.prefs_file = self.data_dir / "prefs.json"
        self.active_session_file = self.data_dir / "active_session.json"
        self.shortcuts_file = self.data_dir / "shortcuts.json"
        self._lock = _get_dir_lock(self.data_dir)

    def _session_file(self, session_id: str) -> Path:
        return self.sessions_dir / f"{_safe_session_id(session_id)}.json"

    def load_prefs(self) -> dict[str, Any]:
        """Load global preferences merged over safe defaults."""
        raw = safe_json_load(self.prefs_file, default={})
        prefs = copy.deepcopy(DEFAULT_PREFS)
        if isinstance(raw, dict):
            for key, val in raw.items():
                if key == "model_limits":
                    if isinstance(val, dict):
                        prefs["model_limits"] = dict(val)
                elif key == "sound_enabled":
                    prefs["sound_enabled"] = bool(val)
                else:
                    prefs[key] = val
        return prefs

    def save_prefs(self, patch: dict[str, Any]) -> dict[str, Any]:
        """Merge `patch` into `prefs.json` atomically and return the updated preferences."""
        with self._lock:
            prefs = self.load_prefs()
            if isinstance(patch, dict):
                for key, val in patch.items():
                    if key == "model_limits":
                        if isinstance(val, dict):
                            prefs["model_limits"] = dict(val)
                    elif key == "sound_enabled":
                        prefs["sound_enabled"] = bool(val)
                    else:
                        prefs[key] = val
            atomic_json_save(self.prefs_file, prefs)
            return prefs

    def load_session(self, session_id: str) -> dict[str, Any]:
        """Load session state or initialize complete defaults for `session_id`."""
        raw = safe_json_load(self._session_file(session_id), default={})
        return _normalize_session_dict(session_id, raw)

    def save_session(self, session_id: str, session_data: dict[str, Any]) -> bool:
        """Persist `session_data` atomically with refreshed `updated_at_ms`."""
        with self._lock:
            normalized = _normalize_session_dict(session_id, session_data)
            normalized["updated_at_ms"] = int(time.time() * 1000)
            return atomic_json_save(self._session_file(session_id), normalized)

    def get_active_session_id(self) -> str | None:
        """Return the currently active session ID from `active_session.json`, if any."""
        raw = safe_json_load(self.active_session_file, default={})
        if isinstance(raw, dict):
            sid = raw.get("session_id")
            if isinstance(sid, str) and sid.strip():
                return sid
        return None

    def set_active_session(
        self,
        session_id: str,
        workspace_paths: list[str] | None = None,
    ) -> None:
        """Update `active_session.json` pointing to `session_id`."""
        with self._lock:
            if workspace_paths is not None:
                ws = [normalize_path(p) for p in workspace_paths if str(p).strip()]
            else:
                ws = list(self.load_session(session_id).get("workspace_paths", []))
            payload = {
                "session_id": session_id,
                "workspace_paths": ws,
                "updated_at_ms": int(time.time() * 1000),
            }
            atomic_json_save(self.active_session_file, payload)

    def list_recent_sessions(self, limit: int = 10) -> list[dict[str, Any]]:
        """List recent sessions sorted descending by `updated_at_ms`."""
        if not self.sessions_dir.is_dir():
            return []
        items: list[dict[str, Any]] = []
        for path in self.sessions_dir.glob("*.json"):
            raw = safe_json_load(path, default=False)
            if not isinstance(raw, dict):
                continue
            sid = raw.get("session_id")
            if not isinstance(sid, str) or not sid.strip():
                continue
            updated = _safe_int(raw.get("updated_at_ms"))
            if updated <= 0:
                try:
                    updated = int(path.stat().st_mtime * 1000)
                except OSError:
                    updated = 0
            syn = raw.get("synaptic") if isinstance(raw.get("synaptic"), dict) else {}
            raw_ws = raw.get("workspace_paths")
            items.append(
                {
                    "session_id": sid,
                    "workspace_paths": list(raw_ws) if isinstance(raw_ws, list) else [],
                    "model_name": str(raw.get("model_name") or ""),
                    "context_pct": _safe_float(raw.get("context_pct")),
                    "synaptic_state": str(syn.get("state") or "idle"),
                    "updated_at_ms": updated,
                }
            )
        items.sort(key=lambda item: item["updated_at_ms"], reverse=True)
        return items[: max(0, limit)]

    def set_synaptic_state(
        self,
        session_id: str,
        state_name: str,
        *,
        tool: str | None = None,
        target: str | None = None,
        detail: str | None = None,
        error_lock: bool | None = None,
    ) -> dict[str, Any]:
        """Transition synaptic state for `session_id`, preserving bug lock unless cleared."""
        with self._lock:
            session = self.load_session(session_id)
            updated = apply_synaptic_state(
                session,
                state_name,
                tool=tool,
                target=target,
                detail=detail,
                error_lock=error_lock,
            )
            self.save_session(session_id, session)
            if self.get_active_session_id() != session_id:
                self.set_active_session(session_id, session.get("workspace_paths"))
            return updated

    def clear_bug_lock(self, session_id: str) -> dict[str, Any]:
        """Clear `bug_lock`, reset `turn_errors` / `last_error`, and return to `idle`."""
        with self._lock:
            session = self.load_session(session_id)
            session["turn_errors"] = 0
            session["last_error"] = None
            updated = apply_synaptic_state(session, "idle", error_lock=False)
            self.save_session(session_id, session)
            if self.get_active_session_id() != session_id:
                self.set_active_session(session_id, session.get("workspace_paths"))
            return updated

    def record_fleet_event(
        self,
        session_id: str,
        event: str,
        agent_id: str,
        *,
        agent_type: str = "",
        description: str = "",
        model: str | None = None,
        tool_name: str | None = None,
        error: str | None = None,
    ) -> list[dict[str, Any]]:
        """Update subagent fleet lifecycle (`running` / `waiting` / `done` / `failed`)."""
        with self._lock:
            session = self.load_session(session_id)
            fleet = apply_fleet_event(
                session,
                event,
                agent_id,
                agent_type=agent_type,
                description=description,
                model=model,
                tool_name=tool_name,
                error=error,
            )
            self.save_session(session_id, session)
            return fleet

    def _load_shortcuts(self) -> list[dict[str, str]]:
        shortcuts = [dict(item) for item in DEFAULT_SHORTCUTS]
        raw = safe_json_load(self.shortcuts_file, default=[])
        entries: list[Any] = []
        if isinstance(raw, list):
            entries = raw
        elif isinstance(raw, dict) and isinstance(raw.get("shortcuts"), list):
            entries = raw["shortcuts"]

        by_id = {item["id"]: idx for idx, item in enumerate(shortcuts)}
        for idx, entry in enumerate(entries):
            if not isinstance(entry, dict):
                continue
            label = str(entry.get("label") or entry.get("title") or "").strip()
            prompt = str(entry.get("prompt") or entry.get("text") or "").strip()
            if not label or not prompt:
                continue
            sid = str(entry.get("id") or f"custom-{idx}")
            normalized = {
                "id": sid,
                "label": label,
                "prompt": prompt,
                "category": str(entry.get("category") or "user"),
            }
            if sid in by_id:
                shortcuts[by_id[sid]] = normalized
            else:
                by_id[sid] = len(shortcuts)
                shortcuts.append(normalized)
        return shortcuts

    def _compute_watched_mtime(self, resolved_session_id: str | None) -> float:
        watched: list[Path] = [self.prefs_file, self.active_session_file, self.shortcuts_file]
        if resolved_session_id:
            watched.append(self._session_file(resolved_session_id))
        latest = 0.0
        for path in watched:
            try:
                if path.is_file():
                    mtime = path.stat().st_mtime
                    if mtime > latest:
                        latest = mtime
            except OSError:
                continue
        return latest

    def get_poll_snapshot(
        self,
        session_id: str | None = None,
        since_mtime: float | None = None,
    ) -> dict[str, Any]:
        """Return poll snapshot with mtime short-circuiting and missing-session tolerance."""
        resolved_id = session_id if session_id is not None else self.get_active_session_id()
        current_mtime = self._compute_watched_mtime(resolved_id)

        if since_mtime is not None and current_mtime <= since_mtime:
            return {"changed": False, "mtime": current_mtime}

        prefs = self.load_prefs()
        session = (
            self.load_session(resolved_id)
            if resolved_id
            else _default_session("")
        )
        effective_skin = session.get("skin") or prefs["skin"]

        return {
            "changed": True,
            "mtime": current_mtime,
            "session_id": resolved_id,
            "workspace_paths": session["workspace_paths"],
            "transcript_path": session["transcript_path"],
            "model_name": session["model_name"],
            "context_tokens": session["context_tokens"],
            "context_limit": session["context_limit"],
            "context_pct": session["context_pct"],
            "cache_hit_pct": session["cache_hit_pct"],
            "session_totals": session["session_totals"],
            "warned_level": session["warned_level"],
            "turn_errors": session["turn_errors"],
            "turn_tools": session["turn_tools"],
            "last_error": session["last_error"],
            "last_cmd": session["last_cmd"],
            "last_file": session["last_file"],
            "skin": effective_skin,
            "session_skin": session["skin"],
            "synaptic": session["synaptic"],
            "fleet": session["fleet"],
            "prefs": prefs,
            "shortcuts": self._load_shortcuts(),
            "recent_sessions": self.list_recent_sessions(),
        }
