"""Core runtime modules for Brainiact (Windows-safe persistence and state machine)."""
from __future__ import annotations

from .platform_compat import (
    atomic_json_save,
    get_utf8_stdin,
    normalize_path,
    resolve_plugin_data_dir,
    safe_json_load,
    strip_bom_and_parse_config_path,
)
from .state import DEFAULT_PREFS, DEFAULT_SHORTCUTS, SYNAPTIC_STATES, StateStore

__all__ = [
    "DEFAULT_PREFS",
    "DEFAULT_SHORTCUTS",
    "SYNAPTIC_STATES",
    "StateStore",
    "atomic_json_save",
    "get_utf8_stdin",
    "normalize_path",
    "resolve_plugin_data_dir",
    "safe_json_load",
    "strip_bom_and_parse_config_path",
]
