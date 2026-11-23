"""Read-only Cofre + Dream memory integration and append-only note capture for Brainiact."""
from __future__ import annotations

import datetime as dt
import hashlib
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

from .platform_compat import normalize_path, strip_bom_and_parse_config_path

HOT_STALE_DAYS = 1
PENDING_MAX = 40
DEADLINES_MAX = 30
LIST_MAX = 8
NOTE_TITLE_MAX = 60
NOTE_NAME_TRIES = 100
GENERAL_DREAM_SLUG = "C--Users-Thom-z-Projetos"

_HOT_DATE_RE = re.compile(r"^#\s*Hoje\s*[—–-]\s*(\d{4}-\d{2}-\d{2})", re.MULTILINE)
_NEXT_STEP_RE = re.compile(r"\*\*Próximo passo:\*\*\s*(.+)")
_HEADING_RE = re.compile(r"^##\s+(.*)$")
_BULLET_RE = re.compile(r"^\s*[-*]\s+(\S.*)$")
_PENDING_OPEN_RE = re.compile(r"^\s*[-*]\s+\[ \]")
_DEADLINE_LINE_RE = re.compile(
    r"^\s*[-*]\s+(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?)\s*(?:[·:–—-]\s*)?(.*)$"
)
_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")
_CLAUDE_SLUG_RE = re.compile(r"[^A-Za-z0-9]")


def resolve_cofre_root(data_dir: Path, home: str | None = None) -> Path | None:
    """Resolve Cofre directory from `<data_dir>/cofre.json` or default `~/Projetos/00_cofre`.

    Returns `Path` only if the resolved directory exists on disk; otherwise `None`.
    """
    cfg_path = Path(data_dir) / "cofre.json"
    if cfg_path.is_file():
        try:
            text = cfg_path.read_text(encoding="utf-8", errors="replace")
        except Exception:
            return None
        parsed = strip_bom_and_parse_config_path(text, home=home)
        if not parsed:
            return None
        candidate = Path(parsed)
        return candidate if candidate.is_dir() else None

    base_home = Path(home) if home is not None else Path.home()
    fallback = base_home / "Projetos" / "00_cofre"
    return fallback if fallback.is_dir() else None


def _safe_date(year: int, month: int, day: int) -> dt.date | None:
    try:
        return dt.date(year, month, day)
    except ValueError:
        return None


def _parse_deadline_date(match: re.Match[str], today: dt.date) -> str | None:
    if match.group(1):
        parsed = _safe_date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        return parsed.isoformat() if parsed else None

    day = int(match.group(4))
    month = int(match.group(5))
    if match.group(6):
        raw_year = int(match.group(6))
        year = 2000 + raw_year if raw_year < 100 else raw_year
        parsed = _safe_date(year, month, day)
        return parsed.isoformat() if parsed else None

    year = today.year
    parsed = _safe_date(year, month, day)
    if parsed is None:
        return None
    delta = (parsed - today).days
    if delta < -60:
        parsed = _safe_date(year + 1, month, day)
    elif delta > 300:
        parsed = _safe_date(year - 1, month, day)
    return parsed.isoformat() if parsed else None


def _stale_threshold_days(today: dt.date) -> int:
    # Daily cycle runs Mon-Fri; Sat/Sun/Mon morning tolerate Friday's _hot.md.
    wd = today.weekday()
    bonus = 1 if wd == 5 else 2 if wd == 6 else 3 if wd == 0 else 0
    return HOT_STALE_DAYS + bonus


def _parse_hot(text: str, today: dt.date) -> dict[str, Any]:
    date_match = _HOT_DATE_RE.search(text)
    hot_date = date_match.group(1) if date_match else None

    next_match = _NEXT_STEP_RE.search(text)
    next_step = next_match.group(1).strip().rstrip(".") if next_match else None
    if next_step == "":
        next_step = None

    deadlines: list[dict[str, Any]] = []
    seen_deadlines: set[tuple[str, str]] = set()
    urgent: list[str] = []
    fios: list[str] = []

    section: str | None = None
    for line in text.splitlines():
        heading = _HEADING_RE.match(line)
        if heading:
            name = heading.group(1).strip().lower()
            if name.startswith("prazos"):
                section = "deadlines"
            elif name.startswith("urgente"):
                section = "urgent"
            elif name.startswith("fios"):
                section = "fios"
            else:
                section = None
            continue

        if section == "deadlines":
            if len(deadlines) >= DEADLINES_MAX:
                continue
            dl_match = _DEADLINE_LINE_RE.match(line)
            if not dl_match:
                continue
            dl_date = _parse_deadline_date(dl_match, today)
            if not dl_date:
                continue
            parts = [p.strip() for p in (dl_match.group(7) or "").split("·") if p.strip()]
            if not parts:
                continue
            title = parts[0]
            dedup_key = (dl_date, title.lower())
            if dedup_key in seen_deadlines:
                continue
            seen_deadlines.add(dedup_key)
            digest = hashlib.sha1(f"{dl_date}|{title.lower()}".encode("utf-8")).hexdigest()[:10]
            deadlines.append(
                {
                    "id": f"cofre-{dl_date}-{digest}",
                    "date": dl_date,
                    "title": title,
                    "source": "cofre",
                }
            )
        elif section in ("urgent", "fios"):
            bullet = _BULLET_RE.match(line)
            if not bullet:
                continue
            item = bullet.group(1).strip()
            target = urgent if section == "urgent" else fios
            if item and len(target) < LIST_MAX:
                target.append(item)

    return {
        "date": hot_date,
        "next_step": next_step,
        "deadlines": deadlines,
        "urgent": urgent,
        "fios": fios,
    }


def read_cofre(cofre_root: Path, today: dt.date | None = None) -> dict[str, Any]:
    """Read `Wiki/_hot.md` and `Raw/_pending.md` in strict read-only mode."""
    ref_today = today or dt.date.today()
    root = Path(cofre_root)
    hot_path = root / "Wiki" / "_hot.md"
    pending_path = root / "Raw" / "_pending.md"

    hot_parsed: dict[str, Any] = {
        "date": None,
        "next_step": None,
        "deadlines": [],
        "urgent": [],
        "fios": [],
    }
    hot_exists = hot_path.is_file()
    if hot_exists:
        try:
            hot_text = hot_path.read_text(encoding="utf-8-sig", errors="replace")
            hot_parsed = _parse_hot(hot_text, ref_today)
        except Exception:
            hot_exists = False

    pending_count = 0
    pending_exists = pending_path.is_file()
    if pending_exists:
        try:
            pending_text = pending_path.read_text(encoding="utf-8-sig", errors="replace")
            pending_count = sum(1 for line in pending_text.splitlines() if _PENDING_OPEN_RE.match(line))
        except Exception:
            pending_exists = False

    warnings: list[str] = []
    if hot_parsed["date"]:
        try:
            hot_dt = dt.date.fromisoformat(hot_parsed["date"])
            age = (ref_today - hot_dt).days
            if age >= _stale_threshold_days(ref_today):
                warnings.append(
                    "_hot.md atrasado (de ontem)" if age == 1 else f"_hot.md atrasado ({age} dias)"
                )
        except ValueError:
            pass

    if pending_exists and pending_count > PENDING_MAX:
        warnings.append(f"fila _pending.md com {pending_count} itens (> {PENDING_MAX})")

    return {
        "available": root.is_dir() and hot_exists,
        "root": normalize_path(root),
        "date": hot_parsed["date"],
        "next_step": hot_parsed["next_step"],
        "deadlines": hot_parsed["deadlines"],
        "urgent": hot_parsed["urgent"],
        "fios": hot_parsed["fios"],
        "pending_count": pending_count,
        "warnings": warnings,
    }


def _slugify_note_title(title: str, body: str) -> tuple[str, str]:
    raw_title = title.strip()
    if not raw_title:
        first_line = next((line.strip() for line in body.splitlines() if line.strip()), "")
        raw_title = first_line or "nota"

    ascii_text = "".join(
        ch
        for ch in unicodedata.normalize("NFKD", raw_title)
        if not unicodedata.combining(ch)
    ).lower()
    slug = _SLUG_NON_ALNUM_RE.sub("-", ascii_text).strip("-")
    if len(slug) > NOTE_TITLE_MAX:
        slug = slug[:NOTE_TITLE_MAX].rstrip("-")
    if not slug:
        slug = "nota"
    return raw_title, slug


def capture_cofre_note(
    cofre_root: Path,
    title: str,
    body: str,
    now: dt.datetime | None = None,
) -> Path:
    """Create a brand-new Markdown note inside `<cofre>/Raw/Notas/` without overwriting existing files."""
    ref_now = now or dt.datetime.now()
    date_str = ref_now.strftime("%Y-%m-%d")
    display_title, slug = _slugify_note_title(title, body)

    notas_dir = Path(cofre_root) / "Raw" / "Notas"
    notas_dir.mkdir(parents=True, exist_ok=True)
    notas_resolved = notas_dir.resolve()

    clean_body = body.strip()
    lines = [
        f"# {display_title}",
        "",
        f"Capturado pelo Brainiact em {ref_now.strftime('%Y-%m-%d %H:%M')}",
    ]
    if clean_body:
        lines.extend(["", clean_body])
    content = "\n".join(lines) + "\n"

    for index in range(1, NOTE_NAME_TRIES + 1):
        filename = (
            f"{date_str} - {slug} (brainiact).md"
            if index == 1
            else f"{date_str} - {slug}-{index} (brainiact).md"
        )
        candidate = notas_dir / filename
        if candidate.resolve().parent != notas_resolved:
            raise ValueError("Invalid note filename path traversal")
        try:
            fd = os.open(str(candidate), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
        except FileExistsError:
            continue
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
        return candidate

    raise FileExistsError(f"Could not allocate unique note filename in {notas_dir}")


def workspace_to_claude_slug(workspace_path: str) -> str:
    """Convert a workspace filesystem path into Claude Code's project slug format."""
    cleaned = workspace_path.strip()
    if len(cleaned) > 3 or (len(cleaned) > 1 and not cleaned.endswith(":\\") and not cleaned.endswith(":/")):
        cleaned = cleaned.rstrip("\\/")
    return _CLAUDE_SLUG_RE.sub("-", cleaned)


def _compact_slug_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def _summarize_markdown(content: str, max_lines: int = 12, max_chars: int = 1200) -> str:
    non_empty = [line.rstrip() for line in content.splitlines() if line.strip()]
    snippet = "\n".join(non_empty[:max_lines])
    if len(snippet) > max_chars:
        return snippet[: max_chars - 1] + "…"
    return snippet


def read_dream_memory(
    workspace_path: str | None = None,
    projects_root: Path | None = None,
) -> dict[str, Any]:
    """Read consolidated Dream `MEMORY.md` for a workspace, falling back to general Projetos memory."""
    root = Path(projects_root) if projects_root is not None else (Path.home() / ".claude" / "projects")
    target_file: Path | None = None
    matched_slug: str | None = None
    source: str | None = None

    if workspace_path and workspace_path.strip():
        slug = workspace_to_claude_slug(workspace_path)
        direct_file = root / slug / "memory" / "MEMORY.md"
        if direct_file.is_file():
            target_file = direct_file
            matched_slug = slug
            source = "projeto"
        elif root.is_dir():
            target_compact = _compact_slug_key(slug)
            for entry in sorted(root.iterdir(), key=lambda p: p.name.lower()):
                if not entry.is_dir() or entry.name == GENERAL_DREAM_SLUG:
                    continue
                if entry.name.lower() == slug.lower() or _compact_slug_key(entry.name) == target_compact:
                    cand = entry / "memory" / "MEMORY.md"
                    if cand.is_file():
                        target_file = cand
                        matched_slug = entry.name
                        source = "projeto"
                        break

    if target_file is None:
        fallback_file = root / GENERAL_DREAM_SLUG / "memory" / "MEMORY.md"
        if fallback_file.is_file():
            target_file = fallback_file
            matched_slug = GENERAL_DREAM_SLUG
            source = "geral"

    if target_file is None:
        return {
            "available": False,
            "source": None,
            "slug": None,
            "path": None,
            "content": "",
            "summary": "",
        }

    try:
        content = target_file.read_text(encoding="utf-8-sig", errors="replace")
    except Exception:
        return {
            "available": False,
            "source": None,
            "slug": None,
            "path": None,
            "content": "",
            "summary": "",
        }

    return {
        "available": True,
        "source": source,
        "slug": matched_slug,
        "path": normalize_path(target_file),
        "content": content,
        "summary": _summarize_markdown(content),
    }


def read_memory_bundle(
    data_dir: Path,
    workspace_path: str | None = None,
    today: dt.date | None = None,
    projects_root: Path | None = None,
    home: str | None = None,
) -> dict[str, Any]:
    """Read combined Cofre and Dream memory state without side effects."""
    cofre_root = resolve_cofre_root(data_dir, home=home)
    if cofre_root is not None:
        cofre_data = read_cofre(cofre_root, today=today)
    else:
        cofre_data = {
            "available": False,
            "root": None,
            "date": None,
            "next_step": None,
            "deadlines": [],
            "urgent": [],
            "fios": [],
            "pending_count": 0,
            "warnings": [],
        }

    dream_data = read_dream_memory(workspace_path=workspace_path, projects_root=projects_root)
    return {
        "cofre": cofre_data,
        "dream": dream_data,
    }
