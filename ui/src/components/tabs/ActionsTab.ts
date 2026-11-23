import {
  deliverPromptOrContext,
  type DeliveryResult,
  type PollSnapshot,
  type PromptDeliveryHost,
} from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export const COMPACT_COMMAND = "/compact";

export const HANDOFF_PROMPT =
  "Resuma em um handoff objetivo o que foi feito, o estado atual, os arquivos tocados e o próximo passo único para continuar em um novo chat.";

export const CONTEXT_QUOTA_NOTE =
  "Cota global da conta (/usage) não é exposta localmente.";

export const CONTEXT_CATEGORIES_ORDER = [
  "baseline_system",
  "user_input",
  "planner_thinking",
  "tool_outputs",
  "subagents",
] as const;

export type ContextCategoryKey = (typeof CONTEXT_CATEGORIES_ORDER)[number];

const CATEGORY_LABELS: Record<ContextCategoryKey, string> = {
  baseline_system: "Sistema base",
  user_input: "Prompt usuário",
  planner_thinking: "Planner / Raciocínio",
  tool_outputs: "Saídas de tools",
  subagents: "Subagentes",
};

export interface RawCategoryEntry {
  tokens?: number;
  pct_of_context?: number;
  pct_of_limit?: number;
  bytes?: number;
  items?: number;
}

export interface RawTopConsumer {
  step_index?: number;
  category?: string;
  label?: string;
  approx_tokens?: number;
}

export interface ContextBreakdownResponse {
  model_name?: string;
  context_tokens?: number;
  context_limit?: number;
  context_pct?: number;
  cache_hit_pct?: number;
  categories?: Record<string, RawCategoryEntry | undefined>;
  top_consumers?: RawTopConsumer[];
  note?: string;
}

export interface NormalizedCategory {
  key: ContextCategoryKey;
  label: string;
  tokens: number;
  pctOfContext: number;
  pctOfLimit: number;
  items: number;
}

export interface NormalizedTopConsumer {
  stepIndex: number;
  category: string;
  label: string;
  approxTokens: number;
}

export interface NormalizedContextBreakdown {
  modelName: string;
  contextTokens: number;
  contextLimit: number;
  contextPct: number;
  cacheHitPct: number;
  categories: NormalizedCategory[];
  topConsumers: NormalizedTopConsumer[];
  note: string;
}

export async function executeCompactAction(
  copyFn: (text: string) => Promise<boolean>,
): Promise<{ ok: boolean; mode: "clipboard"; text: string }> {
  const ok = await copyFn(COMPACT_COMMAND);
  return { ok, mode: "clipboard", text: COMPACT_COMMAND };
}

export type HandoffHost =
  | PromptDeliveryHost
  | Pick<ActionsTabClient, "deliverPromptOrContext">;

function isClientDeliveryHost(
  host: HandoffHost,
): host is Pick<ActionsTabClient, "deliverPromptOrContext"> {
  return typeof (host as Partial<ActionsTabClient>).deliverPromptOrContext === "function";
}

export async function executeHandoffAction(
  host: HandoffHost,
): Promise<DeliveryResult> {
  if (isClientDeliveryHost(host)) {
    return host.deliverPromptOrContext(HANDOFF_PROMPT, true);
  }
  return deliverPromptOrContext(host, HANDOFF_PROMPT, true);
}

export function normalizeContextBreakdown(
  raw: ContextBreakdownResponse,
): NormalizedContextBreakdown {
  const cats = raw.categories ?? {};
  const categories: NormalizedCategory[] = CONTEXT_CATEGORIES_ORDER.map((key) => {
    const entry = cats[key] ?? {};
    return {
      key,
      label: CATEGORY_LABELS[key],
      tokens: Math.max(0, Number(entry.tokens || 0)),
      pctOfContext: Math.max(0, Math.min(100, Number(entry.pct_of_context || 0))),
      pctOfLimit: Math.max(0, Math.min(100, Number(entry.pct_of_limit || 0))),
      items: Math.max(0, Number(entry.items || 0)),
    };
  });

  const rawConsumers = Array.isArray(raw.top_consumers) ? raw.top_consumers : [];
  const topConsumers: NormalizedTopConsumer[] = rawConsumers.slice(0, 5).map((item, idx) => ({
    stepIndex: Number(item.step_index ?? idx),
    category: String(item.category || "tool_outputs"),
    label: String(item.label || "step"),
    approxTokens: Math.max(0, Number(item.approx_tokens || 0)),
  }));

  return {
    modelName: String(raw.model_name || ""),
    contextTokens: Math.max(0, Number(raw.context_tokens || 0)),
    contextLimit: Math.max(1, Number(raw.context_limit || 1_000_000)),
    contextPct: Math.max(0, Number(raw.context_pct || 0)),
    cacheHitPct: Math.max(0, Number(raw.cache_hit_pct || 0)),
    categories,
    topConsumers,
    note: raw.note && raw.note.trim() ? raw.note : CONTEXT_QUOTA_NOTE,
  };
}

function formatInt(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString("pt-BR");
}

export interface ActionsTabClient {
  callTool<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<T>;
  copyText(text: string): Promise<boolean>;
  deliverPromptOrContext(text: string, preferContextPill?: boolean): Promise<DeliveryResult>;
  notifyToast(message: string): void;
}

export class ActionsTab implements TacticalTabPanel {
  private readonly client: ActionsTabClient;
  private snapshot: PollSnapshot | null = null;
  private activeSessionId: string | null = null;
  private modelEl!: HTMLElement;
  private tokensEl!: HTMLElement;
  private cacheEl!: HTMLElement;
  private totalsEl!: HTMLElement;
  private copyCmdBtn!: HTMLButtonElement;
  private copyFileBtn!: HTMLButtonElement;
  private openFolderBtn!: HTMLButtonElement;
  private xrayBtn!: HTMLButtonElement;
  private breakdownBox!: HTMLElement;
  private barsListEl!: HTMLElement;
  private consumersListEl!: HTMLElement;
  private quotaNoteEl!: HTMLElement;
  private xrayLoading = false;

  constructor(client: ActionsTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    // Telemetry summary card
    const summaryCard = document.createElement("div");
    summaryCard.className = "panel-card";

    const summaryGrid = document.createElement("div");
    summaryGrid.className = "kv-grid";

    const modelItem = this.createKvItem("Modelo ativo");
    this.modelEl = modelItem.val;

    const tokensItem = this.createKvItem("Tokens / Limite");
    this.tokensEl = tokensItem.val;

    const cacheItem = this.createKvItem("Cache Hit");
    this.cacheEl = cacheItem.val;

    const totalsItem = this.createKvItem("Totais da sessão");
    this.totalsEl = totalsItem.val;

    summaryGrid.append(modelItem.box, tokensItem.box, cacheItem.box, totalsItem.box);
    summaryCard.append(summaryGrid);

    // Primary & Extra action buttons
    const actionsCard = document.createElement("div");
    actionsCard.className = "panel-card";

    const actionsTitle = document.createElement("div");
    actionsTitle.className = "section-title";
    actionsTitle.textContent = "Ações Táticas";

    const btnGrid = document.createElement("div");
    btnGrid.className = "action-grid";

    this.xrayBtn = document.createElement("button");
    this.xrayBtn.type = "button";
    this.xrayBtn.className = "btn btn-primary";
    this.xrayBtn.textContent = "Raio-X /context";
    this.xrayBtn.addEventListener("click", () => {
      void this.loadBreakdown();
    });

    const compactBtn = document.createElement("button");
    compactBtn.type = "button";
    compactBtn.className = "btn";
    compactBtn.textContent = "Compactar (/compact)";
    compactBtn.title = "Sempre copia /compact para a área de transferência";
    compactBtn.addEventListener("click", () => {
      void executeCompactAction((txt) => this.client.copyText(txt)).then((res) => {
        if (!res.ok) {
          this.client.notifyToast("Não foi possível copiar /compact.");
        }
      });
    });

    const handoffBtn = document.createElement("button");
    handoffBtn.type = "button";
    handoffBtn.className = "btn";
    handoffBtn.textContent = "Handoff (Novo chat)";
    handoffBtn.addEventListener("click", () => {
      void executeHandoffAction(this.client);
    });

    this.copyCmdBtn = document.createElement("button");
    this.copyCmdBtn.type = "button";
    this.copyCmdBtn.className = "btn";
    this.copyCmdBtn.textContent = "Copiar último comando";
    this.copyCmdBtn.disabled = true;
    this.copyCmdBtn.addEventListener("click", () => {
      const cmd = this.snapshot?.last_cmd;
      if (cmd) {
        void this.client.copyText(cmd);
      }
    });

    this.copyFileBtn = document.createElement("button");
    this.copyFileBtn.type = "button";
    this.copyFileBtn.className = "btn";
    this.copyFileBtn.textContent = "Copiar último arquivo";
    this.copyFileBtn.disabled = true;
    this.copyFileBtn.addEventListener("click", () => {
      const file = this.snapshot?.last_file;
      if (file) {
        void this.client.copyText(file);
      }
    });

    this.openFolderBtn = document.createElement("button");
    this.openFolderBtn.type = "button";
    this.openFolderBtn.className = "btn";
    this.openFolderBtn.textContent = "Abrir pasta";
    this.openFolderBtn.disabled = true;
    this.openFolderBtn.addEventListener("click", () => {
      void this.openWorkspaceFolder();
    });

    btnGrid.append(
      this.xrayBtn,
      compactBtn,
      handoffBtn,
      this.copyCmdBtn,
      this.copyFileBtn,
      this.openFolderBtn,
    );
    actionsCard.append(actionsTitle, btnGrid);

    // On-demand /context breakdown panel
    this.breakdownBox = document.createElement("div");
    this.breakdownBox.className = "panel-card";
    this.breakdownBox.hidden = true;

    const xrayTitle = document.createElement("div");
    xrayTitle.className = "section-title";
    xrayTitle.textContent = "Raio-X /context";

    this.barsListEl = document.createElement("div");
    this.barsListEl.className = "breakdown-bars";

    const topTitle = document.createElement("div");
    topTitle.className = "section-subtitle";
    topTitle.textContent = "Top 5 consumidores";

    this.consumersListEl = document.createElement("ol");
    this.consumersListEl.className = "consumers-list";

    this.quotaNoteEl = document.createElement("p");
    this.quotaNoteEl.className = "quota-note";
    this.quotaNoteEl.textContent = CONTEXT_QUOTA_NOTE;

    this.breakdownBox.append(
      xrayTitle,
      this.barsListEl,
      topTitle,
      this.consumersListEl,
      this.quotaNoteEl,
    );

    stack.append(summaryCard, actionsCard, this.breakdownBox);
    container.append(stack);
  }

  update(snapshot: PollSnapshot): void {
    const nextSessionId = snapshot.session_id || null;
    if (nextSessionId !== this.activeSessionId) {
      this.activeSessionId = nextSessionId;
      this.barsListEl.textContent = "";
      this.consumersListEl.textContent = "";
      this.breakdownBox.hidden = true;
    }

    this.snapshot = snapshot;
    const model = snapshot.model_name || "desconhecido";
    const tokens = Number(snapshot.context_tokens || 0);
    const limit = Number(snapshot.context_limit || 1_000_000);
    const pct = Number(snapshot.context_pct || 0);
    const cachePct = Number(snapshot.cache_hit_pct || 0);
    const totals = snapshot.session_totals ?? { input: 0, cache_read: 0, output: 0 };

    this.modelEl.textContent = model;
    this.modelEl.title = model;
    this.tokensEl.textContent = `${formatInt(tokens)} / ${formatInt(limit)} (${pct.toFixed(1)}%)`;
    this.cacheEl.textContent = `${cachePct.toFixed(1)}%`;
    this.totalsEl.textContent = `in ${formatInt(totals.input)} · cache ${formatInt(totals.cache_read)} · out ${formatInt(totals.output)}`;

    this.copyCmdBtn.disabled = !snapshot.last_cmd;
    this.copyCmdBtn.title = snapshot.last_cmd || "Nenhum comando recente";

    this.copyFileBtn.disabled = !snapshot.last_file;
    this.copyFileBtn.title = snapshot.last_file || "Nenhum arquivo recente";

    const ws = snapshot.workspace_paths?.[0] || "";
    this.openFolderBtn.disabled = !ws;
    this.openFolderBtn.title = ws || "Nenhum workspace ativo";
  }

  private createKvItem(label: string): { box: HTMLElement; val: HTMLElement } {
    const box = document.createElement("div");
    box.className = "kv-item";
    const lbl = document.createElement("div");
    lbl.className = "kv-label";
    lbl.textContent = label;
    const val = document.createElement("div");
    val.className = "kv-value tabular";
    val.textContent = "—";
    box.append(lbl, val);
    return { box, val };
  }

  private async loadBreakdown(): Promise<void> {
    if (this.xrayLoading) {
      return;
    }
    this.xrayLoading = true;
    this.xrayBtn.disabled = true;
    this.xrayBtn.textContent = "Analisando...";
    try {
      const sid = this.snapshot?.session_id;
      const args: Record<string, unknown> = sid ? { session_id: sid } : {};
      const raw = await this.client.callTool<ContextBreakdownResponse>(
        "app_read_context_breakdown",
        args,
      );
      this.renderBreakdown(normalizeContextBreakdown(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Falha ao ler /context.";
      this.client.notifyToast(msg);
    } finally {
      this.xrayLoading = false;
      this.xrayBtn.disabled = false;
      this.xrayBtn.textContent = "Raio-X /context";
    }
  }

  private renderBreakdown(data: NormalizedContextBreakdown): void {
    this.breakdownBox.hidden = false;
    this.barsListEl.textContent = "";

    for (const cat of data.categories) {
      const row = document.createElement("div");
      row.className = "breakdown-row";

      const meta = document.createElement("div");
      meta.className = "breakdown-meta";
      const nameEl = document.createElement("span");
      nameEl.textContent = cat.label;
      const statEl = document.createElement("span");
      statEl.className = "tabular";
      statEl.textContent = `${formatInt(cat.tokens)} (${cat.pctOfContext.toFixed(1)}%)`;
      meta.append(nameEl, statEl);

      const track = document.createElement("div");
      track.className = "breakdown-track";
      const fill = document.createElement("div");
      fill.className = "breakdown-fill";
      fill.style.width = `${cat.pctOfContext.toFixed(1)}%`;
      fill.dataset.category = cat.key;
      track.append(fill);

      row.append(meta, track);
      this.barsListEl.append(row);
    }

    this.consumersListEl.textContent = "";
    if (data.topConsumers.length === 0) {
      const empty = document.createElement("li");
      empty.className = "muted-text";
      empty.textContent = "Sem passos registrados no transcript ainda.";
      this.consumersListEl.append(empty);
    } else {
      for (const item of data.topConsumers) {
        const li = document.createElement("li");
        li.className = "consumer-item";
        const lbl = document.createElement("span");
        lbl.className = "consumer-label";
        lbl.textContent = item.label;
        lbl.title = `${item.category} · ${item.label}`;
        const tok = document.createElement("span");
        tok.className = "consumer-tokens tabular";
        tok.textContent = `~${formatInt(item.approxTokens)} tok`;
        li.append(lbl, tok);
        this.consumersListEl.append(li);
      }
    }

    this.quotaNoteEl.textContent = data.note;
  }

  private async openWorkspaceFolder(): Promise<void> {
    const ws = this.snapshot?.workspace_paths?.[0];
    if (!ws) {
      return;
    }
    try {
      await this.client.callTool("app_open_folder", { path: ws });
      this.client.notifyToast("Pasta aberta no sistema.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Falha ao abrir pasta.";
      this.client.notifyToast(msg);
    }
  }
}
