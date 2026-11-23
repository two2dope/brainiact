import { playPomodoroChime, unlockAudio } from "../../audio/synth.ts";
import type { PollSnapshot, TimerItem } from "../../bridge/mcpClient.ts";
import { formatTimerClock } from "../GaugesGrid.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export interface RemainingClock {
  remainingMs: number;
  clock: string;
}

/**
 * Computes zero-drift remaining milliseconds and formatted clock from `ends_at_ms` / `paused_remaining_ms`.
 */
export function formatRemaining(
  endsAtMs: number | null | undefined,
  pausedRemainingMs: number | null | undefined,
  nowMs: number = Date.now(),
): RemainingClock {
  let remainingMs = 0;
  if (endsAtMs !== null && endsAtMs !== undefined && Number.isFinite(endsAtMs)) {
    remainingMs = Math.max(0, endsAtMs - nowMs);
  } else if (
    pausedRemainingMs !== null &&
    pausedRemainingMs !== undefined &&
    Number.isFinite(pausedRemainingMs)
  ) {
    remainingMs = Math.max(0, pausedRemainingMs);
  }
  return {
    remainingMs,
    clock: formatTimerClock(remainingMs),
  };
}

/**
 * Returns timers that transitioned from active (`running`) to finished/expired between polls or ticks.
 */
export function detectCompletedTimers(
  prevTimers: readonly TimerItem[],
  nextTimers: readonly TimerItem[],
  nowMs: number,
): TimerItem[] {
  if (prevTimers.length === 0) {
    return [];
  }
  const prevById = new Map(prevTimers.map((t) => [t.id, t]));
  const completed: TimerItem[] = [];

  for (const timer of nextTimers) {
    const prev = prevById.get(timer.id);
    if (!prev || prev.status !== "running") {
      continue;
    }
    const isServerFinished = timer.status === "finished";
    const isClientExpired =
      timer.status === "running" &&
      timer.ends_at_ms !== null &&
      timer.ends_at_ms <= nowMs;
    if (isServerFinished || isClientExpired) {
      completed.push(timer);
    }
  }
  return completed;
}

export interface TimerToolResponse {
  ok?: boolean;
  now_ms?: number;
  timers?: TimerItem[];
  error?: string;
}

export interface TimerTabClient {
  callTool<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<T>;
  applyTimers(timers: TimerItem[], nowMs: number): void;
  refreshTimers(): Promise<{ timers: TimerItem[]; now_ms: number }>;
  notifyToast(message: string): void;
}

export class TimerTab implements TacticalTabPanel {
  private readonly client: TimerTabClient;
  private timers: TimerItem[] = [];
  private serverSkewMs = 0;
  private soundEnabled = true;
  private readonly chimedKeys = new Set<string>();
  private tickerId: ReturnType<typeof setInterval> | null = null;
  private listEl!: HTMLElement;
  private emptyEl!: HTMLElement;
  private customMinutesInput!: HTMLInputElement;
  private customLabelInput!: HTMLInputElement;
  private readonly clockEls = new Map<string, HTMLElement>();
  private hasInitialSync = false;

  constructor(client: TimerTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    // Presets & Custom Timer Card
    const startCard = document.createElement("div");
    startCard.className = "panel-card";

    const title = document.createElement("div");
    title.className = "section-title";
    title.textContent = "Pomodoro & Timers";

    const presetRow = document.createElement("div");
    presetRow.className = "btn-row";

    const pomo25Btn = document.createElement("button");
    pomo25Btn.type = "button";
    pomo25Btn.className = "btn btn-primary";
    pomo25Btn.textContent = "▶ Pomodoro 25 min";
    pomo25Btn.addEventListener("click", () => {
      void this.runAction("start", { minutes: 25, label: "Pomodoro 25m", kind: "pomodoro" });
    });

    const break5Btn = document.createElement("button");
    break5Btn.type = "button";
    break5Btn.className = "btn";
    break5Btn.textContent = "☕ Pausa 5 min";
    break5Btn.addEventListener("click", () => {
      void this.runAction("start", { minutes: 5, label: "Pausa 5m", kind: "break" });
    });

    presetRow.append(pomo25Btn, break5Btn);

    const customForm = document.createElement("form");
    customForm.className = "inline-form";
    customForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const mins = Number.parseFloat(this.customMinutesInput.value);
      if (!Number.isFinite(mins) || mins <= 0) {
        this.client.notifyToast("Informe minutos válidos (> 0).");
        return;
      }
      const label = this.customLabelInput.value.trim() || `Timer ${mins}m`;
      void this.runAction("start", { minutes: mins, label, kind: "custom" });
    });

    this.customMinutesInput = document.createElement("input");
    this.customMinutesInput.type = "number";
    this.customMinutesInput.className = "text-input input-compact";
    this.customMinutesInput.min = "1";
    this.customMinutesInput.max = "240";
    this.customMinutesInput.step = "1";
    this.customMinutesInput.value = "15";
    this.customMinutesInput.setAttribute("aria-label", "Minutos customizados");

    this.customLabelInput = document.createElement("input");
    this.customLabelInput.type = "text";
    this.customLabelInput.className = "text-input";
    this.customLabelInput.placeholder = "Rótulo opcional (ex: Sprint)";
    this.customLabelInput.setAttribute("aria-label", "Rótulo do timer");

    const customStartBtn = document.createElement("button");
    customStartBtn.type = "submit";
    customStartBtn.className = "btn";
    customStartBtn.textContent = "Iniciar";

    customForm.append(this.customMinutesInput, this.customLabelInput, customStartBtn);
    startCard.append(title, presetRow, customForm);

    // Active timers list
    const listCard = document.createElement("div");
    listCard.className = "panel-card";

    const listHeader = document.createElement("div");
    listHeader.className = "section-header";
    const listTitle = document.createElement("div");
    listTitle.className = "section-title";
    listTitle.textContent = "Timers ativos";
    const clearDoneBtn = document.createElement("button");
    clearDoneBtn.type = "button";
    clearDoneBtn.className = "btn";
    clearDoneBtn.textContent = "Limpar concluídos";
    clearDoneBtn.addEventListener("click", () => {
      void this.runAction("clear_finished");
    });
    listHeader.append(listTitle, clearDoneBtn);

    this.listEl = document.createElement("div");
    this.listEl.className = "timer-list";

    this.emptyEl = document.createElement("div");
    this.emptyEl.className = "muted-text";
    this.emptyEl.textContent = "Nenhum timer ativo no momento.";

    listCard.append(listHeader, this.listEl, this.emptyEl);
    stack.append(startCard, listCard);
    container.append(stack);
  }

  onActivate(): void {
    void this.client.refreshTimers();
  }

  update(snapshot: PollSnapshot): void {
    this.soundEnabled = snapshot.prefs?.sound_enabled !== false;
  }

  updateTimers(timers: TimerItem[], serverNowMs: number): void {
    if (serverNowMs > 0) {
      this.serverSkewMs = serverNowMs - Date.now();
    }

    const effectiveNow = Date.now() + this.serverSkewMs;
    if (this.hasInitialSync) {
      const newlyCompleted = detectCompletedTimers(this.timers, timers, effectiveNow);
      this.triggerCompletionSound(newlyCompleted);
    } else {
      for (const timer of timers) {
        if (timer.status === "finished") {
          this.chimedKeys.add(`${timer.id}:${timer.started_at_ms}`);
        }
      }
      this.hasInitialSync = true;
    }

    this.timers = timers;
    this.renderList();
    this.syncTicker();
  }

  destroy(): void {
    if (this.tickerId !== null) {
      clearInterval(this.tickerId);
      this.tickerId = null;
    }
  }

  private triggerCompletionSound(completed: readonly TimerItem[]): void {
    for (const timer of completed) {
      const key = `${timer.id}:${timer.started_at_ms}`;
      if (this.chimedKeys.has(key)) {
        continue;
      }
      this.chimedKeys.add(key);
      playPomodoroChime(this.soundEnabled);
      this.client.notifyToast(`Timer concluído: ${timer.label}`);
    }
  }

  private syncTicker(): void {
    const hasRunning = this.timers.some((t) => t.status === "running");
    if (hasRunning && this.tickerId === null) {
      this.tickerId = setInterval(() => {
        this.tickClocks();
      }, 1000);
    } else if (!hasRunning && this.tickerId !== null) {
      clearInterval(this.tickerId);
      this.tickerId = null;
    }
  }

  private tickClocks(): void {
    const now = Date.now() + this.serverSkewMs;
    let shouldRefresh = false;

    for (const timer of this.timers) {
      const clockEl = this.clockEls.get(timer.id);
      if (timer.status === "running") {
        const { remainingMs, clock } = formatRemaining(
          timer.ends_at_ms,
          timer.paused_remaining_ms,
          now,
        );
        if (clockEl) {
          clockEl.textContent = clock;
        }
        if (remainingMs === 0) {
          this.triggerCompletionSound([timer]);
          shouldRefresh = true;
        }
      }
    }

    if (shouldRefresh) {
      void this.client.refreshTimers();
    }
  }

  private renderList(): void {
    this.listEl.textContent = "";
    this.clockEls.clear();

    if (this.timers.length === 0) {
      this.emptyEl.hidden = false;
      return;
    }
    this.emptyEl.hidden = true;

    const now = Date.now() + this.serverSkewMs;
    for (const timer of this.timers) {
      const row = document.createElement("div");
      row.className = "timer-row";
      row.dataset.status = timer.status;

      const info = document.createElement("div");
      info.className = "timer-info";

      const labelEl = document.createElement("div");
      labelEl.className = "timer-label";
      labelEl.textContent = timer.label;

      const statusEl = document.createElement("div");
      statusEl.className = "timer-status";
      statusEl.textContent =
        timer.status === "running"
          ? "Em andamento"
          : timer.status === "paused"
            ? "Pausado"
            : "Concluído";

      info.append(labelEl, statusEl);

      const clockEl = document.createElement("div");
      clockEl.className = "timer-clock tabular";
      const { clock } = formatRemaining(
        timer.status === "running" ? timer.ends_at_ms : null,
        timer.status === "paused" ? (timer.paused_remaining_ms ?? timer.remaining_ms) : 0,
        now,
      );
      clockEl.textContent = clock;
      this.clockEls.set(timer.id, clockEl);

      const controls = document.createElement("div");
      controls.className = "timer-controls";

      if (timer.status === "running") {
        controls.append(
          this.makeActionBtn("Pausar", () => this.runAction("pause", { id: timer.id })),
        );
      } else if (timer.status === "paused") {
        controls.append(
          this.makeActionBtn("Retomar", () => this.runAction("resume", { id: timer.id }), true),
        );
      }

      controls.append(
        this.makeActionBtn("Reset", () => this.runAction("reset", { id: timer.id })),
        this.makeActionBtn("✕", () => this.runAction("delete", { id: timer.id }), false, true),
      );

      row.append(info, clockEl, controls);
      this.listEl.append(row);
    }
  }

  private makeActionBtn(
    text: string,
    onClick: () => Promise<void>,
    primary = false,
    danger = false,
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = primary ? "btn btn-primary" : danger ? "btn btn-danger" : "btn";
    btn.textContent = text;
    btn.addEventListener("click", () => {
      void onClick();
    });
    return btn;
  }

  private async runAction(action: string, payload?: Record<string, unknown>): Promise<void> {
    unlockAudio();
    try {
      const res = await this.client.callTool<TimerToolResponse>("app_manage_timers", {
        action,
        payload: payload ?? {},
      });
      if (Array.isArray(res.timers)) {
        this.client.applyTimers(res.timers, typeof res.now_ms === "number" ? res.now_ms : Date.now());
      } else {
        await this.client.refreshTimers();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao gerenciar timer.";
      this.client.notifyToast(msg);
    }
  }
}
