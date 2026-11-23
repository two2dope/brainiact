"""Oficina de Skills catalog reader (Decision 1A: platform filter, mtime cache, search, brainiact group)."""
from __future__ import annotations

import copy
import json
import re
import threading
from pathlib import Path
from typing import Any

from .platform_compat import normalize_path, strip_bom_and_parse_config_path

_SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
_CONTROL_RE = re.compile(r"[\x00-\x1f]")

_CATALOGO_CACHE_LOCK = threading.Lock()
_CATALOGO_CACHE: dict[tuple[str, int], dict[str, Any]] = {}

BRAINIACT_GROUP: dict[str, Any] = {
    "plugin": "brainiact",
    "titulo": "Brainiact",
    "versao": "1.0.0",
    "lead": "Comandos locais e skill TRIZ sob demanda.",
    "descricao": "Comandos internos do Brainiact e análise TRIZ sob demanda.",
    "comandos": [
        {
            "nome": "Abrir painel Brainiact",
            "descricao": "Abre o painel tático Brainiact no aux_pane ou global.",
            "exemplo": "open_brainiact",
        },
    ],
    "skills": [
        {
            "name": "triz",
            "plugin": "brainiact",
            "status": "estavel",
            "descricao": "Análise TRIZ / IFR para resolver contradições de arquitetura e produto.",
            "exemplo": "/triz resolver conflito entre latência e profundidade",
        },
    ],
}


def resolve_cola_path(data_dir: Path, home: str | None = None) -> Path | None:
    """Resolve `catalogo.json` from `<data_dir>/cola.json` or default Oficina path."""
    cfg_path = Path(data_dir) / "cola.json"
    if cfg_path.is_file():
        try:
            text = cfg_path.read_text(encoding="utf-8", errors="replace")
        except Exception:
            return None
        parsed = strip_bom_and_parse_config_path(text, home=home)
        if not parsed:
            return None
        candidate = Path(parsed)
        return candidate if candidate.is_file() else None

    base_home = Path(home) if home is not None else Path.home()
    fallback = base_home / "Projetos" / "01_dev-systems" / "oficina-skills" / "catalogo.json"
    return fallback if fallback.is_file() else None


def _parse_cmds(raw_cmds: Any) -> list[dict[str, str]]:
    if not isinstance(raw_cmds, list):
        return []
    out: list[dict[str, str]] = []
    for item in raw_cmds:
        if not isinstance(item, dict):
            continue
        nome = str(item.get("nome", "") or "").strip()[:100]
        if not nome or _CONTROL_RE.search(nome):
            continue
        out.append(
            {
                "nome": nome,
                "descricao": str(item.get("descricao", "") or "")[:300],
                "exemplo": str(item.get("exemplo", "") or "")[:160],
            }
        )
    return out


def _load_catalogo_cached(catalogo_path: Path) -> dict[str, Any] | None:
    p = Path(catalogo_path)
    if not p.is_file():
        return None
    try:
        stat = p.stat()
        cache_key = (str(p.resolve()), stat.st_mtime_ns)
    except OSError:
        return None

    with _CATALOGO_CACHE_LOCK:
        cached = _CATALOGO_CACHE.get(cache_key)
        if cached is not None:
            return cached

    try:
        text = p.read_text(encoding="utf-8-sig", errors="replace")
        data = json.loads(text)
    except Exception:
        return None

    if not isinstance(data, dict):
        return None

    with _CATALOGO_CACHE_LOCK:
        # Keep cache bounded to recent entries for this path
        stale_keys = [k for k in _CATALOGO_CACHE if k[0] == cache_key[0] and k != cache_key]
        for k in stale_keys:
            _CATALOGO_CACHE.pop(k, None)
        _CATALOGO_CACHE[cache_key] = data
    return data


def _build_groups(data: dict[str, Any], platform: str) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    raw_plugins = data.get("plugins") if isinstance(data.get("plugins"), dict) else {}
    raw_skills = data.get("skills") if isinstance(data.get("skills"), dict) else {}

    groups_map: dict[str, dict[str, Any]] = {}

    def ensure_group(plugin_id: str) -> dict[str, Any]:
        if plugin_id not in groups_map:
            info = raw_plugins.get(plugin_id) if isinstance(raw_plugins.get(plugin_id), dict) else {}
            titulo = str(info.get("titulo", "") or "").strip()[:40] or plugin_id
            groups_map[plugin_id] = {
                "plugin": plugin_id,
                "titulo": titulo,
                "versao": str(info.get("versao", "") or "")[:20],
                "lead": str(info.get("lead", "") or "")[:160],
                "descricao": str(info.get("descricao", "") or "")[:300],
                "comandos": _parse_cmds(info.get("comandos")),
                "skills": [],
            }
        return groups_map[plugin_id]

    for plugin_id in raw_plugins:
        if isinstance(plugin_id, str) and _SAFE_NAME_RE.match(plugin_id):
            ensure_group(plugin_id)

    for skill_name, raw in raw_skills.items():
        if not isinstance(skill_name, str) or not _SAFE_NAME_RE.match(skill_name):
            continue
        if not isinstance(raw, dict):
            continue
        plugin_id = str(raw.get("plugin", "") or "")[:100]
        if not _SAFE_NAME_RE.match(plugin_id):
            continue
        plataformas = raw.get("plataformas")
        if not isinstance(plataformas, list) or platform not in plataformas:
            continue
        ensure_group(plugin_id)["skills"].append(
            {
                "name": skill_name,
                "plugin": plugin_id,
                "status": str(raw.get("status", "") or "")[:20],
                "descricao": str(raw.get("descricao", "") or "")[:300],
                "exemplo": str(raw.get("exemplo", "") or "")[:160],
            }
        )

    groups = [g for g in groups_map.values() if g["skills"]]
    if not any(g["plugin"] == "brainiact" for g in groups):
        groups.append(copy.deepcopy(BRAINIACT_GROUP))
    scripts = _parse_cmds(data.get("scripts"))
    return groups, scripts


def _filter_cola(
    groups: list[dict[str, Any]],
    scripts: list[dict[str, str]],
    query: str,
) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    needle = query.strip().lower()
    if not needle:
        return groups, scripts

    filtered_groups: list[dict[str, Any]] = []
    for g in groups:
        matching_skills = [
            s
            for s in g["skills"]
            if needle in f"{g['plugin']}:{s['name']} {s['name']} {s['descricao']} {s['exemplo']}".lower()
        ]
        matching_cmds = [
            c
            for c in g["comandos"]
            if needle in f"{c['nome']} {c['descricao']} {c['exemplo']}".lower()
        ]
        if matching_skills or matching_cmds:
            filtered_groups.append({**g, "skills": matching_skills, "comandos": matching_cmds})
        elif needle in f"{g['plugin']} {g['titulo']} {g['descricao']} {g['lead']}".lower():
            filtered_groups.append(g)

    filtered_scripts = [
        s
        for s in scripts
        if needle in f"{s['nome']} {s['descricao']} {s['exemplo']}".lower()
    ]
    return filtered_groups, filtered_scripts


def read_cola(
    catalogo_path: Path,
    query: str = "",
    platform: str = "antigravity",
) -> dict[str, Any]:
    """Read `catalogo.json` with mtime cache, platform filter (1A), search, and `brainiact` group."""
    raw = _load_catalogo_cached(catalogo_path)
    if raw is None:
        return {
            "available": False,
            "path": normalize_path(catalogo_path),
            "platform": platform,
            "query": query,
            "groups": [],
            "scripts": [],
            "total_skills": 0,
        }

    groups, scripts = _build_groups(raw, platform)
    filtered_groups, filtered_scripts = _filter_cola(groups, scripts, query)
    total_skills = sum(len(g["skills"]) for g in filtered_groups)

    return {
        "available": True,
        "path": normalize_path(catalogo_path),
        "platform": platform,
        "query": query,
        "groups": filtered_groups,
        "scripts": filtered_scripts,
        "total_skills": total_skills,
    }
