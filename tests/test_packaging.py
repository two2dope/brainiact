"""Packaging, manifest, TRIZ skill, logo, and sync script tests for Brainiact (M4)."""
from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent

SUPPORTED_PLUGIN_KEYS = {
    "name",
    "displayName",
    "version",
    "description",
    "logo",
    "suggestedPrompts",
    "author",
    "homepage",
    "repository",
    "disabled",
}

EXPECTED_PROMPTS = [
    "Abra o painel do Brainiact",
    "Resuma o estado da memória do Cofre e do Dream",
    "Analise a arquitetura atual usando a skill triz",
]


class PackagingTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.tmp = Path(self._tmp_ctx.name)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_plugin_manifest_has_only_supported_keys_and_root_configs_exist(self) -> None:
        manifest_path = REPO_ROOT / "plugin.json"
        self.assertTrue(manifest_path.is_file(), "plugin.json must exist at repository root")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.assertIsInstance(manifest, dict)

        unknown_keys = set(manifest.keys()) - SUPPORTED_PLUGIN_KEYS
        self.assertEqual(unknown_keys, set(), f"Unsupported plugin.json keys: {unknown_keys}")

        self.assertEqual(manifest.get("name"), "brainiact")
        self.assertEqual(manifest.get("displayName"), "Brainiact")
        self.assertEqual(manifest.get("version"), "1.0.0")
        self.assertIsInstance(manifest.get("description"), str)
        self.assertTrue(manifest["description"].strip())
        self.assertEqual(manifest.get("logo"), "assets/logo.svg")
        self.assertEqual(manifest.get("suggestedPrompts"), EXPECTED_PROMPTS)

        self.assertTrue((REPO_ROOT / "hooks.json").is_file())
        self.assertTrue((REPO_ROOT / "mcp_config.json").is_file())
        self.assertFalse((REPO_ROOT / "rules" / "AGENTS.md").exists(), "Plugin must NOT ship rules/AGENTS.md")

        # Validate TRIZ skill
        triz_path = REPO_ROOT / "skills" / "triz" / "SKILL.md"
        self.assertTrue(triz_path.is_file(), "skills/triz/SKILL.md must exist")
        triz_text = triz_path.read_text(encoding="utf-8")
        self.assertRegex(triz_text, r"(?m)^name:\s*triz\s*$")
        self.assertIn("IFR", triz_text)
        self.assertIn("Separação no Tempo", triz_text)
        self.assertIn("Separação no Espaço", triz_text)
        self.assertIn("Partes e o Todo", triz_text)
        self.assertIn("Separação sob Condição", triz_text)

        # Validate square transparent SVG logo
        logo_path = REPO_ROOT / "assets" / "logo.svg"
        self.assertTrue(logo_path.is_file(), "assets/logo.svg must exist")
        logo_text = logo_path.read_text(encoding="utf-8")
        root = ET.fromstring(logo_text)
        self.assertTrue(root.tag.endswith("svg"))
        self.assertEqual(root.attrib.get("viewBox"), "0 0 128 128")
        self.assertEqual(root.attrib.get("width"), "128")
        self.assertEqual(root.attrib.get("height"), "128")
        # Ensure no opaque full-canvas background rect
        for elem in root.iter():
            if elem.tag.endswith("rect"):
                w = elem.attrib.get("width", "")
                h = elem.attrib.get("height", "")
                fill = elem.attrib.get("fill", "").lower()
                if w in {"128", "100%"} and h in {"128", "100%"}:
                    self.assertIn(fill, {"none", "transparent", ""})

        # Validate README.md
        readme_path = REPO_ROOT / "README.md"
        self.assertTrue(readme_path.is_file(), "README.md must exist")
        readme_text = readme_path.read_text(encoding="utf-8")
        self.assertIn("open_brainiact", readme_text)
        self.assertIn("sync_plugin.py", readme_text)

    def test_sync_plugin_copies_runtime_bundle_only_and_excludes_dev_artifacts(self) -> None:
        from scripts.sync_plugin import sync_plugin

        target_dir = self.tmp / "plugins" / "brainiact"
        plugin_data_dir = self.tmp / "plugin_data" / "brainiact"
        plugin_data_dir.mkdir(parents=True, exist_ok=True)
        sentinel = plugin_data_dir / "state.json"
        sentinel.write_text('{"keep": true}', encoding="utf-8")

        # 1. Dry-run must not write anything
        dry_report = sync_plugin(REPO_ROOT, target_dir=target_dir, dry_run=True)
        self.assertTrue(dry_report["dry_run"])
        self.assertFalse(target_dir.exists(), "dry_run=True must not create target_dir")
        self.assertLess(dry_report["ui_dist_bytes"], 1_048_576)
        self.assertIn("plugin.json", dry_report["copied"])
        self.assertIn("ui/dist/index.html", dry_report["copied"])

        # 2. Seed orphan files in target_dir before real sync
        target_dir.mkdir(parents=True, exist_ok=True)
        (target_dir / "stale_old.txt").write_text("orphan", encoding="utf-8")
        (target_dir / "old_dir").mkdir()
        (target_dir / "old_dir" / "obsolete.py").write_text("x = 1", encoding="utf-8")

        with mock.patch.dict(os.environ, {"PLUGIN_DATA": str(plugin_data_dir)}):
            report = sync_plugin(REPO_ROOT, target_dir=target_dir, dry_run=False)

        self.assertFalse(report["dry_run"])
        self.assertIn("stale_old.txt", report["removed"])
        self.assertIn("old_dir/obsolete.py", report["removed"])
        self.assertFalse((target_dir / "stale_old.txt").exists())
        self.assertFalse((target_dir / "old_dir").exists())

        # Expected runtime files
        for rel in (
            "plugin.json",
            "hooks.json",
            "mcp_config.json",
            "assets/logo.svg",
            "core/state.py",
            "hooks/dispatch.py",
            "server/mcp_server.py",
            "skills/triz/SKILL.md",
            "ui/dist/index.html",
        ):
            self.assertTrue((target_dir / rel).is_file(), f"Missing runtime file: {rel}")

        # Verify built HTML constraints
        html_path = target_dir / "ui" / "dist" / "index.html"
        html_bytes = html_path.read_bytes()
        self.assertLess(len(html_bytes), 1_048_576)
        html_text = html_bytes.decode("utf-8", errors="replace")
        self.assertIsNone(re.search(r"<script\b[^>]*\bsrc\s*=", html_text, re.IGNORECASE))

        # Excluded dev artifacts and caches
        for excluded in (
            "tests",
            "ar-board",
            "00_geral",
            "docs",
            ".superpowers",
            "scripts",
            "README.md",
            "ui/node_modules",
            "ui/src",
            "assets/ref-01.jpg",
            "rules",
        ):
            self.assertFalse((target_dir / excluded).exists(), f"Dev artifact leaked: {excluded}")

        pycache_hits = [p for p in target_dir.rglob("__pycache__")]
        self.assertEqual(pycache_hits, [], f"__pycache__ leaked: {pycache_hits}")
        pyc_hits = [p for p in target_dir.rglob("*.pyc")]
        self.assertEqual(pyc_hits, [], f".pyc leaked: {pyc_hits}")

        # PLUGIN_DATA remains intact
        self.assertEqual(sentinel.read_text(encoding="utf-8"), '{"keep": true}')

    def test_sync_plugin_rejects_missing_oversized_or_external_script_html(self) -> None:
        from scripts.sync_plugin import sync_plugin

        fake_src = self.tmp / "fake_src"
        for d in ("core", "hooks", "server", "skills/triz", "assets", "ui/dist"):
            (fake_src / d).mkdir(parents=True, exist_ok=True)
        for f in ("plugin.json", "hooks.json", "mcp_config.json", "assets/logo.svg", "skills/triz/SKILL.md"):
            (fake_src / f).write_text("{}", encoding="utf-8")

        target_dir = self.tmp / "out"

        # Missing ui/dist/index.html
        with self.assertRaises(FileNotFoundError):
            sync_plugin(fake_src, target_dir=target_dir, dry_run=True)

        # External script src
        html_file = fake_src / "ui" / "dist" / "index.html"
        html_file.write_text('<html><script src="https://evil.example/a.js"></script></html>', encoding="utf-8")
        with self.assertRaises(ValueError):
            sync_plugin(fake_src, target_dir=target_dir, dry_run=True)

        # Oversized >= 1 MiB
        html_file.write_bytes(b"a" * 1_048_576)
        with self.assertRaises(ValueError):
            sync_plugin(fake_src, target_dir=target_dir, dry_run=True)

        # Valid small self-contained HTML succeeds
        shutil.rmtree(target_dir, ignore_errors=True)
        html_file.write_text("<html><script>console.log(1)</script></html>", encoding="utf-8")
        res = sync_plugin(fake_src, target_dir=target_dir, dry_run=False)
        self.assertTrue((target_dir / "ui" / "dist" / "index.html").is_file())
        self.assertLess(res["ui_dist_bytes"], 1_048_576)


if __name__ == "__main__":
    unittest.main()
