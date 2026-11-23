"""Zero-drift timers/Pomodoro and deduplicated agenda + reminders store for Brainiact."""
from __future__ import annotations

import datetime as dt
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from .platform_compat import atomic_json_save, safe_json_load

DEFAULT_POMODORO_MS = 25 * 60_000

_AGENDA_LOCKS_GUARD = threading.Lock()
_AGENDA_LOCKS: dict[str, threading.RLock] = {}


def _get_lock(data_dir: Path) -> threading.RLock:
    key = str(Path(data_dir).resolve())
    with _AGENDA_LOCKS_GUARD:
        lock = _AGENDA_LOCKS.get(key)
        if lock is None:
            lock = threading.RLock()
            _AGENDA_LOCKS[key] = lock
        return lock


def _now_ms(override: int | None) -> int:
    return override if override is not None else int(time.time() * 1000)


def _save_or_error(
    path: Path,
    payload: dict[str, Any],
    action: str,
    **extra: Any,
) -> dict[str, Any] | None:
    if atomic_json_save(path, payload):
        return None
    return {
        "ok": False,
        "action": action,
        "error": "Falha ao gravar arquivo.",
        **extra,
    }


def _resolve_duration_ms(payload: dict[str, Any], default_ms: int = DEFAULT_POMODORO_MS) -> int:
    if payload.get("duration_ms") is not None:
        return max(1, int(payload["duration_ms"]))
    if payload.get("duration_seconds") is not None:
        return max(1, int(float(payload["duration_seconds"]) * 1000))
    if payload.get("seconds") is not None:
        return max(1, int(float(payload["seconds"]) * 1000))
    if payload.get("minutes") is not None:
        return max(1, int(float(payload["minutes"]) * 60_000))
    return default_ms


def _refresh_timers(timers: list[dict[str, Any]], now: int) -> bool:
    """Update dynamic `remaining_ms` and auto-finish expired running timers. Returns True if state changed."""
    changed = False
    for timer in timers:
        status = timer.get("status")
        if status == "running":
            ends_at = int(timer.get("ends_at_ms") or now)
            rem = max(0, ends_at - now)
            timer["remaining_ms"] = rem
            if rem == 0:
                timer["status"] = "finished"
                timer["paused_remaining_ms"] = 0
                timer["ends_at_ms"] = None
                changed = True
        elif status == "paused":
            rem = max(0, int(timer.get("paused_remaining_ms") or 0))
            timer["remaining_ms"] = rem
        else:
            timer["remaining_ms"] = 0
    return changed


def _find_timer(timers: list[dict[str, Any]], timer_id: str | None, preferred_status: str | None = None) -> dict[str, Any] | None:
    if timer_id:
        for timer in timers:
            if timer.get("id") == timer_id:
                return timer
        return None
    if preferred_status:
        for timer in timers:
            if timer.get("status") == preferred_status:
                return timer
    return timers[0] if timers else None


def manage_timers(
    data_dir: Path,
    action: str,
    payload: dict[str, Any] | None = None,
    now_ms: int | None = None,
) -> dict[str, Any]:
    """Manage zero-drift timers and Pomodoro persisted in `<data_dir>/timers.json`."""
    with _get_lock(data_dir):
        return _manage_timers_locked(data_dir, action, payload, now_ms)


def _manage_timers_locked(
    data_dir: Path,
    action: str,
    payload: dict[str, Any] | None = None,
    now_ms: int | None = None,
) -> dict[str, Any]:
    timers_path = Path(data_dir) / "timers.json"
    state = safe_json_load(timers_path, default={"timers": []})
    timers: list[dict[str, Any]] = state.get("timers") if isinstance(state.get("timers"), list) else []
    now = _now_ms(now_ms)
    data = payload or {}

    dirty = _refresh_timers(timers, now)
    selected: dict[str, Any] | None = None

    if action == "list":
        if dirty:
            err = _save_or_error(timers_path, {"timers": timers}, action, now_ms=now, timers=timers)
            if err is not None:
                return err
        return {"ok": True, "action": action, "now_ms": now, "timers": timers}

    if action == "start":
        timer_id = str(data.get("id") or f"tmr-{uuid.uuid4().hex[:8]}")
        duration_ms = _resolve_duration_ms(data)
        label = str(data.get("label") or "Pomodoro").strip() or "Pomodoro"
        kind = str(data.get("kind") or "pomodoro").strip() or "pomodoro"
        existing = _find_timer(timers, timer_id)
        new_timer: dict[str, Any] = {
            "id": timer_id,
            "label": label,
            "kind": kind,
            "duration_ms": duration_ms,
            "status": "running",
            "started_at_ms": now,
            "ends_at_ms": now + duration_ms,
            "paused_remaining_ms": None,
            "remaining_ms": duration_ms,
        }
        if existing is not None:
            existing.clear()
            existing.update(new_timer)
            selected = existing
        else:
            timers.append(new_timer)
            selected = new_timer
        err = _save_or_error(timers_path, {"timers": timers}, action, now_ms=now, timers=timers)
        if err is not None:
            return err
        return {"ok": True, "action": action, "now_ms": now, "timer": selected, "timers": timers}

    if action == "pause":
        selected = _find_timer(timers, data.get("id"), preferred_status="running")
        if selected is None:
            return {"ok": False, "action": action, "error": "Timer not found", "now_ms": now, "timers": timers}
        if selected["status"] == "running":
            rem = max(0, int(selected.get("ends_at_ms") or now) - now)
            selected["status"] = "paused" if rem > 0 else "finished"
            selected["paused_remaining_ms"] = rem
            selected["ends_at_ms"] = None
            selected["remaining_ms"] = rem
            err = _save_or_error(timers_path, {"timers": timers}, action, now_ms=now, timers=timers)
            if err is not None:
                return err
        return {"ok": True, "action": action, "now_ms": now, "timer": selected, "timers": timers}

    if action == "resume":
        selected = _find_timer(timers, data.get("id"), preferred_status="paused")
        if selected is None:
            return {"ok": False, "action": action, "error": "Timer not found", "now_ms": now, "timers": timers}
        if selected["status"] == "paused":
            rem = max(0, int(selected.get("paused_remaining_ms") or 0))
            if rem > 0:
                selected["status"] = "running"
                selected["ends_at_ms"] = now + rem
                selected["paused_remaining_ms"] = None
                selected["remaining_ms"] = rem
            else:
                selected["status"] = "finished"
                selected["remaining_ms"] = 0
            err = _save_or_error(timers_path, {"timers": timers}, action, now_ms=now, timers=timers)
            if err is not None:
                return err
        return {"ok": True, "action": action, "now_ms": now, "timer": selected, "timers": timers}

    if action == "reset":
        selected = _find_timer(timers, data.get("id"))
        if selected is None:
            return {"ok": False, "action": action, "error": "Timer not found", "now_ms": now, "timers": timers}
        duration_ms = int(selected.get("duration_ms") or DEFAULT_POMODORO_MS)
        autostart = bool(data.get("autostart", False))
        selected["started_at_ms"] = now
        selected["remaining_ms"] = duration_ms
        if autostart:
            selected["status"] = "running"
            selected["ends_at_ms"] = now + duration_ms
            selected["paused_remaining_ms"] = None
        else:
            selected["status"] = "paused"
            selected["ends_at_ms"] = None
            selected["paused_remaining_ms"] = duration_ms
        err = _save_or_error(timers_path, {"timers": timers}, action, now_ms=now, timers=timers)
        if err is not None:
            return err
        return {"ok": True, "action": action, "now_ms": now, "timer": selected, "timers": timers}

    if action == "delete":
        target_id = data.get("id")
        if not target_id:
            return {"ok": False, "action": action, "error": "Missing timer id", "now_ms": now, "timers": timers}
        new_timers = [t for t in timers if t.get("id") != target_id]
        if len(new_timers) == len(timers):
            return {"ok": False, "action": action, "error": "Timer not found", "now_ms": now, "timers": timers}
        err = _save_or_error(timers_path, {"timers": new_timers}, action, now_ms=now, timers=timers)
        if err is not None:
            return err
        return {"ok": True, "action": action, "now_ms": now, "timers": new_timers}

    if action == "clear_finished":
        active = [t for t in timers if t.get("status") != "finished"]
        err = _save_or_error(timers_path, {"timers": active}, action, now_ms=now, timers=timers)
        if err is not None:
            return err
        return {"ok": True, "action": action, "now_ms": now, "timers": active}

    return {"ok": False, "action": action, "error": f"Unknown timer action: {action}", "now_ms": now, "timers": timers}


def _deadline_key(item: dict[str, Any]) -> tuple[str, str]:
    return (str(item.get("date", "")).strip(), str(item.get("title", "")).strip().lower())


def _merge_deadlines(
    local_deadlines: list[dict[str, Any]],
    cofre_deadlines: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    cofre_clean: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()

    for raw in cofre_deadlines or []:
        date_str = str(raw.get("date", "")).strip()
        title = str(raw.get("title", "")).strip()
        if not date_str or not title:
            continue
        key = (date_str, title.lower())
        if key in seen:
            continue
        seen.add(key)
        cofre_clean.append(
            {
                "id": str(raw.get("id") or f"cofre-{date_str}"),
                "date": date_str,
                "title": title,
                "source": "cofre",
            }
        )

    merged: list[dict[str, Any]] = list(cofre_clean)
    for raw in local_deadlines:
        date_str = str(raw.get("date", "")).strip()
        title = str(raw.get("title", "")).strip()
        if not date_str or not title:
            continue
        key = (date_str, title.lower())
        if key in seen:
            continue
        seen.add(key)
        merged.append(
            {
                "id": str(raw.get("id") or f"dl-{date_str}"),
                "date": date_str,
                "title": title,
                "source": "local",
            }
        )

    merged.sort(key=lambda d: (d["date"], d["title"].lower()))
    return merged


def manage_agenda(
    data_dir: Path,
    action: str,
    payload: dict[str, Any] | None = None,
    cofre_deadlines: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Manage local deadlines (deduplicated against Cofre) and recurring reminders in `<data_dir>/agenda.json`."""
    with _get_lock(data_dir):
        return _manage_agenda_locked(data_dir, action, payload, cofre_deadlines)


def _manage_agenda_locked(
    data_dir: Path,
    action: str,
    payload: dict[str, Any] | None = None,
    cofre_deadlines: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    agenda_path = Path(data_dir) / "agenda.json"
    state = safe_json_load(agenda_path, default={"deadlines": [], "reminders": []})
    local_deadlines: list[dict[str, Any]] = (
        state.get("deadlines") if isinstance(state.get("deadlines"), list) else []
    )
    reminders: list[dict[str, Any]] = (
        state.get("reminders") if isinstance(state.get("reminders"), list) else []
    )
    data = payload or {}

    if action == "list":
        return {
            "ok": True,
            "action": action,
            "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
            "reminders": reminders,
        }

    if action == "add_deadline":
        date_str = str(data.get("date") or "").strip()
        title = str(data.get("title") or "").strip()
        if not date_str or not title:
            return {
                "ok": False,
                "action": action,
                "error": "Deadline requires date and title",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        dl_id = str(data.get("id") or f"dl-{uuid.uuid4().hex[:8]}")
        new_key = (date_str, title.lower())
        if not any(_deadline_key(d) == new_key for d in local_deadlines):
            updated_deadlines = [
                *local_deadlines,
                {
                    "id": dl_id,
                    "date": date_str,
                    "title": title,
                    "source": "local",
                },
            ]
            err = _save_or_error(
                agenda_path,
                {"deadlines": updated_deadlines, "reminders": reminders},
                action,
                deadlines=_merge_deadlines(local_deadlines, cofre_deadlines),
                reminders=reminders,
            )
            if err is not None:
                return err
            local_deadlines = updated_deadlines
        return {
            "ok": True,
            "action": action,
            "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
            "reminders": reminders,
        }

    if action == "remove_deadline":
        target_id = data.get("id")
        if not target_id:
            return {
                "ok": False,
                "action": action,
                "error": "Missing deadline id",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        filtered = [d for d in local_deadlines if d.get("id") != target_id]
        if len(filtered) == len(local_deadlines):
            return {
                "ok": False,
                "action": action,
                "error": "Local deadline not found",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        err = _save_or_error(
            agenda_path,
            {"deadlines": filtered, "reminders": reminders},
            action,
            deadlines=_merge_deadlines(local_deadlines, cofre_deadlines),
            reminders=reminders,
        )
        if err is not None:
            return err
        return {
            "ok": True,
            "action": action,
            "deadlines": _merge_deadlines(filtered, cofre_deadlines),
            "reminders": reminders,
        }

    if action == "add_reminder":
        title = str(data.get("title") or "").strip()
        if not title:
            return {
                "ok": False,
                "action": action,
                "error": "Reminder requires title",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        rem_id = str(data.get("id") or f"rem-{uuid.uuid4().hex[:8]}")
        updated_reminders = [
            *reminders,
            {
                "id": rem_id,
                "title": title,
                "time": str(data.get("time") or "").strip(),
                "recurrence": str(data.get("recurrence") or "daily").strip() or "daily",
                "enabled": bool(data.get("enabled", True)),
                "last_ack_date": None,
            },
        ]
        err = _save_or_error(
            agenda_path,
            {"deadlines": local_deadlines, "reminders": updated_reminders},
            action,
            deadlines=_merge_deadlines(local_deadlines, cofre_deadlines),
            reminders=reminders,
        )
        if err is not None:
            return err
        return {
            "ok": True,
            "action": action,
            "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
            "reminders": updated_reminders,
        }

    if action == "remove_reminder":
        target_id = data.get("id")
        if not target_id:
            return {
                "ok": False,
                "action": action,
                "error": "Missing reminder id",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        filtered = [r for r in reminders if r.get("id") != target_id]
        if len(filtered) == len(reminders):
            return {
                "ok": False,
                "action": action,
                "error": "Reminder not found",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        err = _save_or_error(
            agenda_path,
            {"deadlines": local_deadlines, "reminders": filtered},
            action,
            deadlines=_merge_deadlines(local_deadlines, cofre_deadlines),
            reminders=reminders,
        )
        if err is not None:
            return err
        return {
            "ok": True,
            "action": action,
            "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
            "reminders": filtered,
        }

    if action == "ack_reminder":
        target_id = data.get("id")
        ack_date = str(data.get("date") or dt.date.today().isoformat()).strip()
        found = next((r for r in reminders if r.get("id") == target_id), None)
        if found is None:
            return {
                "ok": False,
                "action": action,
                "error": "Reminder not found",
                "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
                "reminders": reminders,
            }
        prev_ack = found.get("last_ack_date")
        found["last_ack_date"] = ack_date
        err = _save_or_error(
            agenda_path,
            {"deadlines": local_deadlines, "reminders": reminders},
            action,
            deadlines=_merge_deadlines(local_deadlines, cofre_deadlines),
            reminders=reminders,
        )
        if err is not None:
            found["last_ack_date"] = prev_ack
            return err
        return {
            "ok": True,
            "action": action,
            "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
            "reminders": reminders,
        }

    return {
        "ok": False,
        "action": action,
        "error": f"Unknown agenda action: {action}",
        "deadlines": _merge_deadlines(local_deadlines, cofre_deadlines),
        "reminders": reminders,
    }
