// Copyright (c) 2026 Kubai087. Licensed under the Kubai Icons License; see LICENSE.

export interface KubaiU {
  grads: Map<string, Array<[number, string]> | { pure: string }>;
  pure: (src: string) => string;
  lo: (h: number) => string;
  up: (h: number) => string;
  loS: string;
  upS: string;
  sh: string;
  hi: string;
  id: (name: string) => string;
}

export interface KubaiPose {
  c: number[];
  e: number[];
  [key: string]: number | number[] | undefined;
}

export interface KubaiIconDef<T extends Record<string, number> = Record<string, number>> {
  name: string;
  svg: (u: KubaiU) => string;
  target: (hover: boolean, state: Record<string, unknown>) => T;
  draw: (p: T & Record<string, number>, E: Record<string, Element>, inst?: unknown) => void;
}

export interface KubaiPalette {
  fill: string;
  edge: string;
  deepMarks: boolean;
}

export interface KubaiInstance {
  icon: KubaiIconDef<Record<string, number>>;
  index: number;
  E: Record<string, Element>;
  tints: Array<[Element, string, string]>;
  clips: Array<[Element, SVGPathElement]>;
  whites: Element[];
  pures: Element[];
  shadow: Element | null;
  s: Record<string, unknown>;
  raf: number;
  painted: string;
  hover: number;
  palette: KubaiPalette;
  cur: KubaiPose;
  destroyed: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const ICON_VIEWBOX = "0 -2 31 29";
const BAND = 1.2;
const DUR = 460;
const PHASE = Symbol.for("kubai-icons.phase");

let mountUidCounter = 0;

// ---------- Color: Lumno tintFolderColor derivation ----------
export const REF = [83, 147, 255] as const;

function normalizeHex(input: string): string {
  const cleaned = (input || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split("")
      .map((ch) => ch + ch)
      .join("");
    return `#${expanded.toUpperCase()}`;
  }
  return "#5393FF";
}

function hex(c: number[]): string {
  return (
    "#" +
    c
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}

function rgb(h: string): number[] {
  const norm = normalizeHex(h);
  return [1, 3, 5].map((i) => Number.parseInt(norm.slice(i, i + 2), 16));
}

export function relativeLuminance(hexColor: string): number {
  const channels = rgb(hexColor).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function tint(src: string, sel: number[]): string {
  const s = rgb(src);
  return hex(
    [0, 1, 2].map((i) => {
      const amt =
        i === 2
          ? (s[0] - REF[0]) / (255 - REF[0])
          : (s[i] - REF[i]) / (255 - REF[i]);
      return amt >= 0 ? sel[i] + (255 - sel[i]) * amt : sel[i] * (1 + amt);
    }),
  );
}

export function soften(h: string, k: number): string {
  return hex(rgb(h).map((v) => v + (255 - v) * k));
}

export function mute(h: string, sat: number, dark: number): string {
  const c = rgb(h);
  const g = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return hex(c.map((v) => (v + (g - v) * sat) * (1 - dark)));
}

export function derivePalette(accentHex: string, isLightTheme: boolean): KubaiPalette {
  const base = normalizeHex(accentHex);
  if (isLightTheme) {
    return {
      fill: soften(base, 0.04),
      edge: mute(base, 0, 0.22),
      deepMarks: true,
    };
  }
  return {
    fill: base,
    edge: mute(base, 0, 0.14),
    deepMarks: false,
  };
}

// ---------- Motion: 460ms cubic-bezier(0.22, 1, 0.36, 1) ----------
function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-5) break;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(t);
  };
}

const EASE = bezier(0.22, 1, 0.36, 1);

let easeTable: number[] | undefined;
function unease(y: number): number {
  if (y <= 0) return 0;
  if (y >= 1) return 1;
  easeTable = easeTable || Array.from({ length: 129 }, (_, i) => EASE(i / 128));
  let lo = 0;
  let hi = 128;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (easeTable[m] < y) lo = m;
    else hi = m;
  }
  return (lo + (y - easeTable[lo]) / (easeTable[hi] - easeTable[lo])) / 128;
}

function interp<T>(a: T, b: T, t: number): T {
  if (typeof b === "number") {
    return (typeof a === "number" ? a + (b - a) * t : b) as T;
  }
  if (Array.isArray(b)) {
    const arrA = Array.isArray(a) ? a : undefined;
    return b.map((v, i) => interp(arrA ? arrA[i] : v, v, t)) as T;
  }
  if (b && typeof b === "object") {
    const o: Record<string, unknown> = {};
    const objA = a && typeof a === "object" ? (a as Record<string, unknown>) : undefined;
    for (const k in b) {
      o[k] = interp(objA ? objA[k] : undefined, (b as Record<string, unknown>)[k], t);
    }
    return o as T;
  }
  return b;
}

function wave(o: number, fn: (t: number) => number): number {
  const m = (globalThis as Record<symbol, { out: boolean; e: number } | undefined>)[PHASE];
  if (!m) return fn(unease(o));
  if (m.out) {
    const left = 1 - m.e;
    return fn(left > 1e-4 ? unease(Math.min(1, o / left)) : 1) * left + fn(0) * m.e;
  }
  return fn(unease(o > m.e + 1e-3 ? m.e : o));
}

function settle(t: number): number {
  if (t <= 0.5) return t;
  const u = Math.min(t, 1) - 0.5;
  return 0.5 + u + 2 * u * u - 4 * u * u * u;
}

export function bump(o: number): number {
  return wave(o, (t) => Math.sin(Math.PI * settle(t)));
}

// ---------- Geometry & Attribute Shorthands ----------
export const KR = 1.05;
export const CR = 0.7;
export const OL = 'class="ol" data-t="stroke:#5393FF"';
export const LINE = 'class="ln" data-t="stroke:#D3E2FC"';
export const DEEP = 'data-t="fill:#2F6FE0"';
export const DEEPS = 'data-t="stroke:#2F6FE0"';
export const WHITE = 'fill="#fff" data-w="fill"';
export const WHITES = 'stroke="#fff" data-w="stroke"';

export const f = (n: number): number => +n.toFixed(3);
export const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

export type Pt = [number, number];

export const R = (x: number, y: number, w: number, h: number): Pt[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

export function rp(pts: Pt[], r: number | number[], full = false): string {
  const n = pts.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const v = pts[i];
    const a = pts[(i + n - 1) % n];
    const b = pts[(i + 1) % n];
    const ri = Array.isArray(r) ? r[i] : r;
    const la = Math.hypot(a[0] - v[0], a[1] - v[1]) || 1e-6;
    const lb = Math.hypot(b[0] - v[0], b[1] - v[1]) || 1e-6;
    const lim = full ? 1 : 0.5;
    const k1 = Math.min(ri, la * lim) / la;
    const k2 = Math.min(ri, lb * lim) / lb;
    d +=
      (i ? "L" : "M") +
      f(v[0] + (a[0] - v[0]) * k1) +
      " " +
      f(v[1] + (a[1] - v[1]) * k1) +
      "Q" +
      f(v[0]) +
      " " +
      f(v[1]) +
      " " +
      f(v[0] + (b[0] - v[0]) * k2) +
      " " +
      f(v[1] + (b[1] - v[1]) * k2);
  }
  return d + "Z";
}

export const rr = (x: number, y: number, w: number, h: number, r: number): string =>
  rp(R(x, y, w, h), r);

export const circ = (cx: number, cy: number, r: number): string =>
  `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;

export function gear(
  teeth: number,
  rOut: number,
  rIn: number,
  cx = 15.5,
  cy = 12.5,
): string {
  const pts: Pt[] = [];
  const step = 360 / teeth;
  const rad = (d: number) => (d * Math.PI) / 180;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pairs: Array<[number, number]> = [
      [rIn, a - step * 0.3],
      [rOut, a - step * 0.17],
      [rOut, a + step * 0.17],
      [rIn, a + step * 0.3],
    ];
    for (const [r, d] of pairs) {
      pts.push([cx + r * Math.sin(rad(d)), cy - r * Math.cos(rad(d))]);
    }
  }
  return rp(pts, 0.8);
}

export function sector(
  base: number,
  sw: number,
  r: number,
  cx = 15.5,
  cy = 12.5,
): string {
  const p = (a: number): Pt => [
    cx + r * Math.sin((a * Math.PI) / 180),
    cy - r * Math.cos((a * Math.PI) / 180),
  ];
  const a = p(base);
  const b = p(base + sw);
  return `M${f(cx)} ${f(cy)}L${f(a[0])} ${f(a[1])}A${r} ${r} 0 ${sw > 180 ? 1 : 0} 1 ${f(b[0])} ${f(b[1])}Z`;
}

export function meet(a: [number, number, number], b: [number, number, number]): [Pt, Pt] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  const l = (a[2] * a[2] - b[2] * b[2] + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a[2] * a[2] - l * l));
  const mx = a[0] + (dx * l) / d;
  const my = a[1] + (dy * l) / d;
  return [
    [mx + (h * dy) / d, my - (h * dx) / d],
    [mx - (h * dy) / d, my + (h * dx) / d],
  ];
}

export function sparkle(r: number, pinch = 0.2): string {
  const k = r * pinch;
  const pts: Pt[] = [];
  const rad: number[] = [];
  const tips: Pt[] = [
    [0, -r],
    [r, 0],
    [0, r],
    [-r, 0],
  ];
  for (let i = 0; i < 4; i++) {
    const a = tips[i];
    const b = tips[(i + 1) % 4];
    const c: Pt = [Math.sign(a[0] + b[0]) * k, Math.sign(a[1] + b[1]) * k];
    for (let s = 0; s < 6; s++) {
      const t = s / 6;
      const u = 1 - t;
      pts.push([
        u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
        u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
      ]);
      rad.push(s === 0 ? 0.5 : 0.01);
    }
  }
  return rp(pts, rad);
}

export const backLayer = (u: KubaiU, d: string, fill = u.loS, n?: string): string =>
  `<g filter="${u.sh}"><g filter="${u.hi}"><path d="${d}" fill="${fill}"${n ? ` data-n="${n}"` : ""}/></g></g><path d="${d}" ${OL}${n ? ` data-n="${n}O"` : ""}/>`;

export const frontLayer = (u: KubaiU, d: string, fill = u.upS, n?: string): string =>
  `<g filter="${u.hi}"><path d="${d}" fill="${fill}"${n ? ` data-n="${n}"` : ""}/></g><path d="${d}" ${OL}${n ? ` data-n="${n}O"` : ""}/>`;

export const at = (el: Element | undefined | null, o: Record<string, string | number>): void => {
  if (!el) return;
  for (const k in o) {
    el.setAttribute(k, String(o[k]));
  }
};

export function defineIcon<T extends Record<string, number>>(def: KubaiIconDef<T>): KubaiIconDef<T> {
  return def;
}

// ---------- SVG Gradient & Filter Pipeline ----------
function gradMarkup(id: string, stops: Array<[number, string]>): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}" data-t="stop-color:${c}"/>`)
    .join("")}</linearGradient>`;
}

function makeU(k: string): KubaiU {
  const grads = new Map<string, Array<[number, string]> | { pure: string }>();
  grads.set(`loS-${k}`, [
    [0, "#6E9FEE"],
    [1, "#5289E6"],
  ]);
  grads.set(`upS-${k}`, [
    [0, "#9DC2FA"],
    [1, "#79A8F2"],
  ]);
  const banded = (kind: "lo" | "up", h: number): string => {
    const o = f(Math.max(0.5, 1 - BAND / h));
    const id = `${kind}-${k}-${Math.round(o * 1000)}`;
    if (!grads.has(id)) {
      grads.set(
        id,
        kind === "lo"
          ? [
              [0, "#6E9FEE"],
              [o, "#5E92E8"],
              [f(o + 0.0001), "#3978E0"],
              [1, "#6A9CED"],
            ]
          : [
              [0, "#9DC2FA"],
              [o, "#84B0F5"],
              [f(o + 0.0001), "#6297EC"],
              [1, "#79A8F2"],
            ],
      );
    }
    return `url(#${id})`;
  };
  const pure = (src: string): string => {
    const id = `pure-${k}-${src.slice(1)}`;
    if (!grads.has(id)) grads.set(id, { pure: src });
    return `url(#${id})`;
  };
  return {
    grads,
    pure,
    lo: (h) => banded("lo", h),
    up: (h) => banded("up", h),
    loS: `url(#loS-${k})`,
    upS: `url(#upS-${k})`,
    sh: `url(#sh-${k})`,
    hi: `url(#hi-${k})`,
    id: (n) => `${n}-${k}`,
  };
}

function defsMarkup(
  k: string,
  grads: Map<string, Array<[number, string]> | { pure: string }>,
): string {
  const gradTags = [...grads]
    .map(([id, entry]) =>
      !Array.isArray(entry)
        ? `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" data-pure="0" data-src="${entry.pure}"/><stop offset="1" data-pure="1" data-src="${entry.pure}"/></linearGradient>`
        : gradMarkup(id, entry),
    )
    .join("");
  return `<defs>${gradTags}
  <filter id="sh-${k}" x="-40%" y="-40%" width="180%" height="190%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="2"/><feOffset dy="2" result="o"/>
    <feColorMatrix in="o" type="matrix" data-sh values="0 0 0 0 0.54 0 0 0 0 0.71 0 0 0 0 1 0 0 0 0.21 0"/>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="hi-${k}" x="-10%" y="-10%" width="120%" height="130%" color-interpolation-filters="sRGB">
    <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="a"/>
    <feOffset in="a" dy="0.7"/><feGaussianBlur stdDeviation="0.35"/>
    <feComposite in2="a" operator="arithmetic" k2="-1" k3="1"/>
    <feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.5 0"/>
    <feBlend in2="SourceGraphic" mode="overlay"/>
  </filter></defs>`;
}

// ---------- Node-Safe Environment Guards ----------
function isReducedMotion(): boolean {
  try {
    if (typeof matchMedia === "function") {
      return matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
  } catch {
    // ignore in non-browser contexts
  }
  return false;
}

function nowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function scheduleRaf(cb: (ts: number) => void): number {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(cb);
  }
  return 0;
}

function cancelRaf(id: number): void {
  if (id && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(id);
  }
}

// ---------- Runtime ----------
function targetOf(inst: KubaiInstance): Record<string, number> {
  const h = inst.hover > 0;
  return inst.icon.target(h, inst.s);
}

function render(inst: KubaiInstance, phaseInfo?: { out: boolean; e: number }): void {
  const p = inst.cur;
  const globalBag = globalThis as Record<symbol, { out: boolean; e: number } | undefined>;
  const prevPhase = globalBag[PHASE];
  if (phaseInfo) {
    globalBag[PHASE] = phaseInfo;
  }
  try {
    inst.icon.draw(p as Record<string, number>, inst.E, inst);
  } finally {
    if (phaseInfo) {
      globalBag[PHASE] = prevPhase;
    }
  }

  for (const [el, shape] of inst.clips) {
    const d = el.getAttribute("d");
    if (d && shape.getAttribute("d") !== d) {
      shape.setAttribute("d", d);
    }
  }

  const deep = inst.palette.deepMarks;
  const useDeepWhiteMarks = deep || relativeLuminance(tint("#7FAEFF", p.c)) > 0.34;
  const key = hex(p.c) + hex(p.e) + String(deep);
  if (inst.painted === key) return;
  inst.painted = key;

  const pick = (src: string) => (rgb(src)[0] <= REF[0] ? p.e : p.c);
  for (const [el, attr, src] of inst.tints) {
    el.setAttribute(attr, tint(src, el.tagName !== "stop" ? pick(src) : p.c));
  }
  for (const el of inst.whites) {
    const attr = el.getAttribute("data-w");
    if (attr) {
      el.setAttribute(attr, useDeepWhiteMarks ? tint("#2F6FE0", p.e) : "#fff");
    }
  }
  for (const stop of inst.pures) {
    const src = stop.getAttribute("data-src") || "#2F6FE0";
    const base = tint(src, pick(src));
    stop.setAttribute(
      "stop-color",
      deep && stop.getAttribute("data-pure") === "0" ? soften(base, 0.72) : base,
    );
  }
  if (inst.shadow) {
    const sh = rgb(tint("#8AB6FF", p.c));
    inst.shadow.setAttribute(
      "values",
      `0 0 0 0 ${f(sh[0] / 255)} 0 0 0 0 ${f(sh[1] / 255)} 0 0 0 0 ${f(sh[2] / 255)} 0 0 0 0.21 0`,
    );
  }
}

function go(inst: KubaiInstance): void {
  if (inst.destroyed) return;
  const to = targetOf(inst);
  cancelRaf(inst.raf);
  inst.raf = 0;

  if (isReducedMotion() || typeof requestAnimationFrame !== "function") {
    inst.cur = {
      ...to,
      c: inst.cur.c,
      e: inst.cur.e,
    };
    render(inst);
    return;
  }

  const from: Record<string, number> = {};
  for (const k of Object.keys(to)) {
    const val = inst.cur[k];
    from[k] = typeof val === "number" ? val : to[k];
  }
  const t0 = nowMs();
  const out = inst.hover === 0;
  const tick = (now: number) => {
    if (inst.destroyed) return;
    const raw = Math.min(1, (now - t0) / DUR);
    const eased = EASE(raw);
    inst.cur = {
      ...interp(from, to, eased),
      c: inst.cur.c,
      e: inst.cur.e,
    };
    render(inst, { out, e: eased });
    if (raw < 1) {
      inst.raf = scheduleRaf(tick);
    } else {
      inst.raf = 0;
    }
  };
  inst.raf = scheduleRaf(tick);
}

export function mountKubaiIcon<T extends Record<string, number>>(
  icon: KubaiIconDef<T>,
  index: number,
  host: HTMLElement,
  accentHex = "#00F0FF",
  isLightTheme = false,
): KubaiInstance {
  mountUidCounter += 1;
  const k = `k${mountUidCounter}-i${index}`;
  const u = makeU(k);
  const body = icon.svg(u);

  if (typeof document === "undefined") {
    const palette = derivePalette(accentHex, isLightTheme);
    const inst: KubaiInstance = {
      icon: icon as unknown as KubaiIconDef<Record<string, number>>,
      index,
      E: {},
      tints: [],
      clips: [],
      whites: [],
      pures: [],
      shadow: null,
      s: {},
      raf: 0,
      painted: "",
      hover: 0,
      palette,
      cur: { c: rgb(palette.fill), e: rgb(palette.edge) },
      destroyed: false,
    };
    inst.cur = {
      ...targetOf(inst),
      c: rgb(palette.fill),
      e: rgb(palette.edge),
    };
    return inst;
  }

  host.innerHTML = `<svg viewBox="${ICON_VIEWBOX}" fill="none" aria-hidden="true">${defsMarkup(k, u.grads)}${body}</svg>`;
  const svg = host.querySelector("svg");
  const E: Record<string, Element> = {};
  const tints: Array<[Element, string, string]> = [];
  const clips: Array<[Element, SVGPathElement]> = [];
  let whites: Element[] = [];
  let pures: Element[] = [];
  let shadow: Element | null = null;

  if (svg) {
    svg.querySelectorAll("[data-n]").forEach((el) => {
      const name = el.getAttribute("data-n");
      if (name) E[name] = el;
    });
    svg.querySelectorAll("[data-t]").forEach((el) => {
      const spec = el.getAttribute("data-t");
      if (!spec) return;
      const [attr, src] = spec.split(":");
      if (attr && src) tints.push([el, attr, src]);
    });

    const defsEl = svg.querySelector("defs");
    svg.querySelectorAll(".ol").forEach((el, j) => {
      const mask = document.createElementNS(SVG_NS, "mask");
      mask.id = `ol-${k}-${j}`;
      at(mask, { maskUnits: "userSpaceOnUse", x: -40, y: -40, width: 111, height: 109 });
      mask.innerHTML = '<rect x="-40" y="-40" width="111" height="109" fill="#fff"/>';
      const shape = document.createElementNS(SVG_NS, "path");
      shape.setAttribute("fill", "#000");
      shape.setAttribute("fill-rule", el.getAttribute("fill-rule") || "nonzero");
      mask.appendChild(shape);
      defsEl?.appendChild(mask);
      el.setAttribute("mask", `url(#${mask.id})`);
      clips.push([el, shape]);
    });

    whites = [...svg.querySelectorAll("[data-w]")];
    pures = [...svg.querySelectorAll("[data-pure]")];
    shadow = svg.querySelector("[data-sh]");
  }

  const palette = derivePalette(accentHex, isLightTheme);
  const inst: KubaiInstance = {
    icon: icon as unknown as KubaiIconDef<Record<string, number>>,
    index,
    E,
    tints,
    clips,
    whites,
    pures,
    shadow,
    s: {},
    raf: 0,
    painted: "",
    hover: 0,
    palette,
    cur: { c: rgb(palette.fill), e: rgb(palette.edge) },
    destroyed: false,
  };
  inst.cur = {
    ...targetOf(inst),
    c: rgb(palette.fill),
    e: rgb(palette.edge),
  };
  render(inst);
  return inst;
}

export function setKubaiHover(inst: KubaiInstance, hovered: boolean): void {
  if (inst.destroyed) return;
  const next = hovered ? 1 : 0;
  if (inst.hover === next) return;
  inst.hover = next;
  go(inst);
}

export function setKubaiAccent(
  inst: KubaiInstance,
  accentHex: string,
  isLightTheme = false,
): void {
  if (inst.destroyed) return;
  inst.palette = derivePalette(accentHex, isLightTheme);
  inst.cur.c = rgb(inst.palette.fill);
  inst.cur.e = rgb(inst.palette.edge);
  inst.painted = "";
  render(inst);
}

export function destroyKubaiIcon(inst: KubaiInstance): void {
  inst.destroyed = true;
  cancelRaf(inst.raf);
  inst.raf = 0;
}
