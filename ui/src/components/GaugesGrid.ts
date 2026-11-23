import type { PollSnapshot, TimerItem } from "../bridge/mcpClient.ts";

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

export class GaugesGrid {
  private readonly root: HTMLElement;

  // Gauge 1: Contexto
  private readonly ctxValueEl: HTMLElement;
  private readonly ctxSubEl: HTMLElement;
  private readonly ctxBarEl: HTMLElement;

  // Gauge 2: Turno
  private readonly turnValueEl: HTMLElement;
  private readonly turnSubEl: HTMLElement;

  // Gauge 3: Frota
  private readonly fleetValueEl: HTMLElement;
  private readonly fleetSubEl: HTMLElement;

  // Gauge 4: Timer
  private readonly timerValueEl: HTMLElement;
  private readonly timerSubEl: HTMLElement;

  private timers: TimerItem[] = [];
  private serverSkewMs = 0;
  private tickerId: ReturnType<typeof setInterval> | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement("section");
    this.root.className = "gauges-grid";
    this.root.setAttribute("aria-label", "Mostradores de Sessão");

    // 1. Contexto
    const ctxCard = document.createElement("article");
    ctxCard.className = "gauge-card";
    const ctxLabel = document.createElement("div");
    ctxLabel.className = "gauge-label";
    ctxLabel.textContent = "Contexto";
    this.ctxValueEl = document.createElement("div");
    this.ctxValueEl.className = "gauge-value tabular";
    this.ctxValueEl.textContent = "0.0%";
    const ctxTrack = document.createElement("div");
    ctxTrack.className = "gauge-bar-track";
    this.ctxBarEl = document.createElement("div");
    this.ctxBarEl.className = "gauge-bar-fill";
    ctxTrack.append(this.ctxBarEl);
    this.ctxSubEl = document.createElement("div");
    this.ctxSubEl.className = "gauge-sub tabular";
    this.ctxSubEl.textContent = "0 / 1M · Cache 0%";
    ctxCard.append(ctxLabel, this.ctxValueEl, ctxTrack, this.ctxSubEl);

    // 2. Turno
    const turnCard = document.createElement("article");
    turnCard.className = "gauge-card";
    const turnLabel = document.createElement("div");
    turnLabel.className = "gauge-label";
    turnLabel.textContent = "Turno";
    this.turnValueEl = document.createElement("div");
    this.turnValueEl.className = "gauge-value tabular";
    this.turnValueEl.textContent = "0 tools · 0 erros";
    this.turnSubEl = document.createElement("div");
    this.turnSubEl.className = "gauge-sub";
    this.turnSubEl.textContent = "Sem atividade no turno";
    turnCard.append(turnLabel, this.turnValueEl, this.turnSubEl);

    // 3. Frota
    const fleetCard = document.createElement("article");
    fleetCard.className = "gauge-card";
    const fleetLabel = document.createElement("div");
    fleetLabel.className = "gauge-label";
    fleetLabel.textContent = "Frota";
    this.fleetValueEl = document.createElement("div");
    this.fleetValueEl.className = "gauge-value tabular";
    this.fleetValueEl.textContent = "0 ativos";
    this.fleetSubEl = document.createElement("div");
    this.fleetSubEl.className = "gauge-sub tabular";
    this.fleetSubEl.textContent = "0 concluídos · 0 falhas";
    fleetCard.append(fleetLabel, this.fleetValueEl, this.fleetSubEl);

    // 4. Timer
    const timerCard = document.createElement("article");
    timerCard.className = "gauge-card";
    const timerLabel = document.createElement("div");
    timerLabel.className = "gauge-label";
    timerLabel.textContent = "Timer";
    this.timerValueEl = document.createElement("div");
    this.timerValueEl.className = "gauge-value tabular";
    this.timerValueEl.textContent = "Livre";
    this.timerSubEl = document.createElement("div");
    this.timerSubEl.className = "gauge-sub";
    this.timerSubEl.textContent = "Pomodoro pronto";
    timerCard.append(timerLabel, this.timerValueEl, this.timerSubEl);

    this.root.append(ctxCard, turnCard, fleetCard, timerCard);
    container.append(this.root);
  }

  update(snapshot: PollSnapshot): void {
    const pct = Math.max(0, Math.min(100, Number(snapshot.context_pct || 0)));
    const tokens = Number(snapshot.context_tokens || 0);
    const limit = Number(snapshot.context_limit || 1_000_000);
    const cachePct = Number(snapshot.cache_hit_pct || 0);
    const model = snapshot.model_name ? snapshot.model_name : "modelo —";

    this.ctxValueEl.textContent = `${pct.toFixed(1)}% · ${model}`;
    this.ctxValueEl.title = `${pct.toFixed(1)}% · ${model}`;
    this.ctxBarEl.style.width = `${pct.toFixed(1)}%`;
    this.ctxBarEl.dataset.level = resolveContextLevel(
      pct,
      snapshot.prefs?.context_preset || "50/70/85",
    );
    this.ctxSubEl.textContent = `${formatCompactTokens(tokens)} / ${formatCompactTokens(limit)} · Cache ${cachePct.toFixed(0)}%`;

    const tools = Number(snapshot.turn_tools || 0);
    const errors = Number(snapshot.turn_errors || 0);
    this.turnValueEl.textContent = `${tools} tools · ${errors} erro${errors === 1 ? "" : "s"}`;
    const lastActivity =
      snapshot.last_file || snapshot.last_cmd || snapshot.synaptic?.tool || "Sem atividade no turno";
    this.turnSubEl.textContent = lastActivity;
    this.turnSubEl.title = lastActivity;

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
    this.fleetValueEl.textContent = `${activeCount} ativo${activeCount === 1 ? "" : "s"}`;
    this.fleetSubEl.textContent = `${doneCount} concluído${doneCount === 1 ? "" : "s"} · ${failedCount} falha${failedCount === 1 ? "" : "s"}`;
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
      this.timerValueEl.textContent = "Livre";
      this.timerSubEl.textContent = "Pomodoro pronto";
      return;
    }

    if (primary.status === "running" && primary.ends_at_ms !== null) {
      const rem = Math.max(0, primary.ends_at_ms - (Date.now() + this.serverSkewMs));
      this.timerValueEl.textContent = formatTimerClock(rem);
      this.timerSubEl.textContent = `${primary.label} · em andamento`;
      return;
    }

    if (primary.status === "paused") {
      const rem = Math.max(0, Number(primary.paused_remaining_ms ?? primary.remaining_ms ?? 0));
      this.timerValueEl.textContent = formatTimerClock(rem);
      this.timerSubEl.textContent = `${primary.label} · pausado`;
      return;
    }

    this.timerValueEl.textContent = "00:00";
    this.timerSubEl.textContent = `${primary.label} · concluído`;
  }
}
