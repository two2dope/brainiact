"""Tests for core.memory (Cofre read-only, capture note, Dream MEMORY.md, BOM configs)."""
from __future__ import annotations

import datetime as dt
import tempfile
import unittest
from pathlib import Path

from core.cola import resolve_cola_path
from core.memory import (
    capture_cofre_note,
    read_cofre,
    read_dream_memory,
    read_memory_bundle,
    resolve_cofre_root,
    workspace_to_claude_slug,
)


class MemoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp_ctx.name)
        self.data_dir = self.tmp / "plugin_data"
        self.data_dir.mkdir(parents=True, exist_ok=True)

        self.cofre_root = self.tmp / "fake_cofre"
        (self.cofre_root / "Wiki").mkdir(parents=True, exist_ok=True)
        (self.cofre_root / "Raw" / "Notas").mkdir(parents=True, exist_ok=True)

        self.hot_content = (
            "\ufeff# Hoje — 2026-11-20\n\n"
            "**Próximo passo:** Fechar Task 3 do Brainiact.\n\n"
            "## Prazos\n"
            "- 25/11 · Entrega Brainiact · Oka\n"
            "- 2026-12-01 · Revisão geral\n\n"
            "## Urgente\n"
            "- Validar hook PreToolUse\n"
            "- Conferir tolerância de fim de semana\n\n"
            "## Fios ativos\n"
            "- Arquitetura Brainiact V1\n"
            "- Pipeline de áudio\n"
        )
        (self.cofre_root / "Wiki" / "_hot.md").write_text(self.hot_content, encoding="utf-8")

        self.pending_content = "\ufeff# Pendentes\n- [ ] Item 1\n- [x] Feito\n- [ ] Item 2\n"
        (self.cofre_root / "Raw" / "_pending.md").write_text(self.pending_content, encoding="utf-8")

        self.claude_projects = self.tmp / "claude_projects"
        self.claude_projects.mkdir(parents=True, exist_ok=True)
        general_mem = self.claude_projects / "C--Users-thomaz-Projetos" / "memory"
        general_mem.mkdir(parents=True, exist_ok=True)
        (general_mem / "MEMORY.md").write_text("# Memória Geral\n- Decisão global\n", encoding="utf-8")

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_hot_weekend_tolerance_does_not_flag_friday_hot_on_monday(self) -> None:
        # _hot.md dated Friday 2026-11-20 evaluated on Saturday, Sunday, and Monday 2026-11-23
        for day in (dt.date(2026, 11, 21), dt.date(2026, 11, 22), dt.date(2026, 11, 23)):
            res = read_cofre(self.cofre_root, today=day)
            self.assertFalse(
                any("atrasado" in w.lower() for w in res["warnings"]),
                f"Unexpected stale warning on {day}: {res['warnings']}",
            )

        res_mon = read_cofre(self.cofre_root, today=dt.date(2026, 11, 23))
        self.assertEqual(res_mon["date"], "2026-11-20")
        self.assertEqual(res_mon["next_step"], "Fechar Task 3 do Brainiact")
        self.assertEqual(len(res_mon["deadlines"]), 2)
        self.assertEqual(res_mon["deadlines"][0]["date"], "2026-11-25")
        self.assertEqual(res_mon["deadlines"][0]["title"], "Entrega Brainiact")
        self.assertEqual(res_mon["deadlines"][0]["source"], "cofre")
        self.assertEqual(len(res_mon["urgent"]), 2)
        self.assertEqual(len(res_mon["fios"]), 2)
        self.assertEqual(res_mon["pending_count"], 2)

        # Evaluated on Tuesday 2026-11-24: Friday _hot.md IS stale
        res_tue = read_cofre(self.cofre_root, today=dt.date(2026, 11, 24))
        self.assertTrue(any("atrasado" in w.lower() for w in res_tue["warnings"]))

        # Over 40 pending items triggers queue warning
        many_pending = "\n".join(f"- [ ] Pendência {i}" for i in range(41))
        (self.cofre_root / "Raw" / "_pending.md").write_text(many_pending, encoding="utf-8")
        res_pending = read_cofre(self.cofre_root, today=dt.date(2026, 11, 20))
        self.assertEqual(res_pending["pending_count"], 41)
        self.assertTrue(any("41" in w for w in res_pending["warnings"]))

    def test_capture_note_writes_only_new_file_in_raw_notas(self) -> None:
        hot_before = (self.cofre_root / "Wiki" / "_hot.md").read_bytes()
        pending_before = (self.cofre_root / "Raw" / "_pending.md").read_bytes()

        ts = dt.datetime(2026, 11, 22, 19, 0)
        p1 = capture_cofre_note(self.cofre_root, "Ideia de Áudio", "Usar 880Hz", now=ts)
        self.assertEqual(p1.name, "2026-11-22 - ideia-de-audio (brainiact).md")
        self.assertEqual(p1.parent.name, "Notas")
        self.assertIn("Usar 880Hz", p1.read_text(encoding="utf-8"))

        # Same title on same day creates non-overwriting -2, -3 suffix
        p2 = capture_cofre_note(self.cofre_root, "Ideia de Áudio", "Usar 440Hz", now=ts)
        p3 = capture_cofre_note(self.cofre_root, "Ideia de Áudio", "Usar 220Hz", now=ts)
        self.assertNotEqual(p2, p1)
        self.assertNotEqual(p3, p2)
        self.assertIn("-2", p2.name)
        self.assertIn("-3", p3.name)
        self.assertIn("Usar 880Hz", p1.read_text(encoding="utf-8"))
        self.assertIn("Usar 440Hz", p2.read_text(encoding="utf-8"))

        # Strictly read-only elsewhere
        self.assertEqual((self.cofre_root / "Wiki" / "_hot.md").read_bytes(), hot_before)
        self.assertEqual((self.cofre_root / "Raw" / "_pending.md").read_bytes(), pending_before)

    def test_read_dream_memory_falls_back_to_general_projetos(self) -> None:
        self.assertEqual(
            workspace_to_claude_slug(r"C:\Users\thomaz\Projetos"),
            "C--Users-thomaz-Projetos",
        )

        # Missing workspace falls back to general MEMORY.md
        res_fallback = read_dream_memory(
            workspace_path=r"C:\Users\thomaz\Projetos\inexistente",
            projects_root=self.claude_projects,
        )
        self.assertTrue(res_fallback["available"])
        self.assertEqual(res_fallback["source"], "geral")
        self.assertIn("Decisão global", res_fallback["content"])

        # Existing project directory (even with normalized punctuation variance) resolves to projeto
        proj_slug = workspace_to_claude_slug(r"C:\Users\thomaz\Projetos\01_dev-systems\brainiact")
        proj_mem = self.claude_projects / proj_slug / "memory"
        proj_mem.mkdir(parents=True, exist_ok=True)
        (proj_mem / "MEMORY.md").write_text("# Brainiact\n- Usar stdlib puro\n", encoding="utf-8")

        res_proj = read_dream_memory(
            workspace_path=r"C:\Users\thomaz\Projetos\01_dev-systems\brainiact",
            projects_root=self.claude_projects,
        )
        self.assertTrue(res_proj["available"])
        self.assertEqual(res_proj["source"], "projeto")
        self.assertIn("Usar stdlib puro", res_proj["content"])

    def test_bom_and_unescaped_paths_in_cofre_and_cola_configs(self) -> None:
        # Unescaped Windows slashes + UTF-8 BOM in cofre.json
        cofre_cfg = self.data_dir / "cofre.json"
        cofre_raw_path = str(self.cofre_root).replace("/", "\\")
        cofre_cfg.write_text(f'\ufeff{{ "path": "{cofre_raw_path}" }}', encoding="utf-8")

        resolved_cofre = resolve_cofre_root(self.data_dir)
        self.assertIsNotNone(resolved_cofre)
        self.assertEqual(resolved_cofre.resolve(), self.cofre_root.resolve())

        # Unescaped Windows slashes + UTF-8 BOM in cola.json
        catalogo_file = self.tmp / "oficina" / "catalogo.json"
        catalogo_file.parent.mkdir(parents=True, exist_ok=True)
        catalogo_file.write_text('{"plugins": {}, "skills": {}, "scripts": []}', encoding="utf-8")

        cola_cfg = self.data_dir / "cola.json"
        cola_raw_path = str(catalogo_file).replace("/", "\\")
        cola_cfg.write_text(f'\ufeff{{ "path": "{cola_raw_path}" }}', encoding="utf-8")

        resolved_cola = resolve_cola_path(self.data_dir)
        self.assertIsNotNone(resolved_cola)
        self.assertEqual(resolved_cola.resolve(), catalogo_file.resolve())

        # Fallback resolution with custom fake home when configs do not exist
        empty_data = self.tmp / "empty_data"
        empty_data.mkdir()
        fake_home = self.tmp / "fake_home"
        default_cofre = fake_home / "Projetos" / "00_cofre"
        default_cofre.mkdir(parents=True)
        self.assertEqual(
            resolve_cofre_root(empty_data, home=str(fake_home)).resolve(),
            default_cofre.resolve(),
        )

        # read_memory_bundle combines cofre + dream using isolated temp paths
        isolated_projects = self.tmp / "isolated_projects"
        isolated_projects.mkdir()
        bundle = read_memory_bundle(
            self.data_dir,
            today=dt.date(2026, 11, 23),
            projects_root=isolated_projects,
            home=str(fake_home),
        )
        self.assertIn("cofre", bundle)
        self.assertIn("dream", bundle)
        self.assertEqual(bundle["cofre"]["next_step"], "Fechar Task 3 do Brainiact")
        self.assertFalse(bundle["dream"]["available"])


if __name__ == "__main__":
    unittest.main()
