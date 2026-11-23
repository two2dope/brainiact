"""Windows-safe OS and platform compatibility utilities for Brainiact.

Provides:
- UTF-8 stdin reading with graceful fallback.
- BOM-tolerant config path parsing supporting unescaped Windows backslashes and `~/`.
- Safe JSON loading (UTF-8 / BOM) returning a deep-copied default on error.
- Atomic JSON writes via tempfile + os.replace with short backoff on Windows locks.
- Path normalization and PLUGIN_DATA resolution.
"""
from __future__ import annotations

import copy
import json
import os
import re
import sys
import tempfile
import time
from collections.abc import Mapping
from pathlib import Path
from typing import Any

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x1f]")
_RAW_PATH_FIELD_RE = re.compile(r'^\s*\{.*"path"\s*:\s*"([^"\r\n]*)".*\}\s*$', re.DOTALL)
_WIN_ABS_RE = re.compile(r"^[A-Za-z]:/")
_WIN_DRIVE_ROOT_RE = re.compile(r"^[A-Za-z]:/$")


def get_utf8_stdin() -> str:
    """Read stdin ensuring UTF-8 decoding even in Windows CMD/PowerShell."""
    try:
        if sys.stdin is None or sys.stdin.isatty():
            return ""
        if hasattr(sys.stdin, "reconfigure"):
            try:
                sys.stdin.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass
        content = sys.stdin.read()
        return content if content is not None else ""
    except Exception:
        return ""


def _clean_slashes(path_text: str) -> str:
    normalized = path_text.replace("\\", "/")
    if len(normalized) > 1 and not _WIN_DRIVE_ROOT_RE.match(normalized):
        normalized = normalized.rstrip("/")
    return normalized


def strip_bom_and_parse_config_path(text: str, home: str | None = None) -> str | None:
    """Parse `{ "path": "..." }` tolerating UTF-8 BOM, `~/`, and unescaped Windows slashes.

    Returns a normalized forward-slash absolute path, or `None` if invalid or relative.
    """
    if not isinstance(text, str):
        return None
    clean = text.lstrip("\ufeff")
    raw: Any = None
    try:
        data = json.loads(clean)
        if isinstance(data, dict):
            raw = data.get("path")
    except Exception:
        raw = None

    # Fallback when Windows paths like "C:\Users\..." or "C:\novo" were pasted without escaping.
    if raw is None or (isinstance(raw, str) and _CONTROL_CHAR_RE.search(raw)):
        match = _RAW_PATH_FIELD_RE.match(clean)
        if match:
            raw = match.group(1)

    if not isinstance(raw, str):
        return None
    trimmed = raw.strip()
    if not trimmed:
        return None

    normalized = _clean_slashes(trimmed)
    if normalized == "~" or normalized.startswith("~/"):
        base = home if home is not None else str(Path.home())
        base_clean = _clean_slashes(base.strip())
        if not base_clean:
            return None
        normalized = f"{base_clean}{normalized[1:]}"

    if _WIN_ABS_RE.match(normalized) or normalized.startswith("/"):
        return normalized
    return None


def safe_json_load(path: Path | str, default: Any = None) -> Any:
    """Load a JSON file with explicit UTF-8 (BOM-tolerant) encoding.

    Returns a deep copy of `default` (or `{}` when `default is None`) if the file
    is missing, unreadable, or contains invalid JSON.
    """
    fallback = {} if default is None else default
    p = Path(path)
    if not p.is_file():
        return copy.deepcopy(fallback)
    try:
        with open(p, "r", encoding="utf-8-sig", errors="replace") as f:
            return json.load(f)
    except Exception:
        return copy.deepcopy(fallback)


def atomic_json_save(path: Path | str, data: Any, indent: int = 2) -> bool:
    """Atomically write JSON data using a same-directory temp file and os.replace.

    Retries up to 5 times with short exponential backoff on Windows `PermissionError`
    (`WinError 5` / `WinError 32`), cleaning up the temporary file on any failure.
    """
    p = Path(path)
    temp_name: str | None = None
    max_attempts = 5
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(
            mode="w",
            dir=str(p.parent),
            prefix=f".{p.name}.",
            suffix=".tmp",
            delete=False,
            encoding="utf-8",
        ) as tf:
            temp_name = tf.name
            json.dump(data, tf, indent=indent, ensure_ascii=False)
            tf.flush()

        for attempt in range(max_attempts):
            try:
                os.replace(temp_name, str(p))
                temp_name = None
                return True
            except PermissionError:
                if attempt == max_attempts - 1:
                    raise
                time.sleep(0.01 * (2 ** attempt))
        return False
    except Exception:
        return False
    finally:
        if temp_name and os.path.exists(temp_name):
            try:
                os.remove(temp_name)
            except Exception:
                pass


def normalize_path(path: Path | str) -> str:
    """Normalize a filesystem path to forward slashes for consistent JSON keys."""
    return str(Path(path).resolve()).replace("\\", "/")


def resolve_plugin_data_dir(env: Mapping[str, str] | None = None) -> Path:
    """Resolve `${PLUGIN_DATA}` or fallback to `~/.gemini/config/plugin-data/brainiact`."""
    source = os.environ if env is None else env
    raw = str(source.get("PLUGIN_DATA", "") or "").strip()
    if raw:
        return Path(raw).expanduser()
    return Path.home() / ".gemini" / "config" / "plugin-data" / "brainiact"
