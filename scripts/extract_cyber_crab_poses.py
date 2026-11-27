"""Extract 8-pose cyber-crab spritesheets (Rodada 3) into transparent 160x160 WebPs.

Processes the 3 selected Rodada 3 pose sheets into:
- Individual 160x160 RGBA WebP sprites (01_idle.webp .. 08_bug_lock.webp)
- Horizontal 1280x160 RGBA atlas strip (atlas-8poses.webp)
- Dark (#0e131e) & Light (#f8fafc) review sheet (contact-sheet-check.png)
- Variant manifest (ar-board/spritesheets/cyber-crab/manifest.json)
- Offline interactive HTML lab (ar-board/cyber-crab-poses-lab.html)
"""
from __future__ import annotations

import argparse
import base64
from collections import deque
from dataclasses import dataclass
import json
from pathlib import Path
from typing import Final

import numpy as np
from PIL import Image, ImageDraw, ImageFont


FRAME_SIZE: Final[int] = 160
MARGIN_RATIO: Final[float] = 0.06
WEBP_QUALITY: Final[int] = 84

POSES: Final[list[dict[str, str]]] = [
    {"id": "idle", "file": "01_idle.webp", "label": "Idle", "note": "Neutral idle"},
    {"id": "hover", "file": "02_hover.webp", "label": "Hover", "note": "Deep breath / hover glow"},
    {"id": "think", "file": "03_think.webp", "label": "Think", "note": "Left-tilt thinking with amber orb"},
    {"id": "code", "file": "04_code.webp", "label": "Code", "note": "Working / typing holographic projection"},
    {"id": "run", "file": "05_run.webp", "label": "Run", "note": "Processing surge"},
    {"id": "harmonic_success", "file": "06_harmonic_success.webp", "label": "Harmonic Success", "note": "Success / claws raised"},
    {"id": "boop", "file": "07_boop.webp", "label": "Boop", "note": "Squash hop reaction"},
    {"id": "bug_lock", "file": "08_bug_lock.webp", "label": "Bug Lock", "note": "Alert guard stance amber-red"},
]


@dataclass(frozen=True)
class VariantSpec:
    variant_id: str
    slug: str
    label: str
    source_rel: str
    cols: int
    rows: int


VARIANTS: Final[list[VariantSpec]] = [
    VariantSpec(
        variant_id="variant_a",
        slug="grid_9b12ee56",
        label="Variant A (Grid 9b12ee56)",
        source_rel="assets/Br41n14c7/rodada3/Robot_character_pose_sheet_grid_9b12ee56.jpg",
        cols=4,
        rows=2,
    ),
    VariantSpec(
        variant_id="variant_b",
        slug="antennas_64e0f706",
        label="Variant B (Antennas 64e0f706)",
        source_rel="assets/Br41n14c7/rodada3/Robot_character_pose_sheet_64e0f706.jpg",
        cols=4,
        rows=2,
    ),
    VariantSpec(
        variant_id="variant_c",
        slug="square_24fae508",
        label="Variant C (Square 24fae508)",
        source_rel="assets/Br41n14c7/rodada3/Robot_character_pose_sheet_24fae508.jpg",
        cols=2,
        rows=4,
    ),
]


def remove_green_chroma_cell(cell: Image.Image) -> Image.Image:
    """Remove chroma-key green background connected to cell borders (plus enclosed key pockets)
    and apply gentle 1-2px despill on non-cyan edges while preserving #00F0FF glow, amber orb,
    and holographic cyan elements.
    """
    rgba = cell.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    h, w, _ = arr.shape

    r = arr[:, :, 0].astype(np.float32)
    g = arr[:, :, 1].astype(np.float32)
    b = arr[:, :, 2].astype(np.float32)

    is_green = (g > 60.0) & (g > r * 1.30) & (g > b * 1.25)
    # Interior pure chroma pockets (e.g. trapped between claws and hologram in 'code' pose)
    is_pure_key_seed = (g > 115.0) & (g > r * 1.80) & (g > b * 1.45)

    bg_mask = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    def push(y: int, x: int) -> None:
        if not bg_mask[y, x] and is_green[y, x]:
            bg_mask[y, x] = True
            queue.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)

    seed_ys, seed_xs = np.where(is_pure_key_seed)
    for sy, sx in zip(seed_ys.tolist(), seed_xs.tolist()):
        if not bg_mask[sy, sx]:
            bg_mask[sy, sx] = True
            queue.append((sy, sx))

    while queue:
        cy, cx = queue.popleft()
        if cy > 0 and not bg_mask[cy - 1, cx] and is_green[cy - 1, cx]:
            bg_mask[cy - 1, cx] = True
            queue.append((cy - 1, cx))
        if cy + 1 < h and not bg_mask[cy + 1, cx] and is_green[cy + 1, cx]:
            bg_mask[cy + 1, cx] = True
            queue.append((cy + 1, cx))
        if cx > 0 and not bg_mask[cy, cx - 1] and is_green[cy, cx - 1]:
            bg_mask[cy, cx - 1] = True
            queue.append((cy, cx - 1))
        if cx + 1 < w and not bg_mask[cy, cx + 1] and is_green[cy, cx + 1]:
            bg_mask[cy, cx + 1] = True
            queue.append((cy, cx + 1))

    arr[bg_mask, 3] = 0

    # 1px and 2px Chebyshev neighborhood around removed background for gentle despill
    near1 = np.zeros((h, w), dtype=bool)
    near2 = np.zeros((h, w), dtype=bool)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dx == 0 and dy == 0:
                continue
            y_src = slice(max(0, -dy), min(h, h - dy))
            x_src = slice(max(0, -dx), min(w, w - dx))
            y_dst = slice(max(0, dy), min(h, h + dy))
            x_dst = slice(max(0, dx), min(w, w + dx))
            near1[y_dst, x_dst] |= bg_mask[y_src, x_src]

    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if dx == 0 and dy == 0:
                continue
            y_src = slice(max(0, -dy), min(h, h - dy))
            x_src = slice(max(0, -dx), min(w, w - dx))
            y_dst = slice(max(0, dy), min(h, h + dy))
            x_dst = slice(max(0, dx), min(w, w + dx))
            near2[y_dst, x_dst] |= bg_mask[y_src, x_src]

    # Protect cyan (#00F0FF) and its bluish-cyan glow falloff from despill
    is_cyan = (b >= 55.0) & (b >= g * 0.78) & (b > r * 1.20)
    max_rb = np.maximum(r, b)

    ring1 = near1 & (~bg_mask) & (~is_cyan) & (g > max_rb)
    ring2 = near2 & (~near1) & (~bg_mask) & (~is_cyan) & (g > max_rb)

    # Strong despill on 1px edge + soft 50% despill on 2px edge
    g_out = arr[:, :, 1].astype(np.float32)
    g_out[ring1] = max_rb[ring1]
    g_out[ring2] = 0.5 * g_out[ring2] + 0.5 * max_rb[ring2]
    arr[:, :, 1] = np.clip(np.round(g_out), 0, 255).astype(np.uint8)

    # Subtle alpha feathering on immediate 1px non-cyan edge pixels that still lean green
    green_fringe = ring1 & (g > max_rb * 1.08)
    if np.any(green_fringe):
        excess = np.clip((g[green_fringe] - max_rb[green_fringe]) / 45.0, 0.0, 0.45)
        arr[green_fringe, 3] = np.clip(np.round(255.0 * (1.0 - excess)), 96, 255).astype(np.uint8)

    return Image.fromarray(arr, mode="RGBA")


def crop_and_resize_square(im: Image.Image, size: int = FRAME_SIZE, margin_ratio: float = MARGIN_RATIO) -> Image.Image:
    """Crop around non-transparent pixels, pad to square with uniform margin, and resize."""
    bbox = im.getbbox()
    if bbox is None:
        return im.resize((size, size), Image.Resampling.LANCZOS)
    cropped = im.crop(bbox)
    cw, ch = cropped.size
    side = max(cw, ch)
    pad = int(round(side * margin_ratio))
    canvas_side = side + 2 * pad
    square = Image.new("RGBA", (canvas_side, canvas_side), (0, 0, 0, 0))
    square.paste(cropped, ((canvas_side - cw) // 2, (canvas_side - ch) // 2))
    return square.resize((size, size), Image.Resampling.LANCZOS)


def build_contact_sheet(
    variant: VariantSpec,
    frames: list[Image.Image],
    out_path: Path,
) -> None:
    """Render an 8-pose review sheet over dark (#0e131e) and light (#f8fafc) backgrounds."""
    cell_w, cell_h = FRAME_SIZE + 16, FRAME_SIZE + 34
    pad_x, pad_y = 16, 16
    header_h = 34
    row_gap = 12
    cols = len(frames)
    width = pad_x * 2 + cols * cell_w
    height = pad_y * 2 + header_h + cell_h * 2 + row_gap

    sheet = Image.new("RGB", (width, height), (8, 11, 17))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    draw.text(
        (pad_x, pad_y + 4),
        f"CYBER-CRAB // {variant.variant_id.upper()} ({variant.slug}) // 8 POSES CHECK ({FRAME_SIZE}x{FRAME_SIZE})",
        fill=(0, 240, 255),
        font=font,
    )

    themes = [
        ("DARK #0E131E", (14, 19, 30), (226, 232, 240), (30, 41, 59)),
        ("LIGHT #F8FAFC", (248, 250, 252), (15, 23, 42), (203, 213, 225)),
    ]

    for row_idx, (theme_name, bg_rgb, fg_rgb, border_rgb) in enumerate(themes):
        y0 = pad_y + header_h + row_idx * (cell_h + row_gap)
        draw.rectangle([pad_x, y0, width - pad_x, y0 + cell_h], fill=bg_rgb, outline=border_rgb)
        for col_idx, (pose, sprite) in enumerate(zip(POSES, frames)):
            x0 = pad_x + col_idx * cell_w
            draw.line([x0, y0, x0, y0 + cell_h], fill=border_rgb, width=1)
            px = x0 + 8
            py = y0 + 22
            sheet.paste(sprite, (px, py), sprite)
            label = f"{col_idx + 1:02d} {pose['id']}"
            draw.text((x0 + 8, y0 + 6), label, fill=fg_rgb, font=font)
        draw.text((width - pad_x - 95, y0 + cell_h - 14), theme_name, fill=fg_rgb, font=font)

    sheet.save(out_path, format="PNG")


def build_lab_html(manifest: dict, embedded_atlases: dict[str, str], out_html: Path) -> None:
    """Write standalone offline HTML lab with all 3 variants embedded as base64 data URIs."""
    lab_payload = {
        "manifest": manifest,
        "atlases": embedded_atlases,
    }
    data_json = json.dumps(lab_payload, ensure_ascii=False)

    html = f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cyber-Crab Rodada 3 — 8-Pose Spritesheet Lab</title>
<style>
  :root {{
    --bg: #080b11;
    --panel: #0e131e;
    --panel2: #121826;
    --border: #1e293b;
    --cyan: #00f0ff;
    --amber: #ff9d00;
    --green: #00ff9d;
    --rose: #ff3b5c;
    --text: #e2e8f0;
    --muted: #94a3b8;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
    background: var(--bg); color: var(--text); padding: 18px;
  }}
  .wrap {{ max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: 400px 1fr; gap: 18px; }}
  @media (max-width: 900px) {{ .wrap {{ grid-template-columns: 1fr; }} }}
  .card {{
    background: var(--panel); border: 1px solid var(--border); padding: 16px; position: relative;
  }}
  .card.chamfer {{
    clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px));
  }}
  .title {{
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
    letter-spacing: .12em; text-transform: uppercase; color: var(--cyan); margin: 0 0 12px;
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
  }}
  .stage-box {{
    position: relative; height: 290px; display: flex; align-items: center; justify-content: center;
    border: 1px solid var(--border); overflow: hidden; transition: background .25s ease;
  }}
  .stage-box.bg-dark {{ background: #0e131e; }}
  .stage-box.bg-light {{ background: #f8fafc; color: #0f172a; }}
  .stage-box.bg-hex {{
    background-color: #090e17;
    background-image:
      radial-gradient(circle at 50% 50%, rgba(0,240,255,.14) 0%, transparent 65%),
      linear-gradient(30deg, #111c2d 12%, transparent 12.5%, transparent 87%, #111c2d 87.5%, #111c2d),
      linear-gradient(150deg, #111c2d 12%, transparent 12.5%, transparent 87%, #111c2d 87.5%, #111c2d),
      linear-gradient(30deg, #111c2d 12%, transparent 12.5%, transparent 87%, #111c2d 87.5%, #111c2d),
      linear-gradient(150deg, #111c2d 12%, transparent 12.5%, transparent 87%, #111c2d 87.5%, #111c2d),
      linear-gradient(60deg, rgba(0,240,255,.06) 25%, transparent 25.5%, transparent 75%, rgba(0,240,255,.06) 75%, rgba(0,240,255,.06)),
      linear-gradient(60deg, rgba(0,240,255,.06) 25%, transparent 25.5%, transparent 75%, rgba(0,240,255,.06) 75%, rgba(0,240,255,.06));
    background-size: 100% 100%, 28px 49px, 28px 49px, 28px 49px, 28px 49px, 28px 49px, 28px 49px;
    background-position: 0 0, 0 0, 0 0, 14px 24.5px, 14px 24.5px, 0 0, 14px 24.5px;
  }}
  .stage-box.bg-checker {{
    background-color: #1e293b;
    background-image: linear-gradient(45deg, #334155 25%, transparent 25%),
      linear-gradient(-45deg, #334155 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #334155 75%),
      linear-gradient(-45deg, transparent 75%, #334155 75%);
    background-size: 20px 20px;
    background-position: 0 0, 0 10px, 10px -10px, -10px 0;
  }}
  .reticle {{
    position: absolute; width: 224px; height: 224px; pointer-events: none; opacity: 0; transition: opacity .2s ease;
  }}
  .stitch-on .reticle {{ opacity: 1; }}
  .reticle svg {{ width: 100%; height: 100%; }}
  .reticle .spin {{ transform-origin: 120px 120px; animation: spin 26s linear infinite; }}
  @keyframes spin {{ from {{ transform: rotate(0deg); }} to {{ transform: rotate(360deg); }} }}
  .brackets::before {{
    content: ""; position: absolute; inset: 10px; pointer-events: none; opacity: 0; transition: opacity .2s;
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
  .stitch-on .brackets::before {{ opacity: 1; }}
  #spriteStage {{
    position: relative; z-index: 2; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
  }}
  #spriteView {{
    background-repeat: no-repeat;
    image-rendering: auto;
    transform-origin: center bottom;
  }}
  #spriteView.breath-on {{
    animation: crabBreath 2.6s ease-in-out infinite;
  }}
  #spriteView.transition-on {{
    transition: transform .22s cubic-bezier(.22,1,.36,1), filter .22s ease, opacity .18s ease;
  }}
  #spriteView.boop-pop {{
    transform: translateY(-10px) scale(1.08, 0.92);
  }}
  #spriteView.pose-swap {{
    opacity: .68;
    transform: scale(0.95);
  }}
  @keyframes crabBreath {{
    0%, 100% {{ transform: translateY(0px) scale(1, 1); }}
    50% {{ transform: translateY(-4px) scale(1.025, 0.985); }}
  }}
  .sync-bar {{
    margin-top: 10px; padding: 8px 10px; background: var(--panel2); border: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    font-family: ui-monospace, monospace; font-size: 11px;
  }}
  .eq {{ display: flex; align-items: flex-end; gap: 3px; height: 18px; }}
  .eq span {{ width: 4px; background: var(--cyan); display: block; transition: height .18s ease, background .2s ease; }}
  .log-bar {{
    margin-top: 8px; padding: 7px 10px; background: #070a0f; border: 1px solid var(--border);
    font-family: ui-monospace, monospace; font-size: 11px; color: var(--green);
  }}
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
  button.alert-active {{
    background: rgba(255,59,92,.16); border-color: var(--rose); color: var(--rose);
  }}
  .strip-preview {{
    margin-top: 12px; padding: 10px; background: #0a0f18; border: 1px solid var(--border);
  }}
  .strip-grid {{
    display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; margin-top: 8px;
  }}
  @media (max-width: 680px) {{ .strip-grid {{ grid-template-columns: repeat(4, 1fr); }} }}
  .strip-cell {{
    border: 1px solid var(--border); background: #0e131e; padding: 4px; cursor: pointer;
    display: flex; flex-direction: column; align-items: center; gap: 4px;
  }}
  .strip-cell.active {{ border-color: var(--cyan); background: rgba(0,240,255,.08); }}
  .strip-cell .thumb {{ width: 56px; height: 56px; background-repeat: no-repeat; }}
  .strip-cell span {{ font-family: ui-monospace, monospace; font-size: 10px; color: var(--muted); text-align: center; }}
  table {{ width: 100%; border-collapse: collapse; font-family: ui-monospace, monospace; font-size: 12px; margin-top: 8px; }}
  th, td {{ border-bottom: 1px solid var(--border); padding: 6px 8px; text-align: left; }}
  th {{ color: var(--muted); font-weight: 600; }}
  .ok {{ color: var(--green); }}
  .pill {{ border: 1px solid var(--border); padding: 2px 6px; font-size: 11px; color: var(--muted); }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card chamfer" id="hudWrap">
    <div class="title">
      <span>CYBER-CRAB // RODADA 3 LAB</span>
      <span class="pill" id="poseBadge">01 idle</span>
    </div>
    <div class="stage-box bg-dark brackets" id="stageBox">
      <div class="reticle">
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <g class="spin">
            <circle cx="120" cy="120" r="106" fill="none" stroke="rgba(0,240,255,0.28)" stroke-width="1" stroke-dasharray="6 4"/>
            <circle cx="120" cy="120" r="92" fill="none" stroke="rgba(255,157,0,0.25)" stroke-width="1" stroke-dasharray="2 8"/>
          </g>
        </svg>
      </div>
      <div id="spriteStage" title="Clique no caranguejo para testar reação Boop">
        <div id="spriteView" class="breath-on transition-on"></div>
      </div>
    </div>
    <div class="sync-bar">
      <span id="variantTag">VARIANT_A</span>
      <div class="eq" id="eqBars">
        <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
      <span id="poseNoteShort">Neutral idle</span>
    </div>
    <div class="log-bar" id="logBar">&gt; SYNAPSE &gt; STATE=IDLE // 160x160 RGBA ▮</div>
  </div>

  <div class="card">
    <div class="title">
      <span>CONTROLES SINÁPTICOS &amp; VARIANTES</span>
      <span class="pill">OFFLINE FILE:// READY</span>
    </div>

    <div class="row" id="variantBtns">
      <div class="lbl">Variante Rodada 3</div>
    </div>

    <div class="row" id="poseBtns">
      <div class="lbl">8 Estados Sinápticos</div>
    </div>

    <div class="row">
      <div class="lbl">Animação &amp; Transição</div>
      <button id="btnBreath" class="active">Respiração: ON</button>
      <button id="btnTransition" class="active">Transição Suave: ON</button>
      <button id="btnAutoCycle">Auto Ciclo Estados</button>
      <button id="btnTestBoop">Simular Boop!</button>
    </div>

    <div class="row" id="sizeBtns">
      <div class="lbl">Escala no HUD</div>
      <button data-size="128">128 px</button>
      <button data-size="160" class="active">160 px (1:1)</button>
      <button data-size="192">192 px</button>
    </div>

    <div class="row" id="bgBtns">
      <div class="lbl">Fundo &amp; Retícula</div>
      <button data-bg="bg-dark" class="active">Dark (#0e131e)</button>
      <button data-bg="bg-light">Light (#f8fafc)</button>
      <button data-bg="bg-hex">Hex-Matrix</button>
      <button data-bg="bg-checker">Checker Alpha</button>
      <button id="btnStitch">Retícula HUD: OFF</button>
    </div>

    <div class="strip-preview">
      <div class="title" style="margin-bottom:0;">
        <span>TIRA HORIZONTAL (1280×160 // 8 POSES)</span>
        <span class="pill" id="stripBytesPill">-</span>
      </div>
      <div class="strip-grid" id="stripGrid"></div>
    </div>

    <table>
      <thead>
        <tr><th>Variante</th><th>Slug</th><th>Grade</th><th>Atlas 8 Poses</th><th>8 WebPs Indiv.</th></tr>
      </thead>
      <tbody id="variantTable"></tbody>
    </table>
  </div>
</div>

<script>
const LAB_DATA = {data_json};
const manifest = LAB_DATA.manifest;
const poses = manifest.poses;
const variantIds = Object.keys(manifest.variants);

let activeVariant = variantIds[0];
let activePoseIdx = 0;
let hudSize = 160;
let breathOn = true;
let transitionOn = true;
let stitchOn = false;
let autoCycle = false;
let autoTimer = null;
let boopReturnTimer = null;

const spriteView = document.getElementById("spriteView");
const stageBox = document.getElementById("stageBox");
const eqBars = Array.from(document.querySelectorAll("#eqBars span"));

function setupButtons() {{
  const vWrap = document.getElementById("variantBtns");
  for (const vid of variantIds) {{
    const v = manifest.variants[vid];
    const b = document.createElement("button");
    b.textContent = `${{vid}} (${{v.slug}})`;
    b.dataset.variant = vid;
    b.onclick = () => selectVariant(vid);
    vWrap.appendChild(b);
  }}

  const pWrap = document.getElementById("poseBtns");
  poses.forEach((p, idx) => {{
    const b = document.createElement("button");
    b.textContent = `${{idx + 1}}. ${{p.id}}`;
    b.dataset.idx = String(idx);
    b.title = p.note;
    b.onclick = () => {{ stopAutoCycle(); selectPose(idx); }};
    pWrap.appendChild(b);
  }});
}}

function renderTable() {{
  const tbody = document.getElementById("variantTable");
  tbody.innerHTML = variantIds.map(vid => {{
    const v = manifest.variants[vid];
    return `<tr>
      <td><strong>${{vid}}</strong></td>
      <td>${{v.slug}}</td>
      <td>${{v.grid}}</td>
      <td class="ok">${{(v.atlas_bytes / 1024).toFixed(1)}} KB (${{v.atlas_bytes}} B)</td>
      <td>${{(v.frames_total_bytes / 1024).toFixed(1)}} KB</td>
    </tr>`;
  }}).join("");
}}

function renderStripGrid() {{
  const grid = document.getElementById("stripGrid");
  const uri = LAB_DATA.atlases[activeVariant];
  grid.innerHTML = "";
  poses.forEach((p, idx) => {{
    const cell = document.createElement("div");
    cell.className = "strip-cell" + (idx === activePoseIdx ? " active" : "");
    cell.onclick = () => {{ stopAutoCycle(); selectPose(idx); }};
    const thumb = document.createElement("div");
    thumb.className = "thumb";
    thumb.style.backgroundImage = `url(${{uri}})`;
    thumb.style.backgroundSize = `${{8 * 56}}px 56px`;
    thumb.style.backgroundPosition = `${{-idx * 56}}px 0px`;
    const lbl = document.createElement("span");
    lbl.textContent = p.id;
    cell.appendChild(thumb);
    cell.appendChild(lbl);
    grid.appendChild(cell);
  }});
}}

function selectVariant(vid) {{
  activeVariant = vid;
  renderStripGrid();
  applyView(false);
  updateUI();
}}

function selectPose(idx) {{
  const changed = idx !== activePoseIdx;
  activePoseIdx = idx;
  applyView(changed);
  updateUI();
}}

function applyView(animateSwap) {{
  const uri = LAB_DATA.atlases[activeVariant];
  const pose = poses[activePoseIdx];
  spriteView.style.width = hudSize + "px";
  spriteView.style.height = hudSize + "px";
  spriteView.style.backgroundImage = `url(${{uri}})`;
  spriteView.style.backgroundSize = `${{8 * hudSize}}px ${{hudSize}}px`;
  spriteView.style.backgroundPosition = `${{-activePoseIdx * hudSize}}px 0px`;

  if (animateSwap && transitionOn) {{
    spriteView.classList.add("pose-swap");
    setTimeout(() => spriteView.classList.remove("pose-swap"), 110);
  }}

  const eqColor = pose.id === "bug_lock" ? "var(--rose)"
    : pose.id === "think" ? "var(--amber)"
    : pose.id === "harmonic_success" ? "var(--green)"
    : "var(--cyan)";
  const amp = pose.id === "idle" ? 0.35 : pose.id === "hover" ? 0.5 : pose.id === "bug_lock" ? 1.0 : 0.8;
  eqBars.forEach((bar, i) => {{
    const wave = Math.abs(Math.sin((activePoseIdx * 1.3 + i * 0.8)));
    bar.style.height = Math.round(4 + wave * 13 * amp) + "px";
    bar.style.background = eqColor;
  }});

  const v = manifest.variants[activeVariant];
  document.getElementById("poseBadge").textContent = `${{String(activePoseIdx + 1).padStart(2, "0")}} ${{pose.id}}`;
  document.getElementById("variantTag").textContent = `${{activeVariant.toUpperCase()}} // ${{v.slug}}`;
  document.getElementById("poseNoteShort").textContent = pose.note;
  document.getElementById("stripBytesPill").textContent = `${{v.atlas_bytes}} bytes (${{(v.atlas_bytes / 1024).toFixed(1)}} KB)`;
  document.getElementById("logBar").textContent = `> SYNAPSE > ${{activeVariant.toUpperCase()}} :: ${{pose.id.toUpperCase()}} // ${{pose.note}} ▮`;
}}

function updateUI() {{
  for (const b of document.querySelectorAll("#variantBtns button")) {{
    b.classList.toggle("active", b.dataset.variant === activeVariant);
  }}
  for (const b of document.querySelectorAll("#poseBtns button")) {{
    const idx = Number(b.dataset.idx);
    const isBug = poses[idx].id === "bug_lock";
    b.classList.toggle("active", idx === activePoseIdx && !isBug);
    b.classList.toggle("alert-active", idx === activePoseIdx && isBug);
  }}
  document.querySelectorAll(".strip-cell").forEach((el, idx) => {{
    el.classList.toggle("active", idx === activePoseIdx);
  }});
}}

function triggerBoop() {{
  if (boopReturnTimer) clearTimeout(boopReturnTimer);
  const prevIdx = activePoseIdx;
  const boopIdx = poses.findIndex(p => p.id === "boop");
  if (boopIdx >= 0) {{
    selectPose(boopIdx);
    spriteView.classList.add("boop-pop");
    setTimeout(() => spriteView.classList.remove("boop-pop"), 220);
    if (prevIdx !== boopIdx) {{
      boopReturnTimer = setTimeout(() => selectPose(prevIdx), 1100);
    }}
  }}
}}

function stopAutoCycle() {{
  autoCycle = false;
  if (autoTimer) {{ clearInterval(autoTimer); autoTimer = null; }}
  const btn = document.getElementById("btnAutoCycle");
  btn.classList.remove("active");
  btn.textContent = "Auto Ciclo Estados";
}}

document.getElementById("btnBreath").onclick = (e) => {{
  breathOn = !breathOn;
  spriteView.classList.toggle("breath-on", breathOn);
  e.target.classList.toggle("active", breathOn);
  e.target.textContent = `Respiração: ${{breathOn ? "ON" : "OFF"}}`;
}};

document.getElementById("btnTransition").onclick = (e) => {{
  transitionOn = !transitionOn;
  spriteView.classList.toggle("transition-on", transitionOn);
  e.target.classList.toggle("active", transitionOn);
  e.target.textContent = `Transição Suave: ${{transitionOn ? "ON" : "OFF"}}`;
}};

document.getElementById("btnAutoCycle").onclick = (e) => {{
  if (autoCycle) {{
    stopAutoCycle();
    return;
  }}
  autoCycle = true;
  e.target.classList.add("active");
  e.target.textContent = "Auto Ciclo: ON";
  autoTimer = setInterval(() => {{
    selectPose((activePoseIdx + 1) % poses.length);
  }}, 1250);
}};

document.getElementById("btnTestBoop").onclick = triggerBoop;
document.getElementById("spriteStage").onclick = triggerBoop;

for (const b of document.querySelectorAll("#sizeBtns button")) {{
  b.onclick = () => {{
    hudSize = Number(b.dataset.size);
    for (const o of document.querySelectorAll("#sizeBtns button")) o.classList.remove("active");
    b.classList.add("active");
    applyView(false);
  }};
}}

for (const b of document.querySelectorAll("#bgBtns button[data-bg]")) {{
  b.onclick = () => {{
    stageBox.classList.remove("bg-dark", "bg-light", "bg-hex", "bg-checker");
    stageBox.classList.add(b.dataset.bg);
    for (const o of document.querySelectorAll("#bgBtns button[data-bg]")) o.classList.remove("active");
    b.classList.add("active");
  }};
}}

document.getElementById("btnStitch").onclick = (e) => {{
  stitchOn = !stitchOn;
  stageBox.classList.toggle("stitch-on", stitchOn);
  e.target.classList.toggle("active", stitchOn);
  e.target.textContent = `Retícula HUD: ${{stitchOn ? "ON" : "OFF"}}`;
}};

setupButtons();
renderTable();
selectVariant(activeVariant);
</script>
</body>
</html>
"""
    out_html.write_text(html, encoding="utf-8")


def process_all(repo_root: Path) -> dict:
    """Process all 3 Rodada 3 variants and generate sprites, strips, sheets, manifest, and lab."""
    out_base = repo_root / "ar-board" / "spritesheets" / "cyber-crab"
    out_base.mkdir(parents=True, exist_ok=True)

    manifest: dict = {
        "frame_size": FRAME_SIZE,
        "margin_ratio": MARGIN_RATIO,
        "quality": WEBP_QUALITY,
        "poses": POSES,
        "variants": {},
    }
    embedded_atlases: dict[str, str] = {}
    variant_frames_map: dict[str, list[Image.Image]] = {}

    for variant in VARIANTS:
        src_path = repo_root / variant.source_rel
        sheet_img = Image.open(src_path).convert("RGBA")
        w, h = sheet_img.size
        cw, ch = w // variant.cols, h // variant.rows

        variant_dir = out_base / variant.variant_id
        variant_dir.mkdir(parents=True, exist_ok=True)

        frames: list[Image.Image] = []
        frame_records: list[dict[str, object]] = []

        for idx, pose in enumerate(POSES):
            ri, ci = divmod(idx, variant.cols)
            cell = sheet_img.crop((ci * cw, ri * ch, (ci + 1) * cw, (ri + 1) * ch))
            cleaned = remove_green_chroma_cell(cell)
            sprite = crop_and_resize_square(cleaned, size=FRAME_SIZE, margin_ratio=MARGIN_RATIO)
            frames.append(sprite)

            frame_path = variant_dir / pose["file"]
            sprite.save(frame_path, format="WEBP", quality=WEBP_QUALITY, method=6)
            frame_records.append({
                "id": pose["id"],
                "file": pose["file"],
                "bytes": frame_path.stat().st_size,
            })

        variant_frames_map[variant.variant_id] = frames

        atlas = Image.new("RGBA", (FRAME_SIZE * len(frames), FRAME_SIZE), (0, 0, 0, 0))
        for idx, sprite in enumerate(frames):
            atlas.paste(sprite, (idx * FRAME_SIZE, 0))

        atlas_path = variant_dir / "atlas-8poses.webp"
        atlas.save(atlas_path, format="WEBP", quality=WEBP_QUALITY, method=6)
        atlas_bytes = atlas_path.stat().st_size

        contact_path = variant_dir / "contact-sheet-check.png"
        build_contact_sheet(variant, frames, contact_path)

        b64 = base64.b64encode(atlas_path.read_bytes()).decode("ascii")
        embedded_atlases[variant.variant_id] = f"data:image/webp;base64,{b64}"

        manifest["variants"][variant.variant_id] = {
            "slug": variant.slug,
            "label": variant.label,
            "source": variant.source_rel,
            "grid": f"{variant.cols}x{variant.rows}",
            "atlas_file": f"{variant.variant_id}/atlas-8poses.webp",
            "atlas_bytes": atlas_bytes,
            "atlas_size": [atlas.width, atlas.height],
            "contact_sheet": f"{variant.variant_id}/contact-sheet-check.png",
            "frames": frame_records,
            "frames_total_bytes": sum(int(fr["bytes"]) for fr in frame_records),
        }

    # Build Hybrid Production Variant (Variant B base + Pose 04 'code' from C + Pose 06 'harmonic_success' from A)
    if {"variant_a", "variant_b", "variant_c"}.issubset(variant_frames_map.keys()):
        hybrid_spec = VariantSpec(
            variant_id="hybrid_prod",
            slug="b_codeC_harmA",
            label="Hybrid Prod (B + code:C + harmonic:A)",
            source_rel="variant_b + code:variant_c + harmonic_success:variant_a",
            cols=8,
            rows=1,
        )
        hybrid_dir = out_base / hybrid_spec.variant_id
        hybrid_dir.mkdir(parents=True, exist_ok=True)
        hybrid_frames: list[Image.Image] = []
        hybrid_records: list[dict[str, object]] = []

        for idx, pose in enumerate(POSES):
            if pose["id"] == "code":
                chosen = variant_frames_map["variant_c"][idx]
            elif pose["id"] == "harmonic_success":
                chosen = variant_frames_map["variant_a"][idx]
            else:
                chosen = variant_frames_map["variant_b"][idx]
            hybrid_frames.append(chosen)
            frame_path = hybrid_dir / pose["file"]
            chosen.save(frame_path, format="WEBP", quality=WEBP_QUALITY, method=6)
            hybrid_records.append({
                "id": pose["id"],
                "file": pose["file"],
                "bytes": frame_path.stat().st_size,
            })

        hybrid_atlas = Image.new("RGBA", (FRAME_SIZE * len(hybrid_frames), FRAME_SIZE), (0, 0, 0, 0))
        for idx, sprite in enumerate(hybrid_frames):
            hybrid_atlas.paste(sprite, (idx * FRAME_SIZE, 0))

        hybrid_atlas_path = hybrid_dir / "atlas-8poses.webp"
        hybrid_atlas.save(hybrid_atlas_path, format="WEBP", quality=WEBP_QUALITY, method=6)
        hybrid_atlas_bytes = hybrid_atlas_path.stat().st_size

        # Copy to production UI assets
        ui_skins_dir = repo_root / "ui" / "src" / "assets" / "skins"
        ui_skins_dir.mkdir(parents=True, exist_ok=True)
        prod_atlas_path = ui_skins_dir / "cyber-crab-8poses.webp"
        hybrid_atlas.save(prod_atlas_path, format="WEBP", quality=WEBP_QUALITY, method=6)

        hybrid_contact_path = hybrid_dir / "contact-sheet-check.png"
        build_contact_sheet(hybrid_spec, hybrid_frames, hybrid_contact_path)

        b64_h = base64.b64encode(hybrid_atlas_path.read_bytes()).decode("ascii")
        embedded_atlases[hybrid_spec.variant_id] = f"data:image/webp;base64,{b64_h}"

        manifest["variants"][hybrid_spec.variant_id] = {
            "slug": hybrid_spec.slug,
            "label": hybrid_spec.label,
            "source": hybrid_spec.source_rel,
            "grid": "8x1",
            "atlas_file": f"{hybrid_spec.variant_id}/atlas-8poses.webp",
            "atlas_bytes": hybrid_atlas_bytes,
            "atlas_size": [hybrid_atlas.width, hybrid_atlas.height],
            "contact_sheet": f"{hybrid_spec.variant_id}/contact-sheet-check.png",
            "frames": hybrid_records,
            "frames_total_bytes": sum(int(fr["bytes"]) for fr in hybrid_records),
        }

    manifest_path = out_base / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    lab_path = repo_root / "ar-board" / "cyber-crab-poses-lab.html"
    build_lab_html(manifest, embedded_atlases, lab_path)
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract 8-pose cyber-crab spritesheets (Rodada 3)")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parent.parent)
    args = parser.parse_args()
    manifest = process_all(args.repo_root)
    for vid, vdata in manifest["variants"].items():
        print(f"{vid} ({vdata['slug']}): atlas-8poses.webp = {vdata['atlas_bytes']} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
