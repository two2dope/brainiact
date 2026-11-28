"""Extract transparent mascot spritesheet strips, animated WebPs, contact sheet, and offline lab."""

from __future__ import annotations

import argparse
import base64
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence

import cv2
import numpy as np
from PIL import Image, ImageDraw

DEFAULT_VIDEO = Path("assets") / "Recriar_vídeo_com_croma_key_6b063d75_1080p.mp4"
DEFAULT_OUT_DIR = Path("ar-board") / "spritesheets"
DEFAULT_LAB_PATH = Path("ar-board") / "mascot-spritesheet-lab.html"


@dataclass(frozen=True)
class ClipSpec:
    """Clip timing definition inside a source video."""

    name: str
    start_sec: float
    duration_sec: float
    label: str = ""
    note: str = ""


DEFAULT_CLIPS: tuple[ClipSpec, ...] = (
    ClipSpec("idle", 1.8, 1.6, "Idle / Respira", "Respiração suave e micro-movimento"),
    ClipSpec("work_holo", 5.0, 2.4, "Working / Holo", "Projeção de código holográfico"),
    ClipSpec("think_orb", 8.6, 1.6, "Think / Orbe", "Orbe dourado flutuando"),
    ClipSpec("success", 10.9, 1.7, "Success / Yay", "Braços erguidos com estrelas"),
    ClipSpec("boop", 13.0, 1.7, "Boop / Reação", "Reação ao clique no mascote"),
)


def parse_clip_specs(raw: str | None) -> list[ClipSpec]:
    """Parse clip specifications from CLI (`name=start:duration,...`) or return defaults."""
    if not raw:
        return list(DEFAULT_CLIPS)
    specs: list[ClipSpec] = []
    for chunk in raw.split(","):
        item = chunk.strip()
        if not item:
            continue
        if "=" not in item or ":" not in item:
            raise ValueError(f"Invalid clip spec '{item}'. Expected name=start:duration")
        name_part, timing_part = item.split("=", 1)
        start_str, dur_str = timing_part.split(":", 1)
        name = name_part.strip()
        specs.append(ClipSpec(name=name, start_sec=float(start_str), duration_sec=float(dur_str), label=name))
    if not specs:
        raise ValueError("No valid clips parsed from --clips")
    return specs


def chroma_key_and_despill(
    rgba: np.ndarray,
    hue_min: int = 34,
    hue_max: int = 84,
    min_sat: int = 40,
    min_val: int = 24,
    low_excess: float = 6.0,
    high_excess: float = 28.0,
    spill_tol: float = 8.0,
    min_component_area: int = 45,
    skin_id: str = "",
    preserve_dome: bool = True,
) -> Image.Image:
    """Remove studio green background, suppress green floor contact shadows, preserve translucent
    glass dome via convex hull / topological enclosure + background color unmixing, and despill edges.
    """
    if rgba.ndim != 3 or rgba.shape[2] not in (3, 4):
        raise ValueError(f"Expected HxWx3 or HxWx4 array, got shape {rgba.shape}")

    arr = rgba.astype(np.uint8, copy=False)
    rgb = arr[:, :, :3]
    h, w, _ = rgb.shape
    base_alpha = (
        arr[:, :, 3].astype(np.float32) / 255.0
        if arr.shape[2] == 4
        else np.ones((h, w), dtype=np.float32)
    )

    f_rgb = rgb.astype(np.float32)
    r = f_rgb[:, :, 0]
    g = f_rgb[:, :, 1]
    b = f_rgb[:, :, 2]

    # 1. Row-wise background profile sampled from left/right outer margins (handles studio wall-floor horizon)
    margin_w = max(4, min(w // 4, int(w * 0.08)))
    left_band = np.median(f_rgb[:, :margin_w, :], axis=1)
    right_band = np.median(f_rgb[:, w - margin_w :, :], axis=1)
    t_x = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :, None]
    bg_field = (1.0 - t_x) * left_band[:, None, :] + t_x * right_band[:, None, :]
    bg_g = bg_field[:, :, 1]
    dist_to_bg = np.linalg.norm(f_rgb - bg_field, axis=2)

    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    hue = hsv[:, :, 0]
    sat = hsv[:, :, 1]
    val = hsv[:, :, 2]

    max_rb = np.maximum(r, b)
    bg_max_rb = np.maximum(bg_field[:, :, 0], bg_field[:, :, 2])
    green_excess = g - max_rb
    green_ratio = g / np.maximum(1.0, max_rb)
    bg_gr = bg_g / np.maximum(1.0, bg_max_rb)
    rel_gr = green_ratio / np.maximum(0.1, bg_gr)
    in_green_hue = (hue >= hue_min) & (hue <= hue_max) & (sat >= min_sat) & (val >= min_val)

    is_emerald_skin = skin_id == "milspec-radar"
    is_cyber_crab = skin_id == "cyber-crab"
    is_industrial = skin_id == "industrial"

    # Detect bottom of central lower jaw (or hologram) to target floor contact shadows below it
    y_jaw_bot = int(h * 0.78)
    if h >= 120 and w >= 120:
        for yy in range(int(h * 0.90), int(h * 0.55), -1):
            med_gr = float(np.median(green_ratio[yy, max(0, w // 2 - 25) : min(w, w // 2 + 25)]))
            if med_gr < 1.30:
                y_jaw_bot = yy
                break
    floor_zone = np.arange(h)[:, None] > (y_jaw_bot + 14)

    if is_cyber_crab:
        bg_sim = (dist_to_bg < 48.0) & (green_ratio > 1.24) & (g > r * 1.28)
        pure_green = (green_ratio > 1.38) & (green_excess > 24.0)
        in_green = in_green_hue & (bg_sim | pure_green)
        ramp = np.clip((green_excess - 16.0) / 22.0, 0.0, 1.0)
        fg_alpha = np.where(in_green, 1.0 - ramp, 1.0).astype(np.float32)
        shadow_mask = (green_ratio > 1.28) & (g < bg_g * 0.88) & (g > r * 1.35) & (max_rb < 62.0) & (dist_to_bg < 55.0)
        fg_alpha = np.where(shadow_mask, 0.0, fg_alpha)
    elif is_industrial:
        is_studio_wall_or_floor = in_green_hue & (green_excess > 10.0) & (
            ((rel_gr > 0.76) & (g > bg_g * 0.62))
            | ((dist_to_bg < 42.0) & (green_ratio > 1.18))
            | ((green_ratio > 1.95) & (green_excess > 20.0))
            | (floor_zone & (green_ratio > 1.32) & (green_excess > 20.0) & (g < bg_g * 0.94))
        )
        ramp = np.where(
            g > bg_g * 0.62,
            np.clip((rel_gr - 0.74) / 0.14, 0.0, 1.0),
            np.where(
                floor_zone,
                np.clip((green_ratio - 1.30) / 0.16, 0.0, 1.0),
                np.clip((green_ratio - 1.95) / 0.35, 0.0, 1.0),
            ),
        )
        fg_alpha = np.where(is_studio_wall_or_floor, 1.0 - ramp, 1.0).astype(np.float32)
        shadow_mask = (
            ((green_ratio > 1.95) & (g < bg_g * 0.90) & (green_excess > 18.0))
            | (floor_zone & (green_ratio > 1.30) & (g < bg_g * 0.94) & (green_excess > 18.0))
        )
        fg_alpha = np.where(shadow_mask, 0.0, fg_alpha)
    elif is_emerald_skin:
        # Dark carbon-fiber legs/jaw have g < bg_g * 0.64 even when green screen reflection raises green_ratio to ~1.55.
        is_studio_wall_or_floor = in_green_hue & (green_excess > 12.0) & (
            ((rel_gr > 0.78) & (g > bg_g * 0.64))
            | ((dist_to_bg < 42.0) & (green_ratio > 1.18))
            | ((green_ratio > 2.25) & (green_excess > 24.0))
            | (floor_zone & (green_ratio > 1.48) & (green_excess > 24.0) & (g < bg_g * 0.94))
        )
        ramp = np.where(
            g > bg_g * 0.64,
            np.clip((rel_gr - 0.75) / 0.14, 0.0, 1.0),
            np.where(
                floor_zone,
                np.clip((green_ratio - 1.46) / 0.16, 0.0, 1.0),
                np.clip((green_ratio - 2.25) / 0.45, 0.0, 1.0),
            ),
        )
        fg_alpha = np.where(is_studio_wall_or_floor, 1.0 - ramp, 1.0).astype(np.float32)
        shadow_mask = (
            ((green_ratio > 2.15) & (g < bg_g * 0.90) & (green_excess > 22.0))
            | (floor_zone & (green_ratio > 1.48) & (g < bg_g * 0.94) & (green_excess > 24.0))
        )
        fg_alpha = np.where(shadow_mask, 0.0, fg_alpha)
    else:
        ramp = np.clip((green_excess - low_excess) / max(1.0, high_excess - low_excess), 0.0, 1.0)
        fg_alpha = np.where(in_green_hue & (green_excess > low_excess), 1.0 - ramp, 1.0).astype(np.float32)
        shadow_mask = (green_ratio > 1.15) & (g < bg_g * 0.90) & (g > r * 1.22) & (max_rb < 72.0)
        fg_alpha = np.where(shadow_mask, 0.0, fg_alpha)

    fg_alpha *= base_alpha

    # 2. Translucent Glass Dome Preservation (for the 5 Brain-Crab skins)
    if preserve_dome and not is_cyber_crab and h >= 120 and w >= 120:
        if is_emerald_skin:
            # Geometric collar-anchored dome ellipse for milspec-radar (immune to emerald brain chroma overlap)
            x0_s, x1_s = int(w * 0.30), int(w * 0.68)
            y_collar: int | None = None
            x_l: int | None = None
            x_r: int | None = None
            for y_row in range(int(h * 0.36), int(h * 0.66)):
                row_dark = (green_ratio[y_row, x0_s:x1_s] < 1.15) & (
                    g[y_row, x0_s:x1_s] < bg_g[y_row, x0_s:x1_s] - 20.0
                )
                xs_c = np.where(row_dark)[0] + x0_s
                if xs_c.size >= 160:
                    xl, xr = int(np.percentile(xs_c, 2)), int(np.percentile(xs_c, 98))
                    span = xr - xl
                    if span >= 280 and (xs_c.size / max(1, span)) >= 0.58:
                        y_rim = max(0, y_row - 18)
                        rim_dark = (green_ratio[y_rim : y_row + 5, x0_s:x1_s] < 1.18) & (
                            g[y_rim : y_row + 5, x0_s:x1_s] < bg_g[y_rim : y_row + 5, x0_s:x1_s] - 18.0
                        )
                        _, rxs = np.where(rim_dark)
                        rxs = rxs + x0_s
                        if rxs.size >= 40:
                            xl, xr = int(np.percentile(rxs, 2)), int(np.percentile(rxs, 98))
                        y_collar, x_l, x_r = y_row, xl, xr
                        break
            if y_collar is not None and x_l is not None and x_r is not None:
                cx_dome = (x_l + x_r) // 2
                rx_dome = int(round((x_r - x_l) * 0.49))
                cy_dome = int(round(y_collar - rx_dome * 0.22))
                ry_dome = int(round(rx_dome * 1.06))
                dome_cap = np.zeros((h, w), dtype=np.uint8)
                cv2.ellipse(dome_cap, (cx_dome, cy_dome), (rx_dome, ry_dome), 0, 0, 360, 1, -1)
                dome_cap[min(h, y_collar + 22) :, :] = 0
                dome_f = cv2.GaussianBlur(dome_cap.astype(np.float32), (5, 5), 1.2)
                fg_alpha = np.maximum(fg_alpha, dome_f * 0.96)
        elif is_industrial:
            # Anchor dome ellipse to central orange brain core so floating side orb in think_orb never stretches the dome
            brain_core = (
                (r > 130.0) & (r > g * 1.15) & (g > b * 1.2) & (np.arange(h)[:, None] < int(h * 0.56))
            ).astype(np.uint8)
            num_b, _, stats_b, _ = cv2.connectedComponentsWithStats(brain_core, connectivity=8)
            if num_b > 1:
                best_b = 1 + int(np.argmax(stats_b[1:, cv2.CC_STAT_AREA]))
                bx0 = int(stats_b[best_b, cv2.CC_STAT_LEFT])
                bw = int(stats_b[best_b, cv2.CC_STAT_WIDTH])
                by0 = int(stats_b[best_b, cv2.CC_STAT_TOP])
                bh = int(stats_b[best_b, cv2.CC_STAT_HEIGHT])
                cx_dome = bx0 + bw // 2
                rx_dome = int(round(bw * 0.575))
                cy_dome = by0 + int(round(bh * 0.50))
                ry_dome = int(round(bh * 0.61))
                dome_cap = np.zeros((h, w), dtype=np.uint8)
                cv2.ellipse(dome_cap, (cx_dome, cy_dome), (rx_dome, ry_dome), 0, 0, 360, 1, -1)
                dome_cap[min(h, by0 + bh + 18) :, :] = 0
                dome_f = cv2.GaussianBlur(dome_cap.astype(np.float32), (5, 5), 1.2)
                fg_alpha = np.maximum(fg_alpha, dome_f * 0.94)
        else:
            # Convex hull of upper solid foreground restores translucent glass dome alpha floor (0.86)
            solid_fg = (fg_alpha > 0.45).astype(np.uint8)
            ys, xs = np.where(solid_fg > 0)
            if xs.size > 100:
                y_min, y_max = int(ys.min()), int(ys.max())
                y_mid = y_min + int((y_max - y_min) * 0.56)
                upper_pts = np.column_stack([xs[ys <= y_mid], ys[ys <= y_mid]])
                if len(upper_pts) >= 12:
                    hull = cv2.convexHull(upper_pts)
                    hull_mask = np.zeros((h, w), dtype=np.uint8)
                    cv2.fillConvexPoly(hull_mask, hull, 1)
                    in_dome = (hull_mask > 0) & (fg_alpha > 0.12)
                    fg_alpha = np.where(in_dome, np.maximum(fg_alpha, 0.86), fg_alpha)

    # 3. Clean tiny disconnected noise specks while preserving floating stars/orbs >= min_component_area.
    binary_fg = (fg_alpha > 0.15).astype(np.uint8)
    if min_component_area > 1 and np.any(binary_fg):
        num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(binary_fg, connectivity=8)
        if num_labels > 1:
            areas = stats[:, cv2.CC_STAT_AREA]
            keep = areas >= min_component_area
            keep[0] = False
            fg_alpha = np.where(keep[labels], fg_alpha, 0.0)

    # 4. Background Color Unmixing on semi-transparent glass/edge pixels + outer rim despill
    a_safe = np.clip(fg_alpha, 0.25, 1.0)[:, :, None]
    unmixed = (f_rgb - (1.0 - fg_alpha[:, :, None]) * bg_field) / a_safe
    semi = (fg_alpha > 0.05) & (fg_alpha < 0.96)
    out_rgb = np.where(semi[:, :, None], unmixed, f_rgb)

    binary_fg = (fg_alpha > 0.25).astype(np.uint8)
    kernel = np.ones((3, 3), dtype=np.uint8)
    dilated_bg = cv2.dilate((1 - binary_fg).astype(np.uint8), kernel, iterations=2) > 0
    edge_band = dilated_bg if is_emerald_skin else (dilated_bg | (fg_alpha < 0.98))

    r_out = out_rgb[:, :, 0]
    g_out = out_rgb[:, :, 1]
    b_out = out_rgb[:, :, 2]

    # Protect bright cyan holographic projections from despill
    is_cyan_holo = (b_out >= g_out * 0.85) & (b_out > r_out * 1.25)
    limit = 0.5 * (r_out + b_out) + spill_tol
    spill_mask = edge_band & (~is_cyan_holo) & (g_out > limit)
    g_out = np.where(spill_mask, limit, g_out)

    soft_edge = (fg_alpha > 0.01) & (fg_alpha < 0.85) & (~is_cyan_holo) & (g_out > np.maximum(r_out, b_out))
    g_out = np.where(soft_edge, np.minimum(g_out, 0.5 * (r_out + b_out)), g_out)

    if (is_emerald_skin or is_industrial) and h >= 120:
        lower_metal_despill = (
            (np.arange(h)[:, None] > int(h * 0.55))
            & (~is_cyan_holo)
            & (g_out > np.maximum(r_out, b_out) + 4.0)
        )
        g_out = np.where(lower_metal_despill, np.maximum(r_out, b_out) + 2.0, g_out)

    out_rgba = np.stack(
        [
            np.clip(np.round(r_out), 0, 255).astype(np.uint8),
            np.clip(np.round(g_out), 0, 255).astype(np.uint8),
            np.clip(np.round(b_out), 0, 255).astype(np.uint8),
            np.clip(np.round(fg_alpha * 255.0), 0, 255).astype(np.uint8),
        ],
        axis=-1,
    )
    out_rgba[out_rgba[:, :, 3] == 0, :3] = 0
    return Image.fromarray(out_rgba, mode="RGBA")


def compute_stabilized_bbox(
    frames: Sequence[Image.Image],
    padding_ratio: float = 0.08,
    alpha_threshold: int = 12,
) -> tuple[int, int, int, int]:
    """Compute a shared centered square crop box enclosing foreground across all frames."""
    if not frames:
        raise ValueError("frames must not be empty")

    width, height = frames[0].size
    min_x, min_y = width, height
    max_x, max_y = -1, -1

    for frame in frames:
        if frame.size != (width, height):
            raise ValueError(f"All frames must share dimensions {width}x{height}, got {frame.size}")
        alpha = (np.asarray(frame.getchannel("A")) > alpha_threshold).astype(np.uint8)
        if not np.any(alpha):
            continue
        # Ignore distant tiny sparkles/particles when establishing core framing box so mascot stays large & centered.
        num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(alpha, connectivity=8)
        if num_labels > 1:
            areas = stats[1:, cv2.CC_STAT_AREA]
            max_area = int(areas.max()) if areas.size else 0
            core_thresh = max(1, int(max_area * 0.015))
            kept_mask = np.zeros_like(alpha, dtype=bool)
            for lbl in range(1, num_labels):
                if stats[lbl, cv2.CC_STAT_AREA] >= core_thresh:
                    kept_mask |= labels == lbl
            ys, xs = np.where(kept_mask if np.any(kept_mask) else (alpha > 0))
        else:
            ys, xs = np.where(alpha > 0)
        if xs.size == 0:
            continue
        min_x = min(min_x, int(xs.min()))
        min_y = min(min_y, int(ys.min()))
        max_x = max(max_x, int(xs.max()) + 1)
        max_y = max(max_y, int(ys.max()) + 1)

    if max_x <= min_x or max_y <= min_y:
        side = min(width, height)
        cx, cy = width // 2, height // 2
        half = side // 2
        return (cx - half, cy - half, cx - half + side, cy - half + side)

    box_w = max_x - min_x
    box_h = max_y - min_y
    side = int(np.ceil(max(box_w, box_h) * (1.0 + 2.0 * padding_ratio)))
    side = max(side, 16)
    cx = (min_x + max_x) / 2.0
    cy = (min_y + max_y) / 2.0

    left = int(round(cx - side / 2.0))
    top = int(round(cy - side / 2.0))
    return (left, top, left + side, top + side)


def _crop_with_transparent_pad(frame: Image.Image, bbox: tuple[int, int, int, int]) -> Image.Image:
    """Crop frame to bbox, padding outside frame bounds with full transparency."""
    left, top, right, bottom = bbox
    crop_w = right - left
    crop_h = bottom - top
    if left >= 0 and top >= 0 and right <= frame.width and bottom <= frame.height:
        return frame.crop(bbox)

    canvas = Image.new("RGBA", (crop_w, crop_h), (0, 0, 0, 0))
    src_left = max(0, left)
    src_top = max(0, top)
    src_right = min(frame.width, right)
    src_bottom = min(frame.height, bottom)
    if src_right > src_left and src_bottom > src_top:
        patch = frame.crop((src_left, src_top, src_right, src_bottom))
        canvas.paste(patch, (src_left - left, src_top - top))
    return canvas


def normalize_frames(
    frames: Sequence[Image.Image],
    frame_size: int = 160,
    bbox: tuple[int, int, int, int] | None = None,
) -> list[Image.Image]:
    """Crop frames using shared bbox and resize each cleanly to frame_size x frame_size."""
    if not frames:
        raise ValueError("frames must not be empty")
    box = bbox or compute_stabilized_bbox(frames)
    resized: list[Image.Image] = []
    for frame in frames:
        cropped = _crop_with_transparent_pad(frame.convert("RGBA"), box)
        if cropped.size != (frame_size, frame_size):
            cropped = cropped.resize((frame_size, frame_size), Image.Resampling.LANCZOS)
        resized.append(cropped)
    return resized


def build_strip_atlas(
    frames: Sequence[Image.Image],
    frame_size: int = 160,
    bbox: tuple[int, int, int, int] | None = None,
) -> Image.Image:
    """Pack frames horizontally into an (N * frame_size) x frame_size RGBA strip atlas."""
    normalized = normalize_frames(frames, frame_size=frame_size, bbox=bbox)
    atlas = Image.new("RGBA", (len(normalized) * frame_size, frame_size), (0, 0, 0, 0))
    for idx, tile in enumerate(normalized):
        atlas.paste(tile, (idx * frame_size, 0), tile)
    return atlas


def _read_video_clip_frames(
    video_path: Path,
    spec: ClipSpec,
    fps: float,
    skin_id: str = "",
) -> list[Image.Image]:
    """Sample frames from video_path across [start_sec, start_sec + duration_sec) at target fps."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open video file: {video_path}")

    try:
        src_fps = float(cap.get(cv2.CAP_PROP_FPS) or 24.0)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        count = max(1, int(round(spec.duration_sec * fps)))
        step_sec = 1.0 / fps
        out_frames: list[Image.Image] = []

        for idx in range(count):
            ts = spec.start_sec + idx * step_sec
            frame_idx = int(round(ts * src_fps))
            if total_frames > 0:
                frame_idx = max(0, min(total_frames - 1, frame_idx))
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ok, bgr = cap.read()
            if not ok or bgr is None:
                break
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            out_frames.append(chroma_key_and_despill(rgb, skin_id=skin_id))

        if not out_frames:
            raise RuntimeError(f"No frames extracted for clip '{spec.name}' at {spec.start_sec}s")
        return out_frames
    finally:
        cap.release()


def _make_checkerboard(width: int, height: int, tile: int = 12) -> Image.Image:
    """Create a neutral dark/slate checkerboard background for alpha halo inspection."""
    xs = np.arange(width) // tile
    ys = np.arange(height) // tile
    grid = (ys[:, None] + xs[None, :]) & 1
    c1 = np.array([30, 41, 59, 255], dtype=np.uint8)
    c2 = np.array([51, 65, 85, 255], dtype=np.uint8)
    arr = np.where(grid[:, :, None] == 0, c1, c2)
    return Image.fromarray(arr, mode="RGBA")


def build_contact_sheet(
    normalized_by_clip: dict[str, list[Image.Image]],
    manifest_clips: dict[str, dict],
    out_path: Path,
) -> Path:
    """Render a multi-backdrop contact sheet + zoomed leg/silhouette crop to inspect chroma key."""
    sample_size = 128
    pad = 14
    label_w = 180
    cols = 4  # 3 backdrops at representative frame + 1 zoomed leg crop on dark/checker
    row_h = sample_size + 28
    header_h = 48
    clip_names = list(normalized_by_clip.keys())
    sheet_w = label_w + cols * (sample_size + pad) + pad
    sheet_h = header_h + len(clip_names) * (row_h + pad) + pad

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (11, 15, 23, 255))
    draw = ImageDraw.Draw(sheet)

    draw.text((16, 12), "BRAINIACT MASCOT CHROMA-KEY CONTACT SHEET (Dark / Light / Checker / 2x Edge Zoom)", fill=(226, 232, 240, 255))
    headers = ["Dark #0e131e", "Light #f8fafc", "Checkerboard", "2x Silhouette Zoom"]
    for c_idx, title in enumerate(headers):
        hx = label_w + c_idx * (sample_size + pad)
        draw.text((hx, 30), title, fill=(148, 163, 184, 255))

    for r_idx, name in enumerate(clip_names):
        frames = normalized_by_clip[name]
        meta = manifest_clips[name]
        y0 = header_h + r_idx * (row_h + pad)

        draw.rectangle([12, y0, label_w - 14, y0 + sample_size], fill=(17, 24, 39, 255), outline=(51, 65, 85, 255))
        draw.text((22, y0 + 14), name, fill=(56, 189, 248, 255))
        draw.text((22, y0 + 36), f"{meta['frame_count']}f @ {meta['start_sec']}s", fill=(203, 213, 225, 255))
        draw.text((22, y0 + 56), f"atlas: {meta['atlas_bytes']/1024:.1f} KB", fill=(167, 243, 208, 255))
        draw.text((22, y0 + 74), f"anim:  {meta['anim_bytes']/1024:.1f} KB", fill=(253, 224, 71, 255))

        mid_frame = frames[len(frames) // 2].resize((sample_size, sample_size), Image.Resampling.LANCZOS)

        bgs = [
            Image.new("RGBA", (sample_size, sample_size), (14, 19, 30, 255)),
            Image.new("RGBA", (sample_size, sample_size), (248, 250, 252, 255)),
            _make_checkerboard(sample_size, sample_size, tile=10),
        ]
        for c_idx, bg in enumerate(bgs):
            x0 = label_w + c_idx * (sample_size + pad)
            composed = Image.alpha_composite(bg, mid_frame)
            sheet.paste(composed, (x0, y0))
            draw.rectangle([x0, y0, x0 + sample_size - 1, y0 + sample_size - 1], outline=(71, 85, 105, 255))

        # Column 4: 2x bottom-half zoom over checkerboard to verify zero green spill on carbon-fiber legs.
        src_full = frames[len(frames) // 2]
        fw, fh = src_full.size
        crop_box = (fw // 4, int(fh * 0.42), int(fw * 0.75), int(fh * 0.92))
        zoom = src_full.crop(crop_box).resize((sample_size, sample_size), Image.Resampling.NEAREST)
        zoom_composed = Image.alpha_composite(_make_checkerboard(sample_size, sample_size, tile=8), zoom)
        x3 = label_w + 3 * (sample_size + pad)
        sheet.paste(zoom_composed, (x3, y0))
        draw.rectangle([x3, y0, x3 + sample_size - 1, y0 + sample_size - 1], outline=(56, 189, 248, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG")
    return out_path


def _b64_data_uri(path: Path, mime: str) -> str:
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def build_offline_lab_html(manifest: dict, out_dir: Path, lab_path: Path) -> Path:
    """Generate a single-file offline interactive HUD spritesheet lab with zero external assets."""
    payload = {}
    for clip_name, meta in manifest["clips"].items():
        atlas_path = out_dir / meta["atlas_file"]
        anim_path = out_dir / meta["anim_file"]
        payload[clip_name] = {
            **meta,
            "atlas_uri": _b64_data_uri(atlas_path, "image/webp"),
            "anim_uri": _b64_data_uri(anim_path, "image/webp"),
        }

    data_json = json.dumps({"manifest": manifest, "clips": payload}, ensure_ascii=False)

    html = f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Brainiact Mascot Spritesheet Lab (V1.3 Prototype)</title>
<style>
  :root {{
    --bg: #080b11;
    --panel: #0e131e;
    --panel2: #121826;
    --border: #1e293b;
    --cyan: #00f0ff;
    --amber: #ff9d00;
    --green: #00ff9d;
    --rose: #ff0055;
    --text: #e2e8f0;
    --muted: #94a3b8;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
    background: var(--bg); color: var(--text); padding: 18px;
  }}
  .wrap {{ max-width: 1120px; margin: 0 auto; display: grid; grid-template-columns: 380px 1fr; gap: 18px; }}
  @media (max-width: 860px) {{ .wrap {{ grid-template-columns: 1fr; }} }}
  .card {{
    background: var(--panel); border: 1px solid var(--border); padding: 16px; position: relative;
  }}
  .card.chamfer {{
    clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px));
  }}
  .title {{
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
    letter-spacing: .12em; text-transform: uppercase; color: var(--cyan); margin: 0 0 12px;
    display: flex; justify-content: space-between; align-items: center;
  }}
  .stage-box {{
    position: relative; height: 290px; display: flex; align-items: center; justify-content: center;
    border: 1px solid var(--border); overflow: hidden; transition: background .2s ease;
  }}
  .stage-box.bg-dark {{ background: #0e131e; }}
  .stage-box.bg-light {{ background: #f8fafc; color: #0f172a; }}
  .stage-box.bg-checker {{
    background-color: #1e293b;
    background-image: linear-gradient(45deg, #334155 25%, transparent 25%),
      linear-gradient(-45deg, #334155 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #334155 75%),
      linear-gradient(-45deg, transparent 75%, #334155 75%);
    background-size: 20px 20px;
    background-position: 0 0, 0 10px, 10px -10px, -10px 0;
  }}
  .stage-box.bg-neon {{
    background: radial-gradient(circle at center, rgba(0,240,255,.16) 0%, #090d16 70%);
  }}
  .micro-grid {{
    position: absolute; inset: 0; pointer-events: none; opacity: 0;
    background-image:
      linear-gradient(to right, rgba(0,240,255,.07) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(0,240,255,.07) 1px, transparent 1px);
    background-size: 24px 24px;
    transition: opacity .2s ease;
  }}
  .stitch-on .micro-grid {{ opacity: 1; }}
  .reticle {{
    position: absolute; width: 224px; height: 224px; pointer-events: none; opacity: 0; transition: opacity .2s ease;
  }}
  .stitch-on .reticle {{ opacity: 1; }}
  .reticle svg {{ width: 100%; height: 100%; }}
  .reticle .spin {{ transform-origin: 120px 120px; animation: spin 26s linear infinite; }}
  @keyframes spin {{ from {{ transform: rotate(0deg); }} to {{ transform: rotate(360deg); }} }}
  .brackets::before, .brackets::after {{
    content: ""; position: absolute; inset: 10px; pointer-events: none; opacity: 0; transition: opacity .2s;
  }}
  .stitch-on .brackets::before {{
    opacity: 1;
    background:
      linear-gradient(var(--cyan), var(--cyan)) left top / 14px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) left top / 2px 14px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right top / 14px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right top / 2px 14px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) left bottom / 14px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) left bottom / 2px 14px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right bottom / 14px 2px no-repeat,
      linear-gradient(var(--cyan), var(--cyan)) right bottom / 2px 14px no-repeat;
  }}
  #spriteView {{
    position: relative; z-index: 2; image-rendering: auto; cursor: pointer;
    background-repeat: no-repeat;
  }}
  #animView {{
    position: relative; z-index: 2; display: none; object-fit: contain; cursor: pointer;
  }}
  .sync-bar {{
    margin-top: 10px; padding: 8px 10px; background: var(--panel2); border: 1px solid var(--border);
    display: none; align-items: center; justify-content: space-between; gap: 10px;
    font-family: ui-monospace, monospace; font-size: 11px;
  }}
  .stitch-on-wrap .sync-bar {{ display: flex; }}
  .eq {{ display: flex; align-items: flex-end; gap: 3px; height: 18px; }}
  .eq span {{ width: 4px; background: var(--cyan); display: block; transition: height .14s ease, background .2s ease; }}
  .log-bar {{
    margin-top: 8px; padding: 7px 10px; background: #070a0f; border: 1px solid var(--border);
    font-family: ui-monospace, monospace; font-size: 11px; color: var(--green);
    display: none;
  }}
  .stitch-on-wrap .log-bar {{ display: block; }}
  .row {{ display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; align-items: center; }}
  .lbl {{
    font-family: ui-monospace, monospace; font-size: 11px; text-transform: uppercase;
    color: var(--muted); width: 100%; margin-bottom: 2px;
  }}
  button {{
    background: #141c2b; color: var(--text); border: 1px solid #293548; padding: 6px 10px;
    font-size: 12px; cursor: pointer; font-family: ui-monospace, monospace;
  }}
  button:hover {{ border-color: var(--cyan); }}
  button.active {{
    background: rgba(0,240,255,.14); border-color: var(--cyan); color: var(--cyan);
  }}
  input[type=range] {{ accent-color: var(--cyan); width: 180px; }}
  table {{ width: 100%; border-collapse: collapse; font-family: ui-monospace, monospace; font-size: 12px; margin-top: 6px; }}
  th, td {{ border-bottom: 1px solid var(--border); padding: 6px 8px; text-align: left; }}
  th {{ color: var(--muted); font-weight: 600; }}
  .ok {{ color: var(--green); }}
  .warn {{ color: var(--amber); }}
  .pill {{ border: 1px solid var(--border); padding: 2px 6px; font-size: 11px; color: var(--muted); }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card chamfer" id="hudWrap">
    <div class="title">
      <span>HUD COCKPIT // MASCOT LAB</span>
      <span class="pill" id="clipBadge">idle</span>
    </div>
    <div class="stage-box bg-dark brackets" id="stageBox">
      <div class="micro-grid"></div>
      <div class="reticle">
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <g class="spin">
            <circle cx="120" cy="120" r="106" fill="none" stroke="rgba(0,240,255,0.28)" stroke-width="1" stroke-dasharray="6 4"/>
            <circle cx="120" cy="120" r="92" fill="none" stroke="rgba(255,157,0,0.25)" stroke-width="1" stroke-dasharray="2 8"/>
          </g>
          <text x="120" y="14" text-anchor="middle" fill="#00f0ff" font-size="9" font-family="monospace">000°</text>
          <text x="224" y="123" text-anchor="middle" fill="#00f0ff" font-size="9" font-family="monospace">090°</text>
          <text x="120" y="232" text-anchor="middle" fill="#00f0ff" font-size="9" font-family="monospace">180°</text>
          <text x="16" y="123" text-anchor="middle" fill="#00f0ff" font-size="9" font-family="monospace">270°</text>
        </svg>
      </div>
      <div id="spriteView" title="Clique para testar reação Boop"></div>
      <img id="animView" alt="Mascote Animado">
    </div>
    <div class="sync-bar">
      <span>NEURAL SYNCHRONY</span>
      <div class="eq" id="eqBars">
        <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
      <span id="frameTelemetry">F 01/13</span>
    </div>
    <div class="log-bar" id="logBar">&gt; LOG &gt; MASCOT_ATLAS: READY // CLICK MASCOT TO BOOP ▮</div>
  </div>

  <div class="card">
    <div class="title">
      <span>CONTROLES DE VALIDAÇÃO VISUAL</span>
      <span class="pill" id="modeNote">SPRITESHEET STRIP</span>
    </div>

    <div class="row" id="clipBtns">
      <div class="lbl">Clipe / Estado</div>
    </div>

    <div class="row">
      <div class="lbl">Reprodução</div>
      <button id="btnPlay">Pausar</button>
      <button id="btnPrev">◀ Frame</button>
      <button id="btnNext">Frame ▶</button>
      <button id="btnModeLoop" class="active">Loop</button>
      <button id="btnModePing">Ping-Pong</button>
      <button id="btnFormatStrip" class="active">Spritesheet WebP</button>
      <button id="btnFormatAnim">WebP Animado</button>
    </div>

    <div class="row">
      <div class="lbl">Velocidade (FPS): <strong id="fpsVal">8</strong> fps</div>
      <input type="range" id="fpsSlider" min="4" max="16" value="8">
      <span class="pill" id="stepInfo">Frame 1</span>
    </div>

    <div class="row" id="sizeBtns">
      <div class="lbl">Tamanho no HUD</div>
      <button data-size="128">128 px</button>
      <button data-size="148" class="active">148 px</button>
      <button data-size="180">180 px</button>
    </div>

    <div class="row" id="bgBtns">
      <div class="lbl">Fundo &amp; Overlay Stitch</div>
      <button data-bg="bg-dark" class="active">Stitch Dark (#0e131e)</button>
      <button data-bg="bg-light">Aero Light (#f8fafc)</button>
      <button data-bg="bg-checker">Checker Alpha</button>
      <button data-bg="bg-neon">Neon Radial</button>
      <button id="btnStitch">Stitch Reticle + Sync: OFF</button>
    </div>

    <div class="title" style="margin-top:14px;">
      <span>ORÇAMENTO &amp; COMPARATIVO DO PACOTE (&lt; 1 MiB)</span>
      <span class="pill">Meta embutida vs MCP On-Demand</span>
    </div>
    <table>
      <thead>
        <tr><th>Clipe</th><th>Frames</th><th>Spritesheet WebP</th><th>WebP Animado</th></tr>
      </thead>
      <tbody id="budgetRows"></tbody>
      <tfoot id="budgetFoot"></tfoot>
    </table>
    <p style="font-size:12px;color:var(--muted);margin:10px 0 0;">
      Nota de arquitetura: embutir 5 clipes de 1 skin cabe com folga no teto de <code>1 MiB</code>,
      enquanto múltiplas skins escalam via <code>app_get_mascot_atlas(skin)</code> sob demanda via MCP mantendo o HTML base enxuto.
    </p>
  </div>
</div>

<script>
const LAB_DATA = {data_json};
const clipOrder = Object.keys(LAB_DATA.clips);
let activeClip = clipOrder[0];
let autoCycle = false;
let fps = LAB_DATA.manifest.fps || 8;
let playing = true;
let pingPong = false;
let dir = 1;
let frameIdx = 0;
let hudSize = 148;
let formatMode = "strip";
let stitchOn = false;
let timer = null;
let autoStepCount = 0;

const spriteView = document.getElementById("spriteView");
const animView = document.getElementById("animView");
const stageBox = document.getElementById("stageBox");
const hudWrap = document.getElementById("hudWrap");
const clipBtns = document.getElementById("clipBtns");
const eqBars = Array.from(document.querySelectorAll("#eqBars span"));

function renderBudget() {{
  const tbody = document.getElementById("budgetRows");
  const tfoot = document.getElementById("budgetFoot");
  let sumStrip = 0, sumAnim = 0;
  tbody.innerHTML = clipOrder.map(name => {{
    const c = LAB_DATA.clips[name];
    sumStrip += c.atlas_bytes;
    sumAnim += c.anim_bytes;
    return `<tr><td>${{name}}</td><td>${{c.frame_count}}</td><td>${{(c.atlas_bytes/1024).toFixed(1)}} KB</td><td>${{(c.anim_bytes/1024).toFixed(1)}} KB</td></tr>`;
  }}).join("");
  const cls = sumStrip < 350000 ? "ok" : "warn";
  tfoot.innerHTML = `<tr><th>Total (${{clipOrder.length}} clipes)</th><th>-</th><th class="${{cls}}">${{(sumStrip/1024).toFixed(1)}} KB</th><th>${{(sumAnim/1024).toFixed(1)}} KB</th></tr>`;
}}

function setupClips() {{
  for (const name of clipOrder) {{
    const b = document.createElement("button");
    b.textContent = name;
    b.dataset.clip = name;
    b.onclick = () => {{ autoCycle = false; selectClip(name); }};
    clipBtns.appendChild(b);
  }}
  const autoB = document.createElement("button");
  autoB.textContent = "Auto Ciclo";
  autoB.dataset.clip = "__auto__";
  autoB.onclick = () => {{ autoCycle = true; autoStepCount = 0; updateButtons(); }};
  clipBtns.appendChild(autoB);
}}

function selectClip(name) {{
  activeClip = name;
  frameIdx = 0;
  dir = 1;
  applyVisualFrame();
  updateButtons();
}}

function updateButtons() {{
  for (const b of clipBtns.querySelectorAll("button")) {{
    const match = autoCycle ? b.dataset.clip === "__auto__" : b.dataset.clip === activeClip;
    b.classList.toggle("active", match);
  }}
  document.getElementById("clipBadge").textContent = autoCycle ? `auto → ${{activeClip}}` : activeClip;
}}

function applyVisualFrame() {{
  const clip = LAB_DATA.clips[activeClip];
  const n = clip.frame_count;
  frameIdx = Math.max(0, Math.min(n - 1, frameIdx));

  spriteView.style.width = hudSize + "px";
  spriteView.style.height = hudSize + "px";
  animView.style.width = hudSize + "px";
  animView.style.height = hudSize + "px";

  if (formatMode === "strip") {{
    spriteView.style.display = "block";
    animView.style.display = "none";
    spriteView.style.backgroundImage = `url(${{clip.atlas_uri}})`;
    spriteView.style.backgroundSize = `${{n * hudSize}}px ${{hudSize}}px`;
    spriteView.style.backgroundPosition = `${{-frameIdx * hudSize}}px 0px`;
  }} else {{
    spriteView.style.display = "none";
    animView.style.display = "block";
    if (animView.dataset.clip !== activeClip) {{
      animView.src = clip.anim_uri;
      animView.dataset.clip = activeClip;
    }}
  }}

  const padF = String(frameIdx + 1).padStart(2, "0");
  const padN = String(n).padStart(2, "0");
  document.getElementById("stepInfo").textContent = `Frame ${{padF}}/${{padN}}`;
  document.getElementById("frameTelemetry").textContent = `F ${{padF}}/${{padN}}`;
  document.getElementById("logBar").textContent = `> LOG > STATE=${{activeClip.toUpperCase()}} // ${{clip.frame_size}}px @ ${{fps}}FPS ▮`;

  const amp = activeClip === "work_holo" ? 1 : activeClip === "success" ? 0.95 : activeClip === "boop" ? 0.85 : activeClip === "think_orb" ? 0.6 : 0.35;
  eqBars.forEach((bar, i) => {{
    const wave = Math.abs(Math.sin((frameIdx + i * 0.9) * 0.85));
    const h = Math.round(4 + wave * 13 * amp);
    bar.style.height = h + "px";
    bar.style.background = activeClip === "work_holo" ? "var(--amber)" : activeClip === "success" ? "var(--green)" : "var(--cyan)";
  }});
}}

function stepTick() {{
  const clip = LAB_DATA.clips[activeClip];
  const n = clip.frame_count;
  if (n > 1) {{
    if (pingPong) {{
      if (frameIdx + dir >= n || frameIdx + dir < 0) dir *= -1;
      frameIdx += dir;
    }} else {{
      frameIdx = (frameIdx + 1) % n;
    }}
  }}
  if (autoCycle) {{
    autoStepCount++;
    if (autoStepCount >= Math.max(n, fps * 2)) {{
      autoStepCount = 0;
      const nextIdx = (clipOrder.indexOf(activeClip) + 1) % clipOrder.length;
      selectClip(clipOrder[nextIdx]);
      return;
    }}
  }}
  applyVisualFrame();
}}

function restartLoop() {{
  if (timer) clearInterval(timer);
  if (playing) timer = setInterval(stepTick, Math.round(1000 / fps));
}}

document.getElementById("btnPlay").onclick = (e) => {{
  playing = !playing;
  e.target.textContent = playing ? "Pausar" : "Play";
  restartLoop();
}};
document.getElementById("btnPrev").onclick = () => {{
  const n = LAB_DATA.clips[activeClip].frame_count;
  frameIdx = (frameIdx - 1 + n) % n;
  applyVisualFrame();
}};
document.getElementById("btnNext").onclick = () => {{
  const n = LAB_DATA.clips[activeClip].frame_count;
  frameIdx = (frameIdx + 1) % n;
  applyVisualFrame();
}};
document.getElementById("btnModeLoop").onclick = () => {{
  pingPong = false; dir = 1;
  document.getElementById("btnModeLoop").classList.add("active");
  document.getElementById("btnModePing").classList.remove("active");
}};
document.getElementById("btnModePing").onclick = () => {{
  pingPong = true;
  document.getElementById("btnModePing").classList.add("active");
  document.getElementById("btnModeLoop").classList.remove("active");
}};
document.getElementById("btnFormatStrip").onclick = () => {{
  formatMode = "strip";
  document.getElementById("modeNote").textContent = "SPRITESHEET STRIP";
  document.getElementById("btnFormatStrip").classList.add("active");
  document.getElementById("btnFormatAnim").classList.remove("active");
  applyVisualFrame();
}};
document.getElementById("btnFormatAnim").onclick = () => {{
  formatMode = "anim";
  document.getElementById("modeNote").textContent = "ANIMATED WEBP";
  document.getElementById("btnFormatAnim").classList.add("active");
  document.getElementById("btnFormatStrip").classList.remove("active");
  applyVisualFrame();
}};
document.getElementById("fpsSlider").oninput = (e) => {{
  fps = Number(e.target.value);
  document.getElementById("fpsVal").textContent = fps;
  restartLoop();
  applyVisualFrame();
}};
for (const b of document.querySelectorAll("#sizeBtns button")) {{
  b.onclick = () => {{
    hudSize = Number(b.dataset.size);
    for (const o of document.querySelectorAll("#sizeBtns button")) o.classList.remove("active");
    b.classList.add("active");
    applyVisualFrame();
  }};
}}
for (const b of document.querySelectorAll("#bgBtns button[data-bg]")) {{
  b.onclick = () => {{
    stageBox.classList.remove("bg-dark", "bg-light", "bg-checker", "bg-neon");
    stageBox.classList.add(b.dataset.bg);
    for (const o of document.querySelectorAll("#bgBtns button[data-bg]")) o.classList.remove("active");
    b.classList.add("active");
  }};
}}
document.getElementById("btnStitch").onclick = (e) => {{
  stitchOn = !stitchOn;
  stageBox.classList.toggle("stitch-on", stitchOn);
  hudWrap.classList.toggle("stitch-on-wrap", stitchOn);
  e.target.classList.toggle("active", stitchOn);
  e.target.textContent = `Stitch Reticle + Sync: ${{stitchOn ? "ON" : "OFF"}}`;
}};

const triggerBoop = () => {{
  if (clipOrder.includes("boop")) {{
    autoCycle = false;
    selectClip("boop");
  }}
}};
spriteView.onclick = triggerBoop;
animView.onclick = triggerBoop;

renderBudget();
setupClips();
selectClip(activeClip);
restartLoop();
</script>
</body>
</html>
"""
    lab_path.parent.mkdir(parents=True, exist_ok=True)
    lab_path.write_text(html, encoding="utf-8")
    return lab_path


def extract_clips(
    video_path: Path,
    out_dir: Path,
    clips: Sequence[ClipSpec] = DEFAULT_CLIPS,
    frame_size: int = 160,
    fps: float = 8.0,
    quality: int = 78,
    build_lab: bool = True,
    lab_path: Path = DEFAULT_LAB_PATH,
) -> dict:
    """Extract all configured clips from video_path, saving strips, animated WebPs, contact sheet, and lab."""
    out_dir.mkdir(parents=True, exist_ok=True)

    raw_by_clip: dict[str, list[Image.Image]] = {}
    all_raw: list[Image.Image] = []
    for spec in clips:
        extracted = _read_video_clip_frames(video_path, spec, fps=fps)
        raw_by_clip[spec.name] = extracted
        all_raw.extend(extracted)

    # Shared bounding box across all clips keeps mascot center & scale rock-steady across state changes.
    shared_bbox = compute_stabilized_bbox(all_raw, padding_ratio=0.06)

    normalized_by_clip: dict[str, list[Image.Image]] = {}
    manifest_clips: dict[str, dict] = {}
    total_atlas_bytes = 0
    total_anim_bytes = 0
    duration_ms = max(16, int(round(1000.0 / fps)))

    for spec in clips:
        norm_frames = normalize_frames(raw_by_clip[spec.name], frame_size=frame_size, bbox=shared_bbox)
        normalized_by_clip[spec.name] = norm_frames

        atlas_img = build_strip_atlas(norm_frames, frame_size=frame_size, bbox=(0, 0, frame_size, frame_size))
        atlas_file = f"{spec.name}.webp"
        atlas_path = out_dir / atlas_file
        atlas_img.save(atlas_path, format="WEBP", quality=quality, method=6)

        anim_file = f"{spec.name}-anim.webp"
        anim_path = out_dir / anim_file
        norm_frames[0].save(
            anim_path,
            format="WEBP",
            save_all=True,
            append_images=norm_frames[1:],
            duration=duration_ms,
            loop=0,
            quality=quality,
            method=6,
        )

        atlas_bytes = atlas_path.stat().st_size
        anim_bytes = anim_path.stat().st_size
        total_atlas_bytes += atlas_bytes
        total_anim_bytes += anim_bytes

        manifest_clips[spec.name] = {
            "label": spec.label or spec.name,
            "note": spec.note,
            "start_sec": spec.start_sec,
            "duration_sec": spec.duration_sec,
            "frame_count": len(norm_frames),
            "frame_size": frame_size,
            "atlas_file": atlas_file,
            "anim_file": anim_file,
            "atlas_bytes": atlas_bytes,
            "anim_bytes": anim_bytes,
            "width": atlas_img.width,
            "height": atlas_img.height,
            "bbox": list(shared_bbox),
        }

    manifest = {
        "source_video": video_path.name,
        "frame_size": frame_size,
        "fps": fps,
        "quality": quality,
        "shared_bbox": list(shared_bbox),
        "clips": manifest_clips,
        "totals": {
            "atlas_bytes": total_atlas_bytes,
            "anim_bytes": total_anim_bytes,
        },
    }

    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    build_contact_sheet(normalized_by_clip, manifest_clips, out_dir / "preview-contact-sheet.png")
    if build_lab:
        build_offline_lab_html(manifest, out_dir, lab_path)
    return manifest


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Extract transparent mascot spritesheets from green-screen video.")
    parser.add_argument("--video", type=Path, default=DEFAULT_VIDEO, help="Source MP4 video path")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for strips and manifest")
    parser.add_argument("--frame-size", type=int, default=160, help="Square frame size in pixels")
    parser.add_argument("--fps", type=float, default=8.0, help="Sampling frame rate")
    parser.add_argument("--quality", type=int, default=78, help="WebP quality (0-100)")
    parser.add_argument("--clips", type=str, default=None, help="Optional comma-separated clips: name=start:dur,...")
    parser.add_argument("--build-lab", action=argparse.BooleanOptionalAction, default=True, help="Generate offline HTML lab")
    parser.add_argument("--lab-path", type=Path, default=DEFAULT_LAB_PATH, help="Output path for offline HTML lab")
    args = parser.parse_args(argv)

    clips = parse_clip_specs(args.clips)
    manifest = extract_clips(
        video_path=args.video,
        out_dir=args.out_dir,
        clips=clips,
        frame_size=args.frame_size,
        fps=args.fps,
        quality=args.quality,
        build_lab=args.build_lab,
        lab_path=args.lab_path,
    )
    print(json.dumps(manifest["totals"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
