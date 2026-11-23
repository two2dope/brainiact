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

export class GaugesGrid {
  private readonly root: HTMLElement;

  // Card 1: Contexto Hero
  private readonly ctxDialArcEl: SVGCircleElement;
  private readonly ctxDialPctEl: HTMLElement;
  private readonly ctxModelEl: HTMLElement;
  private readonly ctxTokensEl: HTMLElement;
  private readonly ctxCacheEl: HTMLElement;
  private readonly ctxTotalsEl: HTMLElement;
  private readonly ctxBarEl: HTMLElement;

  // Card 2: Turno (Signal Pulse Dial)
  private readonly turnCard: HTMLElement;
  private readonly turnRingEl: SVGCircleElement;
  private readonly turnCountEl: HTMLElement;
  private readonly turnSubEl: HTMLElement;
  private readonly turnFooterEl: HTMLElement;

  // Card 3: Frota (Azimuth Radar Scope)
  private readonly fleetCard: HTMLElement;
  private readonly fleetBlipsGroup: SVGGElement;
  private readonly fleetValueEl: HTMLElement;
  private readonly fleetSubEl: HTMLElement;

  // Card 4: Timer (Spin Cooldown Dial)
  private readonly timerCard: HTMLElement;
  private readonly timerArcEl: SVGCircleElement;
  private readonly timerValueEl: HTMLElement;
  private readonly timerSubEl: HTMLElement;

  private timers: TimerItem[] = [];
  private serverSkewMs = 0;
  private tickerId: ReturnType<typeof setInterval> | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement("section");
    this.root.className = "gauges-grid";
    this.root.setAttribute("aria-label", "Mostradores de Sessão");

    // 1. Hero Card — Contexto + Modelo + Tokens + Totais
    const heroCard = document.createElement("article");
    heroCard.className = "gauge-card gauge-card-hero";

    const heroDialWrap = document.createElement("div");
    heroDialWrap.className = "dial-wrap dial-wrap-hero";

    const heroSvg = svgEl("svg", {
      viewBox: "0 0 100 100",
      class: "dial-svg dial-svg-hero",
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
    this.ctxDialPctEl.textContent = "0.0%";
    heroDialWrap.append(heroSvg, this.ctxDialPctEl);

    const heroDetails = document.createElement("div");
    heroDetails.className = "hero-details";

    const heroTopRow = document.createElement("div");
    heroTopRow.className = "hero-top-row";
    const ctxLabel = document.createElement("span");
    ctxLabel.className = "gauge-label";
    ctxLabel.textContent = "Contexto";
    this.ctxModelEl = document.createElement("span");
    this.ctxModelEl.className = "hero-model-badge";
    this.ctxModelEl.textContent = "modelo —";
    heroTopRow.append(ctxLabel, this.ctxModelEl);

    const heroMetricRow = document.createElement("div");
    heroMetricRow.className = "hero-metric-row";
    this.ctxTokensEl = document.createElement("span");
    this.ctxTokensEl.className = "hero-tokens tabular";
    this.ctxTokensEl.textContent = "0 / 1.000.000";
    this.ctxCacheEl = document.createElement("span");
    this.ctxCacheEl.className = "hero-cache-pill tabular";
    this.ctxCacheEl.textContent = "Cache 0.0%";
    heroMetricRow.append(this.ctxTokensEl, this.ctxCacheEl);

    this.ctxTotalsEl = document.createElement("div");
    this.ctxTotalsEl.className = "hero-totals tabular";
    this.ctxTotalsEl.textContent = "in 0 · cache 0 · out 0";

    const ctxTrack = document.createElement("div");
    ctxTrack.className = "gauge-bar-track";
    this.ctxBarEl = document.createElement("div");
    this.ctxBarEl.className = "gauge-bar-fill";
    this.ctxBarEl.dataset.level = "normal";
    ctxTrack.append(this.ctxBarEl);

    heroDetails.append(heroTopRow, heroMetricRow, this.ctxTotalsEl, ctxTrack);
    heroCard.append(heroDialWrap, heroDetails);

    // Trio Container (Cards 2, 3, 4)
    const trio = document.createElement("div");
    trio.className = "gauges-trio";

    // 2. Turno — Signal Pulse Dial
    this.turnCard = document.createElement("article");
    this.turnCard.className = "gauge-card gauge-card-trio";
    this.turnCard.dataset.error = "false";
    const turnLabel = document.createElement("div");
    turnLabel.className = "gauge-label";
    turnLabel.textContent = "Turno";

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

    this.turnFooterEl = document.createElement("div");
    this.turnFooterEl.className = "gauge-sub trio-footer";
    this.turnFooterEl.textContent = "Sem atividade";

    this.turnCard.append(turnLabel, turnDialWrap, this.turnSubEl, this.turnFooterEl);

    // 3. Frota — Azimuth Radar Scope
    this.fleetCard = document.createElement("article");
    this.fleetCard.className = "gauge-card gauge-card-trio";
    this.fleetCard.dataset.active = "false";
    const fleetLabel = document.createElement("div");
    fleetLabel.className = "gauge-label";
    fleetLabel.textContent = "Frota";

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

    this.fleetCard.append(fleetLabel, fleetDialWrap, this.fleetValueEl, this.fleetSubEl);

    // 4. Timer — Spin Cooldown Dial
    this.timerCard = document.createElement("article");
    this.timerCard.className = "gauge-card gauge-card-trio";
    this.timerCard.dataset.status = "idle";
    const timerLabel = document.createElement("div");
    timerLabel.className = "gauge-label";
    timerLabel.textContent = "Timer";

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

    this.timerCard.append(timerLabel, timerDialWrap, this.timerValueEl, this.timerSubEl);

    trio.append(this.turnCard, this.fleetCard, this.timerCard);
    this.root.append(heroCard, trio);
    container.append(this.root);
  }

  update(snapshot: PollSnapshot): void {
    const pct = Math.max(0, Math.min(100, Number(snapshot.context_pct || 0)));
    const tokens = Number(snapshot.context_tokens || 0);
    const limit = Number(snapshot.context_limit || 1_000_000);
    const cachePct = Number(snapshot.cache_hit_pct || 0);
    const model = snapshot.model_name ? snapshot.model_name : "modelo —";
    const level = resolveContextLevel(pct, snapshot.prefs?.context_preset || "50/70/85");

    const heroArc = computeArcOffset(pct, 32);
    this.ctxDialArcEl.setAttribute("stroke-dasharray", heroArc.circumference.toFixed(2));
    this.ctxDialArcEl.setAttribute("stroke-dashoffset", heroArc.offset.toFixed(2));
    this.ctxDialArcEl.dataset.level = level;
    this.ctxDialPctEl.textContent = `${pct.toFixed(1)}%`;

    this.ctxModelEl.textContent = model;
    this.ctxModelEl.title = model;
    this.ctxTokensEl.textContent = `${formatInt(tokens)} / ${formatInt(limit)}`;
    this.ctxCacheEl.textContent = `Cache ${cachePct.toFixed(1)}%`;

    const totals = formatSessionTotalsCompact(snapshot.session_totals);
    this.ctxTotalsEl.textContent = totals.compact;
    this.ctxTotalsEl.title = totals.full;

    this.ctxBarEl.style.width = `${pct.toFixed(1)}%`;
    this.ctxBarEl.dataset.level = level;

    // 2. Turno
    const tools = Math.max(0, Number(snapshot.turn_tools || 0));
    const errors = Math.max(0, Number(snapshot.turn_errors || 0));
    const hasError = errors > 0 || Boolean(snapshot.synaptic?.error_lock);
    this.turnCard.dataset.error = hasError ? "true" : "false";

    const turnPct = tools > 0 ? Math.min(100, Math.max(12, tools * 2)) : 0;
    const turnArc = computeArcOffset(turnPct, 17);
    this.turnRingEl.setAttribute("stroke-dasharray", turnArc.circumference.toFixed(2));
    this.turnRingEl.setAttribute("stroke-dashoffset", turnArc.offset.toFixed(2));

    this.turnCountEl.textContent = String(tools);
    this.turnSubEl.textContent = `${errors} erro${errors === 1 ? "" : "s"}`;

    const rawActivity =
      snapshot.last_file || snapshot.last_cmd || snapshot.synaptic?.tool || "Sem atividade";
    const shortActivity = extractActivityBasename(rawActivity) || "Sem atividade";
    this.turnFooterEl.textContent = shortActivity;
    this.turnFooterEl.title = rawActivity;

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
      return;
    }

    if (primary.status === "running" && primary.ends_at_ms !== null) {
      const rem = Math.max(0, primary.ends_at_ms - (Date.now() + this.serverSkewMs));
      const pct = computeTimerProgress(rem, primary.duration_ms);
      const arc = computeArcOffset(pct, 16);
      this.timerCard.dataset.status = "running";
      this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
      this.timerValueEl.textContent = formatTimerClock(rem);
      this.timerSubEl.textContent = "Rodando";
      this.timerSubEl.title = `${primary.label} · em andamento`;
      return;
    }

    if (primary.status === "paused") {
      const rem = Math.max(0, Number(primary.paused_remaining_ms ?? primary.remaining_ms ?? 0));
      const pct = computeTimerProgress(rem, primary.duration_ms);
      const arc = computeArcOffset(pct, 16);
      this.timerCard.dataset.status = "paused";
      this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
      this.timerValueEl.textContent = formatTimerClock(rem);
      this.timerSubEl.textContent = "Pausado";
      this.timerSubEl.title = `${primary.label} · pausado`;
      return;
    }

    this.timerCard.dataset.status = "finished";
    const arc = computeArcOffset(0, 16);
    this.timerArcEl.setAttribute("stroke-dashoffset", arc.offset.toFixed(2));
    this.timerValueEl.textContent = "00:00";
    this.timerSubEl.textContent = "Fim";
    this.timerSubEl.title = `${primary.label} · concluído`;
  }
}
