#!/usr/bin/env python3
"""Synchronize Brainiact runtime plugin bundle into an Antigravity plugins directory."""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any

MAX_UI_HTML_BYTES = 1_048_576  # 1 MiB strict ceiling
_EXTERNAL_SCRIPT_RE = re.compile(r"<script\b[^>]*\bsrc\s*=", re.IGNORECASE)

_RUNTIME_ROOT_FILES: tuple[str, ...] = (
    "plugin.json",
    "hooks.json",
    "mcp_config.json",
    "assets/logo.svg",
)

_RUNTIME_DIRS: tuple[str, ...] = (
    "assets/spritesheets",
    "core",
    "hooks",
    "server",
    "skills",
)

_SKIP_DIR_NAMES: frozenset[str] = frozenset({"__pycache__", ".pytest_cache", ".mypy_cache"})
_SKIP_SUFFIXES: frozenset[str] = frozenset({".pyc", ".pyo"})


def default_target_dir() -> Path:
    """Return the default Antigravity plugin install directory for Brainiact."""
    return Path.home() / ".gemini" / "config" / "plugins" / "brainiact"


def _validate_runtime_source(source_root: Path) -> int:
    """Validate required manifest/config/UI bundle invariants before syncing."""
    for rel in _RUNTIME_ROOT_FILES:
        path = source_root / rel
        if not path.is_file():
            raise FileNotFoundError(f"Required runtime file missing: {path}")

    rules_file = source_root / "rules" / "AGENTS.md"
    if rules_file.exists():
        raise ValueError(f"Plugin must not ship rules/AGENTS.md: {rules_file}")

    html_path = source_root / "ui" / "dist" / "index.html"
    if not html_path.is_file():
        raise FileNotFoundError(f"Built UI bundle missing: {html_path}")

    html_bytes = html_path.read_bytes()
    html_size = len(html_bytes)
    if html_size >= MAX_UI_HTML_BYTES:
        raise ValueError(
            f"Built UI bundle ui/dist/index.html is {html_size} bytes (must be < {MAX_UI_HTML_BYTES})."
        )

    html_text = html_bytes.decode("utf-8", errors="replace")
    if _EXTERNAL_SCRIPT_RE.search(html_text):
        raise ValueError("Built UI bundle ui/dist/index.html must not contain external <script src=...>.")

    return html_size


def _collect_runtime_files(source_root: Path) -> list[tuple[Path, Path]]:
    """Collect (src_path, rel_path) pairs for the clean runtime bundle."""
    entries: list[tuple[Path, Path]] = []

    for rel in _RUNTIME_ROOT_FILES:
        rel_path = Path(rel)
        entries.append((source_root / rel_path, rel_path))

    html_rel = Path("ui/dist/index.html")
    entries.append((source_root / html_rel, html_rel))

    for dir_name in _RUNTIME_DIRS:
        base = source_root / dir_name
        if not base.is_dir():
            continue
        for item in sorted(base.rglob("*")):
            if not item.is_file():
                continue
            rel_item = item.relative_to(source_root)
            if any(part in _SKIP_DIR_NAMES for part in rel_item.parts):
                continue
            if item.suffix.lower() in _SKIP_SUFFIXES:
                continue
            entries.append((item, rel_item))

    # Deduplicate while keeping deterministic order
    seen: set[str] = set()
    unique: list[tuple[Path, Path]] = []
    for src, rel in entries:
        key = rel.as_posix()
        if key not in seen:
            seen.add(key)
            unique.append((src, rel))
    return unique


def _is_inside_protected_plugin_data(candidate: Path, target_dir: Path) -> bool:
    """Protect ${PLUGIN_DATA} if an environment override ever points inside target_dir."""
    raw_plugin_data = os.environ.get("PLUGIN_DATA", "").strip()
    if not raw_plugin_data:
        return False
    try:
        plugin_data_path = Path(raw_plugin_data).expanduser().resolve()
        resolved_candidate = candidate.resolve()
        resolved_target = target_dir.resolve()
        if plugin_data_path == resolved_target:
            return False
        return resolved_candidate == plugin_data_path or plugin_data_path in resolved_candidate.parents
    except OSError:
        return False


def _find_orphans(target_dir: Path, expected_rel_posix: set[str]) -> list[Path]:
    """Find stale files in target_dir not belonging to the current runtime bundle."""
    if not target_dir.exists():
        return []
    orphans: list[Path] = []
    for item in sorted(target_dir.rglob("*")):
        if not item.is_file():
            continue
        if _is_inside_protected_plugin_data(item, target_dir):
            continue
        rel_posix = item.relative_to(target_dir).as_posix()
        if rel_posix not in expected_rel_posix:
            orphans.append(item)
    return orphans


def _prune_empty_dirs(target_dir: Path) -> None:
    """Remove empty subdirectories inside target_dir bottom-up."""
    if not target_dir.exists():
        return
    dirs = sorted((p for p in target_dir.rglob("*") if p.is_dir()), key=lambda p: len(p.parts), reverse=True)
    for d in dirs:
        if _is_inside_protected_plugin_data(d, target_dir):
            continue
        try:
            if not any(d.iterdir()):
                d.rmdir()
        except OSError:
            continue


def sync_plugin(
    source_root: Path,
    target_dir: Path | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Validate and sync Brainiact runtime artifacts into target_dir cleanly."""
    resolved_source = Path(source_root).resolve()
    resolved_target = Path(target_dir).expanduser().resolve() if target_dir is not None else default_target_dir().resolve()

    ui_dist_bytes = _validate_runtime_source(resolved_source)
    entries = _collect_runtime_files(resolved_source)
    expected_posix = {rel.as_posix() for _, rel in entries}
    orphans = _find_orphans(resolved_target, expected_posix)
    removed_list = [p.relative_to(resolved_target).as_posix() for p in orphans]

    total_bytes = sum(src.stat().st_size for src, _ in entries)
    copied_list = [rel.as_posix() for _, rel in entries]

    if not dry_run:
        resolved_target.mkdir(parents=True, exist_ok=True)
        for orphan in orphans:
            orphan.unlink()
        _prune_empty_dirs(resolved_target)

        for src, rel in entries:
            dst = resolved_target / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)

    return {
        "source_root": str(resolved_source),
        "target_dir": str(resolved_target),
        "dry_run": bool(dry_run),
        "ui_dist_bytes": ui_dist_bytes,
        "total_bytes": total_bytes,
        "copied_count": len(copied_list),
        "copied": copied_list,
        "removed_count": len(removed_list),
        "removed": removed_list,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync Brainiact runtime plugin bundle.")
    parser.add_argument(
        "--source",
        type=Path,
        default=Path(__file__).resolve().parent.parent,
        help="Brainiact repository root (default: parent of scripts/).",
    )
    parser.add_argument(
        "--target",
        type=Path,
        default=None,
        help="Target plugin directory (default: ~/.gemini/config/plugins/brainiact).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate and report planned changes without modifying disk.",
    )
    args = parser.parse_args(argv)
    report = sync_plugin(args.source, target_dir=args.target, dry_run=args.dry_run)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
