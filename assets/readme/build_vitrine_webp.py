#!/usr/bin/env python3
"""Gera as vitrines WebP reais das 6 skins do Brainiact para o README.md.

Saídas em assets/readme/:
  - skins-vitrine.webp   (1200x430, WebP animado 8 fps, 12 quadros, 6 skins reais)
  - cyber-crab-poses.webp (1200x250, WebP estático com as 8 poses da skin Cyber Crab)

Uso:
  python assets/readme/build_vitrine_webp.py
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
OUT_DIR = Path(__file__).resolve().parent
SPRITES_DIR = REPO_ROOT / "assets" / "spritesheets"
CYBER_ATLAS_PATH = REPO_ROOT / "ui" / "src" / "assets" / "skins" / "cyber-crab-8poses.webp"

BG_DARK = (8, 11, 17, 255)
PANEL_BG = (14, 21, 37, 255)
ARENA_BG = (9, 13, 22, 255)
BORDER_SUBTLE = (30, 41, 59, 255)
BORDER_INNER = (24, 34, 56, 255)
TEXT_PRIMARY = (248, 250, 252, 255)
TEXT_MUTED = (148, 163, 184, 255)
TEXT_DIM = (100, 116, 139, 255)
DOT_COLOR = (22, 32, 52, 255)

SKINS_CARDS: list[dict[str, str]] = [
    {
        "id": "brainiact-neon",
        "name": "Brainiact Neon",
        "mode": "COMMAND DECK",
        "accent": "#00f0ff",
        "secondary": "#ff007f",
        "tagline": "Cúpula cristal · cérebro\nciano & magenta",
    },
    {
        "id": "aero-glass",
        "name": "Aero Glass",
        "mode": "COMMAND DECK",
        "accent": "#38bdf8",
        "secondary": "#e0f2fe",
        "tagline": "Cúpula azul-gelo ·\ntitânio polido",
    },
    {
        "id": "milspec-radar",
        "name": "Milspec Radar",
        "mode": "COMMAND DECK",
        "accent": "#4ade80",
        "secondary": "#f59e0b",
        "tagline": "Cúpula fumê ·\nfósforo tático",
    },
    {
        "id": "obsidian-gold",
        "name": "Obsidian Gold",
        "mode": "COMMAND DECK",
        "accent": "#facc15",
        "secondary": "#a855f7",
        "tagline": "Cúpula obsidiana ·\nametista & ouro",
    },
    {
        "id": "industrial",
        "name": "Industrial",
        "mode": "COMMAND DECK",
        "accent": "#facc15",
        "secondary": "#f97316",
        "tagline": "Cúpula rebitada ·\nâmbar & cobre",
    },
    {
        "id": "cyber-crab",
        "name": "Cyber Crab",
        "mode": "MATRIX HUD",
        "accent": "#00f0ff",
        "secondary": "#fe9d00",
        "tagline": "Carapaça blindada ·\n8 poses + 8 fps",
    },
]

CYBER_POSES: list[tuple[str, str]] = [
    ("01 IDLE", "#00f0ff"),
    ("02 READ", "#38bdf8"),
    ("03 THINK", "#f59e0b"),
    ("04 CODE", "#a855f7"),
    ("05 RUN", "#06b6d4"),
    ("06 SYNC OK", "#10b981"),
    ("07 BOOP", "#fe9d00"),
    ("08 BUG LOCK", "#ef4444"),
]


def _hex_rgba(hex_str: str, alpha: int = 255) -> tuple[int, int, int, int]:
    cleaned = hex_str.strip().lstrip("#")
    r = int(cleaned[0:2], 16)
    g = int(cleaned[2:4], 16)
    b = int(cleaned[4:6], 16)
    return (r, g, b, alpha)


def _load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    font_dirs = [
        Path("C:/Windows/Fonts"),
        Path("/usr/share/fonts/truetype"),
        Path("/System/Library/Fonts"),
    ]
    for name in candidates:
        for base in font_dirs:
            path = base / name
            if path.is_file():
                try:
                    return ImageFont.truetype(str(path), size=size)
                except OSError:
                    continue
    return ImageFont.load_default()


def _draw_dot_grid(draw: ImageDraw.ImageDraw, width: int, height: int, step: int = 24) -> None:
    for y in range(12, height, step):
        for x in range(12, width, step):
            draw.rectangle((x, y, x + 1, y + 1), fill=DOT_COLOR)


def _draw_corner_brackets(
    draw: ImageDraw.ImageDraw,
    width: int,
    height: int,
    color: tuple[int, int, int, int],
    margin: int = 10,
    arm: int = 14,
) -> None:
    # Top-left
    draw.line([(margin, margin + arm), (margin, margin), (margin + arm, margin)], fill=color, width=2)
    # Top-right
    draw.line([(width - margin - arm, margin), (width - margin, margin), (width - margin, margin + arm)], fill=color, width=2)
    # Bottom-left
    draw.line([(margin, height - margin - arm), (margin, height - margin), (margin + arm, height - margin)], fill=color, width=2)
    # Bottom-right
    draw.line([(width - margin - arm, height - margin), (width - margin, height - margin), (width - margin, height - margin - arm)], fill=color, width=2)


def _radial_glow(size: int, color_hex: str, max_alpha: int = 58) -> Image.Image:
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(glow)
    r, g, b, _ = _hex_rgba(color_hex)
    cx = size // 2
    max_r = int(size * 0.46)
    steps = 16
    for i in range(steps, 0, -1):
        frac = i / steps
        rad = max(1, int(max_r * frac))
        alpha = int(max_alpha * ((1.0 - frac) ** 1.6))
        if alpha > 0:
            draw.ellipse((cx - rad, cx - rad, cx + rad, cx + rad), fill=(r, g, b, alpha))
    return glow


def build_skins_vitrine() -> Path:
    width, height = 1200, 430
    base = Image.new("RGBA", (width, height), BG_DARK)
    draw = ImageDraw.Draw(base)

    _draw_dot_grid(draw, width, height)
    _draw_corner_brackets(draw, width, height, (30, 58, 95, 255))

    font_mono_sm = _load_font(["consolab.ttf", "consola.ttf", "DejaVuSansMono-Bold.ttf"], 12)
    font_mono_xs = _load_font(["consola.ttf", "DejaVuSansMono.ttf"], 11)
    font_title = _load_font(["segoeuib.ttf", "segoeui.ttf", "DejaVuSans-Bold.ttf"], 17)
    font_body = _load_font(["segoeui.ttf", "DejaVuSans.ttf"], 12)

    # Header bar
    draw.ellipse((24, 18, 32, 26), fill=_hex_rgba("#00f0ff"))
    draw.text(
        (40, 15),
        "6 SKINS REATIVAS · TOY-ART 2.5D TRANSLÚCIDO & CYBER CRAB · 8 FPS ON-DEMAND",
        font=font_mono_sm,
        fill=TEXT_MUTED,
    )
    draw.text(
        (width - 24, 15),
        "APP_GET_MASCOT_ATLAS",
        font=font_mono_xs,
        fill=_hex_rgba("#00f0ff", 190),
        anchor="ra",
    )

    cols = 3
    card_w, card_h = 372, 176
    gap_x, gap_y = 18, 14
    start_x, start_y = 24, 46

    skin_frames: dict[str, list[Image.Image]] = {}
    sprite_positions: list[tuple[str, int, int]] = []

    for idx, card in enumerate(SKINS_CARDS):
        skin_id = card["id"]
        col = idx % cols
        row = idx // cols
        cx = start_x + col * (card_w + gap_x)
        cy = start_y + row * (card_h + gap_y)

        accent = _hex_rgba(card["accent"])
        secondary = _hex_rgba(card["secondary"])

        # Card container
        draw.rounded_rectangle(
            (cx, cy, cx + card_w, cy + card_h),
            radius=10,
            fill=PANEL_BG,
            outline=BORDER_SUBTLE,
            width=1,
        )
        # Top accent stripe
        draw.rounded_rectangle(
            (cx + 12, cy, cx + card_w - 12, cy + 3),
            radius=2,
            fill=accent,
        )

        # Sprite pad
        pad_x = cx + 14
        pad_y = cy + 20
        pad_size = 136
        draw.rounded_rectangle(
            (pad_x, pad_y, pad_x + pad_size, pad_y + pad_size),
            radius=8,
            fill=ARENA_BG,
            outline=BORDER_INNER,
            width=1,
        )
        glow_img = _radial_glow(pad_size, card["accent"], max_alpha=68)
        base.alpha_composite(glow_img, dest=(pad_x, pad_y))

        # Right metadata column
        tx = cx + 164
        mode_is_matrix = card["mode"] == "MATRIX HUD"
        badge_fill = (6, 42, 54, 255) if mode_is_matrix else (20, 30, 50, 255)
        badge_outline = accent if mode_is_matrix else BORDER_SUBTLE
        badge_text_col = accent if mode_is_matrix else TEXT_MUTED
        draw.rounded_rectangle(
            (tx, cy + 20, tx + 110, cy + 40),
            radius=4,
            fill=badge_fill,
            outline=badge_outline,
            width=1,
        )
        draw.text((tx + 55, cy + 30), card["mode"], font=font_mono_xs, fill=badge_text_col, anchor="mm")

        draw.text((tx, cy + 50), card["name"], font=font_title, fill=TEXT_PRIMARY)

        # Color swatches + hex
        sw_y = cy + 80
        draw.ellipse((tx, sw_y, tx + 11, sw_y + 11), fill=accent)
        draw.ellipse((tx + 17, sw_y, tx + 28, sw_y + 11), fill=secondary)
        draw.text(
            (tx + 36, sw_y - 1),
            f"{card['accent']} · {card['secondary']}",
            font=font_mono_xs,
            fill=TEXT_DIM,
        )

        # Tagline
        draw.multiline_text((tx, cy + 104), card["tagline"], font=font_body, fill=TEXT_MUTED, spacing=4)

        # Bottom ID tag
        draw.text((tx, cy + 148), f"id: {skin_id}", font=font_mono_xs, fill=TEXT_DIM)

        # Load animated idle strip
        manifest_path = SPRITES_DIR / skin_id / "manifest.json"
        manifest: dict[str, Any] = json.loads(manifest_path.read_text(encoding="utf-8"))
        idle_meta = manifest["clips"]["idle"]
        frame_size = int(idle_meta.get("frame_size", 160))
        frame_count = int(idle_meta.get("frame_count", 12))
        strip_path = SPRITES_DIR / skin_id / idle_meta["atlas_file"]
        strip = Image.open(strip_path).convert("RGBA")

        frames_for_skin: list[Image.Image] = []
        sprite_draw_size = 126
        for f_idx in range(frame_count):
            crop_box = (f_idx * frame_size, 0, (f_idx + 1) * frame_size, frame_size)
            frame_img = strip.crop(crop_box).resize(
                (sprite_draw_size, sprite_draw_size),
                Image.Resampling.LANCZOS,
            )
            frames_for_skin.append(frame_img)

        skin_frames[skin_id] = frames_for_skin
        sprite_positions.append((skin_id, pad_x + (pad_size - sprite_draw_size) // 2, pad_y + (pad_size - sprite_draw_size) // 2))

    total_frames = min(len(v) for v in skin_frames.values())
    composed_frames: list[Image.Image] = []
    for f_idx in range(total_frames):
        frame_canvas = base.copy()
        for skin_id, sx, sy in sprite_positions:
            frame_canvas.alpha_composite(skin_frames[skin_id][f_idx], dest=(sx, sy))
        composed_frames.append(frame_canvas)

    out_path = OUT_DIR / "skins-vitrine.webp"
    composed_frames[0].save(
        out_path,
        format="WEBP",
        save_all=True,
        append_images=composed_frames[1:],
        duration=125,
        loop=0,
        quality=80,
        method=4,
    )
    return out_path


def build_cyber_crab_poses() -> Path:
    width, height = 1200, 250
    canvas = Image.new("RGBA", (width, height), BG_DARK)
    draw = ImageDraw.Draw(canvas)

    _draw_dot_grid(draw, width, height)
    _draw_corner_brackets(draw, width, height, (30, 58, 95, 255))

    font_mono_sm = _load_font(["consolab.ttf", "consola.ttf", "DejaVuSansMono-Bold.ttf"], 12)
    font_mono_xs = _load_font(["consolab.ttf", "consola.ttf", "DejaVuSansMono-Bold.ttf"], 11)

    draw.ellipse((25, 18, 33, 26), fill=_hex_rgba("#fe9d00"))
    draw.text(
        (41, 15),
        "ATLAS DE 8 POSES TÁTICAS · SKIN CYBER CRAB (HEX MATRIX HUD)",
        font=font_mono_sm,
        fill=TEXT_MUTED,
    )
    draw.text(
        (width - 25, 15),
        "CYBER-CRAB-8POSES.WEBP",
        font=font_mono_xs,
        fill=_hex_rgba("#fe9d00", 200),
        anchor="ra",
    )

    atlas = Image.open(CYBER_ATLAS_PATH).convert("RGBA")
    pose_w = atlas.width // len(CYBER_POSES)
    pose_h = atlas.height

    cell_w, cell_h = 135, 186
    gap = 10
    start_x, start_y = 25, 44
    sprite_size = 122

    for idx, (label, color_hex) in enumerate(CYBER_POSES):
        cx = start_x + idx * (cell_w + gap)
        cy = start_y
        accent = _hex_rgba(color_hex)

        draw.rounded_rectangle(
            (cx, cy, cx + cell_w, cy + cell_h),
            radius=8,
            fill=PANEL_BG,
            outline=BORDER_SUBTLE,
            width=1,
        )
        draw.rounded_rectangle(
            (cx + 8, cy, cx + cell_w - 8, cy + 2),
            radius=1,
            fill=accent,
        )

        pad_x = cx + (cell_w - sprite_size) // 2
        pad_y = cy + 12
        glow = _radial_glow(sprite_size, color_hex, max_alpha=52)
        canvas.alpha_composite(glow, dest=(pad_x, pad_y))

        pose_crop = atlas.crop((idx * pose_w, 0, (idx + 1) * pose_w, pose_h)).resize(
            (sprite_size, sprite_size),
            Image.Resampling.LANCZOS,
        )
        canvas.alpha_composite(pose_crop, dest=(pad_x, pad_y))

        # Label pill at bottom
        dot_x = cx + 14
        dot_y = cy + 160
        draw.ellipse((dot_x, dot_y, dot_x + 7, dot_y + 7), fill=accent)
        draw.text((dot_x + 13, dot_y - 2), label, font=font_mono_xs, fill=TEXT_PRIMARY)

    out_path = OUT_DIR / "cyber-crab-poses.webp"
    canvas.save(out_path, format="WEBP", quality=88, method=6)
    return out_path


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    vitrine = build_skins_vitrine()
    poses = build_cyber_crab_poses()
    print(f"ok {vitrine} ({vitrine.stat().st_size} bytes)")
    print(f"ok {poses} ({poses.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
