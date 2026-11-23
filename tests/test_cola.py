"""Tests for core.cola (Decision 1A: antigravity filter, cache, search, brainiact group)."""
from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core.cola import read_cola, resolve_cola_path


SAMPLE_CATALOGO = {
    "scripts": [
        {
            "nome": "python scripts/oficina.py status",
            "descricao": "Compara o repo com cada copia instalada.",
        },
        {
            "nome": "python scripts/oficina.py lint",
            "descricao": "Roda verificacoes no CI.",
        },
    ],
    "plugins": {
        "produtividade": {
            "titulo": "Produtividade",
            "versao": "1.1.0",
            "lead": "Metodo e qualidade.",
            "descricao": "Curadoria e governanca.",
            "comandos": [
                {
                    "nome": "/achado",
                    "descricao": "Anota um defeito no achados.md.",
                    "exemplo": "/achado lesson-plan",
                }
            ],
        },
        "estudo": {
            "titulo": "Estudo",
            "versao": "2.0.1",
            "lead": "Rotina e caderno.",
            "descricao": "Skills de estudo.",
        },
        "acervo": {
            "titulo": "Acervo",
            "versao": "1.0.0",
            "lead": "Uso pessoal.",
            "descricao": "Livros de marcenaria.",
        },
    },
    "skills": {
        "ar-board": {
            "plugin": "produtividade",
            "plataformas": ["claude-code", "claude-ai", "antigravity"],
            "status": "estavel",
            "descricao": "Aprovar, Rejeitar, Standby.",
            "exemplo": "monta um AR board com 12 logos",
        },
        "gemini-notebook": {
            "plugin": "estudo",
            "plataformas": ["claude-code", "claude-ai"],
            "status": "estavel",
            "descricao": "Conectar o MCP gemini-notebook-mcp.",
            "exemplo": "monta um caderno",
        },
        "anarchist-woodworking": {
            "plugin": "acervo",
            "plataformas": ["claude-code"],
            "status": "estavel",
            "descricao": "Marcenaria tradicional.",
            "exemplo": "que bancada faco?",
        },
    },
}


class ColaTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp_ctx.name)
        self.catalogo = self.tmp / "catalogo.json"
        self.catalogo.write_text(json.dumps(SAMPLE_CATALOGO, ensure_ascii=False), encoding="utf-8")

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_cola_filters_only_antigravity_skills_and_appends_brainiact_group(self) -> None:
        data = read_cola(self.catalogo, platform="antigravity")
        self.assertTrue(data["available"])
        names = [s["name"] for g in data["groups"] for s in g["skills"]]
        self.assertIn("ar-board", names)
        self.assertNotIn("gemini-notebook", names)
        self.assertNotIn("anarchist-woodworking", names)

        # Empty plugin groups (estudo, acervo) are omitted
        group_plugins = [g["plugin"] for g in data["groups"]]
        self.assertNotIn("estudo", group_plugins)
        self.assertNotIn("acervo", group_plugins)
        self.assertEqual(group_plugins[-1], "brainiact")
        self.assertEqual(len(data["scripts"]), 2)

    def test_cola_search_matches_name_description_and_scripts(self) -> None:
        # Match by skill example (case-insensitive)
        by_example = read_cola(self.catalogo, query="12 LOGOS", platform="antigravity")
        self.assertEqual(
            [s["name"] for g in by_example["groups"] for s in g["skills"]],
            ["ar-board"],
        )

        # Match by script description
        by_script = read_cola(self.catalogo, query="copia instalada", platform="antigravity")
        self.assertEqual(len(by_script["scripts"]), 1)
        self.assertIn("status", by_script["scripts"][0]["nome"])

        # Match by brainiact skill/command
        by_triz = read_cola(self.catalogo, query="TRIZ", platform="antigravity")
        self.assertEqual([g["plugin"] for g in by_triz["groups"]], ["brainiact"])

    def test_cola_cache_invalidates_on_mtime_change_and_fallback_path(self) -> None:
        # Warm cache
        first = read_cola(self.catalogo, platform="antigravity")
        self.assertEqual(first["total_skills"], 2)  # ar-board + triz

        # Second read without mtime change hits cache (json.loads not called again)
        with mock.patch("core.cola.json.loads", side_effect=AssertionError("should use cache")):
            second = read_cola(self.catalogo, platform="antigravity")
        self.assertEqual(second["total_skills"], 2)

        # Update file and bump mtime_ns -> cache refreshes
        updated = json.loads(json.dumps(SAMPLE_CATALOGO))
        updated["skills"]["mentor"] = {
            "plugin": "estudo",
            "plataformas": ["antigravity"],
            "status": "estavel",
            "descricao": "Rotina de estudo.",
            "exemplo": "organiza minha semana",
        }
        self.catalogo.write_text(json.dumps(updated, ensure_ascii=False), encoding="utf-8")
        stat = self.catalogo.stat()
        os.utime(self.catalogo, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000))

        third = read_cola(self.catalogo, platform="antigravity")
        names = [s["name"] for g in third["groups"] for s in g["skills"]]
        self.assertIn("mentor", names)

        # Fallback resolution when cola.json absent
        data_dir = self.tmp / "data"
        data_dir.mkdir()
        fake_home = self.tmp / "home"
        default_cat = fake_home / "Projetos" / "01_dev-systems" / "oficina-skills" / "catalogo.json"
        default_cat.parent.mkdir(parents=True)
        default_cat.write_text("{}", encoding="utf-8")
        self.assertEqual(resolve_cola_path(data_dir, home=str(fake_home)).resolve(), default_cat.resolve())


if __name__ == "__main__":
    unittest.main()
