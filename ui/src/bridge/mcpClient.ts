import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostCapabilities,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";

export type SynapticStateName =
  | "idle"
  | "think"
  | "read"
  | "code"
  | "run"
  | "bug_lock"
  | "alert"
  | "harmonic_success";

export type SilenceMode = "normal" | "foco" | "pausa" | "silencio";
export type CognitiveProfile = "padrao" | "adhd" | "pts";

export interface SynapticState {
  state: SynapticStateName | string;
  color: string;
  pulse_hz: number;
  pulse_rate?: number;
  label: string;
  detail: string;
  tool: string | null;
  target: string | null;
  error_lock: boolean;
  timestamp?: number;
  last_transition?: number;
}

export interface FleetAgent {
  agent_id?: string;
  id?: string;
  agent_type?: string;
  type?: string;
  description?: string;
  model?: string | null;
  status?: "running" | "waiting" | "done" | "failed" | string;
  state?: "running" | "waiting" | "done" | "failed" | string;
  tools?: number;
  last_tool?: string | null;
  error?: string | null;
  started_at_ms?: number;
  updated_at_ms?: number;
  finished_at_ms?: number | null;
}

export interface PrefsState {
  cognitive_profile: CognitiveProfile | string;
  silence_mode: SilenceMode | string;
  skin: string;
  context_preset: string;
  sound_enabled: boolean;
  model_limits?: Record<string, number>;
}

export interface ShortcutItem {
  id: string;
  label: string;
  prompt: string;
  category?: string;
}

export interface RecentSession {
  session_id: string;
  workspace_paths: string[];
  model_name: string;
  context_pct: number;
  synaptic_state: string;
  updated_at_ms: number;
}

export interface TimerItem {
  id: string;
  label: string;
  kind: string;
  duration_ms: number;
  status: "running" | "paused" | "finished" | string;
  started_at_ms: number;
  ends_at_ms: number | null;
  paused_remaining_ms: number | null;
  remaining_ms: number;
}

export interface PollSnapshot {
  changed: boolean;
  mtime: number;
  session_id: string | null;
  workspace_paths: string[];
  transcript_path?: string;
  model_name: string;
  context_tokens: number;
  context_limit: number;
  context_pct: number;
  cache_hit_pct: number;
  session_totals: {
    input: number;
    cache_read: number;
    output: number;
  };
  warned_level?: number;
  turn_tools: number;
  turn_errors: number;
  last_error: string | null;
  last_cmd: string;
  last_file: string;
  skin: string;
  session_skin?: string | null;
  synaptic: SynapticState;
  fleet: FleetAgent[];
  prefs: PrefsState;
  shortcuts: ShortcutItem[];
  recent_sessions: RecentSession[];
  view?: string;
}

export interface PromptDeliveryHost {
  capabilities?: {
    updateModelContext?: unknown;
    message?: unknown;
  } | null;
  updateModelContext?: (params: {
    content: Array<{ type: "text"; text: string }>;
  }) => Promise<unknown>;
  copyText?: (text: string) => Promise<boolean>;
}

export interface DeliveryResult {
  ok: boolean;
  mode: "context" | "clipboard";
  text: string;
}

export interface MascotClipStrip {
  frame_count: number;
  frame_size: number;
  atlas_uri: string;
}

export interface MascotAtlasBundle {
  ok: boolean;
  skin: string;
  fps: number;
  frame_size: number;
  clips: Record<string, MascotClipStrip>;
}

interface QueuedEntry<T> {
  task: () => Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

/**
 * Concurrency-bounded FIFO async task queue (Antigravity enforces max 4 in-flight tools/call).
 */
export class RequestQueue {
  private readonly maxConcurrent: number;
  private activeCount = 0;
  private maxObservedCount = 0;
  private readonly waiting: Array<QueuedEntry<unknown>> = [];

  constructor(maxConcurrent = 4) {
    this.maxConcurrent = Math.max(1, Math.floor(maxConcurrent));
  }

  get inFlight(): number {
    return this.activeCount;
  }

  get pending(): number {
    return this.waiting.length;
  }

  get maxObserved(): number {
    return this.maxObservedCount;
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.waiting.push({
        task: task as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  private drain(): void {
    while (this.activeCount < this.maxConcurrent && this.waiting.length > 0) {
      const next = this.waiting.shift();
      if (!next) {
        return;
      }
      this.activeCount += 1;
      if (this.activeCount > this.maxObservedCount) {
        this.maxObservedCount = this.activeCount;
      }

      Promise.resolve()
        .then(() => next.task())
        .then(
          (value) => {
            this.activeCount -= 1;
            next.resolve(value);
            this.drain();
          },
          (err) => {
            this.activeCount -= 1;
            next.reject(err);
            this.drain();
          },
        );
    }
  }
}

export async function copyText(text: string): Promise<boolean> {
  if (!text) {
    return false;
  }

  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback inside sandboxed iframes
  }

  if (typeof document === "undefined" || !document.body) {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);

  try {
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

export async function deliverPromptOrContext(
  host: PromptDeliveryHost,
  text: string,
  preferContextPill = true,
): Promise<DeliveryResult> {
  const cleaned = String(text ?? "");
  if (!cleaned.trim()) {
    return { ok: false, mode: "clipboard", text: "" };
  }

  const canAttachContext =
    preferContextPill &&
    Boolean(host.capabilities?.updateModelContext) &&
    typeof host.updateModelContext === "function";

  if (canAttachContext && host.updateModelContext) {
    try {
      await host.updateModelContext({
        content: [{ type: "text", text: cleaned }],
      });
      return { ok: true, mode: "context", text: cleaned };
    } catch {
      // Fallback to clipboard if host rejects or transport is unavailable
    }
  }

  const writer = host.copyText ?? copyText;
  const ok = await writer(cleaned);
  return { ok, mode: "clipboard", text: cleaned };
}

export function createInitialSnapshot(): PollSnapshot {
  return {
    changed: true,
    mtime: 0,
    session_id: null,
    workspace_paths: [],
    model_name: "",
    context_tokens: 0,
    context_limit: 1_000_000,
    context_pct: 0,
    cache_hit_pct: 0,
    session_totals: { input: 0, cache_read: 0, output: 0 },
    turn_tools: 0,
    turn_errors: 0,
    last_error: null,
    last_cmd: "",
    last_file: "",
    skin: "brainiact-neon",
    synaptic: {
      state: "idle",
      color: "#00f0ff",
      pulse_hz: 0.8,
      label: "STANDBY CÓSMICO",
      detail: "Aguardando seu comando",
      tool: null,
      target: null,
      error_lock: false,
    },
    fleet: [],
    prefs: {
      cognitive_profile: "padrao",
      silence_mode: "normal",
      skin: "brainiact-neon",
      context_preset: "50/70/85",
      sound_enabled: true,
      model_limits: {},
    },
    shortcuts: [],
    recent_sessions: [],
  };
}

function applyHostContext(ctx: McpUiHostContext | undefined): void {
  if (!ctx) {
    return;
  }
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

function extractStructuredResult<T>(raw: {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: Array<{ type?: string; text?: string }>;
}): T {
  if (raw.structuredContent && typeof raw.structuredContent === "object") {
    if (raw.isError) {
      const msg =
        (typeof raw.structuredContent.error === "string" && raw.structuredContent.error) ||
        raw.content?.[0]?.text ||
        "Erro ao executar ferramenta MCP.";
      throw new Error(msg);
    }
    return raw.structuredContent as unknown as T;
  }

  const text = raw.content?.find((c) => typeof c.text === "string")?.text ?? "";
  if (raw.isError) {
    throw new Error(text || "Erro ao executar ferramenta MCP.");
  }
  if (text) {
    try {
      return JSON.parse(text) as T;
    } catch {
      return { ok: true, text } as unknown as T;
    }
  }
  return {} as T;
}

export interface PollRequestArgs {
  session_id?: string;
  since_mtime?: number;
}

export function shouldAutoPinSession(
  viewMode: "aux_pane" | "global",
  currentPinned: string | null,
  incomingSessionId: string | null,
  alreadyAutoPinned: boolean,
): boolean {
  return (
    viewMode === "aux_pane" &&
    !alreadyAutoPinned &&
    currentPinned === null &&
    Boolean(incomingSessionId && incomingSessionId.trim())
  );
}

/**
 * Coordinates mtime-based polling with generation fencing and pending forced-poll coalescing.
 * Prevents stale in-flight poll responses from overwriting newer sessions or mtimes.
 */
export class PollCoordinator {
  private pollGeneration = 0;
  private pollInFlight = false;
  private pendingForcedPoll = false;
  private lastMtime: number | null = null;
  private selectedSessionId: string | null = null;
  private activeCycle: Promise<void> | null = null;

  isInFlight(): boolean {
    return this.pollInFlight;
  }

  getLastMtime(): number | null {
    return this.lastMtime;
  }

  setLastMtime(mtime: number): void {
    if (typeof mtime === "number" && mtime > 0) {
      this.lastMtime = mtime;
    }
  }

  getSelectedSessionId(): string | null {
    return this.selectedSessionId;
  }

  selectSession(sessionId: string | null): void {
    this.selectedSessionId = sessionId && sessionId.trim() ? sessionId.trim() : null;
    this.lastMtime = null;
    this.pollGeneration += 1;
  }

  pinSessionQuiet(sessionId: string | null): void {
    this.selectedSessionId = sessionId && sessionId.trim() ? sessionId.trim() : null;
    this.pollGeneration += 1;
  }

  invalidate(): void {
    this.lastMtime = null;
    this.pollGeneration += 1;
  }

  poll(
    force: boolean,
    runner: (args: PollRequestArgs) => Promise<PollSnapshot | null>,
    onSnapshot: (snapshot: PollSnapshot) => void,
    onAfterValidPoll?: (wasForced: boolean) => Promise<void>,
  ): Promise<void> {
    if (force) {
      this.pollGeneration += 1;
    }

    if (this.pollInFlight) {
      if (force) {
        this.pendingForcedPoll = true;
        return this.activeCycle ?? Promise.resolve();
      }
      return Promise.resolve();
    }

    this.pollInFlight = true;
    const cycle = (async () => {
      let runForce = force;
      try {
        do {
          this.pendingForcedPoll = false;
          const gen = this.pollGeneration;
          const args: PollRequestArgs = {};
          if (this.selectedSessionId) {
            args.session_id = this.selectedSessionId;
          }
          if (!runForce && this.lastMtime !== null) {
            args.since_mtime = this.lastMtime;
          }

          try {
            const res = await runner(args);
            if (gen === this.pollGeneration && res) {
              if (typeof res.mtime === "number") {
                this.lastMtime = res.mtime;
              }
              if (res.changed !== false && "synaptic" in res) {
                onSnapshot(res);
              }
              if (onAfterValidPoll) {
                await onAfterValidPoll(runForce);
              }
            }
          } catch {
            // Fail silently on transient poll errors; next tick or pending forced poll retries
          }

          runForce = true;
        } while (this.pendingForcedPoll);
      } finally {
        this.pollInFlight = false;
        this.activeCycle = null;
      }
    })();

    this.activeCycle = cycle;
    return cycle;
  }
}

export interface McpAppBridge {
  ontoolinput?: App["ontoolinput"];
  ontoolresult?: App["ontoolresult"];
  onhostcontextchanged?: App["onhostcontextchanged"];
  connect(): Promise<unknown>;
  getHostContext(): McpUiHostContext | undefined;
  getHostCapabilities?(): McpUiHostCapabilities | undefined;
  callServerTool: App["callServerTool"];
  updateModelContext: App["updateModelContext"];
}

export class McpAppClient {
  private readonly app: McpAppBridge;
  private readonly queue: RequestQueue;
  private readonly pollCoordinator = new PollCoordinator();
  private snapshot: PollSnapshot;
  private timers: TimerItem[] = [];
  private timersNowMs = 0;
  private connected = false;
  private hasAutoPinned = false;
  private pollTimerId: ReturnType<typeof setInterval> | null = null;
  private timerSyncCounter = 0;
  private visibilityHandler: (() => void) | null = null;

  private readonly snapshotListeners = new Set<(snapshot: PollSnapshot) => void>();
  private readonly timerListeners = new Set<(timers: TimerItem[], nowMs: number) => void>();
  private readonly toastListeners = new Set<(message: string) => void>();
  private readonly themeListeners = new Set<() => void>();
  private readonly atlasCache = new Map<string, Promise<MascotAtlasBundle | null>>();

  constructor(app?: McpAppBridge) {
    this.app = app ?? new App({ name: "Brainiact", version: "1.0.0" }, {});
    this.queue = new RequestQueue(4);
    this.snapshot = createInitialSnapshot();
  }

  async connect(): Promise<void> {
    // Register all host event handlers BEFORE connect() so no initial notification is lost.
    this.app.ontoolinput = () => {
      // Initial tool input acknowledged; wait for tool result or poll snapshot.
    };

    this.app.ontoolresult = (result) => {
      const sc = result.structuredContent;
      if (sc && typeof sc === "object" && "synaptic" in sc && "prefs" in sc) {
        const incoming = sc as unknown as PollSnapshot;
        this.applySnapshot(incoming);
      }
    };

    this.app.onhostcontextchanged = (ctx) => {
      applyHostContext(ctx as McpUiHostContext);
      if ((ctx as McpUiHostContext | undefined)?.theme) {
        this.notifyTheme();
      }
    };

    try {
      await this.app.connect();
      this.connected = true;
      const ctx = this.app.getHostContext();
      applyHostContext(ctx);
      if (ctx?.theme) {
        this.notifyTheme();
      }
      if (
        shouldAutoPinSession(
          this.getViewMode(),
          this.pollCoordinator.getSelectedSessionId(),
          this.snapshot.session_id,
          this.hasAutoPinned,
        )
      ) {
        this.hasAutoPinned = true;
        this.pollCoordinator.pinSessionQuiet(this.snapshot.session_id);
      }
      await this.pollOnce(true);
    } catch {
      this.connected = false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  getCapabilities(): McpUiHostCapabilities | undefined {
    try {
      return this.app.getHostCapabilities?.();
    } catch {
      return undefined;
    }
  }

  getViewMode(): "aux_pane" | "global" {
    const caps = this.getCapabilities();
    return caps?.updateModelContext ? "aux_pane" : "global";
  }

  getSnapshot(): PollSnapshot {
    return this.snapshot;
  }

  getTimers(): { timers: TimerItem[]; nowMs: number } {
    return { timers: this.timers, nowMs: this.timersNowMs };
  }

  subscribe(listener: (snapshot: PollSnapshot) => void): () => void {
    this.snapshotListeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.snapshotListeners.delete(listener);
    };
  }

  subscribeTimers(listener: (timers: TimerItem[], nowMs: number) => void): () => void {
    this.timerListeners.add(listener);
    listener(this.timers, this.timersNowMs);
    return () => {
      this.timerListeners.delete(listener);
    };
  }

  subscribeToast(listener: (message: string) => void): () => void {
    this.toastListeners.add(listener);
    return () => {
      this.toastListeners.delete(listener);
    };
  }

  subscribeTheme(listener: () => void): () => void {
    this.themeListeners.add(listener);
    return () => {
      this.themeListeners.delete(listener);
    };
  }

  private notifyTheme(): void {
    for (const listener of this.themeListeners) {
      listener();
    }
  }

  notifyToast(message: string): void {
    for (const listener of this.toastListeners) {
      listener(message);
    }
  }

  startPolling(intervalMs = 1000): void {
    this.stopPolling();
    this.pollTimerId = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      if (this.pollCoordinator.isInFlight()) {
        return;
      }
      void this.pollOnce(false);
    }, intervalMs);

    if (typeof document !== "undefined" && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (!document.hidden && !this.pollCoordinator.isInFlight()) {
          void this.pollOnce(false);
        }
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
    }
  }

  stopPolling(): void {
    if (this.pollTimerId !== null) {
      clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    if (typeof document !== "undefined" && this.visibilityHandler) {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  async pollOnce(force = false): Promise<void> {
    if (!this.connected) {
      return;
    }
    await this.pollCoordinator.poll(
      force,
      (args) => this.callTool<PollSnapshot>("app_poll_state", args as Record<string, unknown>),
      (snap) => {
        this.applySnapshot(snap);
      },
      async (wasForced) => {
        this.timerSyncCounter += 1;
        if (wasForced || this.timerSyncCounter % 5 === 0) {
          await this.refreshTimers();
        }
      },
    );
  }

  async selectSession(sessionId: string | null): Promise<void> {
    this.pollCoordinator.selectSession(sessionId);
    await this.pollOnce(true);
  }

  isSessionPinned(): boolean {
    return this.pollCoordinator.getSelectedSessionId() !== null;
  }

  getPinnedSessionId(): string | null {
    return this.pollCoordinator.getSelectedSessionId();
  }

  async pinSession(sessionId: string | null): Promise<void> {
    this.hasAutoPinned = true;
    await this.selectSession(sessionId);
  }

  pinSessionLocally(sessionId: string | null): void {
    this.hasAutoPinned = true;
    this.pollCoordinator.pinSessionQuiet(sessionId);
  }

  applyTimers(timers: TimerItem[], nowMs: number): void {
    this.timers = Array.isArray(timers) ? timers : [];
    this.timersNowMs = typeof nowMs === "number" && nowMs > 0 ? nowMs : Date.now();
    for (const listener of this.timerListeners) {
      listener(this.timers, this.timersNowMs);
    }
  }

  async refreshTimers(): Promise<{ timers: TimerItem[]; now_ms: number }> {
    if (!this.connected) {
      return { timers: this.timers, now_ms: Date.now() };
    }
    try {
      const res = await this.callTool<{
        ok?: boolean;
        now_ms?: number;
        timers?: TimerItem[];
      }>("app_manage_timers", { action: "list" });
      this.applyTimers(
        Array.isArray(res.timers) ? res.timers : [],
        typeof res.now_ms === "number" ? res.now_ms : Date.now(),
      );
      return { timers: this.timers, now_ms: this.timersNowMs };
    } catch {
      return { timers: this.timers, now_ms: Date.now() };
    }
  }

  async callTool<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<T> {
    return this.queue.enqueue(async () => {
      const raw = await this.app.callServerTool({
        name,
        arguments: args ?? {},
      });
      return extractStructuredResult<T>(
        raw as {
          isError?: boolean;
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type?: string; text?: string }>;
        },
      );
    });
  }

  async clearBugLock(sessionId?: string | null): Promise<void> {
    const sid =
      sessionId ??
      this.pollCoordinator.getSelectedSessionId() ??
      this.snapshot.session_id;
    const args: Record<string, unknown> = sid ? { session_id: sid } : {};
    await this.callTool("app_clear_bug_lock", args);
    this.pollCoordinator.invalidate();
    this.notifyToast("Trava bug_lock limpa.");
    await this.pollOnce(true);
  }

  async setPrefs(patch: Record<string, unknown>): Promise<void> {
    await this.callTool("app_set_prefs", { patch });
    this.pollCoordinator.invalidate();
    await this.pollOnce(true);
  }

  async getMascotAtlas(skinId: string): Promise<MascotAtlasBundle | null> {
    const cleaned = (skinId || "brainiact-neon").trim() || "brainiact-neon";
    const cached = this.atlasCache.get(cleaned);
    if (cached) {
      return cached;
    }
    if (!this.connected) {
      return null;
    }
    const promise = this.callTool<MascotAtlasBundle>("app_get_mascot_atlas", {
      skin: cleaned,
    })
      .then((res) => {
        if (res && res.ok && res.clips && Object.keys(res.clips).length > 0) {
          return res;
        }
        this.atlasCache.delete(cleaned);
        return null;
      })
      .catch(() => {
        this.atlasCache.delete(cleaned);
        return null;
      });
    this.atlasCache.set(cleaned, promise);
    return promise;
  }

  async copyText(text: string): Promise<boolean> {
    const ok = await copyText(text);
    if (ok) {
      const preview = text.length > 36 ? `${text.slice(0, 33)}...` : text;
      this.notifyToast(`Copiado: ${preview}`);
    }
    return ok;
  }

  async deliverPromptOrContext(
    text: string,
    preferContextPill = true,
  ): Promise<DeliveryResult> {
    const host: PromptDeliveryHost = {
      capabilities: this.getCapabilities() ?? null,
      updateModelContext: this.connected
        ? (params) => this.app.updateModelContext(params)
        : undefined,
      copyText: (value) => copyText(value),
    };

    const result = await deliverPromptOrContext(host, text, preferContextPill);
    if (result.ok) {
      this.notifyToast(
        result.mode === "context"
          ? "Anexado ao próximo prompt."
          : "Copiado para a área de transferência.",
      );
    } else {
      this.notifyToast("Não foi possível enviar ou copiar o texto.");
    }
    return result;
  }

  private applySnapshot(next: PollSnapshot): void {
    if (
      shouldAutoPinSession(
        this.getViewMode(),
        this.pollCoordinator.getSelectedSessionId(),
        next.session_id,
        this.hasAutoPinned,
      )
    ) {
      this.hasAutoPinned = true;
      this.pollCoordinator.pinSessionQuiet(next.session_id);
    }
    this.snapshot = next;
    if (typeof next.mtime === "number" && next.mtime > 0) {
      this.pollCoordinator.setLastMtime(next.mtime);
    }
    for (const listener of this.snapshotListeners) {
      listener(this.snapshot);
    }
  }
}
