// Gera os 7 SVGs vetoriais animados do README.md em assets/readme/.
// 100% SVG vetorial puro + CSS @keyframes (zero <image>, zero <script>, compativel com CSP do GitHub).
// Uso: node assets/readme/build-readme-svgs.mjs
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = dirname(fileURLToPath(import.meta.url))
const out = name => join(OUT_DIR, name)

const SANS = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", Menlo, monospace'

const esc = s =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const t = (x, y, str, { size = 14, fill = '#e2e8f0', font = SANS, weight = '500', anchor = 'start', extra = '' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${esc(font)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" ${extra}>${esc(str)}</text>`

const BASE_CSS = `
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
    .scene-1 { opacity: 1 !important; }
    .scene-2, .scene-3, .scene-4 { opacity: 0 !important; }
  }
`

function svgDoc(w, h, title, desc, defs, css, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
<style>
${BASE_CSS}
${css}
</style>
<defs>
  <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
    <circle cx="12" cy="12" r="1" fill="#1b263b"/>
  </pattern>
  <linearGradient id="carbon-shell" x1="0%" y1="0%" x2="0%" y2="100%">
    <stop offset="0%" stop-color="#273244"/>
    <stop offset="100%" stop-color="#0b111e"/>
  </linearGradient>
  <linearGradient id="glass-dome" x1="15%" y1="0%" x2="85%" y2="100%">
    <stop offset="0%" stop-color="#ffffff" stop-opacity="0.46"/>
    <stop offset="45%" stop-color="#bae6fd" stop-opacity="0.14"/>
    <stop offset="100%" stop-color="#0f172a" stop-opacity="0.24"/>
  </linearGradient>
  ${defs}
</defs>
<rect width="${w}" height="${h}" rx="12" fill="#070b14"/>
<rect width="${w}" height="${h}" rx="12" fill="url(#dots)"/>
${body}
</svg>
`
}

function brackets(w, h, color = '#1e293b', m = 18, arm = 20) {
  return [
    `M${m} ${m + arm} V${m} H${m + arm}`,
    `M${w - m - arm} ${m} H${w - m} V${m + arm}`,
    `M${m} ${h - m - arm} V${h - m} H${m + arm}`,
    `M${w - m - arm} ${h - m} H${w - m} V${h - m - arm}`,
  ]
    .map(d => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`)
    .join('')
}

// Silhueta vetorial fiel a assets/logo.svg (128x128), parametrizavel por cores e estado.
function brainCrabSvg({
  x = 0,
  y = 0,
  scale = 1,
  lobeLeft = '#00e5ff',
  lobeRight = '#ff007f',
  eyeColor = '#f59e0b',
  accent = '#00f0ff',
  clawLeft = '#00f0ff',
  clawRight = '#ff007f',
  blinkClass = 'eye-blink',
  floatClass = '',
  deadEyes = false,
} = {}) {
  const eyes = deadEyes
    ? `
      <g stroke="#ef4444" stroke-width="2.2" stroke-linecap="round">
        <path d="M44 70 L50 78 M50 70 L44 78"/>
        <path d="M55 70 L61 78 M61 70 L55 78"/>
        <path d="M67 70 L73 78 M73 70 L67 78"/>
        <path d="M78 70 L84 78 M84 70 L78 78"/>
      </g>`
    : `
      <g class="${blinkClass}" style="transform-origin: 64px 74px;">
        <circle cx="46" cy="74" r="4.1" fill="${eyeColor}"/>
        <circle cx="57" cy="74" r="4.9" fill="${eyeColor}"/>
        <circle cx="71" cy="74" r="4.9" fill="${eyeColor}"/>
        <circle cx="82" cy="74" r="4.1" fill="${eyeColor}"/>
        <circle cx="45" cy="72.5" r="1.4" fill="#fef3c7"/>
        <circle cx="55.6" cy="72.2" r="1.7" fill="#fef3c7"/>
        <circle cx="69.6" cy="72.2" r="1.7" fill="#fef3c7"/>
        <circle cx="81" cy="72.5" r="1.4" fill="#fef3c7"/>
      </g>`

  return `
  <g transform="translate(${x} ${y}) scale(${scale})">
    <g class="${floatClass}">
      <g stroke="#090d16" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <path d="M36 74 L21 67 L14 78" stroke="#94a3b8" stroke-width="5.2"/>
        <path d="M36 74 L21 67 L14 78" stroke="#1e293b" stroke-width="2.6"/>
        <path d="M35 83 L19 84 L14 96" stroke="#94a3b8" stroke-width="5.2"/>
        <path d="M35 83 L19 84 L14 96" stroke="#1e293b" stroke-width="2.6"/>
        <path d="M40 91 L26 98 L24 111" stroke="#94a3b8" stroke-width="5.2"/>
        <path d="M40 91 L26 98 L24 111" stroke="#1e293b" stroke-width="2.6"/>
        <path d="M92 74 L107 67 L114 78" stroke="#94a3b8" stroke-width="5.2"/>
        <path d="M92 74 L107 67 L114 78" stroke="#1e293b" stroke-width="2.6"/>
        <path d="M93 83 L109 84 L114 96" stroke="#94a3b8" stroke-width="5.2"/>
        <path d="M93 83 L109 84 L114 96" stroke="#1e293b" stroke-width="2.6"/>
        <path d="M88 91 L102 98 L104 111" stroke="#94a3b8" stroke-width="5.2"/>
        <path d="M88 91 L102 98 L104 111" stroke="#1e293b" stroke-width="2.6"/>
      </g>
      <g stroke="#090d16" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
        <path d="M37 68 C26 62 21 53 23 43 C20 35 23 26 30 22 C31 30 33 35 37 37 C38 30 41 25 46 23 C45 34 40 44 34 49 C36 55 40 60 44 63 Z" fill="url(#carbon-shell)"/>
        <path d="M27 33 C28 38 31 41 35 42" fill="none" stroke="${clawLeft}" stroke-width="1.8"/>
        <path d="M91 68 C102 62 107 53 105 43 C108 35 105 26 98 22 C97 30 95 35 91 37 C90 30 87 25 82 23 C83 34 88 44 94 49 C92 55 88 60 84 63 Z" fill="url(#carbon-shell)"/>
        <path d="M101 33 C100 38 97 41 93 42" fill="none" stroke="${clawRight}" stroke-width="1.8"/>
      </g>
      <path d="M34 62 C34 32 46 16 64 16 C82 16 94 32 94 62 Z" fill="#0b111e" stroke="#090d16" stroke-width="3.5"/>
      <g stroke="#090d16" stroke-width="1.8" stroke-linejoin="round">
        <path d="M63 22 C48 22 40 34 40 56 C40 60 44 62 50 62 L63 62 Z" fill="${lobeLeft}"/>
        <path d="M65 22 C80 22 88 34 88 56 C88 60 84 62 78 62 L65 62 Z" fill="${lobeRight}"/>
      </g>
      <g fill="none" stroke-linecap="round" stroke-width="2">
        <path d="M46 42 C51 37 56 39 59 44" stroke="#ecfeff" stroke-opacity="0.85"/>
        <path d="M45 52 C51 49 56 51 59 55" stroke="#ecfeff" stroke-opacity="0.85"/>
        <path d="M51 31 C55 29 59 31 60 35" stroke="#ecfeff" stroke-opacity="0.85"/>
        <path d="M82 42 C77 37 72 39 69 44" stroke="#fdf2f8" stroke-opacity="0.85"/>
        <path d="M83 52 C77 49 72 51 69 55" stroke="#fdf2f8" stroke-opacity="0.85"/>
        <path d="M77 31 C73 29 69 31 68 35" stroke="#fdf2f8" stroke-opacity="0.85"/>
      </g>
      <path d="M34 62 C34 32 46 16 64 16 C82 16 94 32 94 62 Z" fill="url(#glass-dome)" stroke="#e2e8f0" stroke-width="1.6" stroke-opacity="0.7"/>
      <path d="M42 46 C43 31 50 23 59 21" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-opacity="0.8"/>
      <path d="M32 62 C32 58 37 56 44 56 L84 56 C91 56 96 58 96 62 L94 84 C93 95 80 102 64 102 C48 102 35 95 34 84 Z" fill="url(#carbon-shell)" stroke="#090d16" stroke-width="3.2" stroke-linejoin="round"/>
      <rect x="38" y="63" width="52" height="22" rx="10" fill="#050811" stroke="#475569" stroke-width="1.5"/>
      ${eyes}
      <path d="M50 92 L78 92" stroke="${accent}" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.88"/>
    </g>
  </g>`
}

// ---------------------------------------------------------------------------
// 1. BANNER (1280x400) — Caranguejos com cerebro: do mangue a orbita
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 400

  // Wordmark vetorial pixel-chanfrado BRAINIACT (9 letras em grade 5x7, PX=10)
  const GLYPHS = {
    B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
    N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
    C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
    T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  }
  const PX = 10
  let curX = 68
  let wordmark = ''
  for (const ch of 'BRAINIACT') {
    const g = GLYPHS[ch]
    g.forEach((row, r) => {
      for (let c = 0; c < 5; c++) {
        if (row[c] === '#') {
          const fill = r < 2 ? '#f8fafc' : r < 5 ? '#e2e8f0' : '#bae6fd'
          wordmark += `<rect x="${curX + c * PX}" y="${108 + r * PX}" width="${PX}" height="${PX}" rx="1.5" fill="${fill}"/>`
        }
      }
    })
    curX += 5 * PX + 12
  }
  wordmark += `<rect class="caret-blink" x="${curX}" y="${108 + 5 * PX}" width="16" height="${PX * 2}" rx="2" fill="#ff007f"/>`

  // Raizes de mangue com veios ciberneticos + parabolica na lama emitindo arcos
  const dishX = 768
  const mudY = 352
  const mudAndRoots = `
    <path d="M560 ${mudY} Q630 ${mudY - 10} 720 ${mudY} T920 ${mudY} T1160 ${mudY} L1232 ${mudY} L1232 374 L560 374 Z" fill="#131c2c"/>
    <path d="M584 ${mudY} C590 ${mudY - 46} 618 ${mudY - 70} 638 ${mudY - 114}" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
    <path d="M584 ${mudY} C590 ${mudY - 46} 618 ${mudY - 70} 638 ${mudY - 114}" fill="none" stroke="#00f0ff" stroke-width="1.5" stroke-opacity="0.55" stroke-linecap="round"/>
    <path d="M620 ${mudY} C632 ${mudY - 34} 650 ${mudY - 52} 664 ${mudY - 88}" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
    <path d="M1190 ${mudY} C1180 ${mudY - 44} 1152 ${mudY - 68} 1136 ${mudY - 110}" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
    <path d="M1190 ${mudY} C1180 ${mudY - 44} 1152 ${mudY - 68} 1136 ${mudY - 110}" fill="none" stroke="#ff007f" stroke-width="1.5" stroke-opacity="0.45" stroke-linecap="round"/>
    <rect x="${dishX - 3}" y="${mudY - 86}" width="6" height="84" fill="#64748b"/>
    <rect x="${dishX - 18}" y="${mudY - 6}" width="36" height="7" rx="2" fill="#334155"/>
    <g transform="translate(${dishX} ${mudY - 94}) rotate(56)">
      <path d="M-48 0 A48 36 0 0 0 48 0 Z" fill="#1e293b" stroke="#94a3b8" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="0" cy="0" rx="48" ry="6.5" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.8"/>
      <path d="M0 2 L0 -42" stroke="#94a3b8" stroke-width="2.4"/>
      <circle cx="0" cy="-46" r="5" fill="#00f0ff"/>
    </g>
    <g transform="translate(${dishX + 42} ${mudY - 118}) rotate(-26)">
      <path class="signal-arc arc-1" d="M18 -16 A24 24 0 0 1 18 16" fill="none" stroke="#00f0ff" stroke-width="3.5" stroke-linecap="round"/>
      <path class="signal-arc arc-2" d="M34 -28 A44 44 0 0 1 34 28" fill="none" stroke="#ff007f" stroke-width="3.2" stroke-linecap="round"/>
      <path class="signal-arc arc-3" d="M50 -40 A64 64 0 0 1 50 40" fill="none" stroke="#f59e0b" stroke-width="2.8" stroke-linecap="round"/>
      <path class="signal-arc arc-4" d="M66 -52 A84 84 0 0 1 66 52" fill="none" stroke="#10b981" stroke-width="2.4" stroke-linecap="round"/>
    </g>`

  const heroOrbital = `
    <g transform="translate(1038 196)">
      <circle cx="0" cy="0" r="134" fill="url(#hero-aura)"/>
      <g class="ring-cw" style="transform-origin: 0 0;">
        <circle cx="0" cy="0" r="126" fill="none" stroke="#00f0ff" stroke-width="1.6" stroke-opacity="0.38" stroke-dasharray="42 18 10 18"/>
        <path d="M -88 -88 A 124 124 0 0 1 88 -88" fill="none" stroke="#00f0ff" stroke-width="2.4" stroke-opacity="0.82" stroke-linecap="round"/>
        <path d="M 88 88 A 124 124 0 0 1 -88 88" fill="none" stroke="#ff007f" stroke-width="2" stroke-opacity="0.65" stroke-linecap="round"/>
      </g>
      <g class="ring-ccw" style="transform-origin: 0 0;">
        <circle cx="0" cy="0" r="106" fill="none" stroke="#38bdf8" stroke-width="1.2" stroke-opacity="0.4" stroke-dasharray="16 14 4 14"/>
        <circle cx="0" cy="-106" r="3.5" fill="#00f0ff"/>
        <circle cx="0" cy="106" r="3" fill="#ff007f"/>
      </g>
      ${t(0, -138, '000°', { size: 10, font: MONO, fill: '#475569', anchor: 'middle' })}
      ${t(146, 4, '090°', { size: 10, font: MONO, fill: '#475569', anchor: 'middle' })}
      ${t(0, 146, '180°', { size: 10, font: MONO, fill: '#475569', anchor: 'middle' })}
      ${t(-146, 4, '270°', { size: 10, font: MONO, fill: '#475569', anchor: 'middle' })}
    </g>
    ${brainCrabSvg({ x: 924, y: 82, scale: 1.78, floatClass: 'crab-float', blinkClass: 'eye-blink' })}`

  const css = `
    @keyframes caretBlink { 0%,49%{opacity:1} 50%,100%{opacity:0} }
    @keyframes spinCw { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
    @keyframes spinCcw { from{transform:rotate(360deg)} to{transform:rotate(0deg)} }
    @keyframes crabFloat { 0%,100%{transform:translateY(0px)} 50%{transform:translateY(-6px)} }
    @keyframes eyeBlink { 0%,92%,100%{transform:scaleY(1)} 95%{transform:scaleY(0.15)} }
    @keyframes signalPulse { 0%,100%{opacity:0.22} 45%{opacity:0.95} }
    .caret-blink { animation: caretBlink 1.1s steps(1) infinite; }
    .ring-cw { animation: spinCw 22s linear infinite; }
    .ring-ccw { animation: spinCcw 15s linear infinite; }
    .crab-float { animation: crabFloat 4.2s ease-in-out infinite; }
    .eye-blink { animation: eyeBlink 4.6s ease-in-out infinite; }
    .arc-1 { animation: signalPulse 2.4s ease-in-out infinite 0s; }
    .arc-2 { animation: signalPulse 2.4s ease-in-out infinite 0.35s; }
    .arc-3 { animation: signalPulse 2.4s ease-in-out infinite 0.7s; }
    .arc-4 { animation: signalPulse 2.4s ease-in-out infinite 1.05s; }
  `

  const defs = `
    <radialGradient id="hero-aura" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#00f0ff" stop-opacity="0.24"/>
      <stop offset="55%" stop-color="#ff007f" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="#070b14" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lobe-c" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#67f7ff"/><stop offset="100%" stop-color="#0284c7"/>
    </linearGradient>
    <linearGradient id="lobe-m" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ff66b2"/><stop offset="100%" stop-color="#9d174d"/>
    </linearGradient>
  `

  const badge = `
    <rect x="68" y="48" width="468" height="26" rx="6" fill="#0e1726" stroke="#1e293b"/>
    <circle cx="84" cy="61" r="4" fill="#0bda50"/>
    ${t(96, 65, 'GOOGLE ANTIGRAVITY · MCP APP · LIFECYCLE HOOKS · SKILL TRIZ', { size: 11, font: MONO, fill: '#94a3b8', weight: '700' })}
  `

  const body = `
    ${brackets(W, H, '#1e3a5f', 16, 24)}
    ${badge}
    ${wordmark}
    ${t(68, 224, 'Caranguejos com cérebro — do mangue à órbita.', { size: 25, font: SANS, fill: '#f8fafc', weight: '700' })}
    ${t(68, 258, 'Cockpit sináptico, telemetria viva e memória persistente fora do chat.', { size: 16, font: SANS, fill: '#94a3b8' })}
    <line x1="68" y1="290" x2="540" y2="290" stroke="#1e293b" stroke-width="1"/>
    ${t(68, 322, '6 skins 2.5D · 8 estados sinápticos · Caixa Tática (8 abas) · Cofre & Dream', { size: 13, font: MONO, fill: '#38bdf8' })}
    ${t(68, 356, '© 2026 two2Dope · projeto irmão do Claudin (two2dope/claud-in)', { size: 12, font: MONO, fill: '#64748b' })}
    ${mudAndRoots}
    ${heroOrbital}
  `

  writeFileSync(
    out('banner.svg'),
    svgDoc(
      W,
      H,
      'Brainiact: caranguejos com cérebro — do mangue à órbita',
      'Banner do Brainiact com o wordmark técnico, antena parabólica nas raízes do mangue enviando sinal para o caranguejo cibernético com cérebro em órbita.',
      defs,
      css,
      body,
    ),
  )
}

// ---------------------------------------------------------------------------
// 2. COCKPIT (1280x500) — Visao real do painel v1.3 estilo Stageshow
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 500
  const px = 210
  const py = 24
  const pw = 860
  const ph = 452

  const css = `
    @keyframes spinSlow { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
    @keyframes spinRev { from{transform:rotate(360deg)} to{transform:rotate(0deg)} }
    @keyframes radarSweep { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
    @keyframes barPulse { 0%,100%{transform:scaleY(0.45)} 50%{transform:scaleY(1)} }
    @keyframes cursorBlink { 0%,49%{opacity:1} 50%,100%{opacity:0} }
    @keyframes blipPulse { 0%,100%{opacity:0.45} 50%{opacity:1} }
    .orb-cw { animation: spinSlow 18s linear infinite; }
    .orb-ccw { animation: spinRev 12s linear infinite; }
    .radar-sweep { animation: radarSweep 4s linear infinite; transform-origin: 30px 30px; }
    .eq-1 { animation: barPulse 1.1s ease-in-out infinite 0s; transform-origin: bottom; transform-box: fill-box; }
    .eq-2 { animation: barPulse 1.1s ease-in-out infinite 0.2s; transform-origin: bottom; transform-box: fill-box; }
    .eq-3 { animation: barPulse 1.1s ease-in-out infinite 0.4s; transform-origin: bottom; transform-box: fill-box; }
    .eq-4 { animation: barPulse 1.1s ease-in-out infinite 0.6s; transform-origin: bottom; transform-box: fill-box; }
    .eq-5 { animation: barPulse 1.1s ease-in-out infinite 0.8s; transform-origin: bottom; transform-box: fill-box; }
    .console-cur { animation: cursorBlink 1s steps(1) infinite; }
    .blip { animation: blipPulse 2s ease-in-out infinite; }
  `

  const defs = `
    <pattern id="hex" width="24" height="21" patternUnits="userSpaceOnUse">
      <path d="M12 0 L24 6 L24 15 L12 21 L0 15 L0 6 Z" fill="none" stroke="#00f0ff" stroke-opacity="0.08" stroke-width="1"/>
    </pattern>
  `

  const modPod = (x, y, w, h, title, code, accent, inner) => `
    <g transform="translate(${x} ${y})">
      <rect width="${w}" height="${h}" rx="8" fill="#0e1525" stroke="#1e293b"/>
      <rect x="8" y="9" width="3" height="11" rx="1.5" fill="${accent}"/>
      ${t(16, 19, title, { size: 11, font: SANS, fill: '#f8fafc', weight: '700' })}
      ${t(w - 10, 19, code, { size: 10, font: MONO, fill: '#64748b', anchor: 'end' })}
      ${inner}
    </g>`

  const pod1 = modPod(
    px + 18,
    py + 56,
    244,
    92,
    'Contexto',
    'MOD_01',
    '#00f0ff',
    `
      <circle cx="34" cy="54" r="18" fill="none" stroke="#1e293b" stroke-width="4"/>
      <circle cx="34" cy="54" r="18" fill="none" stroke="#00f0ff" stroke-width="4" stroke-dasharray="38 113" transform="rotate(-90 34 54)"/>
      ${t(34, 58, '34%', { size: 10, font: MONO, fill: '#f8fafc', weight: '700', anchor: 'middle' })}
      ${t(64, 52, '340k / 1M', { size: 15, font: MONO, fill: '#f8fafc', weight: '700' })}
      ${t(64, 70, 'Cache 82% · Raio-X', { size: 11, font: MONO, fill: '#94a3b8' })}
      <rect x="16" y="80" width="34" height="4" rx="1" fill="#00f0ff"/>
      <rect x="53" y="80" width="34" height="4" rx="1" fill="#00f0ff"/>
      <rect x="90" y="80" width="34" height="4" rx="1" fill="#1e293b"/>
      <rect x="127" y="80" width="34" height="4" rx="1" fill="#1e293b"/>
      <rect x="164" y="80" width="34" height="4" rx="1" fill="#1e293b"/>
      <rect x="201" y="80" width="30" height="4" rx="1" fill="#1e293b"/>
    `,
  )

  const pod2 = modPod(
    px + 18,
    py + 158,
    244,
    92,
    'Turno',
    'MOD_02',
    '#a855f7',
    `
      <circle cx="34" cy="52" r="16" fill="none" stroke="#1e293b" stroke-width="3.5"/>
      <circle cx="34" cy="52" r="16" fill="none" stroke="#a855f7" stroke-width="3.5" stroke-dasharray="58 100" transform="rotate(-90 34 52)"/>
      ${t(34, 56, '6', { size: 12, font: MONO, fill: '#f8fafc', weight: '700', anchor: 'middle' })}
      ${t(64, 52, '0 erros', { size: 15, font: MONO, fill: '#f8fafc', weight: '700' })}
      <rect x="64" y="61" width="16" height="4" rx="1" fill="#a855f7"/>
      <rect x="83" y="61" width="16" height="4" rx="1" fill="#a855f7"/>
      <rect x="102" y="61" width="16" height="4" rx="1" fill="#a855f7"/>
      <rect x="121" y="61" width="16" height="4" rx="1" fill="#a855f7"/>
      <rect x="140" y="61" width="16" height="4" rx="1" fill="#1e293b"/>
      <rect x="159" y="61" width="16" height="4" rx="1" fill="#1e293b"/>
      <rect x="16" y="72" width="214" height="14" rx="4" fill="#090d16"/>
      ${t(22, 82, '>_ MascotStage.ts', { size: 10, font: MONO, fill: '#94a3b8' })}
    `,
  )

  const pod3 = modPod(
    px + 598,
    py + 56,
    244,
    92,
    'Frota',
    'MOD_03',
    '#0bda50',
    `
      <g transform="translate(14 28)">
        <circle cx="30" cy="30" r="22" fill="none" stroke="#1e293b" stroke-width="1"/>
        <circle cx="30" cy="30" r="13" fill="none" stroke="#1e293b" stroke-width="1"/>
        <line x1="8" y1="30" x2="52" y2="30" stroke="#1e293b" stroke-width="1"/>
        <line x1="30" y1="8" x2="30" y2="52" stroke="#1e293b" stroke-width="1"/>
        <path class="radar-sweep" d="M30 30 L30 8 A22 22 0 0 1 49 19 Z" fill="#0bda50" fill-opacity="0.28"/>
        <circle class="blip" cx="40" cy="21" r="2.6" fill="#0bda50"/>
        <circle class="blip" cx="21" cy="39" r="2.6" fill="#00f0ff"/>
      </g>
      ${t(82, 54, '2 ativos', { size: 15, font: MONO, fill: '#0bda50', weight: '700' })}
      ${t(82, 74, '3 ok · 0 err', { size: 11, font: MONO, fill: '#94a3b8' })}
    `,
  )

  const pod4 = modPod(
    px + 598,
    py + 158,
    244,
    92,
    'Timer',
    'MOD_04',
    '#f59e0b',
    `
      <circle cx="34" cy="52" r="16" fill="none" stroke="#1e293b" stroke-width="3.5"/>
      <circle cx="34" cy="52" r="16" fill="none" stroke="#f59e0b" stroke-width="3.5" stroke-dasharray="76 100" transform="rotate(-90 34 52)"/>
      ${t(64, 52, '18:42', { size: 16, font: MONO, fill: '#f8fafc', weight: '700' })}
      ${t(64, 70, 'Pomodoro · Web Audio', { size: 11, font: MONO, fill: '#94a3b8' })}
      <rect class="eq-1" x="180" y="42" width="4" height="16" rx="1" fill="#f59e0b"/>
      <rect class="eq-2" x="188" y="38" width="4" height="20" rx="1" fill="#f59e0b"/>
      <rect class="eq-3" x="196" y="44" width="4" height="14" rx="1" fill="#f59e0b"/>
      <rect class="eq-4" x="204" y="36" width="4" height="22" rx="1" fill="#f59e0b"/>
      <rect class="eq-5" x="212" y="41" width="4" height="17" rx="1" fill="#f59e0b"/>
    `,
  )

  const arena = `
    <g transform="translate(${px + 276} ${py + 56})">
      <rect width="308" height="194" rx="10" fill="#090d16" stroke="#1e293b"/>
      <rect width="308" height="194" rx="10" fill="url(#hex)"/>
      <path d="M12 26 V12 H26 M282 12 H296 V26 M12 168 V182 H26 M282 182 H296 V168" fill="none" stroke="#00f0ff" stroke-opacity="0.55" stroke-width="1.6"/>
      ${t(14, 24, 'HEX RETICLE LOCK', { size: 9, font: MONO, fill: '#00f0ff', weight: '700' })}
      ${t(294, 24, 'LOCK_ON', { size: 9, font: MONO, fill: '#64748b', anchor: 'end' })}
      <rect x="198" y="160" width="98" height="22" rx="11" fill="#0f172a" stroke="#f59e0b" stroke-opacity="0.65"/>
      <circle cx="211" cy="171" r="3.5" fill="#f59e0b"/>
      ${t(221, 175, 'THINK · 2.5Hz', { size: 9.5, font: MONO, fill: '#fde68a', weight: '700' })}
      <g transform="translate(154 98)">
        <g class="orb-cw" style="transform-origin:0 0;">
          <circle cx="0" cy="0" r="76" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-opacity="0.45" stroke-dasharray="28 14 8 14"/>
        </g>
        <g class="orb-ccw" style="transform-origin:0 0;">
          <circle cx="0" cy="0" r="62" fill="none" stroke="#00f0ff" stroke-width="1.2" stroke-opacity="0.45" stroke-dasharray="14 10"/>
          <circle cx="0" cy="-62" r="2.5" fill="#f59e0b"/>
        </g>
      </g>
      ${brainCrabSvg({ x: 96, y: 40, scale: 0.9, accent: '#f59e0b', eyeColor: '#f59e0b' })}
    </g>`

  const hardwareDeck = `
    <g transform="translate(${px + 18} ${py + 262})">
      <rect width="824" height="72" rx="8" fill="#0e1525" stroke="#1e293b"/>
      <rect x="14" y="14" width="32" height="18" rx="4" fill="#182238"/>
      ${t(30, 27, 'LLM', { size: 10, font: MONO, fill: '#94a3b8', weight: '700', anchor: 'middle' })}
      <rect x="54" y="13" width="136" height="20" rx="5" fill="#090d16" stroke="#334155"/>
      ${t(122, 27, 'Gemini 4 Carbon', { size: 11, font: MONO, fill: '#f8fafc', weight: '700', anchor: 'middle' })}
      ${t(208, 27, '340.200 / 1.000.000', { size: 12, font: MONO, fill: '#e2e8f0' })}
      <rect x="650" y="13" width="56" height="20" rx="5" fill="#062a36" stroke="#00f0ff" stroke-opacity="0.5"/>
      ${t(678, 27, '34.0%', { size: 11, font: MONO, fill: '#00f0ff', weight: '700', anchor: 'middle' })}
      <rect x="714" y="13" width="96" height="20" rx="5" fill="#09291e" stroke="#10b981" stroke-opacity="0.5"/>
      ${t(762, 27, 'Cache 82.4%', { size: 11, font: MONO, fill: '#34d399', weight: '700', anchor: 'middle' })}
      <rect x="14" y="42" width="796" height="6" rx="3" fill="#090d16"/>
      <rect x="14" y="42" width="271" height="6" rx="3" fill="#00f0ff"/>
      <circle cx="20" cy="59" r="3" fill="#38bdf8"/>
      ${t(28, 63, 'IN 61k', { size: 10, font: MONO, fill: '#94a3b8' })}
      <circle cx="94" cy="59" r="3" fill="#10b981"/>
      ${t(102, 63, 'CACHE 279k', { size: 10, font: MONO, fill: '#94a3b8' })}
      <circle cx="192" cy="59" r="3" fill="#f59e0b"/>
      ${t(200, 63, 'OUT 8.4k', { size: 10, font: MONO, fill: '#94a3b8' })}
    </g>`

  const consoleAndFleet = `
    <g transform="translate(${px + 18} ${py + 344})">
      <rect width="824" height="36" rx="8" fill="#090d16" stroke="#38bdf8" stroke-opacity="0.55"/>
      ${t(14, 22, '> LOG >', { size: 11, font: MONO, fill: '#38bdf8', weight: '700' })}
      ${t(74, 22, 'Varredura sináptica · read_file: MascotStage.ts', { size: 12, font: MONO, fill: '#e2e8f0' })}
      <rect class="console-cur" x="458" y="12" width="7" height="14" fill="#00f0ff"/>
    </g>
    <g transform="translate(${px + 18} ${py + 390})">
      <rect width="824" height="44" rx="8" fill="#0e1525" stroke="#1e293b"/>
      <circle cx="18" cy="22" r="4" fill="#0bda50"/>
      ${t(30, 26, 'Frota de Subagentes', { size: 11, font: SANS, fill: '#94a3b8', weight: '700' })}
      <rect x="170" y="11" width="66" height="22" rx="4" fill="#182238"/>
      ${t(203, 26, 'research', { size: 10, font: MONO, fill: '#38bdf8', anchor: 'middle' })}
      ${t(248, 26, 'Mapear referências do painel · flash · 4t', { size: 12, font: MONO, fill: '#e2e8f0' })}
      ${t(808, 26, '2 ativos', { size: 11, font: MONO, fill: '#0bda50', anchor: 'end' })}
    </g>`

  const callout = (lx1, ly1, lx2, ly2, tx, ty, align, title, sub, color) => `
    <path d="M${lx1} ${ly1} L${lx2} ${ly2}" fill="none" stroke="${color}" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="4 3"/>
    <circle cx="${lx1}" cy="${ly1}" r="3.5" fill="${color}"/>
    ${t(tx, ty, title, { size: 12, font: SANS, fill: '#f8fafc', weight: '700', anchor: align })}
    ${t(tx, ty + 16, sub, { size: 11, font: MONO, fill: '#94a3b8', anchor: align })}
  `

  const body = `
    ${brackets(W, H, '#1e293b', 14, 18)}
    <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="12" fill="#090d16" stroke="#334155" stroke-width="1.5"/>
    <rect x="${px + 1}" y="${py + 1}" width="${pw - 2}" height="42" rx="11" fill="#0e1525"/>
    <line x1="${px}" y1="${py + 43}" x2="${px + pw}" y2="${py + 43}" stroke="#1e293b"/>
    <circle cx="${px + 22}" cy="${py + 22}" r="4.5" fill="#00f0ff"/>
    ${t(px + 34, py + 26, 'Brainiact', { size: 13, font: SANS, fill: '#f8fafc', weight: '700' })}
    <rect x="${px + 98}" y="${py + 12}" width="84" height="20" rx="5" fill="#062a36" stroke="#00f0ff" stroke-opacity="0.5"/>
    ${t(px + 140, py + 25, 'MATRIX HUD', { size: 9.5, font: MONO, fill: '#00f0ff', weight: '700', anchor: 'middle' })}
    <rect x="${px + pw - 270}" y="${py + 12}" width="46" height="20" rx="5" fill="#1e293b"/>
    ${t(px + pw - 247, py + 25, 'ADHD', { size: 10, font: MONO, fill: '#38bdf8', anchor: 'middle' })}
    <rect x="${px + pw - 216}" y="${py + 12}" width="46" height="20" rx="5" fill="#2a1f0d"/>
    ${t(px + pw - 193, py + 25, 'Foco', { size: 10, font: MONO, fill: '#f59e0b', anchor: 'middle' })}
    <rect x="${px + pw - 162}" y="${py + 12}" width="116" height="20" rx="5" fill="#090d16" stroke="#334155"/>
    ${t(px + pw - 104, py + 25, 'brainiact (34%)', { size: 10, font: MONO, fill: '#cbd5e1', anchor: 'middle' })}
    <rect x="${px + pw - 38}" y="${py + 12}" width="24" height="20" rx="5" fill="#182238"/>
    ${t(px + pw - 26, py + 25, '📌', { size: 10, font: SANS, fill: '#f8fafc', anchor: 'middle' })}
    ${pod1}
    ${pod2}
    ${arena}
    ${pod3}
    ${pod4}
    ${hardwareDeck}
    ${consoleAndFleet}
    ${callout(px + 18, py + 102, 180, 118, 172, 112, 'end', 'Raio-X /context', 'clique abre consumo', '#00f0ff')}
    ${callout(px + 18, py + 204, 180, 224, 172, 218, 'end', 'Pulso do turno', 'tools, erros e alvo', '#a855f7')}
    ${callout(px + pw - 18, py + 102, 1100, 118, 1108, 112, 'start', 'Radar da frota', 'subagentes sem ruído', '#0bda50')}
    ${callout(px + pw - 18, py + 298, 1100, 318, 1108, 312, 'start', 'Cache Hit real', 'lido via transcript.jsonl', '#34d399')}
  `

  writeFileSync(
    out('cockpit.svg'),
    svgDoc(
      W,
      H,
      'Cockpit Orbital do Brainiact v1.3',
      'Ilustração vetorial do painel do Brainiact mostrando os 4 mostradores laterais, a arena hexagonal central com o mascote e anéis orbitais, o Hardware Deck de tokens e o console tático.',
      defs,
      css,
      body,
    ),
  )
}

// ---------------------------------------------------------------------------
// 3. ESTADOS SINAPTICOS (1280x370) — Grade 4x2 com os 8 estados de core/state.py
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 370
  const states = [
    { id: 'idle', label: 'STANDBY CÓSMICO', hz: '0.8 Hz', color: '#00f0ff', detail: 'Aguardando comando' },
    { id: 'think', label: 'CÓRTEX NEURAL', hz: '2.5 Hz', color: '#f59e0b', detail: 'Analisando contexto' },
    { id: 'read', label: 'VARREDURA', hz: '1.4 Hz', color: '#38bdf8', detail: 'Lendo recurso' },
    { id: 'code', label: 'RECONSTITUIÇÃO', hz: '2.0 Hz', color: '#a855f7', detail: 'Editando código' },
    { id: 'run', label: 'DISPARO ORBITAL', hz: '3.0 Hz', color: '#06b6d4', detail: 'Rodando comando' },
    { id: 'harmonic_success', label: 'SINCRONIA OK', hz: '1.2 Hz', color: '#10b981', detail: 'Turno concluído' },
    { id: 'alert', label: 'ALERTA TÁTICO', hz: '5.0 Hz', color: '#eab308', detail: 'Comando de risco' },
    { id: 'bug_lock', label: 'TRAVA CIRÚRGICA', hz: '4.0 Hz', color: '#ef4444', detail: 'Falha persistente' },
  ]

  const css = `
    @keyframes pulseSoft { 0%,100%{opacity:0.3} 50%{opacity:0.95} }
    @keyframes scanMove { 0%,100%{transform:translateY(-16px)} 50%{transform:translateY(16px)} }
    @keyframes fastSpin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
    @keyframes starPop { 0%,100%{opacity:0.35;transform:scale(0.85)} 50%{opacity:1;transform:scale(1.1)} }
    .st-think { animation: pulseSoft 1.2s ease-in-out infinite; }
    .st-scan { animation: scanMove 1.8s ease-in-out infinite; }
    .st-run { animation: fastSpin 2.2s linear infinite; transform-origin: 0 0; }
    .st-star { animation: starPop 1.8s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
    .st-strobe { animation: pulseSoft 0.6s steps(2) infinite; }
  `

  const stateOverlay = (id, c) => {
    if (id === 'think') {
      return `<g class="st-think" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round">
        <path d="M-20 -38 A26 26 0 0 1 20 -38"/><path d="M-28 -45 A36 36 0 0 1 28 -45" stroke-dasharray="4 4"/>
      </g>`
    }
    if (id === 'read') {
      return `<line class="st-scan" x1="-32" y1="0" x2="32" y2="0" stroke="${c}" stroke-width="2" stroke-opacity="0.9"/>`
    }
    if (id === 'code') {
      return `<g fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-38 -8 L-48 0 L-38 8"/><path d="M38 -8 L48 0 L38 8"/>
      </g>`
    }
    if (id === 'run') {
      return `<circle class="st-run" cx="0" cy="0" r="44" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="22 12 6 12"/>`
    }
    if (id === 'harmonic_success') {
      return `<g fill="${c}">
        <path class="st-star" d="M-38 -30 L-36 -25 L-31 -23 L-36 -21 L-38 -16 L-40 -21 L-45 -23 L-40 -25 Z"/>
        <path class="st-star" d="M38 -30 L40 -25 L45 -23 L40 -21 L38 -16 L36 -21 L31 -23 L36 -25 Z"/>
      </g>`
    }
    if (id === 'alert') {
      return `<g class="st-strobe">
        <circle cx="0" cy="0" r="44" fill="none" stroke="${c}" stroke-width="2.2" stroke-dasharray="6 6"/>
        <rect x="-3" y="-52" width="6" height="14" rx="2" fill="${c}"/>
        <circle cx="0" cy="-33" r="3" fill="${c}"/>
      </g>`
    }
    if (id === 'bug_lock') {
      return `<g class="st-strobe" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round">
        <path d="M-42 -26 V-42 H-26"/><path d="M26 -42 H42 V-26"/>
        <path d="M42 26 V42 H26"/><path d="M-26 42 H-42 V26"/>
      </g>`
    }
    return `<circle cx="0" cy="0" r="42" fill="none" stroke="${c}" stroke-width="1.3" stroke-opacity="0.45" stroke-dasharray="8 8"/>`
  }

  let cards = ''
  const cols = 4
  const cw = 290
  const ch = 128
  const gx = 16
  const gy = 14
  const x0 = 36
  const y0 = 76

  states.forEach((st, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const cx = x0 + col * (cw + gx)
    const cy = y0 + row * (ch + gy)
    cards += `
      <g transform="translate(${cx} ${cy})">
        <rect width="${cw}" height="${ch}" rx="10" fill="#0e1525" stroke="#1e293b"/>
        <rect x="10" y="0" width="${cw - 20}" height="3" rx="1.5" fill="${st.color}"/>
        <g transform="translate(56 64)">
          <circle cx="0" cy="0" r="40" fill="#090d16" stroke="#182238"/>
          ${stateOverlay(st.id, st.color)}
        </g>
        ${brainCrabSvg({
          x: 20,
          y: 28,
          scale: 0.56,
          lobeLeft: st.id === 'bug_lock' ? '#ef4444' : st.color,
          lobeRight: st.id === 'idle' ? '#ff007f' : st.color,
          eyeColor: st.color,
          accent: st.color,
          clawLeft: st.color,
          clawRight: st.color,
          deadEyes: st.id === 'bug_lock',
          blinkClass: '',
        })}
        <rect x="112" y="20" width="70" height="18" rx="4" fill="#090d16" stroke="${st.color}" stroke-opacity="0.5"/>
        ${t(147, 32, st.id, { size: 10, font: MONO, fill: st.color, weight: '700', anchor: 'middle' })}
        ${t(cw - 14, 32, st.hz, { size: 10, font: MONO, fill: '#64748b', anchor: 'end' })}
        ${t(112, 62, st.label, { size: 13, font: SANS, fill: '#f8fafc', weight: '700' })}
        ${t(112, 84, st.detail, { size: 12, font: SANS, fill: '#94a3b8' })}
        <circle cx="117" cy="105" r="3.5" fill="${st.color}"/>
        ${t(127, 109, st.color, { size: 10, font: MONO, fill: '#64748b' })}
      </g>`
  })

  const body = `
    ${brackets(W, H, '#1e293b', 14, 18)}
    ${t(36, 46, 'Oito estados sinápticos reativos aos hooks', { size: 22, font: SANS, fill: '#f8fafc', weight: '700' })}
    ${t(W - 36, 46, 'CORE/STATE.PY · PULSE HZ', { size: 12, font: MONO, fill: '#00f0ff', anchor: 'end' })}
    ${cards}
  `

  writeFileSync(
    out('estados.svg'),
    svgDoc(
      W,
      H,
      'Os oito estados sinápticos do Brainiact',
      'Grade com os 8 estados do mascote: idle, think, read, code, run, harmonic_success, alert e bug_lock.',
      '',
      css,
      body,
    ),
  )
}

// ---------------------------------------------------------------------------
// 4. CONSOLE E ALERTAS (1280x340) — Ciclo de 4 cenas (reduced-motion mostra cena 1)
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 340

  const css = `
    @keyframes cycle4_1 { 0%,23%{opacity:1} 25%,98%{opacity:0} 100%{opacity:1} }
    @keyframes cycle4_2 { 0%,23%{opacity:0} 25%,48%{opacity:1} 50%,100%{opacity:0} }
    @keyframes cycle4_3 { 0%,48%{opacity:0} 50%,73%{opacity:1} 75%,100%{opacity:0} }
    @keyframes cycle4_4 { 0%,73%{opacity:0} 75%,98%{opacity:1} 100%{opacity:0} }
    .scene-1 { opacity: 1; animation: cycle4_1 16s infinite; }
    .scene-2 { opacity: 0; animation: cycle4_2 16s infinite; }
    .scene-3 { opacity: 0; animation: cycle4_3 16s infinite; }
    .scene-4 { opacity: 0; animation: cycle4_4 16s infinite; }
  `

  const scenes = [
    {
      cls: 'scene-1',
      badge: 'READ · MODO OBSERVACIONAL',
      color: '#38bdf8',
      log: 'Varredura sináptica · read_file: context_meter.py',
      pills: ['0 ruído no chat', 'exit 0 fail-open'],
      capTitle: 'Atividade de ferramenta fora do chat',
      capBody: 'Cada tool chamada pelo agente vira telemetria silenciosa no console tático.',
      extraBar: false,
      dead: false,
    },
    {
      cls: 'scene-2',
      badge: 'LIMIAR DE CONTEXTO (50/70/85%)',
      color: '#f59e0b',
      log: 'Contexto em 72% — considere /compact em breve',
      pills: ['Compactar (/compact)', 'Handoff (Novo chat)'],
      capTitle: 'Aviso antes de estourar a janela',
      capBody: 'Lê o transcript.jsonl em tempo real e separa compactação de handoff limpo.',
      extraBar: false,
      dead: false,
    },
    {
      cls: 'scene-3',
      badge: 'ALERTA TÁTICO · RISCO',
      color: '#eab308',
      log: 'Comando de alto risco detectado: git push --force',
      pills: ['Windows + POSIX', 'Permite --force-with-lease'],
      capTitle: 'Sentinela de comandos destrutivos',
      capBody: 'Destaca rm -rf, del /f /s /q, drop table e reset --hard sem impedir seu fluxo.',
      extraBar: false,
      dead: false,
    },
    {
      cls: 'scene-4',
      badge: 'BUG LOCK · TRAVA CIRÚRGICA',
      color: '#ef4444',
      log: 'Falha em run_command: Exit code 1',
      pills: ['Investigar', 'Limpar'],
      capTitle: 'Erro nunca é engolido no turno',
      capBody: 'O estado bug_lock persiste mesmo se outras tools rodarem depois, com prompt pronto.',
      extraBar: true,
      dead: true,
    },
  ]

  let body = `${brackets(W, H, '#1e293b', 14, 18)}`
  body += t(56, 46, 'Console tático e alertas cirúrgicos (4 cenas em ciclo)', { size: 21, font: SANS, fill: '#f8fafc', weight: '700' })

  scenes.forEach((sc, idx) => {
    const dotRow = [0, 1, 2, 3]
      .map(d => `<circle cx="${1160 + d * 18}" cy="40" r="5" fill="${d === idx ? sc.color : '#1e293b'}"/>`)
      .join('')

    const pills = sc.pills
      .map((p, k) => {
        const px = 224 + k * 214
        return `
          <rect x="${px}" y="198" width="200" height="32" rx="6" fill="#0e1525" stroke="${sc.color}" stroke-opacity="0.7"/>
          ${t(px + 100, 218, p, { size: 12, font: MONO, fill: '#f8fafc', weight: '700', anchor: 'middle' })}`
      })
      .join('')

    const extraBar = sc.extraBar
      ? `
        <rect x="224" y="246" width="484" height="44" rx="8" fill="#2a0f14" stroke="#ef4444" stroke-opacity="0.8"/>
        ${t(240, 273, 'BUG LOCK ativo — clique em Investigar para colar o diagnóstico', { size: 12, font: SANS, fill: '#fecaca', weight: '600' })}
      `
      : ''

    body += `
      <g class="${sc.cls}">
        ${dotRow}
        <rect x="56" y="76" width="676" height="228" rx="12" fill="#090d16" stroke="${sc.color}" stroke-opacity="0.65" stroke-width="1.5"/>
        <circle cx="136" cy="184" r="56" fill="#0e1525" stroke="${sc.color}" stroke-opacity="0.45"/>
        ${brainCrabSvg({
          x: 78,
          y: 126,
          scale: 0.9,
          lobeLeft: sc.color,
          lobeRight: sc.dead ? '#ef4444' : '#ff007f',
          eyeColor: sc.color,
          accent: sc.color,
          deadEyes: sc.dead,
          blinkClass: '',
        })}
        <rect x="224" y="96" width="268" height="22" rx="5" fill="#0e1525" stroke="${sc.color}" stroke-opacity="0.5"/>
        ${t(236, 111, sc.badge, { size: 10.5, font: MONO, fill: sc.color, weight: '700' })}
        <rect x="224" y="130" width="484" height="52" rx="8" fill="#0e1525" stroke="${sc.color}" stroke-opacity="0.7"/>
        ${t(238, 161, '> LOG >', { size: 12, font: MONO, fill: sc.color, weight: '700' })}
        ${t(302, 161, sc.log, { size: 13, font: MONO, fill: '#f8fafc' })}
        ${pills}
        ${extraBar}
        ${t(772, 160, sc.capTitle, { size: 24, font: SANS, fill: '#f8fafc', weight: '700' })}
        ${t(772, 198, sc.capBody, { size: 14, font: SANS, fill: '#94a3b8' })}
        ${t(772, 238, 'Botões apenas preenchem ou copiam o prompt.', { size: 12, font: MONO, fill: sc.color })}
        ${t(772, 258, 'O Brainiact nunca envia mensagens nem gasta tokens sozinho.', { size: 12, font: MONO, fill: '#64748b' })}
      </g>`
  })

  writeFileSync(
    out('console-alertas.svg'),
    svgDoc(
      W,
      H,
      'Console tático e alertas do Brainiact',
      'Ciclo animado com 4 cenários: varredura silenciosa de ferramentas, limiar de contexto, comando de risco e trava cirúrgica bug_lock.',
      '',
      css,
      body,
    ),
  )
}

// ---------------------------------------------------------------------------
// 5. CAIXA TATICA (1280x430) — 8 abas com Kubai Icons em ciclo CSS
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 430

  const css = `
    @keyframes cycle4_1 { 0%,23%{opacity:1} 25%,98%{opacity:0} 100%{opacity:1} }
    @keyframes cycle4_2 { 0%,23%{opacity:0} 25%,48%{opacity:1} 50%,100%{opacity:0} }
    @keyframes cycle4_3 { 0%,48%{opacity:0} 50%,73%{opacity:1} 75%,100%{opacity:0} }
    @keyframes cycle4_4 { 0%,73%{opacity:0} 75%,98%{opacity:1} 100%{opacity:0} }
    .scene-1 { opacity: 1; animation: cycle4_1 16s infinite; }
    .scene-2 { opacity: 0; animation: cycle4_2 16s infinite; }
    .scene-3 { opacity: 0; animation: cycle4_3 16s infinite; }
    .scene-4 { opacity: 0; animation: cycle4_4 16s infinite; }
  `

  // Miniaturas vetoriais inspiradas nos 8 Kubai Icons de ui/src/icons/tabIcons.ts
  const tabs = [
    { id: 'acoes', label: 'Ações', color: '#38BDF8', icon: '<path d="M9 1 L11 7 L17 9 L11 11 L9 17 L7 11 L1 9 L7 7 Z" fill="currentColor"/><path d="M16 2 L16.8 4.2 L19 5 L16.8 5.8 L16 8 L15.2 5.8 L13 5 L15.2 4.2 Z" fill="currentColor"/>' },
    { id: 'prompts', label: 'Prompts', color: '#00F0FF', icon: '<path d="M3 3 H17 V13 H9 L5 17 V13 H3 Z" fill="currentColor"/><line x1="6" y1="6.5" x2="14" y2="6.5" stroke="#090d16" stroke-width="1.6"/><line x1="6" y1="9.5" x2="11" y2="9.5" stroke="#090d16" stroke-width="1.6"/>' },
    { id: 'cola', label: 'Cola', color: '#22D3EE', icon: '<rect x="3" y="3" width="14" height="14" rx="3" fill="currentColor"/><rect x="6" y="6" width="8" height="8" rx="1.5" fill="none" stroke="#090d16" stroke-width="1.6"/>' },
    { id: 'timer', label: 'Timer', color: '#F59E0B', icon: '<rect x="7.5" y="1" width="5" height="2.4" rx="1" fill="currentColor"/><circle cx="10" cy="11" r="6.5" fill="currentColor"/><line x1="10" y1="11" x2="10" y2="7" stroke="#090d16" stroke-width="1.8" stroke-linecap="round"/><line x1="10" y1="11" x2="13" y2="12.5" stroke="#090d16" stroke-width="1.6" stroke-linecap="round"/>' },
    { id: 'agenda', label: 'Agenda', color: '#10B981', icon: '<rect x="3" y="4" width="14" height="13" rx="2" fill="currentColor"/><rect x="3" y="4" width="14" height="4" rx="1" fill="#f8fafc" fill-opacity="0.35"/><rect x="6" y="10" width="3" height="2.5" rx="0.5" fill="#090d16"/><rect x="11" y="10" width="3" height="2.5" rx="0.5" fill="#090d16"/>' },
    { id: 'skins', label: 'Skins', color: '#06B6D4', icon: '<circle cx="10" cy="10" r="7" fill="currentColor"/><circle cx="7" cy="7" r="1.4" fill="#090d16"/><circle cx="12" cy="7" r="1.4" fill="#090d16"/><circle cx="13" cy="11.5" r="1.4" fill="#090d16"/>' },
    { id: 'memoria', label: 'Memória', color: '#0EA5E9', icon: '<rect x="3" y="3" width="14" height="14" rx="2.5" fill="currentColor"/><circle cx="10" cy="10" r="3.2" fill="#090d16"/><line x1="10" y1="10" x2="10" y2="7.5" stroke="#f8fafc" stroke-width="1.4"/>' },
    { id: 'ajustes', label: 'Ajustes', color: '#14B8A6', icon: '<circle cx="10" cy="10" r="6.5" fill="currentColor" stroke="#090d16" stroke-width="1.2" stroke-dasharray="3 2"/><circle cx="10" cy="10" r="2.8" fill="#090d16"/>' },
  ]

  const pages = [
    {
      cls: 'scene-1',
      activeTab: 0,
      title: 'Ações & Raio-X /context',
      desc: 'Quebra real por categoria (Sistema, Prompt, Planner, Tools, Subagentes) + Top 5 + Compactar/Handoff.',
      rows: [
        { k: 'Sistema base', v: '18.200 tok · 5%', w: 48, c: '#38bdf8' },
        { k: 'Saídas de tools', v: '194.000 tok · 57%', w: 280, c: '#00f0ff' },
        { k: 'Planner / Raciocínio', v: '86.400 tok · 25%', w: 145, c: '#a855f7' },
        { k: 'Subagentes', v: '41.600 tok · 13%', w: 72, c: '#10b981' },
      ],
      footerPills: ['Copiar /compact', 'Handoff (Novo chat)', 'Abrir pasta'],
    },
    {
      cls: 'scene-2',
      activeTab: 6,
      title: 'Memória: Cofre + Dream',
      desc: 'Lê Wiki/_hot.md e MEMORY.md sem alterar arquivos originais. Captura notas em Raw/Notas/.',
      rows: [
        { k: 'Próximo passo (_hot.md)', v: 'Confirmar envio do formulário', w: 320, c: '#0ea5e9' },
        { k: 'Urgentes (3)', v: 'Contador · DASN 2026 · CI', w: 230, c: '#f59e0b' },
        { k: 'Dream (MEMORY.md)', v: 'projeto/brainiact/memory', w: 260, c: '#10b981' },
        { k: 'Captura append-only', v: 'Raw/Notas/AAAA-MM-DD (brainiact).md', w: 300, c: '#38bdf8' },
      ],
      footerPills: ['Usar no próximo prompt', 'Salvar em Raw/Notas'],
    },
    {
      cls: 'scene-3',
      activeTab: 2,
      title: 'Cola da Oficina',
      desc: 'Catálogo de skills e comandos filtrado para Antigravity. Pílula em aux_pane ou cópia global.',
      rows: [
        { k: '/triz', v: 'IFR + 4 Princípios de Separação', w: 260, c: '#22d3ee' },
        { k: '/superpowers:brainstorming', v: 'Explorar abordagem e design doc', w: 290, c: '#00f0ff' },
        { k: '/file-fit:audit', v: 'Higiene de pastas e nomes', w: 220, c: '#38bdf8' },
        { k: '/release-app', v: 'Pré-voo, gate e tag de versão', w: 240, c: '#10b981' },
      ],
      footerPills: ['aux_pane · pílula', 'global · cópia'],
    },
    {
      cls: 'scene-4',
      activeTab: 3,
      title: 'Timer, Pomodoro & Agenda',
      desc: 'Cronômetros sem drift com acorde Web Audio 880/440 Hz e prazos em fuso local deduplicados.',
      rows: [
        { k: 'Pomodoro 25:00', v: '18:42 restantes · em curso', w: 270, c: '#f59e0b' },
        { k: '01/12 · Webconferência', v: 'em 3 dias · do Cofre', w: 240, c: '#10b981' },
        { k: '07/12 · Fechar gráfica', v: 'em 9 dias · do Cofre', w: 190, c: '#38bdf8' },
        { k: '22:30 · Todo dia', v: 'lembrete recorrente', w: 160, c: '#a855f7' },
      ],
      footerPills: ['Pausar / Reiniciar', 'Testar bipe 880/440 Hz'],
    },
  ]

  const bx = 56
  const by = 64
  const bw = 668
  const bh = 326

  let body = `${brackets(W, H, '#1e293b', 14, 18)}`
  body += t(56, 42, 'Caixa Tática · 8 abas com Kubai Icons', { size: 21, font: SANS, fill: '#f8fafc', weight: '700' })
  body += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="12" fill="#0e1525" stroke="#334155" stroke-width="1.5"/>`
  body += `<line x1="${bx}" y1="${by + 58}" x2="${bx + bw}" y2="${by + 58}" stroke="#1e293b"/>`

  pages.forEach((pg, pIdx) => {
    const tabBar = tabs
      .map((tb, i) => {
        const tx = bx + 12 + i * 74
        const active = i === pg.activeTab
        return `
          <g transform="translate(${tx} ${by + 10})">
            <rect width="70" height="40" rx="6" fill="${active ? '#182238' : '#090d16'}" stroke="${active ? tb.color : '#1e293b'}"/>
            <g transform="translate(25 4)" color="${tb.color}">${tb.icon}</g>
            ${t(35, 35, tb.label, { size: 9.5, font: SANS, fill: active ? '#f8fafc' : '#94a3b8', weight: active ? '700' : '500', anchor: 'middle' })}
          </g>`
      })
      .join('')

    const infoIcon = `
      <g transform="translate(${bx + 610} ${by + 18})">
        <circle cx="12" cy="12" r="10" fill="#090d16" stroke="#334155"/>
        ${t(12, 16, 'i', { size: 11, font: MONO, fill: '#94a3b8', weight: '700', anchor: 'middle' })}
      </g>
      ${t(bx + 648, by + 34, '▴', { size: 14, font: SANS, fill: '#94a3b8', anchor: 'middle' })}
    `

    const rows = pg.rows
      .map((r, k) => {
        const ry = by + 76 + k * 48
        return `
          <rect x="${bx + 16}" y="${ry}" width="${bw - 32}" height="38" rx="6" fill="#090d16" stroke="#1e293b"/>
          <rect x="${bx + 16}" y="${ry + 34}" width="${r.w}" height="3" rx="1.5" fill="${r.c}"/>
          ${t(bx + 30, ry + 23, r.k, { size: 12.5, font: SANS, fill: '#f8fafc', weight: '600' })}
          ${t(bx + bw - 30, ry + 23, r.v, { size: 11.5, font: MONO, fill: r.c, anchor: 'end' })}
        `
      })
      .join('')

    const fPills = pg.footerPills
      .map((fp, k) => {
        const px = bx + 16 + k * 190
        return `
          <rect x="${px}" y="${by + 276}" width="178" height="30" rx="6" fill="#182238" stroke="#334155"/>
          ${t(px + 89, by + 295, fp, { size: 11, font: MONO, fill: '#e2e8f0', anchor: 'middle' })}`
      })
      .join('')

    const dots = [0, 1, 2, 3]
      .map(d => `<circle cx="${772 + d * 18}" cy="130" r="5" fill="${d === pIdx ? tabs[pg.activeTab].color : '#1e293b'}"/>`)
      .join('')

    body += `
      <g class="${pg.cls}">
        ${tabBar}
        ${infoIcon}
        ${rows}
        ${fPills}
        ${dots}
        ${t(766, 178, pg.title, { size: 25, font: SANS, fill: '#f8fafc', weight: '700' })}
        ${t(766, 214, pg.desc, { size: 14, font: SANS, fill: '#94a3b8' })}
        ${t(766, 258, 'Painel Sobre (ⓘ) exibe versão, repositório, releases e link para o Claudin.', { size: 12, font: MONO, fill: '#38bdf8' })}
      </g>`
  })

  body += t(bx, H - 16, '8 abas · entrega por pílula em aux_pane ou cópia automática em modo global.', { size: 12, font: MONO, fill: '#64748b' })

  writeFileSync(
    out('caixa-tatica.svg'),
    svgDoc(
      W,
      H,
      'Caixa Tática de 8 abas do Brainiact',
      'Ciclo animado mostrando as abas Ações com Raio-X /context, Memória Cofre e Dream, Cola da Oficina e Timer/Agenda com Kubai Icons.',
      '',
      css,
      body,
    ),
  )
}

// ---------------------------------------------------------------------------
// 6. PERFIS COGNITIVOS, MODOS DE SILENCIO E SKILL TRIZ (1280x330)
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 330
  const css = `
    @keyframes glowPulse { 0%,100%{opacity:0.45} 50%{opacity:1} }
    .triz-glow { animation: glowPulse 3s ease-in-out infinite; }
  `

  const card = (x, y, w, h, tag, title, line1, line2, color) => `
    <g transform="translate(${x} ${y})">
      <rect width="${w}" height="${h}" rx="8" fill="#090d16" stroke="#1e293b"/>
      <rect x="0" y="10" width="3" height="${h - 20}" rx="1.5" fill="${color}"/>
      <rect x="14" y="12" width="84" height="18" rx="4" fill="#0e1525" stroke="${color}" stroke-opacity="0.5"/>
      ${t(56, 25, tag, { size: 10, font: MONO, fill: color, weight: '700', anchor: 'middle' })}
      ${t(108, 25, title, { size: 14, font: SANS, fill: '#f8fafc', weight: '700' })}
      ${t(14, 48, line1, { size: 12, font: SANS, fill: '#cbd5e1' })}
      ${t(14, 66, line2, { size: 11, font: MONO, fill: '#64748b' })}
    </g>`

  const body = `
    ${brackets(W, H, '#1e293b', 14, 18)}
    ${t(44, 44, 'Suíte cognitiva sob condição · zero ruído quando desligada', { size: 21, font: SANS, fill: '#f8fafc', weight: '700' })}

    <rect x="44" y="64" width="584" height="242" rx="12" fill="#0e1525" stroke="#1e293b"/>
    ${t(62, 90, 'PERFIS COGNITIVOS (PREINVOCATION)', { size: 11, font: MONO, fill: '#38bdf8', weight: '700' })}
    ${card(60, 102, 552, 60, '0 TOKENS', 'Padrão', 'Silêncio total: nenhuma instrução injetada. Ao voltar a Padrão, emite 1 único reset.', '', '#64748b')}
    ${card(60, 170, 552, 60, '1× TROCA', 'ADHD', 'Uma única próxima ação clara no topo, listas curtas (<= 5 itens) e negrito em termos-chave.', '', '#00f0ff')}
    ${card(60, 238, 552, 60, '1× TROCA', 'PTS-STE', 'Português Técnico Simplificado: uma ideia por frase, ordem S-V-O, voz ativa e zero prolixidade.', '', '#a855f7')}

    <rect x="652" y="64" width="584" height="242" rx="12" fill="#0e1525" stroke="#1e293b"/>
    ${t(670, 90, 'MODOS DE SILÊNCIO & SKILL TRIZ', { size: 11, font: MONO, fill: '#f59e0b', weight: '700' })}
    <g transform="translate(670 104)">
      <rect width="268" height="58" rx="8" fill="#090d16" stroke="#1e293b"/>
      ${t(14, 24, 'Normal', { size: 13, font: SANS, fill: '#00f0ff', weight: '700' })}
      ${t(14, 43, 'Mostra ferramentas, avisos e resumos', { size: 11.5, font: SANS, fill: '#94a3b8' })}
      <rect x="280" y="0" width="268" height="58" rx="8" fill="#090d16" stroke="#1e293b"/>
      ${t(294, 24, 'Foco', { size: 13, font: SANS, fill: '#38bdf8', weight: '700' })}
      ${t(294, 43, 'Só think, sincronia, contexto e erros', { size: 11.5, font: SANS, fill: '#94a3b8' })}
      <rect x="0" y="68" width="268" height="58" rx="8" fill="#090d16" stroke="#1e293b"/>
      ${t(14, 92, 'Pausa', { size: 13, font: SANS, fill: '#f59e0b', weight: '700' })}
      ${t(14, 111, 'Oculta frota ativa; só erro e crítico', { size: 11.5, font: SANS, fill: '#94a3b8' })}
      <rect x="280" y="68" width="268" height="58" rx="8" fill="#090d16" stroke="#1e293b"/>
      ${t(294, 92, 'Silêncio', { size: 13, font: SANS, fill: '#ef4444', weight: '700' })}
      ${t(294, 111, 'Só bug_lock, comando de risco e crítico', { size: 11.5, font: SANS, fill: '#94a3b8' })}
    </g>
    <rect class="triz-glow" x="670" y="240" width="548" height="52" rx="8" fill="#062a36" stroke="#00f0ff" stroke-opacity="0.6"/>
    ${t(686, 263, 'Skill on-demand: triz (skills/triz/SKILL.md)', { size: 13, font: SANS, fill: '#f8fafc', weight: '700' })}
    ${t(686, 281, 'IFR + 4 Princípios de Separação (Tempo · Espaço · Partes/Todo · Condição)', { size: 11.5, font: MONO, fill: '#00f0ff' })}
  `

  writeFileSync(
    out('perfis-modos.svg'),
    svgDoc(
      W,
      H,
      'Perfis cognitivos, modos de silêncio e skill TRIZ do Brainiact',
      'Visão comparativa dos perfis Padrão, ADHD e PTS-STE com injeção única, dos quatro modos de silêncio e da skill sob demanda triz.',
      '',
      css,
      body,
    ),
  )
}

// ---------------------------------------------------------------------------
// 7. EVOLUCAO (1280x330) — Da muda no mangue a carapaca orbital
// ---------------------------------------------------------------------------
{
  const W = 1280
  const H = 330
  const stages = [
    { ver: 'v1.0', date: '2026-11-22', title: 'Fundação & MCP App', desc: 'Hooks fail-open, Cofre + Dream, Cola, Raio-X e 5 skins AR Board', color: '#38bdf8', scale: 0.56, op: 0.55 },
    { ver: 'v1.1', date: '2026-11-23', title: 'Mostradores & Kubai', desc: 'Dials temáticos, gaveta recolhível e 8 Kubai Icons vetoriais', color: '#a855f7', scale: 0.64, op: 0.72 },
    { ver: 'v1.2', date: '2026-11-23', title: 'Cockpit Orbital', desc: 'Arcos SVG 60 fps, skin travada por sessão e seleção de conversa', color: '#f59e0b', scale: 0.72, op: 0.88 },
    { ver: 'v1.3', date: '2026-11-28', title: 'HEX Matrix & Porte', desc: 'Cyber Crab 8 poses, tiras 8 fps on-demand e porte ao Claudin 0.9', color: '#00f0ff', scale: 0.82, op: 1 },
  ]

  const css = `
    @keyframes nodePulse { 0%,100%{opacity:0.45} 50%{opacity:1} }
    .ev-0 { animation: nodePulse 6s ease-in-out infinite 0s; }
    .ev-1 { animation: nodePulse 6s ease-in-out infinite 1.5s; }
    .ev-2 { animation: nodePulse 6s ease-in-out infinite 3s; }
    .ev-3 { animation: nodePulse 6s ease-in-out infinite 4.5s; }
  `

  let body = `
    ${brackets(W, H, '#1e293b', 14, 18)}
    ${t(48, 44, 'Da muda no mangue à carapaça orbital', { size: 22, font: SANS, fill: '#f8fafc', weight: '700' })}
    ${t(W - 48, 44, 'BRAINIACT V1.0 -> V1.3 · CLAUDIN 0.9.0', { size: 12, font: MONO, fill: '#00f0ff', anchor: 'end' })}
    <line x1="160" y1="208" x2="1120" y2="208" stroke="#1e293b" stroke-width="3"/>
  `

  stages.forEach((st, i) => {
    const cx = 180 + i * 306
    const crabSize = 128 * st.scale
    body += `
      <g class="ev-${i}">
        <rect x="${cx - 134}" y="70" width="268" height="236" rx="10" fill="#0e1525" stroke="${st.color}" stroke-opacity="${i === 3 ? 0.75 : 0.35}"/>
        <rect x="${cx - 40}" y="82" width="80" height="20" rx="5" fill="#090d16" stroke="${st.color}" stroke-opacity="0.6"/>
        ${t(cx, 96, `${st.ver} · ${st.date.slice(5)}`, { size: 10.5, font: MONO, fill: st.color, weight: '700', anchor: 'middle' })}
        <g opacity="${st.op}">
          ${brainCrabSvg({
            x: cx - crabSize / 2,
            y: 196 - crabSize,
            scale: st.scale,
            lobeLeft: st.color,
            lobeRight: i === 3 ? '#ff007f' : st.color,
            eyeColor: st.color,
            accent: st.color,
            clawLeft: st.color,
            clawRight: i === 3 ? '#fe9d00' : st.color,
            blinkClass: '',
          })}
        </g>
        <circle cx="${cx}" cy="208" r="6" fill="#070b14" stroke="${st.color}" stroke-width="2.5"/>
        ${t(cx, 238, st.title, { size: 15, font: SANS, fill: '#f8fafc', weight: '700', anchor: 'middle' })}
        ${t(cx, 260, st.desc.slice(0, 34), { size: 11.5, font: SANS, fill: '#94a3b8', anchor: 'middle' })}
        ${t(cx, 277, st.desc.slice(34).trim(), { size: 11.5, font: SANS, fill: '#94a3b8', anchor: 'middle' })}
      </g>`
  })

  writeFileSync(
    out('evolucao.svg'),
    svgDoc(
      W,
      H,
      'Evolução do Brainiact v1.0 a v1.3',
      'Linha do tempo com os quatro marcos evolutivos do Brainiact, da fundação v1.0 ao modo HEX Matrix v1.3 e porte para o Claudin 0.9.',
      '',
      css,
      body,
    ),
  )
}

console.log('ok: 7 SVGs gerados em', OUT_DIR)
