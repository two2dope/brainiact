"""Prepare transparent 320x320 WebP mascot sprites for all 6 Brainiact skins.

Performs adaptive border flood-fill background removal, 1-pixel edge de-fringing,
centered square cropping with margin, and LANCZOS WebP compression.
"""
from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
from typing import Mapping

from PIL import Image


DEFAULT_SOURCES: dict[str, str] = {
    "brainiact-neon": "ar-board/previews/estilo-3-toy-neon.png",
    "industrial": "ar-board/previews/estilo-3-toy-industrial.png",
    "aero-glass": "ar-board/previews/estilo-3-toy-aero.png",
    "milspec-radar": "ar-board/previews/estilo-3-toy-milspec.png",
    "obsidian-gold": "ar-board/previews/estilo-3-toy-obsidian.png",
    "cyber-crab": "ar-board/previews/Tactical_cybernetic_crab_mascot.jpg",
}

# Skins whose source uses a green chroma-key background (opaque mascot, no glass).
CHROMA_GREEN_SKINS: frozenset[str] = frozenset({"cyber-crab"})


def _is_green_key(r: int, g: int, b: int) -> bool:
    """Green-dominant pixel (flat key, gradient or contact shadow). Cyan has b >= g and is kept."""
    return g > 60 and g > r * 1.35 and g > b * 1.35


def remove_green_chroma(im: Image.Image) -> Image.Image:
    """Edge flood-fill of green-dominant pixels, then despill the 2px contour."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    if px is None:
        return rgba
    bg_mask = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    def try_push(x: int, y: int) -> None:
        idx = y * w + x
        if bg_mask[idx]:
            return
        r, g, b, _ = px[x, y]
        if _is_green_key(r, g, b):
            bg_mask[idx] = 1
            queue.append((x, y))

    for x in range(w):
        try_push(x, 0)
        try_push(x, h - 1)
    for y in range(h):
        try_push(0, y)
        try_push(w - 1, y)
    while queue:
        cx, cy = queue.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                try_push(nx, ny)

    for y in range(h):
        for x in range(w):
            if bg_mask[y * w + x]:
                r, g, b, _ = px[x, y]
                px[x, y] = (r, g, b, 0)
    # Despill: pixels within 2px of removed background lose excess green.
    near = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            if bg_mask[y * w + x]:
                for dy in (-2, -1, 0, 1, 2):
                    for dx in (-2, -1, 0, 1, 2):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < w and 0 <= ny < h:
                            near[ny * w + nx] = 1
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if near[idx] and not bg_mask[idx]:
                r, g, b, a = px[x, y]
                px[x, y] = (r, min(g, max(r, b)), b, a)
    return rgba


def _color_dist(c1: tuple[int, int, int], c2: tuple[int, int, int]) -> float:
    return ((c1[0] - c2[0]) ** 2 + (c1[1] - c2[1]) ** 2 + (c1[2] - c2[2]) ** 2) ** 0.5


def remove_flat_background(im: Image.Image, tolerance: float = 24.0) -> Image.Image:
    """Flood-fill from all 4 image edges removing background within `tolerance`."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    if px is None:
        return rgba

    # Sample average background RGB across 4 outer corners
    samples = [
        px[x, y][:3]
        for x in (4, w - 5)
        for y in (4, h - 5)
    ]
    bg = (
        sum(s[0] for s in samples) // len(samples),
        sum(s[1] for s in samples) // len(samples),
        sum(s[2] for s in samples) // len(samples),
    )

    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    def try_push(x: int, y: int) -> None:
        idx = y * w + x
        if visited[idx]:
            return
        visited[idx] = 1
        r, g, b, _ = px[x, y]
        if _color_dist((r, g, b), bg) <= tolerance:
            bg_mask[idx] = 1
            queue.append((x, y))

    for x in range(w):
        try_push(x, 0)
        try_push(x, h - 1)
    for y in range(h):
        try_push(0, y)
        try_push(w - 1, y)

    while queue:
        cx, cy = queue.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                try_push(nx, ny)

    # Clear background pixels & apply 1px soft feather on pixels adjacent to background
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg_mask[idx]:
                r, g, b, _ = px[x, y]
                px[x, y] = (r, g, b, 0)
            else:
                r, g, b, a = px[x, y]
                touching_bg = any(
                    0 <= nx < w and 0 <= ny < h and bg_mask[ny * w + nx]
                    for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1))
                )
                if touching_bg:
                    dist = _color_dist((r, g, b), bg)
                    if dist <= tolerance + 14.0:
                        blend = max(0.0, min(1.0, (dist - tolerance * 0.85) / 16.0))
                        px[x, y] = (r, g, b, int(a * blend))
    return rgba


def crop_and_resize_square(im: Image.Image, size: int = 320, margin_ratio: float = 0.06) -> Image.Image:
    """Crop around non-transparent pixels, pad to square with margin, and resize."""
    bbox = im.getbbox()
    if bbox is None:
        return im.resize((size, size), Image.Resampling.LANCZOS)
    cropped = im.crop(bbox)
    cw, ch = cropped.size
    side = max(cw, ch)
    pad = int(side * margin_ratio)
    canvas_side = side + 2 * pad
    square = Image.new("RGBA", (canvas_side, canvas_side), (0, 0, 0, 0))
    square.paste(cropped, ((canvas_side - cw) // 2, (canvas_side - ch) // 2))
    return square.resize((size, size), Image.Resampling.LANCZOS)


def process_skins(
    repo_root: Path,
    sources: Mapping[str, str] = DEFAULT_SOURCES,
    out_dir: Path | None = None,
    size: int = 320,
    quality: int = 86,
) -> dict[str, int]:
    """Generate transparent WebP sprites for all configured skins and return byte sizes."""
    target_dir = out_dir or (repo_root / "ui" / "src" / "assets" / "skins")
    target_dir.mkdir(parents=True, exist_ok=True)
    sizes: dict[str, int] = {}
    for skin_id, rel_src in sources.items():
        src_path = repo_root / rel_src
        im = Image.open(src_path)
        cleaned = remove_green_chroma(im) if skin_id in CHROMA_GREEN_SKINS else remove_flat_background(im)
        final = crop_and_resize_square(cleaned, size=size)
        dst_path = target_dir / f"{skin_id}.webp"
        final.save(dst_path, format="WEBP", quality=quality, method=6)
        sizes[skin_id] = dst_path.stat().st_size
    return sizes


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepare transparent Brainiact mascot WebPs")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--size", type=int, default=320)
    parser.add_argument("--quality", type=int, default=86)
    args = parser.parse_args()
    sizes = process_skins(args.repo_root, size=args.size, quality=args.quality)
    total = sum(sizes.values())
    for k, v in sizes.items():
        print(f"{k}: {v} bytes")
    print(f"TOTAL_WEBP_BYTES: {total}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
