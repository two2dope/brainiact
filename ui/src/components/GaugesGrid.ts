import type { PollSnapshot, TimerItem } from "../bridge/mcpClient.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

function formatCompactTokens(tokens: number): string {
  const n = Math.max(0, Math.round(tokens));
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  }
  return String(n);
}

function formatInt(tokens: number): string {
  return Math.max(0, Math.round(tokens)).toLocaleString("pt-BR");
}

function basenameOf(pathStr: string): string {
  const parts = pathStr.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : pathStr;
}

export function extractActivityBasename(raw: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return "";
  }
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1).trim()
      : trimmed;

  const isPathLike =
    /^[a-zA-Z]:[\\/]/.test(unquoted) ||
    /^(\\\\|\/|\.\.?[\\/])/.test(unquoted) ||
    (!/\s/.test(unquoted) && /[\\/]/.test(unquoted));

  if (isPathLike) {
    return basenameOf(unquoted);
  }

  return trimmed
    .replace(/"([a-zA-Z]:[\\/][^"]+)"/g, (_, inner: string) => `"${basenameOf(inner)}"`)
    .replace(/'([a-zA-Z]:[\\/][^']+)'/g, (_, inner: string) => `'${basenameOf(inner)}'`)
    .replace(/[a-zA-Z]:[\\/][^\s"']+/g, (match) => basenameOf(match))
    .replace(/"((?:\.\.?\/|\/)[^"]+)"/g, (_, inner: string) => `"${basenameOf(inner)}"`)
    .replace(/'((?:\.\.?\/|\/)[^']+)'/g, (_, inner: string) => `'${basenameOf(inner)}'`)
    .replace(/(^|\s)((?:\.\.?\/|\/)[^\s"']+)/g, (_, lead: string, pathPart: string) => `${lead}${basenameOf(pathPart)}`);
}

export function computeArcOffset(
  pct: number,
  radius = 32,
): { circumference: number; offset: number } {
  const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 32;
  const circumference = 2 * Math.PI * safeRadius;
  const clamped = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  const offset = circumference * (1 - clamped / 100);
  return { circumference, offset };
}

export function computeTimerProgress(remainingMs: number, durationMs: number): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return 0;
  }
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));
}

export function formatSessionTotalsCompact(totals?: {
  input?: number;
  cache_read?: number;
  output?: number;
}): { compact: string; full: string } {
  const input = Math.max(0, Number(totals?.input || 0));
  const cacheRead = Math.max(0, Number(totals?.cache_read || 0));
  const output = Math.max(0, Number(totals?.output || 0));
  return {
    compact: `in ${formatCompactTokens(input)} · cache ${formatCompactTokens(cacheRead)} · out ${formatCompactTokens(output)}`,
    full: `in ${formatInt(input)} · cache ${formatInt(cacheRead)} · out ${formatInt(output)}`,
  };
}

export function formatTimerClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function resolveContextLevel(pct: number, preset: string): "normal" | "warn" | "danger" {
  if (!preset || preset === "off") {
    return "normal";
  }
  const nums = preset
    .split("/")
    .map((p) => Number.parseFloat(p.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) {
    return pct >= 85 ? "danger" : pct >= 50 ? "warn" : "normal";
  }
  const warn = nums[0];
  const danger = nums[nums.length - 1];
  if (pct >= danger) {
    return "danger";
  }
  if (pct >= warn) {
    return "warn";
  }
  return "normal";
}

function pickPrimaryTimer(timers: TimerItem[]): TimerItem | null {
  if (!timers || timers.length === 0) {
    return null;
  }
  return (
    timers.find((t) => t.status === "running") ??
    timers.find((t) => t.status === "paused") ??
    timers[0]
  );
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function hasTurnError(snapshot: PollSnapshot): boolean {
  return (
    Number(snapshot.turn_errors || 0) > 0 ||
    Boolean(snapshot.synaptic?.error_lock) ||
    snapshot.synaptic?.state === "bug_lock"
  );
}

export interface GaugesMountTarget {
  leftWing: HTMLElement;
  rightWing: HTMLElement;
  telemetryFooter: HTMLElement;
}

function createModLabel(title: string, code: string): HTMLElement {
  const label = document.createElement("div");
  label.className = "gauge-label";

  const group = document.createElement("span");
  group.className = "mod-title-group";
  const bar = document.createElement("span");
  bar.className = "mod-bar";
  bar.setAttribute("aria-hidden", "true");
  const titleEl = document.createElement("span");
  titleEl.className = "mod-title";
  titleEl.textContent = title;
  group.append(bar, titleEl);

  const codeEl = document.createElement("span");
  codeEl.className = "mod-code";
  codeEl.textContent = code;

  label.append(group, codeEl);
  return label;
}

function createLegendItem(
  dotClass: string,
  prefix: string,
): { item: HTMLElement; valueEl: HTMLElement } {
  const item = document.createElement("span");
  item.className = "legend-item";
  const dot = document.createElement("span");
  dot.className = `legend-dot ${dotClass}`;
  dot.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "legend-prefix";
  label.textContent = `${prefix} `;
  const valueEl = document.createElement("strong");
  valueEl.className = "legend-val";
  valueEl.textContent = "0";
  item.append(dot, label, valueEl);
  return { item, valueEl };
}

export interface GaugesCallbacks {
  onContextClick?: () => void;
  onTurnClick?: (snapshot: PollSnapshot) => void;
  onFleetClick?: (snapshot: PollSnapshot) => void;
  onTimerClick?: () => void;
  onModelClick?: (modelName: string) => void;
}

function isMountTarget(
  target: HTMLElement | GaugesMountTarget,
): target is GaugesMountTarget {
  return "leftWing" in target && "rightWing" in target && "telemetryFooter" in target;
}

export class GaugesGrid {
  // Dial 1: Contexto (Capacitor Ring)
  private readonly ctxDialBtn: HTMLButtonElement;
  private readonly ctxDialArcEl: SVGCircleElement;
  private readonly ctxDialPctEl: HTMLElement;
  private readonly ctxPrimaryEl: HTMLElement;
  private readonly ctxCompactSubEl: HTMLElement;
  private readonly ctxBufferSlots: HTMLSpanElement[];

  // Unified Telemetry Footer (Hardware Deck)
  private readonly ctxModelBtn: HTMLButtonElement;
  private readonly ctxTokensEl: HTMLElement;
  private readonly ctxPctPillEl: HTMLElement;
  private readonly ctxCacheEl: HTMLElement;
  private readonly ctxTotalsEl: HTMLElement;
  private readonly legendInValEl: HTMLElement;
  private readonly legendCacheValEl: HTMLElement;
  private readonly legendOutValEl: HTMLElement;
  private readonly ctxBarEl: HTMLElement;

  // Dial 2: Turno (Signal Pulse Dial)
  private readonly turnCard: HTMLButtonElement;
  private readonly turnRingEl: SVGCircleElement;
  private readonly turnCountEl: HTMLElement;
  private readonly turnSubEl: HTMLElement;
  private readonly turnStepSegs: HTMLSpanElement[];
  private readonly turnFooterEl: HTMLElement;

  // Dial 3: Frota (Azimuth Radar Scope)
  private readonly fleetCard: HTMLButtonElement;
  private readonly fleetBlipsGroup: SVGGElement;
  private readonly fleetValueEl: HTMLElement;
  private readonly fleetSubEl: HTMLElement;

  // Dial 4: Timer (Spin Cooldown Dial)
  private readonly timerCard: HTMLButtonElement;
  private readonly timerArcEl: SVGCircleElement;
  private readonly timerValueEl: HTMLElement;
  private readonly timerSubEl: HTMLElement;

  private latestSnapshot: PollSnapshot | null = null;
  private currentModelName = "";
  private timers: TimerItem[] = [];
  private serverSkewMs = 0;
  private tickerId: ReturnType<typeof setInterval> | null = null;

  constructor(
    target: HTMLElement | GaugesMountTarget,
    callbacks: GaugesCallbacks = {},
  ) {
    let leftWing: HTMLElement;
    let rightWing: HTMLElement;
    let telemetryFooter: HTMLElement;

    if (isMountTarget(target)) {
      leftWing = target.leftWing;
      rightWing = target.rightWing;
      telemetryFooter = target.telemetryFooter;
    } else {
      const root = document.createElement("section");
      root.className = "gauges-grid";
      root.setAttribute("aria-label", "Mostradores de Sessão");

      const wingsRow = document.createElement("div");
      wingsRow.className = "gauges-trio gauges-trio-fallback";
      leftWing = document.createElement("div");
      leftWing.className = "cockpit-wing cockpit-wing-left";
      rightWing = document.createElement("div");
      rightWing.className = "cockpit-wing cockpit-wing-right";
      telemetryFooter = document.createElement("div");
      telemetryFooter.className = "cockpit-telemetry";

      wingsRow.append(leftWing, rightWing);
      root.append(wingsRow, telemetryFooter);
      target.append(root);
    }

    // 1. Dial Contexto — Capacitor Ring (46x46)
    this.ctxDialBtn = document.createElement("button");
    this.ctxDialBtn.type = "button";
    this.ctxDialBtn.className = "cockpit-dial gauge-card gauge-card-trio";
    this.ctxDialBtn.dataset.mod = "context";
    this.ctxDialBtn.title = "Contexto — Clique para abrir Raio-X /context";
    this.ctxDialBtn.addEventListener("click", () => {
      callbacks.onContextClick?.();
    });

    const ctxLabel = createModLabel("Contexto", "MOD_01");

    const heroDialWrap = document.createElement("div");
    heroDialWrap.className = "dial-wrap dial-wrap-capacitor";

    const heroSvg = svgEl("svg", {
      viewBox: "0 0 100 100",
      class: "dial-svg dial-svg-capacitor",
      width: 46,
      height: 46,
      "aria-hidden": "true",
    });
    const heroOrbit = svgEl("circle", {
      cx: 50,
      cy: 50,
      r: 40,
      class: "dial-orbit",
    });
    const heroDots = [0, 120, 240].map((deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return svgEl("circle", {
        cx: (50 + 40 * Math.cos(rad)).toFixed(2),
        cy: (50 + 40 * Math.sin(rad)).toFixed(2),
        r: 2.4,
        class: "dial-orbit-node",
      });
    });
    const heroTrack = svgEl("circle", {
      cx: 50,
      cy: 50,
      r: 32,
      class: "dial-track",
    });
    const initialHeroArc = computeArcOffset(0, 32);
    this.ctxDialArcEl = svgEl("circle", {
      cx: 50,
      cy: 50,
      r: 32,
      class: "dial-arc",
      transform: "rotate(-90 50 50)",
      "stroke-dasharray": initialHeroArc.circumference.toFixed(2),
      "stroke-dashoffset": initialHeroArc.offset.toFixed(2),
      "data-level": "normal",
    });
    heroSvg.append(heroOrbit, ...heroDots, heroTrack, this.ctxDialArcEl);

    this.ctxDialPctEl = document.createElement("span");
    this.ctxDialPctEl.className = "dial-center-pct tabular";
    this.ctxDialPctEl.textContent = "0%";
    heroDialWrap.append(heroSvg, this.ctxDialPctEl);

    this.ctxPrimaryEl = document.createElement("div");
    this.ctxPrimaryEl.className = "trio-primary tabular";
    this.ctxPrimaryEl.textContent = "0 / 1M";

    this.ctxCompactSubEl = document.createElement("div");
    this.ctxCompactSubEl.className = "gauge-sub trio-footer tabular";
    this.ctxCompactSubEl.textContent = "Cache 0% · Raio-X";

    const ctxSlotsRow = document.createElement("div");
    ctxSlotsRow.className = "ctx-buffer-slots";
    ctxSlotsRow.setAttribute("aria-hidden", "true");
    this.ctxBufferSlots = Array.from({ length: 6 }, () => {
      const slot = document.createElement("span");
      slot.className = "ctx-slot";
      slot.dataset.lit = "false";
      slot.dataset.level = "normal";
      ctxSlotsRow.append(slot);
      return slot;
    });

    const ctxBody = document.createElement("div");
    ctxBody.className = "dial-pod-body";
    const ctxReadout = document.createElement("div");
    ctxReadout.className = "dial-pod-readout";
    ctxReadout.append(this.ctxPrimaryEl, this.ctxCompactSubEl);
    ctxBody.append(heroDialWrap, ctxReadout);

    this.ctxDialBtn.append(ctxLabel, ctxBody, ctxSlotsRow);

    // 2. Dial Turno — Signal Pulse Dial
    this.turnCard = document.createElement("button");
    this.turnCard.type = "button";
    this.turnCard.className = "cockpit-dial gauge-card gauge-card-trio";
    this.turnCard.dataset.mod = "turn";
    this.turnCard.dataset.error = "false";
    this.turnCard.title = "Turno — Clique para copiar última atividade ou investigar erro";
    this.turnCard.addEventListener("click", () => {
      if (this.latestSnapshot) {
        callbacks.onTurnClick?.(this.latestSnapshot);
      }
    });

    const turnLabel = createModLabel("Turno", "MOD_02");

    const turnDialWrap = document.createElement("div");
    turnDialWrap.className = "dial-wrap dial-wrap-mini";
    const turnSvg = svgEl("svg", {
      viewBox: "0 0 60 60",
      class: "dial-svg dial-svg-mini",
      "aria-hidden": "true",
    });
    const turnOuter = svgEl("circle", {
      cx: 30,
      cy: 30,
      r: 24,
      class: "dial-orbit",
    });
    const turnArcMetrics = computeArcOffset(0, 17);
    this.turnRingEl = svgEl("circle", {
      cx: 30,
      cy: 30,
      r: 17,
      class: "dial-pulse-ring",
      "stroke-dasharray": turnArcMetrics.circumference.toFixed(2),
      "stroke-dashoffset": turnArcMetrics.offset.toFixed(2),
    });
    const turnRingGroup = svgEl("g", { transform: "rotate(-90 30 30)" });
    turnRingGroup.append(this.turnRingEl);
    turnSvg.append(turnOuter, svgEl("circle", { cx: 30, cy: 30, r: 17, class: "dial-track" }), turnRingGroup);

    this.turnCountEl = document.createElement("span");
    this.turnCountEl.className = "dial-mini-value tabular";
    this.turnCountEl.textContent = "0";
    turnDialWrap.append(turnSvg, this.turnCountEl);

    this.turnSubEl = document.createElement("div");
    this.turnSubEl.className = "trio-primary tabular";
    this.turnSubEl.textContent = "0 erros";

    const stepSegments = document.createElement("div");
    stepSegments.className = "step-segments";
    stepSegments.setAttribute("aria-hidden", "true");
    this.turnStepSegs = Array.from({ length: 6 }, () => {
      const seg = document.createElement("span");
      seg.className = "step-seg";
      seg.dataset.lit = "false";
      seg.dataset.error = "false";
      stepSegments.append(seg);
      return seg;
    });

    this.turnFooterEl = document.createElement("div");
    this.turnFooterEl.className = "gauge-sub trio-footer terminal-pill";
    this.turnFooterEl.textContent = ">_ Sem atividade";

    const turnBody = document.createElement("div");
    turnBody.className = "dial-pod-body";
    const turnReadout = document.createElement("div");
    turnReadout.className = "dial-pod-readout";
    turnReadout.append(this.turnSubEl, stepSegments);
    turnBody.append(turnDialWrap, turnReadout);

    this.turnCard.append(turnLabel, turnBody, this.turnFooterEl);

    // 3. Dial Frota — Azimuth Radar Scope
    this.fleetCard = document.createElement("button");
    this.fleetCard.type = "button";
    this.fleetCard.className = "cockpit-dial gauge-card gauge-card-trio";
    this.fleetCard.dataset.mod = "fleet";
    this.fleetCard.dataset.active = "false";
    this.fleetCard.title = "Frota — Clique para destacar e resumir subagentes";
    this.fleetCard.addEventListener("click", () => {
      if (this.latestSnapshot) {
        callbacks.onFleetClick?.(this.latestSnapshot);
      }
    });

    const fleetLabel = createModLabel("Frota", "MOD_03");

    const fleetDialWrap = document.createElement("div");
    fleetDialWrap.className = "dial-wrap dial-wrap-mini";
    const fleetSvg = svgEl("svg", {
      viewBox: "0 0 60 60",
      class: "dial-svg dial-svg-mini",
      "aria-hidden": "true",
    });
    const radarOuter = svgEl("circle", { cx: 30, cy: 30, r: 23, class: "radar-ring" });
    const radarMid = svgEl("circle", { cx: 30, cy: 30, r: 14, class: "radar-ring" });
    const radarInner = svgEl("circle", { cx: 30, cy: 30, r: 5, class: "radar-ring" });
    const radarCrossH = svgEl("line", { x1: 7, y1: 30, x2: 53, y2: 30, class: "radar-cross" });
    const radarCrossV = svgEl("line", { x1: 30, y1: 7, x2: 30, y2: 53, class: "radar-cross" });
    const radarSweep = svgEl("path", {
      d: "M30 30 L30 7 A23 23 0 0 1 50 18.5 Z",
      class: "radar-sweep",
    });
    this.fleetBlipsGroup = svgEl("g", { class: "radar-blips" });
    fleetSvg.append(
      radarOuter,
      radarMid,
      radarInner,
      radarCrossH,
      radarCrossV,
      radarSweep,
      this.fleetBlipsGroup,
    );
    fleetDialWrap.append(fleetSvg);

    this.fleetValueEl = document.createElement("div");
    this.fleetValueEl.className = "trio-primary tabular";
    this.fleetValueEl.textContent = "0 ativos";

    this.fleetSubEl = document.createElement("div");
    this.fleetSubEl.className = "gauge-sub trio-footer tabular";
    this.fleetSubEl.textContent = "0 ok · 0 err";

    const fleetBody = document.createElement("div");
    fleetBody.className = "dial-pod-body";
    const fleetReadout = document.createElement("div");
    fleetReadout.className = "dial-pod-readout";
    fleetReadout.append(this.fleetValueEl, this.fleetSubEl);
    fleetBody.append(fleetDialWrap, fleetReadout);

    this.fleetCard.append(fleetLabel, fleetBody);

    // 4. Dial Timer — Spin Cooldown Dial
    this.timerCard = document.createElement("button");
    this.timerCard.type = "button";
    this.timerCard.className = "cockpit-dial gauge-card gauge-card-trio";
    this.timerCard.dataset.mod = "timer";
    this.timerCard.dataset.status = "idle";
    this.timerCard.title = "Timer — Clique para abrir a aba Timer";
    this.timerCard.addEventListener("click", () => {
      callbacks.onTimerClick?.();
    });

    const timerLabel = createModLabel("Timer", "MOD_04");

    const timerDialWrap = document.createElement("div");
    timerDialWrap.className = "dial-wrap dial-wrap-mini";
    const timerSvg = svgEl("svg", {
      viewBox: "0 0 60 60",
      class: "dial-svg dial-svg-mini",
      "aria-hidden": "true",
    });
    const cooldownOrbit = svgEl("circle", {
      cx: 30,
      cy: 30,
      r: 23,
      class: "cooldown-ring",
    });
    const cooldownTrack = svgEl("circle", {
      cx: 30,
      cy: 30,
      r: 16,
      class: "dial-track",
    });
    const initialCooldown = computeArcOffset(0, 16);
    this.timerArcEl = svgEl("circle", {
      cx: 30,
      cy: 30,
      r: 16,
      class: "dial-arc cooldown-arc",
      transform: "rotate(-90 30 30)",
      "stroke-dasharray": initialCooldown.circumference.toFixed(2),
      "stroke-dashoffset": initialCooldown.offset.toFixed(2),
    });
    timerSvg.append(cooldownOrbit, cooldownTrack, this.timerArcEl);
    timerDialWrap.append(timerSvg);

    this.timerValueEl = document.createElement("div");
    this.timerValueEl.className = "trio-primary tabular";
    this.timerValueEl.textContent = "Livre";

    this.timerSubEl = document.createElement("div");
    this.timerSubEl.className = "gauge-sub trio-footer";
    this.timerSubEl.textContent = "Pronto";

    const syncBars = document.createElement("div");
    syncBars.className = "sync-bars";
    syncBars.setAttribute("aria-hidden", "true");
    const syncHeights = ["36%", "64%", "92%", "56%", "100%", "72%", "44%", "82%"];
    syncHeights.forEach((h, idx) => {
      const bar = document.createElement("span");
      bar.className = "sync-bar";
      bar.style.height = h;
      bar.style.animationDelay = `${idx * 90}ms`;
      syncBars.append(bar);
    });

    const timerBody = document.createElement("div");
    timerBody.className = "dial-pod-body";
    const timerReadout = document.createElement("div");
    timerReadout.className = "dial-pod-readout";
    timerReadout.append(this.timerValueEl, this.timerSubEl);
    timerBody.append(timerDialWrap, timerReadout);

    this.timerCard.append(timerLabel, timerBody, syncBars);

    leftWing.append(this.ctxDialBtn, this.turnCard);
    rightWing.append(this.fleetCard, this.timerCard);

    // Unified Telemetry Bar inside telemetryFooter (Hardware Deck)
    const telemetryBar = document.createElement("div");
    telemetryBar.className = "telemetry-bar hardware-deck";

    const topRow = document.createElement("div");
    topRow.className = "telemetry-top-row";

    const llmTag = document.createElement("span");
    llmTag.className = "llm-tag";
    llmTag.textContent = "LLM";

    this.ctxModelBtn = document.createElement("button");
    this.ctxModelBtn.type = "button";
    this.ctxModelBtn.className = "hero-model-badge telemetry-model-btn";
    this.ctxModelBtn.textContent = "modelo —";
    this.ctxModelBtn.disabled = true;
    this.ctxModelBtn.title = "Modelo ativo ainda não reportado";
    this.ctxModelBtn.addEventListener("click", () => {
      if (this.currentModelName) {
        callbacks.onModelClick?.(this.currentModelName);
      }
    });

    this.ctxTokensEl = document.createElement("span");
    this.ctxTokensEl.className = "hero-tokens tabular";
    this.ctxTokensEl.textContent = "0 / 1.000.000";

    this.ctxPctPillEl = document.createElement("span");
    this.ctxPctPillEl.className = "hero-pct-pill tabular";
    this.ctxPctPillEl.dataset.level = "normal";
    this.ctxPctPillEl.textContent = "0.0%";

    this.ctxCacheEl = document.createElement("span");
    this.ctxCacheEl.className = "hero-cache-pill tabular";
    this.ctxCacheEl.textContent = "Cache 0.0%";

    topRow.append(llmTag, this.ctxModelBtn, this.ctxTokensEl, this.ctxPctPillEl, this.ctxCacheEl);

    const ctxTrack = document.createElement("div");
    ctxTrack.className = "gauge-bar-track";
    this.ctxBarEl = document.createElement("div");
    this.ctxBarEl.className = "gauge-bar-fill";
    this.ctxBarEl.dataset.level = "normal";
    ctxTrack.append(this.ctxBarEl);

    this.ctxTotalsEl = document.createElement("div");
    this.ctxTotalsEl.className = "hero-totals totals-legend tabular";
    const inLegend = createLegendItem("legend-dot-in", "IN");
    const cacheLegend = createLegendItem("legend-dot-cache", "CACHE");
    const outLegend = createLegendItem("legend-dot-out", "OUT");
    this.legendInValEl = inLegend.valueEl;
    this.legendCacheValEl = cacheLegend.valueEl;
    this.legendOutValEl = outLegend.valueEl;
    this.ctxTotalsEl.append(inLegend.item, cacheLegend.item, outLegend.item);

    telemetryBar.append(topRow, ctxTrack, this.ctxTotalsEl);
    telemetryFooter.append(telemetryBar);
  }

  update(snapshot: PollSnapshot): void {
    this.latestSnapshot = snapshot;
    const pct = Math.max(0, Math.min(100, Number(snapshot.context_pct || 0)));
    const tokens = Number(snapshot.context_tokens || 0);
    const limit = Number(snapshot.context_limit || 1_000_000);
    const cachePct = Number(snapshot.cache_hit_pct || 0);
    this.currentModelName = snapshot.model_name ? snapshot.model_name : "";
    const modelLabel = this.currentModelName || "modelo —";
    const level = resolveContextLevel(pct, snapshot.prefs?.context_preset || "50/70/85");

    const heroArc = computeArcOffset(pct, 32);
    this.ctxDialArcEl.setAttribute("stroke-dasharray", heroArc.circumference.toFixed(2));
    this.ctxDialArcEl.setAttribute("stroke-dashoffset", heroArc.offset.toFixed(2));
    this.ctxDialArcEl.dataset.level = level;
    this.ctxDialPctEl.textContent = `${pct.toFixed(0)}%`;
    this.ctxPrimaryEl.textContent = `${formatCompactTokens(tokens)} / ${formatCompactTokens(limit)}`;
    this.ctxCompactSubEl.textContent = `Cache ${cachePct.toFixed(0)}% · Raio-X`;
    const litCtxSlots = pct > 0 ? Math.min(6, Math.max(1, Math.round((pct / 100) * 6))) : 0;
    this.ctxBufferSlots.forEach((slot, idx) => {
      const lit = idx < litCtxSlots;
      slot.dataset.lit = lit ? "true" : "false";
      slot.dataset.level = lit ? level : "normal";
    });
    this.ctxDialBtn.title = `Contexto: ${formatInt(tokens)} / ${formatInt(limit)} (${pct.toFixed(1)}%). Clique para abrir Raio-X /context`;

    this.ctxModelBtn.textContent = modelLabel;
    this.ctxModelBtn.disabled = !this.currentModelName;
    this.ctxModelBtn.title = this.currentModelName
      ? `Modelo ativo: ${this.currentModelName} (clique para copiar)`
      : "Modelo ativo ainda não reportado";
    this.ctxTokensEl.textContent = `${formatInt(tokens)} / ${formatInt(limit)}`;
    this.ctxPctPillEl.textContent = `${pct.toFixed(1)}%`;
    this.ctxPctPillEl.dataset.level = level;
    this.ctxCacheEl.textContent = `Cache ${cachePct.toFixed(1)}%`;
    this.ctxCacheEl.title = `Taxa de cache hit da sessão: ${cachePct.toFixed(1)}%`;

    const totals = formatSessionTotalsCompact(snapshot.session_totals);
    this.legendInValEl.textContent = formatCompactTokens(Number(snapshot.session_totals?.input || 0));
    this.legendCacheValEl.textContent = formatCompactTokens(Number(snapshot.session_totals?.cache_read || 0));
    this.legendOutValEl.textContent = formatCompactTokens(Number(snapshot.session_totals?.output || 0));
    this.ctxTotalsEl.title = `Totais acumulados da sessão — ${totals.full}`;

    this.ctxBarEl.style.width = `${pct.toFixed(1)}%`;
    this.ctxBarEl.dataset.level = level;

    // 2. Turno
    const tools = Math.max(0, Number(snapshot.turn_tools || 0));
    const errors = Math.max(0, Number(snapshot.turn_errors || 0));
    const hasError = hasTurnError(snapshot);
    this.turnCard.dataset.error = hasError ? "true" : "false";

    const turnPct = tools > 0 ? Math.min(100, Math.max(12, tools * 2)) : 0;
    const turnArc = computeArcOffset(turnPct, 17);
    this.turnRingEl.setAttribute("stroke-dasharray", turnArc.circumference.toFixed(2));
    this.turnRingEl.setAttribute("stroke-dashoffset", turnArc.offset.toFixed(2));

    this.turnCountEl.textContent = String(tools);
    this.turnSubEl.textContent = `${errors} erro${errors === 1 ? "" : "s"}`;

    const litCount = tools > 0 ? Math.min(6, Math.max(1, tools)) : 0;
    this.turnStepSegs.forEach((seg, idx) => {
      const lit = idx < litCount;
      seg.dataset.lit = lit ? "true" : "false";
      seg.dataset.error = hasError && lit ? "true" : "false";
    });

    const rawActivity =
      snapshot.last_file || snapshot.last_cmd || snapshot.synaptic?.tool || "Sem atividade";
    const shortActivity = extractActivityBasename(rawActivity) || "Sem atividade";
    this.turnFooterEl.textContent = `>_ ${shortActivity}`;
    this.turnFooterEl.title = rawActivity;
    this.turnCard.title = hasError
      ? `Turno: ${tools} tool(s), ${errors} erro(s). Clique para investigar a falha`
      : `Turno: ${tools} tool(s) · ${shortActivity}. Clique para copiar alvo recente`;

    // 3. Frota
    const fleet = snapshot.fleet || [];
    let activeCount = 0;
    let doneCount = 0;
    let failedCount = 0;
    for (const item of fleet) {
      const st = String(item.status ?? item.state ?? "").toLowerCase();
      if (st === "running" || st === "waiting") {
        activeCount += 1;
      } else if (st === "done") {
        doneCount += 1;
      } else if (st === "failed") {
        failedCount += 1;
      }
    }
    this.fleetCard.dataset.active = activeCount > 0 ? "true" : "false";
    this.fleetValueEl.textContent = `${activeCount} ativo${activeCount === 1 ? "" : "s"}`;
    this.fleetSubEl.textContent = `${doneCount} ok · ${failedCount} err`;
    this.fleetCard.title = `Frota: ${activeCount} ativo(s), ${doneCount} concluído(s), ${failedCount} falha(s). Clique para destacar`;
    this.renderFleetBlips(activeCount, failedCount);
  }

  private renderFleetBlips(activeCount: number, failedCount: number): void {
    this.fleetBlipsGroup.textContent = "";
    const blipPositions: Array<[number, number]> = [
      [39, 20],
      [21, 38],
      [41, 39],
      [20, 21],
    ];
    const totalActive = Math.min(blipPositions.length, activeCount);
    for (let i = 0; i < totalActive; i++) {
      const [cx, cy] = blipPositions[i];
      this.fleetBlipsGroup.append(
        svgEl("circle", { cx, cy, r: 2.3, class: "radar-blip radar-blip-active" }),
      );
    }
    if (failedCount > 0) {
      this.fleetBlipsGroup.append(
        svgEl("circle", { cx: 30, cy: 17, r: 2.4, class: "radar-blip radar-blip-failed" }),
      );
    }
  }

  updateTimers(timers: TimerItem[], serverNowMs: number): void {
    this.timers = timers;
    if (serverNowMs > 0) {
      this.serverSkewMs = serverNowMs - Date.now();
    }
    this.renderTimerDisplay();

    const hasRunning = this.timers.some((t) => t.status === "running");
    if (hasRunning && this.tickerId === null) {
      this.tickerId = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) {
          return;
        }
        this.renderTimerDisplay();
      }, 1000);
    } else if (!hasRunning && this.tickerId !== null) {
      clearInterval(this.tickerId);
      this.tickerId = null;
    }
  }

  destroy(): void {
    if (this.tickerId !== null) {
      clearInterval(this.tickerId);
      this.tickerId = null;
    }
  }

  private renderTimerDisplay(): void {
    const primary = pickPrimaryTimer(this.timers);
    if (!primary) {
      this.timerCard.dataset.status = "idle";
      const arc = computeArcOffset(0, 16);
      this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
      this.timerValueEl.textContent = "Livre";
      this.timerSubEl.textContent = "Pronto";
      this.timerSubEl.title = "Pomodoro pronto";
      this.timerCard.title = "Timer: Livre (Pomodoro pronto). Clique para abrir a aba Timer";
      return;
    }

    if (primary.status === "running" && primary.ends_at_ms !== null) {
      const rem = Math.max(0, primary.ends_at_ms - (Date.now() + this.serverSkewMs));
      const clock = formatTimerClock(rem);
      const pct = computeTimerProgress(rem, primary.duration_ms);
      const arc = computeArcOffset(pct, 16);
      this.timerCard.dataset.status = "running";
      this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
      this.timerValueEl.textContent = clock;
      this.timerSubEl.textContent = "Rodando";
      this.timerSubEl.title = `${primary.label} · em andamento`;
      this.timerCard.title = `Timer: ${primary.label} (${clock} restantes). Clique para abrir a aba Timer`;
      return;
    }

    if (primary.status === "paused") {
      const rem = Math.max(0, Number(primary.paused_remaining_ms ?? primary.remaining_ms ?? 0));
      const clock = formatTimerClock(rem);
      const pct = computeTimerProgress(rem, primary.duration_ms);
      const arc = computeArcOffset(pct, 16);
      this.timerCard.dataset.status = "paused";
      this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
      this.timerValueEl.textContent = clock;
      this.timerSubEl.textContent = "Pausado";
      this.timerSubEl.title = `${primary.label} · pausado`;
      this.timerCard.title = `Timer: ${primary.label} pausado em ${clock}. Clique para abrir a aba Timer`;
      return;
    }

    this.timerCard.dataset.status = "finished";
    const arc = computeArcOffset(0, 16);
    this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
    this.timerValueEl.textContent = "00:00";
    this.timerSubEl.textContent = "Fim";
    this.timerSubEl.title = `${primary.label} · concluído`;
    this.timerCard.title = `Timer: ${primary.label} concluído. Clique para abrir a aba Timer`;
  }
}
