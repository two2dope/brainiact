"""Extract animated spritesheets across all 6 skins from assets/Br41n14c7/_aprovados/
and build a unified multi-skin offline HTML lab (ar-board/mascot-spritesheet-lab.html).
"""
from __future__ import annotations

import base64
from concurrent.futures import ThreadPoolExecutor
import glob
import json
from pathlib import Path
import shutil
from typing import Final

from PIL import Image, ImageDraw

import extract_mascot_spritesheet as ems

SKINS_ORDER: Final[list[tuple[str, str]]] = [
    ("brainiact-neon", "Brainiact Neon"),
    ("obsidian-gold", "Obsidian Gold"),
    ("milspec-radar", "Milspec Radar"),
    ("industrial", "Industrial"),
    ("aero-glass", "Aero Glass"),
    ("cyber-crab", "Cyber Crab"),
]

SCENES_ORDER: Final[list[tuple[str, str, str, float, float]]] = [
    ("idle", "Idle / Respira", "Respiração suave e prontidão", 0.4, 1.5),
    ("work_holo", "Working / Holo", "Projeção de código holográfico", 0.4, 1.75),
    ("think_orb", "Think / Orbe", "Orbe de energia em órbita", 0.4, 1.5),
    ("success", "Success / Yay", "Pinças erguidas em vitória", 0.4, 1.5),
    ("error_alert", "Alert / Guard", "Postura de guarda em alerta", 0.4, 1.5),
]

FRAME_SIZE: Final[int] = 160
FPS: Final[float] = 8.0
QUALITY: Final[int] = 76


def _b64_uri(path: Path) -> str:
    return "data:image/webp;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def build_multi_skin_lab_html(master_manifest: dict, out_base: Path, lab_path: Path) -> Path:
    """Build an interactive offline HTML lab with skin selector (6 skins) and scene selector (5 scenes)."""
    payload_skins: dict[str, dict] = {}
    for skin_id, skin_meta in master_manifest["skins"].items():
        skin_dir = out_base / skin_id
        clips_payload: dict[str, dict] = {}
        for clip_name, cmeta in skin_meta["clips"].items():
            atlas_path = skin_dir / cmeta["atlas_file"]
            anim_path = skin_dir / cmeta["anim_file"]
            clips_payload[clip_name] = {
                **cmeta,
                "atlas_uri": _b64_uri(atlas_path),
                "anim_uri": _b64_uri(anim_path),
            }
        payload_skins[skin_id] = {
            **skin_meta,
            "clips": clips_payload,
        }

    data_json = json.dumps(
        {"manifest": master_manifest, "skins": payload_skins},
        ensure_ascii=False,
    )

    html = f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Brainiact V1.3 — Multi-Skin Animated Spritesheet Lab (6 Skins × 5 Scenes)</title>
<style>
  :root {{
    --bg: #080b11;
    --panel: #0e131e;
    --panel2: #121826;
    --border: #1e293b;
    --cyan: #00f0ff;
    --amber: #fe9d00;
    --green: #0bda50;
    --rose: #ef4444;
    --text: #e2e8f0;
    --muted: #94a3b8;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
    background: var(--bg); color: var(--text); padding: 16px;
  }}
  .wrap {{ max-width: 1220px; margin: 0 auto; display: grid; grid-template-columns: 400px 1fr; gap: 16px; }}
  @media (max-width: 920px) {{ .wrap {{ grid-template-columns: 1fr; }} }}
  .card {{
    background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px; position: relative;
  }}
  .title {{
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px;
    letter-spacing: .1em; text-transform: uppercase; color: var(--cyan); margin: 0 0 10px;
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
  }}
  .stage-box {{
    position: relative; height: 280px; display: flex; align-items: center; justify-content: center;
    border: 1px solid var(--border); border-radius: 10px; overflow: hidden; transition: background .2s ease;
  }}
  .stage-box.bg-dark {{ background: radial-gradient(circle at 50% 54%, rgba(0,240,255,.14) 0%, #090d16 76%); }}
  .stage-box.bg-crab {{ background: radial-gradient(circle at 50% 54%, rgba(254,157,0,.18) 0%, #06090f 74%); }}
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
  .reticle {{
    position: absolute; width: 220px; height: 220px; pointer-events: none; opacity: .75;
  }}
  .reticle svg {{ width: 100%; height: 100%; }}
  .reticle .spin {{ transform-origin: 120px 120px; animation: spin 26s linear infinite; }}
  @keyframes spin {{ from {{ transform: rotate(0deg); }} to {{ transform: rotate(360deg); }} }}
  #spriteView {{
    position: relative; z-index: 2; image-rendering: auto; cursor: pointer;
    background-repeat: no-repeat;
    filter: drop-shadow(0 10px 16px rgba(0,0,0,.6));
  }}
  #animView {{
    position: relative; z-index: 2; display: none; object-fit: contain; cursor: pointer;
    filter: drop-shadow(0 10px 16px rgba(0,0,0,.6));
  }}
  .sync-bar {{
    margin-top: 10px; padding: 7px 10px; background: var(--panel2); border: 1px solid var(--border);
    border-radius: 6px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
    font-family: ui-monospace, monospace; font-size: 11px;
  }}
  .eq {{ display: flex; align-items: flex-end; gap: 3px; height: 16px; }}
  .eq span {{ width: 4px; background: var(--cyan); display: block; transition: height .12s ease; }}
  .log-bar {{
    margin-top: 8px; padding: 7px 10px; background: #070a0f; border: 1px solid var(--border);
    border-left: 3px solid var(--cyan); border-radius: 6px;
    font-family: ui-monospace, monospace; font-size: 11px; color: var(--text);
  }}
  .row {{ display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; align-items: center; }}
  .lbl {{
    font-family: ui-monospace, monospace; font-size: 10px; text-transform: uppercase;
    letter-spacing: .06em; color: var(--muted); width: 100%; margin-bottom: 2px;
  }}
  button {{
    background: #141c2b; color: var(--text); border: 1px solid #293548; border-radius: 5px;
    padding: 5px 9px; font-size: 11px; cursor: pointer; font-family: ui-monospace, monospace;
  }}
  button:hover {{ border-color: var(--cyan); }}
  button.active {{
    background: rgba(0,240,255,.15); border-color: var(--cyan); color: var(--cyan); font-weight: 700;
  }}
  input[type=range] {{ accent-color: var(--cyan); width: 150px; }}
  table {{ width: 100%; border-collapse: collapse; font-family: ui-monospace, monospace; font-size: 11px; margin-top: 6px; }}
  th, td {{ border-bottom: 1px solid var(--border); padding: 5px 7px; text-align: left; }}
  th {{ color: var(--muted); font-weight: 600; }}
  .ok {{ color: var(--green); }}
  .warn {{ color: var(--amber); }}
  .pill {{ border: 1px solid var(--border); border-radius: 4px; padding: 2px 6px; font-size: 10px; color: var(--muted); }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="title">
      <span id="hudTitle">ORBITAL COMMAND DECK</span>
      <span class="pill" id="clipBadge">brainiact-neon · idle</span>
    </div>
    <div class="stage-box bg-dark" id="stageBox">
      <div class="reticle">
        <svg viewBox="0 0 240 240" aria-hidden="true">
          <g class="spin">
            <circle cx="120" cy="120" r="106" fill="none" stroke="rgba(0,240,255,0.26)" stroke-width="1.2" stroke-dasharray="18 10 6 10"/>
            <circle cx="120" cy="120" r="90" fill="none" stroke="rgba(254,157,0,0.22)" stroke-width="1" stroke-dasharray="4 8"/>
          </g>
        </svg>
      </div>
      <div id="spriteView" title="Clique para alternar cena"></div>
      <img id="animView" alt="Mascote Animado">
    </div>
    <div class="sync-bar">
      <span id="skinTag">BRAINIACT NEON</span>
      <div class="eq" id="eqBars">
        <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
      <span id="frameTelemetry">F 01/12</span>
    </div>
    <div class="log-bar" id="logBar">&gt; LOG &gt; SKIN=BRAINIACT-NEON // CLIP=IDLE ▮</div>
  </div>

  <div class="card">
    <div class="title">
      <span>LABORATÓRIO MULTI-SKIN (6 SKINS × 5 CENAS APROVADAS)</span>
      <span class="pill" id="modeNote">SPRITESHEET STRIP</span>
    </div>

    <div class="row" id="skinBtns">
      <div class="lbl">1. Selecionar Skin (6 Skins)</div>
    </div>

    <div class="row" id="clipBtns">
      <div class="lbl">2. Selecionar Cena / Estado (5 Cenas)</div>
    </div>

    <div class="row">
      <div class="lbl">3. Reprodução &amp; Formato</div>
      <button id="btnPlay">Pausar</button>
      <button id="btnPrev">◀ Frame</button>
      <button id="btnNext">Frame ▶</button>
      <button id="btnModeLoop" class="active">Loop</button>
      <button id="btnModePing">Ping-Pong</button>
      <button id="btnFormatStrip" class="active">Spritesheet WebP</button>
      <button id="btnFormatAnim">WebP Animado</button>
    </div>

    <div class="row">
      <div class="lbl">Velocidade: <strong id="fpsVal">8</strong> fps</div>
      <input type="range" id="fpsSlider" min="4" max="16" value="8">
      <span class="pill" id="stepInfo">Frame 1</span>
      <button data-size="128" class="sz-btn">128px</button>
      <button data-size="156" class="sz-btn active">156px (HUD)</button>
      <button data-size="184" class="sz-btn">184px</button>
    </div>

    <div class="row" id="bgBtns">
      <div class="lbl">Fundo da Arena</div>
      <button data-bg="bg-dark" class="active">Command Dark</button>
      <button data-bg="bg-crab">Amber Backlight (Crab)</button>
      <button data-bg="bg-light">Light (#f8fafc)</button>
      <button data-bg="bg-checker">Checker Alpha</button>
    </div>

    <div class="title" style="margin-top:10px;">
      <span>ORÇAMENTO DA SKIN ATIVA &amp; TOTAL DAS 6 SKINS</span>
      <span class="pill" id="totalAllSkinsPill">-</span>
    </div>
    <table>
      <thead>
        <tr><th>Cena</th><th>Origem</th><th>Frames</th><th>Tira WebP</th><th>Anim WebP</th></tr>
      </thead>
      <tbody id="budgetRows"></tbody>
      <tfoot id="budgetFoot"></tfoot>
    </table>
  </div>
</div>

<script>
const LAB = {data_json};
const skinIds = Object.keys(LAB.skins);
let activeSkin = skinIds[0];
let activeClip = "idle";
let fps = LAB.manifest.fps || 8;
let playing = true;
let pingPong = false;
let dir = 1;
let frameIdx = 0;
let hudSize = 156;
let formatMode = "strip";
let timer = null;

const spriteView = document.getElementById("spriteView");
const animView = document.getElementById("animView");
const stageBox = document.getElementById("stageBox");
const skinBtns = document.getElementById("skinBtns");
const clipBtns = document.getElementById("clipBtns");
const eqBars = Array.from(document.querySelectorAll("#eqBars span"));

function initControls() {{
  for (const sid of skinIds) {{
    const s = LAB.skins[sid];
    const b = document.createElement("button");
    b.textContent = `${{s.label}} (${{Object.keys(s.clips).length}})`;
    b.dataset.skin = sid;
    b.onclick = () => selectSkin(sid);
    skinBtns.appendChild(b);
  }}
  const totAll = LAB.manifest.totals.atlas_bytes;
  const totAnim = LAB.manifest.totals.anim_bytes;
  document.getElementById("totalAllSkinsPill").textContent =
    `6 Skins: Tiras=${{(totAll/1024).toFixed(0)}} KB | Anim=${{(totAnim/1024).toFixed(0)}} KB`;
}}

function rebuildClipButtons() {{
  clipBtns.querySelectorAll("button").forEach(b => b.remove());
  const clips = LAB.skins[activeSkin].clips;
  const cnames = Object.keys(clips);
  if (!clips[activeClip]) activeClip = cnames[0];
  for (const cname of cnames) {{
    const b = document.createElement("button");
    b.textContent = cname;
    b.dataset.clip = cname;
    b.onclick = () => selectClip(cname);
    clipBtns.appendChild(b);
  }}
}}

function renderBudget() {{
  const s = LAB.skins[activeSkin];
  const clips = s.clips;
  const tbody = document.getElementById("budgetRows");
  const tfoot = document.getElementById("budgetFoot");
  let sumA = 0, sumW = 0;
  tbody.innerHTML = Object.keys(clips).map(k => {{
    const c = clips[k];
    sumA += c.atlas_bytes;
    sumW += c.anim_bytes;
    return `<tr>
      <td><strong>${{k}}</strong></td>
      <td>${{c.source_video || "-"}}</td>
      <td>${{c.frame_count}}f</td>
      <td class="ok">${{(c.atlas_bytes/1024).toFixed(1)}} KB</td>
      <td>${{(c.anim_bytes/1024).toFixed(1)}} KB</td>
    </tr>`;
  }}).join("");
  tfoot.innerHTML = `<tr>
    <th>Total ${{s.label}}</th>
    <th>${{Object.keys(clips).length}} clipes</th>
    <th>-</th>
    <th class="ok">${{(sumA/1024).toFixed(1)}} KB</th>
    <th>${{(sumW/1024).toFixed(1)}} KB</th>
  </tr>`;
}}

function selectSkin(sid) {{
  activeSkin = sid;
  frameIdx = 0;
  dir = 1;
  rebuildClipButtons();
  renderBudget();
  updateActiveButtons();
  applyFrame();
}}

function selectClip(cname) {{
  activeClip = cname;
  frameIdx = 0;
  dir = 1;
  updateActiveButtons();
  applyFrame();
}}

function updateActiveButtons() {{
  for (const b of skinBtns.querySelectorAll("button")) {{
    b.classList.toggle("active", b.dataset.skin === activeSkin);
  }}
  for (const b of clipBtns.querySelectorAll("button")) {{
    b.classList.toggle("active", b.dataset.clip === activeClip);
  }}
  const s = LAB.skins[activeSkin];
  document.getElementById("hudTitle").textContent =
    activeSkin === "cyber-crab" ? "HEX RETICLE LOCK // MATRIX HUD" : "ORBITAL COMMAND DECK";
  document.getElementById("clipBadge").textContent = `${{activeSkin}} · ${{activeClip}}`;
  document.getElementById("skinTag").textContent = s.label.toUpperCase();
}}

function applyFrame() {{
  const s = LAB.skins[activeSkin];
  const clip = s.clips[activeClip];
  if (!clip) return;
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
    const key = `${{activeSkin}}::${{activeClip}}`;
    if (animView.dataset.key !== key) {{
      animView.src = clip.anim_uri;
      animView.dataset.key = key;
    }}
  }}

  const padF = String(frameIdx + 1).padStart(2, "0");
  const padN = String(n).padStart(2, "0");
  document.getElementById("stepInfo").textContent = `Frame ${{padF}}/${{padN}}`;
  document.getElementById("frameTelemetry").textContent = `F ${{padF}}/${{padN}}`;
  document.getElementById("logBar").textContent =
    `> LOG > SKIN=${{activeSkin.toUpperCase()}} // CLIP=${{activeClip.toUpperCase()}} (${{clip.source_video}}) ▮`;

  eqBars.forEach((bar, i) => {{
    const wave = Math.abs(Math.sin((frameIdx + i * 0.9) * 0.85));
    bar.style.height = Math.round(4 + wave * 11) + "px";
    bar.style.background = activeClip === "error_alert" ? "var(--rose)" : activeClip === "success" ? "var(--green)" : "var(--cyan)";
  }});
}}

function stepTick() {{
  const clip = LAB.skins[activeSkin].clips[activeClip];
  if (!clip) return;
  const n = clip.frame_count;
  if (n > 1) {{
    if (pingPong) {{
      if (frameIdx + dir >= n || frameIdx + dir < 0) dir *= -1;
      frameIdx += dir;
    }} else {{
      frameIdx = (frameIdx + 1) % n;
    }}
  }}
  applyFrame();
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
  const n = LAB.skins[activeSkin].clips[activeClip].frame_count;
  frameIdx = (frameIdx - 1 + n) % n;
  applyFrame();
}};
document.getElementById("btnNext").onclick = () => {{
  const n = LAB.skins[activeSkin].clips[activeClip].frame_count;
  frameIdx = (frameIdx + 1) % n;
  applyFrame();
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
  applyFrame();
}};
document.getElementById("btnFormatAnim").onclick = () => {{
  formatMode = "anim";
  document.getElementById("modeNote").textContent = "ANIMATED WEBP";
  document.getElementById("btnFormatAnim").classList.add("active");
  document.getElementById("btnFormatStrip").classList.remove("active");
  applyFrame();
}};
document.getElementById("fpsSlider").oninput = (e) => {{
  fps = Number(e.target.value);
  document.getElementById("fpsVal").textContent = fps;
  restartLoop();
}};
for (const b of document.querySelectorAll(".sz-btn")) {{
  b.onclick = () => {{
    hudSize = Number(b.dataset.size);
    for (const o of document.querySelectorAll(".sz-btn")) o.classList.remove("active");
    b.classList.add("active");
    applyFrame();
  }};
}}
for (const b of document.querySelectorAll("#bgBtns button[data-bg]")) {{
  b.onclick = () => {{
    stageBox.classList.remove("bg-dark", "bg-crab", "bg-light", "bg-checker");
    stageBox.classList.add(b.dataset.bg);
    for (const o of document.querySelectorAll("#bgBtns button[data-bg]")) o.classList.remove("active");
    b.classList.add("active");
  }};
}}

initControls();
selectSkin(activeSkin);
restartLoop();
</script>
</body>
</html>
"""
    lab_path.parent.mkdir(parents=True, exist_ok=True)
    lab_path.write_text(html, encoding="utf-8")
    return lab_path


def _process_single_skin(skin_id: str, skin_label: str, aprov_base: Path, out_base: Path, duration_ms: int) -> tuple[str, dict, int, int, int]:
    skin_aprov = aprov_base / skin_id
    skin_out = out_base / skin_id
    skin_out.mkdir(parents=True, exist_ok=True)

    normalized_by_clip: dict[str, list[Image.Image]] = {}
    clips_meta: dict[str, dict] = {}
    skin_atlas_bytes = 0
    skin_anim_bytes = 0
    clips_count = 0

    for scene_id, lbl, note, st, dur in SCENES_ORDER:
        pattern = str(skin_aprov / f"{skin_id}__{scene_id}__*.mp4")
        matches = sorted(x for x in glob.glob(pattern) if "__alt_" not in x)
        if not matches:
            continue
        vpath = Path(matches[0])
        spec = ems.ClipSpec(name=scene_id, start_sec=st, duration_sec=dur, label=lbl, note=note)
        raw_frames = ems._read_video_clip_frames(vpath, spec, fps=FPS, skin_id=skin_id)
        bbox = ems.compute_stabilized_bbox(raw_frames, padding_ratio=0.06)
        norm_frames = ems.normalize_frames(raw_frames, frame_size=FRAME_SIZE, bbox=bbox)
        normalized_by_clip[scene_id] = norm_frames

        atlas_img = ems.build_strip_atlas(
            norm_frames,
            frame_size=FRAME_SIZE,
            bbox=(0, 0, FRAME_SIZE, FRAME_SIZE),
        )
        atlas_file = f"{scene_id}.webp"
        atlas_path = skin_out / atlas_file
        atlas_img.save(atlas_path, format="WEBP", quality=QUALITY, method=4)

        anim_file = f"{scene_id}-anim.webp"
        anim_path = skin_out / anim_file
        norm_frames[0].save(
            anim_path,
            format="WEBP",
            save_all=True,
            append_images=norm_frames[1:],
            duration=duration_ms,
            loop=0,
            quality=QUALITY,
            method=3,
        )

        ab = atlas_path.stat().st_size
        anb = anim_path.stat().st_size
        skin_atlas_bytes += ab
        skin_anim_bytes += anb
        clips_count += 1

        clips_meta[scene_id] = {
            "label": lbl,
            "note": note,
            "start_sec": st,
            "duration_sec": dur,
            "frame_count": len(norm_frames),
            "frame_size": FRAME_SIZE,
            "atlas_file": atlas_file,
            "anim_file": anim_file,
            "atlas_bytes": ab,
            "anim_bytes": anb,
            "width": atlas_img.width,
            "height": atlas_img.height,
            "bbox": list(bbox),
            "source_video": vpath.name,
        }

    ems.build_contact_sheet(
        normalized_by_clip,
        clips_meta,
        skin_out / "preview-contact-sheet.png",
    )
    skin_manifest = {
        "skin": skin_id,
        "label": skin_label,
        "frame_size": FRAME_SIZE,
        "fps": FPS,
        "quality": QUALITY,
        "clips": clips_meta,
        "totals": {
            "atlas_bytes": skin_atlas_bytes,
            "anim_bytes": skin_anim_bytes,
        },
    }
    (skin_out / "manifest.json").write_text(
        json.dumps(skin_manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        f"[{skin_id:15s}] {len(clips_meta)} clips | "
        f"atlas={skin_atlas_bytes / 1024:.1f} KB | anim={skin_anim_bytes / 1024:.1f} KB",
        flush=True,
    )
    return skin_id, skin_manifest, skin_atlas_bytes, skin_anim_bytes, clips_count


def sync_runtime_spritesheets(repo_root: Path, out_base: Path | None = None) -> dict[str, int]:
    """Copy lightweight strip .webp files and manifest.json for each skin into assets/spritesheets/<skin>/."""
    src_base = out_base or (repo_root / "ar-board" / "spritesheets")
    dst_base = repo_root / "assets" / "spritesheets"
    if dst_base.exists():
        shutil.rmtree(dst_base)
    dst_base.mkdir(parents=True, exist_ok=True)

    copied_files = 0
    copied_bytes = 0
    for skin_id, _ in SKINS_ORDER:
        skin_src = src_base / skin_id
        manifest_path = skin_src / "manifest.json"
        if not manifest_path.is_file():
            continue
        skin_dst = dst_base / skin_id
        skin_dst.mkdir(parents=True, exist_ok=True)
        manifest_data = json.loads(manifest_path.read_text(encoding="utf-8"))
        runtime_clips: dict[str, dict] = {}
        for clip_name, cmeta in (manifest_data.get("clips") or {}).items():
            atlas_file = cmeta.get("atlas_file") or f"{clip_name}.webp"
            src_atlas = skin_src / atlas_file
            if not src_atlas.is_file():
                continue
            dst_atlas = skin_dst / atlas_file
            shutil.copy2(src_atlas, dst_atlas)
            size = dst_atlas.stat().st_size
            copied_files += 1
            copied_bytes += size
            runtime_clips[clip_name] = {
                "label": cmeta.get("label", clip_name),
                "frame_count": int(cmeta.get("frame_count", 1)),
                "frame_size": int(cmeta.get("frame_size", FRAME_SIZE)),
                "atlas_file": atlas_file,
                "atlas_bytes": size,
            }
        runtime_manifest = {
            "skin": skin_id,
            "label": manifest_data.get("label", skin_id),
            "frame_size": int(manifest_data.get("frame_size", FRAME_SIZE)),
            "fps": float(manifest_data.get("fps", FPS)),
            "clips": runtime_clips,
        }
        dst_manifest = skin_dst / "manifest.json"
        dst_manifest.write_text(
            json.dumps(runtime_manifest, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        copied_files += 1
        copied_bytes += dst_manifest.stat().st_size

    print(
        f"SYNCED RUNTIME SPRITESHEETS -> assets/spritesheets/ "
        f"({copied_files} files, {copied_bytes / 1024:.1f} KB)"
    )
    return {"files": copied_files, "bytes": copied_bytes}


def extract_all_skins(repo_root: Path) -> dict:
    aprov_base = repo_root / "assets" / "Br41n14c7" / "_aprovados"
    out_base = repo_root / "ar-board" / "spritesheets"
    out_base.mkdir(parents=True, exist_ok=True)

    duration_ms = max(16, int(round(1000.0 / FPS)))
    skins_manifest: dict[str, dict] = {}
    grand_atlas_bytes = 0
    grand_anim_bytes = 0
    grand_clips_count = 0

    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [
            pool.submit(_process_single_skin, sid, slabel, aprov_base, out_base, duration_ms)
            for sid, slabel in SKINS_ORDER
        ]
        results = [f.result() for f in futures]

    for skin_id, skin_manifest, ab, anb, cc in results:
        skins_manifest[skin_id] = skin_manifest
        grand_atlas_bytes += ab
        grand_anim_bytes += anb
        grand_clips_count += cc

    master_manifest = {
        "frame_size": FRAME_SIZE,
        "fps": FPS,
        "quality": QUALITY,
        "clip_count": grand_clips_count,
        "skins": skins_manifest,
        "totals": {
            "atlas_bytes": grand_atlas_bytes,
            "anim_bytes": grand_anim_bytes,
        },
    }
    (out_base / "multi-skin-manifest.json").write_text(
        json.dumps(master_manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    lab_path = repo_root / "ar-board" / "mascot-spritesheet-lab.html"
    build_multi_skin_lab_html(master_manifest, out_base, lab_path)
    sync_runtime_spritesheets(repo_root, out_base)
    print(
        f"GRAND TOTAL ({grand_clips_count} clips across 6 skins): "
        f"atlas={grand_atlas_bytes / 1024:.1f} KB | anim={grand_anim_bytes / 1024:.1f} KB"
    )
    return master_manifest


if __name__ == "__main__":
    import sys

    root_dir = Path(__file__).resolve().parent.parent
    if "--sync-only" in sys.argv:
        sync_runtime_spritesheets(root_dir)
    else:
        extract_all_skins(root_dir)
