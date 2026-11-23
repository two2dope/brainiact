"""Tests for core.platform_compat (Windows-safe UTF-8 I/O, BOM parsing, atomic saves)."""
from __future__ import annotations

import io
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core.platform_compat import (
    atomic_json_save,
    get_utf8_stdin,
    normalize_path,
    resolve_plugin_data_dir,
    safe_json_load,
    strip_bom_and_parse_config_path,
)


class PlatformCompatTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp_ctx.name)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_bom_and_unescaped_windows_path(self) -> None:
        raw_bom_unescaped = '\ufeff{ "path": "C:\\Users\\Thomáz\\00_cofre" }'
        self.assertEqual(
            strip_bom_and_parse_config_path(raw_bom_unescaped),
            "C:/Users/Thomáz/00_cofre",
        )

        # Control-char escapes (\n, \t) inside pasted Windows path
        raw_control_escapes = '\ufeff{ "path": "C:\\thomaz\\novo\\teste" }'
        self.assertEqual(
            strip_bom_and_parse_config_path(raw_control_escapes),
            "C:/thomaz/novo/teste",
        )

        # Standard escaped JSON with trailing slash
        raw_valid_json = '{"path": "C:\\\\Users\\\\Thomáz\\\\00_cofre\\\\"}'
        self.assertEqual(
            strip_bom_and_parse_config_path(raw_valid_json),
            "C:/Users/Thomáz/00_cofre",
        )

        # Tilde expansion with explicit home
        self.assertEqual(
            strip_bom_and_parse_config_path('{"path": "~/Projetos/00_cofre"}', home="C:\\Users\\Thomáz"),
            "C:/Users/Thomáz/Projetos/00_cofre",
        )

        # POSIX absolute path
        self.assertEqual(
            strip_bom_and_parse_config_path('{"path": "/home/user/00_cofre/"}'),
            "/home/user/00_cofre",
        )

        # Relative paths and invalid inputs are rejected
        self.assertIsNone(strip_bom_and_parse_config_path('{"path": "relative/path"}'))
        self.assertIsNone(strip_bom_and_parse_config_path('{"path": ""}'))
        self.assertIsNone(strip_bom_and_parse_config_path("not json at all"))

    def test_atomic_save_retries_on_winerror_32_and_preserves_utf8(self) -> None:
        target = self.tmp / "nested" / "state.json"
        real_replace = os.replace
        attempts = {"count": 0}

        def flaky_replace(src: str | os.PathLike[str], dst: str | os.PathLike[str]) -> None:
            attempts["count"] += 1
            if attempts["count"] <= 2:
                raise PermissionError(13, "Sharing violation", None, 32)
            real_replace(src, dst)

        with mock.patch("core.platform_compat.os.replace", side_effect=flaky_replace), \
             mock.patch("core.platform_compat.time.sleep") as mock_sleep:
            ok = atomic_json_save(target, {"texto": "ação — diagnóstico"})

        self.assertTrue(ok)
        self.assertEqual(attempts["count"], 3)
        self.assertEqual(mock_sleep.call_count, 2)
        loaded = safe_json_load(target)
        self.assertEqual(loaded["texto"], "ação — diagnóstico")
        # No leftover temporary files in target directory
        self.assertEqual([p.name for p in target.parent.iterdir()], ["state.json"])

    def test_atomic_save_cleans_temp_file_when_retries_exhausted(self) -> None:
        target = self.tmp / "locked.json"

        def always_locked(src: str | os.PathLike[str], dst: str | os.PathLike[str]) -> None:
            raise PermissionError(13, "Access denied", None, 5)

        with mock.patch("core.platform_compat.os.replace", side_effect=always_locked), \
             mock.patch("core.platform_compat.time.sleep"):
            ok = atomic_json_save(target, {"a": 1})

        self.assertFalse(ok)
        self.assertFalse(target.exists())
        self.assertEqual(list(self.tmp.iterdir()), [])

    def test_safe_json_load_corrupt_returns_default(self) -> None:
        corrupt = self.tmp / "corrupt.json"
        corrupt.write_text("{broken json", encoding="utf-8")

        self.assertEqual(safe_json_load(corrupt, default={"fallback": True}), {"fallback": True})
        self.assertEqual(safe_json_load(corrupt), {})
        self.assertEqual(safe_json_load(self.tmp / "missing.json", default=["x"]), ["x"])

        # UTF-8 BOM file loads cleanly
        bom_file = self.tmp / "bom.json"
        bom_file.write_text("\ufeff{\"ok\": true, \"msg\": \"olá\"}", encoding="utf-8")
        self.assertEqual(safe_json_load(bom_file), {"ok": True, "msg": "olá"})

    def test_resolve_plugin_data_dir_and_normalize_path_and_stdin(self) -> None:
        custom = resolve_plugin_data_dir({"PLUGIN_DATA": str(self.tmp / "custom_data")})
        self.assertEqual(custom, self.tmp / "custom_data")

        fallback = resolve_plugin_data_dir({})
        self.assertEqual(fallback, Path.home() / ".gemini" / "config" / "plugin-data" / "brainiact")

        norm = normalize_path(self.tmp / "sub" / "file.txt")
        self.assertNotIn("\\", norm)
        self.assertTrue(norm.endswith("/sub/file.txt"))

        fake_stdin = io.StringIO("{\"hello\": \"ação\"}")
        fake_stdin.isatty = lambda: False  # type: ignore[method-assign]
        with mock.patch("sys.stdin", fake_stdin):
            self.assertEqual(get_utf8_stdin(), '{"hello": "ação"}')


if __name__ == "__main__":
    unittest.main()
