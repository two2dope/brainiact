"""Real token telemetry and on-demand /context breakdown from Antigravity transcripts."""
from __future__ import annotations

import json
import math
import os
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .platform_compat import safe_json_load

CONTEXT_PRESETS: dict[str, tuple[int, ...]] = {
    "50/70/85": (50, 70, 85),
    "60/80/90": (60, 80, 90),
    "70/85/95": (70, 85, 95),
    "off": (),
}

_NOTE_LOCAL_QUOTA = "Cota global da conta (/usage) não é exposta localmente."
_DYNAMIC_CATEGORIES = ("user_input", "planner_thinking", "tool_outputs", "subagents")
_META_KEYS = frozenset(
    {
        "type",
        "step_index",
        "index",
        "timestamp",
        "model",
        "input_tokens",
        "cache_read_tokens",
        "output_tokens",
    }
)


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


def resolve_model_limit(
    model_name: str,
    overrides: dict[str, int] | None = None,
) -> int:
    """Resolve context window token limit for `model_name`, honoring user overrides."""
    name = str(model_name or "").strip().lower()

    if isinstance(overrides, Mapping):
        valid_overrides: list[tuple[str, int]] = []
        for raw_key, raw_val in overrides.items():
            key_low = str(raw_key or "").strip().lower()
            limit = _safe_int(raw_val, 0)
            if key_low and limit > 0:
                valid_overrides.append((key_low, limit))

        # 1. Exact match
        for key_low, limit in valid_overrides:
            if name == key_low:
                return limit

        # 2. Prefix match (longest key wins)
        prefix_matches = [item for item in valid_overrides if name.startswith(item[0])]
        if prefix_matches:
            return max(prefix_matches, key=lambda item: len(item[0]))[1]

        # 3. Substring match (longest key wins)
        substr_matches = [item for item in valid_overrides if item[0] in name]
        if substr_matches:
            return max(substr_matches, key=lambda item: len(item[0]))[1]

    if "claude" in name:
        return 1_000_000 if "1m" in name else 200_000
    if "gemini" in name:
        return 1_000_000
    return 1_000_000


def _has_token_fields(record: Mapping[str, Any]) -> bool:
    return any(
        record.get(key) is not None
        for key in ("input_tokens", "cache_read_tokens", "output_tokens")
    )


def _read_incremental_records(
    path: Path,
    current_offset: int,
) -> tuple[list[dict[str, Any]], int, bool]:
    """Read only newly appended JSONL records starting at `current_offset`.

    Detects file truncation/reset when `file_size < current_offset` and pauses
    before incomplete trailing JSON lines that lack a newline terminator.
    """
    with open(path, "rb") as fh:
        file_size = os.fstat(fh.fileno()).st_size
        was_truncated = file_size < current_offset
        offset = 0 if was_truncated else current_offset
        fh.seek(offset)
        chunk = fh.read()

    if not chunk:
        return [], offset, was_truncated

    records: list[dict[str, Any]] = []
    new_offset = offset
    for raw_line in chunk.splitlines(keepends=True):
        ends_with_nl = raw_line.endswith(b"\n") or raw_line.endswith(b"\r")
        text = raw_line.decode("utf-8-sig", errors="replace").strip()

        if ends_with_nl:
            new_offset += len(raw_line)
            if not text:
                continue
            try:
                parsed = json.loads(text)
            except Exception:
                continue
            if isinstance(parsed, dict):
                records.append(parsed)
        else:
            if not text:
                new_offset += len(raw_line)
                continue
            try:
                parsed = json.loads(text)
            except Exception:
                # Incomplete trailing line; keep offset prior to this slice.
                break
            new_offset += len(raw_line)
            if isinstance(parsed, dict):
                records.append(parsed)

    return records, new_offset, was_truncated


def update_context_from_transcript(
    transcript_path: str | Path,
    session_data: dict[str, Any],
    preset: str = "50/70/85",
    overrides: dict[str, int] | None = None,
) -> dict[str, Any]:
    """Incrementally read `PLANNER_RESPONSE` telemetry from `transcript_path`.

    Mutates and returns updated context metrics plus `crossed_threshold`.
    """
    model_name = str(session_data.get("model_name") or "")
    context_tokens = max(0, _safe_int(session_data.get("context_tokens")))
    cache_hit_pct = _safe_float(session_data.get("cache_hit_pct"))
    raw_totals = session_data.get("session_totals")
    if isinstance(raw_totals, Mapping):
        session_totals = {
            "input": max(0, _safe_int(raw_totals.get("input"))),
            "cache_read": max(0, _safe_int(raw_totals.get("cache_read"))),
            "output": max(0, _safe_int(raw_totals.get("output"))),
        }
    else:
        session_totals = {"input": 0, "cache_read": 0, "output": 0}
    transcript_offset = max(0, _safe_int(session_data.get("transcript_offset")))
    warned_level = max(0, _safe_int(session_data.get("warned_level")))

    path = Path(transcript_path) if transcript_path else None
    if path is not None and path.is_file():
        records, transcript_offset, was_truncated = _read_incremental_records(
            path,
            transcript_offset,
        )
        if was_truncated:
            session_totals = {"input": 0, "cache_read": 0, "output": 0}
            warned_level = 0
            context_tokens = 0
            cache_hit_pct = 0.0

        for rec in records:
            if rec.get("type") != "PLANNER_RESPONSE":
                continue
            rec_model = rec.get("model")
            if isinstance(rec_model, str) and rec_model.strip():
                model_name = rec_model.strip()
            if not _has_token_fields(rec):
                continue

            inp = max(0, _safe_int(rec.get("input_tokens")))
            cache = max(0, _safe_int(rec.get("cache_read_tokens")))
            out = max(0, _safe_int(rec.get("output_tokens")))

            session_totals["input"] += inp
            session_totals["cache_read"] += cache
            session_totals["output"] += out

            context_tokens = inp + cache + out
            denom = inp + cache
            cache_hit_pct = round((cache / denom) * 100.0, 2) if denom > 0 else 0.0

    context_limit = resolve_model_limit(model_name, overrides)
    context_pct = (
        round((context_tokens / context_limit) * 100.0, 2)
        if context_limit > 0
        else 0.0
    )

    thresholds = CONTEXT_PRESETS.get(preset, CONTEXT_PRESETS["50/70/85"])
    crossed_threshold: int | None = None
    if thresholds:
        min_threshold = min(thresholds)
        if context_pct < min_threshold:
            warned_level = 0
        else:
            newly_crossed = [
                level
                for level in thresholds
                if level > warned_level and context_pct >= level
            ]
            if newly_crossed:
                crossed_threshold = max(newly_crossed)
                warned_level = crossed_threshold

    session_data["model_name"] = model_name
    session_data["context_tokens"] = context_tokens
    session_data["context_limit"] = context_limit
    session_data["context_pct"] = context_pct
    session_data["cache_hit_pct"] = cache_hit_pct
    session_data["session_totals"] = session_totals
    session_data["transcript_offset"] = transcript_offset
    session_data["warned_level"] = warned_level

    return {
        "model_name": model_name,
        "context_tokens": context_tokens,
        "context_limit": context_limit,
        "context_pct": context_pct,
        "cache_hit_pct": cache_hit_pct,
        "session_totals": dict(session_totals),
        "transcript_offset": transcript_offset,
        "warned_level": warned_level,
        "crossed_threshold": crossed_threshold,
    }


def _load_all_records(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    if path.suffix.lower() == ".json":
        loaded = safe_json_load(path, default=[])
        if isinstance(loaded, list):
            return [item for item in loaded if isinstance(item, dict)]
        if isinstance(loaded, dict):
            return [loaded]
        return []

    records: list[dict[str, Any]] = []
    try:
        with open(path, "r", encoding="utf-8-sig", errors="replace") as fh:
            for line in fh:
                stripped = line.strip()
                if not stripped:
                    continue
                try:
                    parsed = json.loads(stripped)
                except Exception:
                    continue
                if isinstance(parsed, dict):
                    records.append(parsed)
    except OSError:
        return []
    return records


def _is_subagent_record(record: Mapping[str, Any]) -> bool:
    for key in ("tool", "tool_name", "name"):
        if str(record.get(key) or "").strip() == "invoke_subagent":
            return True
    for key in ("toolCall", "tool_call"):
        sub = record.get(key)
        if isinstance(sub, Mapping) and str(sub.get("name") or "").strip() == "invoke_subagent":
            return True
    rec_type = str(record.get("type") or "").strip().upper()
    if rec_type in ("SUBAGENT", "INVOKE_SUBAGENT"):
        return True
    return "invoke_subagent" in str(record.get("label") or "")


def _stringify_value(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    try:
        return json.dumps(value, ensure_ascii=False)
    except Exception:
        return str(value)


def _extract_user_text(record: Mapping[str, Any]) -> str:
    for key in ("text", "content", "userInput", "user_input", "message"):
        val = record.get(key)
        if isinstance(val, str) and val:
            return val
    payload = {k: v for k, v in record.items() if k not in _META_KEYS}
    return _stringify_value(payload) if payload else ""


def _extract_step_text(record: Mapping[str, Any], category: str) -> str:
    if category == "user_input":
        return _extract_user_text(record)
    if category == "planner_thinking":
        parts = [
            _stringify_value(record.get(k))
            for k in ("thinking", "thought", "text", "response", "content", "toolCalls")
            if record.get(k)
        ]
        if parts:
            return "\n".join(parts)
        payload = {k: v for k, v in record.items() if k not in _META_KEYS}
        return _stringify_value(payload) if payload else ""

    parts = [
        _stringify_value(record.get(k))
        for k in ("output", "result", "content", "text", "error", "command", "args", "toolCall")
        if record.get(k)
    ]
    if parts:
        return "\n".join(parts)
    payload = {k: v for k, v in record.items() if k not in _META_KEYS}
    return _stringify_value(payload) if payload else ""


def _build_step_label(record: Mapping[str, Any], category: str, text: str) -> str:
    explicit = str(record.get("label") or "").strip()
    if explicit:
        return explicit[:80]

    if category in ("tool_outputs", "subagents"):
        tool = str(
            record.get("tool")
            or record.get("tool_name")
            or record.get("name")
            or (
                record["toolCall"].get("name")
                if isinstance(record.get("toolCall"), Mapping)
                else ""
            )
            or ("invoke_subagent" if category == "subagents" else "tool")
        ).strip()
        detail = str(
            record.get("target")
            or record.get("command")
            or record.get("path")
            or ""
        ).strip()
        label = f"{tool}: {detail}" if detail else tool
        return label[:80]

    preview = " ".join(text.split())[:60]
    prefix = "user" if category == "user_input" else "planner"
    return f"{prefix}: {preview}" if preview else prefix


def _apportion_tokens(
    total_tokens: int,
    weights: dict[str, int],
) -> dict[str, int]:
    """Apportion `total_tokens` across categories via largest-remainder rounding."""
    allocated = {cat: 0 for cat in weights}
    total_weight = sum(weights.values())
    if total_tokens <= 0 or total_weight <= 0:
        return allocated

    remainders: list[tuple[float, str]] = []
    used = 0
    for cat, weight in weights.items():
        if weight <= 0:
            remainders.append((0.0, cat))
            continue
        exact = (total_tokens * weight) / total_weight
        whole = int(exact)
        allocated[cat] = whole
        used += whole
        remainders.append((exact - whole, cat))

    leftover = total_tokens - used
    if leftover > 0:
        remainders.sort(key=lambda item: item[0], reverse=True)
        for _, cat in remainders[:leftover]:
            allocated[cat] += 1
    return allocated


def read_context_breakdown(
    transcript_path: str | Path,
    overrides: dict[str, int] | None = None,
) -> dict[str, Any]:
    """Compute on-demand /context-style category breakdown and top 5 consumers.

    Prefers sibling `transcript_full.jsonl` in the same directory when present.
    """
    path = Path(transcript_path) if transcript_path else None
    records: list[dict[str, Any]] = []
    fallback_records: list[dict[str, Any]] = []

    if path is not None and (path.is_file() or path.name == "transcript.jsonl"):
        full_sibling = path.parent / "transcript_full.jsonl"
        if path.name != "transcript_full.jsonl" and full_sibling.is_file():
            records = _load_all_records(full_sibling)
            if path.is_file():
                fallback_records = _load_all_records(path)
        elif path.is_file():
            records = _load_all_records(path)

    model_name = ""
    first_planner_input: int | None = None
    last_planner: dict[str, Any] | None = None
    first_user_text = ""
    saw_user = False

    cat_bytes = {cat: 0 for cat in _DYNAMIC_CATEGORIES}
    cat_items = {cat: 0 for cat in _DYNAMIC_CATEGORIES}
    measured_steps: list[dict[str, Any]] = []

    for idx, rec in enumerate(records):
        rec_type = str(rec.get("type") or "").strip().upper()
        step_index = rec["step_index"] if isinstance(rec.get("step_index"), int) else idx

        if rec_type == "PLANNER_RESPONSE":
            rec_model = rec.get("model")
            if isinstance(rec_model, str) and rec_model.strip():
                model_name = rec_model.strip()
            if _has_token_fields(rec):
                if first_planner_input is None:
                    first_planner_input = max(0, _safe_int(rec.get("input_tokens")))
                last_planner = rec

        if rec_type == "USER_INPUT" and not saw_user:
            saw_user = True
            first_user_text = _extract_user_text(rec)

        if _is_subagent_record(rec):
            category: str | None = "subagents"
        elif rec_type == "USER_INPUT":
            category = "user_input"
        elif rec_type == "PLANNER_RESPONSE":
            category = "planner_thinking"
        elif rec_type in ("GENERIC", "TOOL_CALL", "TOOL_OUTPUT", "TOOL_RESULT"):
            category = "tool_outputs"
        else:
            category = None

        if category is None:
            continue

        step_text = _extract_step_text(rec, category)
        step_bytes = len(step_text.encode("utf-8"))
        if step_bytes <= 0:
            continue

        cat_bytes[category] += step_bytes
        cat_items[category] += 1
        measured_steps.append(
            {
                "step_index": step_index,
                "category": category,
                "label": _build_step_label(rec, category, step_text),
                "bytes": step_bytes,
            }
        )

    if last_planner is None and fallback_records:
        for rec in fallback_records:
            if str(rec.get("type") or "").strip().upper() == "PLANNER_RESPONSE":
                rec_model = rec.get("model")
                if isinstance(rec_model, str) and rec_model.strip():
                    model_name = rec_model.strip()
                if _has_token_fields(rec):
                    if first_planner_input is None:
                        first_planner_input = max(0, _safe_int(rec.get("input_tokens")))
                    last_planner = rec

    if last_planner is not None:
        inp = max(0, _safe_int(last_planner.get("input_tokens")))
        cache = max(0, _safe_int(last_planner.get("cache_read_tokens")))
        out = max(0, _safe_int(last_planner.get("output_tokens")))
        context_tokens = inp + cache + out
        denom = inp + cache
        cache_hit_pct = round((cache / denom) * 100.0, 2) if denom > 0 else 0.0
    else:
        context_tokens = 0
        cache_hit_pct = 0.0

    context_limit = resolve_model_limit(model_name, overrides)
    context_pct = (
        round((context_tokens / context_limit) * 100.0, 2)
        if context_limit > 0
        else 0.0
    )

    initial_user_tokens = (
        (len(first_user_text.encode("utf-8")) + 3) // 4 if first_user_text else 0
    )
    if first_planner_input is not None and context_tokens > 0:
        baseline_tokens = max(
            0,
            min(context_tokens, first_planner_input - initial_user_tokens),
        )
    else:
        baseline_tokens = 0

    remaining_tokens = max(0, context_tokens - baseline_tokens)
    total_cat_bytes = sum(cat_bytes.values())

    if total_cat_bytes > 0:
        dynamic_tokens = _apportion_tokens(remaining_tokens, cat_bytes)
    else:
        dynamic_tokens = {cat: 0 for cat in _DYNAMIC_CATEGORIES}
        if remaining_tokens > 0:
            dynamic_tokens["planner_thinking"] = remaining_tokens

    def _cat_entry(tokens: int, byte_count: int, items: int) -> dict[str, Any]:
        return {
            "tokens": tokens,
            "pct_of_context": round((tokens / context_tokens) * 100.0, 2)
            if context_tokens > 0
            else 0.0,
            "pct_of_limit": round((tokens / context_limit) * 100.0, 2)
            if context_limit > 0
            else 0.0,
            "bytes": byte_count,
            "items": items,
        }

    categories: dict[str, dict[str, Any]] = {
        "baseline_system": _cat_entry(
            baseline_tokens,
            baseline_tokens * 4,
            1 if baseline_tokens > 0 else 0,
        )
    }
    for cat in _DYNAMIC_CATEGORIES:
        categories[cat] = _cat_entry(
            dynamic_tokens[cat],
            cat_bytes[cat],
            cat_items[cat],
        )

    measured_steps.sort(key=lambda item: (-item["bytes"], item["step_index"]))
    top_consumers: list[dict[str, Any]] = []
    for item in measured_steps[:5]:
        if total_cat_bytes > 0 and remaining_tokens > 0:
            approx = max(1, round(remaining_tokens * (item["bytes"] / total_cat_bytes)))
        else:
            approx = max(1, (item["bytes"] + 3) // 4)
        top_consumers.append(
            {
                "step_index": item["step_index"],
                "category": item["category"],
                "label": item["label"],
                "approx_tokens": approx,
            }
        )

    return {
        "model_name": model_name,
        "context_tokens": context_tokens,
        "context_limit": context_limit,
        "context_pct": context_pct,
        "cache_hit_pct": cache_hit_pct,
        "categories": categories,
        "top_consumers": top_consumers,
        "note": _NOTE_LOCAL_QUOTA,
    }
