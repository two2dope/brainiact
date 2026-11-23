import type { DeliveryResult, PollSnapshot } from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export interface CofreData {
  available: boolean;
  root?: string | null;
  date?: string | null;
  next_step?: string | null;
  urgent?: string[];
  fios?: string[];
  pending_count?: number;
  warnings?: string[];
}

export interface DreamData {
  available: boolean;
  source?: "projeto" | "geral" | string | null;
  slug?: string | null;
  path?: string | null;
  content?: string;
  summary?: string;
}

export interface MemoryBundleResponse {
  cofre: CofreData;
  dream: DreamData;
}

export interface CaptureNoteResponse {
  path?: string;
}

export interface MemoryTabClient {
  callTool<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<T>;
  deliverPromptOrContext(text: string, preferContextPill?: boolean): Promise<DeliveryResult>;
  notifyToast(message: string): void;
}

export class MemoryTab implements TacticalTabPanel {
  private readonly client: MemoryTabClient;
  private workspacePath: string | null = null;
  private loadedOnce = false;

  private cofreMetaEl!: HTMLElement;
  private warningsEl!: HTMLElement;
  private nextStepBoxEl!: HTMLElement;
  private nextStepTextEl!: HTMLElement;
  private useNextStepBtn!: HTMLButtonElement;
  private urgentListEl!: HTMLElement;
  private fiosListEl!: HTMLElement;
  private noteTitleInput!: HTMLInputElement;
  private noteBodyInput!: HTMLTextAreaElement;
  private noteStatusEl!: HTMLElement;
  private dreamOriginBadge!: HTMLElement;
  private dreamSummaryEl!: HTMLElement;
  private currentNextStep = "";

  constructor(client: MemoryTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    // Cofre block
    const cofreCard = document.createElement("div");
    cofreCard.className = "panel-card";

    const cofreHeader = document.createElement("div");
    cofreHeader.className = "section-header";
    const cofreTitle = document.createElement("div");
    cofreTitle.className = "section-title";
    cofreTitle.textContent = "Cofre (só-leitura)";

    const headerRight = document.createElement("div");
    headerRight.className = "header-badges";
    this.cofreMetaEl = document.createElement("span");
    this.cofreMetaEl.className = "badge tabular";
    this.cofreMetaEl.textContent = "0 pendentes";
    const reloadBtn = document.createElement("button");
    reloadBtn.type = "button";
    reloadBtn.className = "btn";
    reloadBtn.textContent = "↻";
    reloadBtn.title = "Recarregar memória";
    reloadBtn.setAttribute("aria-label", "Recarregar memória");
    reloadBtn.addEventListener("click", () => {
      void this.loadMemory();
    });
    headerRight.append(this.cofreMetaEl, reloadBtn);
    cofreHeader.append(cofreTitle, headerRight);

    this.warningsEl = document.createElement("div");
    this.warningsEl.className = "memory-warnings";
    this.warningsEl.hidden = true;

    this.nextStepBoxEl = document.createElement("div");
    this.nextStepBoxEl.className = "next-step-box";
    const nsLabel = document.createElement("div");
    nsLabel.className = "kv-label";
    nsLabel.textContent = "Próximo passo (_hot.md)";
    this.nextStepTextEl = document.createElement("div");
    this.nextStepTextEl.className = "next-step-text";
    this.nextStepTextEl.textContent = "Nenhum próximo passo registrado.";
    this.useNextStepBtn = document.createElement("button");
    this.useNextStepBtn.type = "button";
    this.useNextStepBtn.className = "btn btn-primary";
    this.useNextStepBtn.textContent = "Usar no próximo prompt";
    this.useNextStepBtn.disabled = true;
    this.useNextStepBtn.addEventListener("click", () => {
      if (this.currentNextStep) {
        void this.client.deliverPromptOrContext(this.currentNextStep, true);
      }
    });
    this.nextStepBoxEl.append(nsLabel, this.nextStepTextEl, this.useNextStepBtn);

    const urgentTitle = document.createElement("div");
    urgentTitle.className = "section-subtitle";
    urgentTitle.textContent = "Urgente";
    this.urgentListEl = document.createElement("ul");
    this.urgentListEl.className = "memory-list";

    const fiosTitle = document.createElement("div");
    fiosTitle.className = "section-subtitle";
    fiosTitle.textContent = "Fios abertos";
    this.fiosListEl = document.createElement("ul");
    this.fiosListEl.className = "memory-list";

    // Note capture form
    const noteForm = document.createElement("form");
    noteForm.className = "note-form";
    noteForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      void this.submitNote();
    });

    const noteTitle = document.createElement("div");
    noteTitle.className = "section-subtitle";
    noteTitle.textContent = "Capturar nota → Raw/Notas/";

    this.noteTitleInput = document.createElement("input");
    this.noteTitleInput.type = "text";
    this.noteTitleInput.className = "text-input";
    this.noteTitleInput.placeholder = "Título da nota...";
    this.noteTitleInput.setAttribute("aria-label", "Título da nota");

    this.noteBodyInput = document.createElement("textarea");
    this.noteBodyInput.className = "text-input textarea-input";
    this.noteBodyInput.rows = 2;
    this.noteBodyInput.placeholder = "capturar nota…";
    this.noteBodyInput.setAttribute("aria-label", "Corpo da nota");

    const noteFooter = document.createElement("div");
    noteFooter.className = "toolbar-row";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn-primary";
    saveBtn.textContent = "Salvar em Raw/Notas/";
    this.noteStatusEl = document.createElement("span");
    this.noteStatusEl.className = "muted-text";
    noteFooter.append(saveBtn, this.noteStatusEl);

    noteForm.append(noteTitle, this.noteTitleInput, this.noteBodyInput, noteFooter);

    cofreCard.append(
      cofreHeader,
      this.warningsEl,
      this.nextStepBoxEl,
      urgentTitle,
      this.urgentListEl,
      fiosTitle,
      this.fiosListEl,
      noteForm,
    );

    // Dream block
    const dreamCard = document.createElement("div");
    dreamCard.className = "panel-card";

    const dreamHeader = document.createElement("div");
    dreamHeader.className = "section-header";
    const dreamTitle = document.createElement("div");
    dreamTitle.className = "section-title";
    dreamTitle.textContent = "Dream (MEMORY.md)";
    this.dreamOriginBadge = document.createElement("span");
    this.dreamOriginBadge.className = "badge";
    this.dreamOriginBadge.textContent = "indisponível";
    dreamHeader.append(dreamTitle, this.dreamOriginBadge);

    this.dreamSummaryEl = document.createElement("pre");
    this.dreamSummaryEl.className = "memory-summary";
    this.dreamSummaryEl.textContent = "Carregando...";

    dreamCard.append(dreamHeader, this.dreamSummaryEl);

    stack.append(cofreCard, dreamCard);
    container.append(stack);
  }

  onActivate(): void {
    if (!this.loadedOnce) {
      void this.loadMemory();
    }
  }

  update(snapshot: PollSnapshot): void {
    const nextWs = snapshot.workspace_paths?.[0] || null;
    if (nextWs !== this.workspacePath) {
      this.workspacePath = nextWs;
      if (this.loadedOnce) {
        void this.loadMemory();
      }
    }
  }

  private async loadMemory(): Promise<void> {
    try {
      const args: Record<string, unknown> = this.workspacePath
        ? { workspace_path: this.workspacePath }
        : {};
      const res = await this.client.callTool<MemoryBundleResponse>("app_read_memory", args);
      this.loadedOnce = true;
      this.renderBundle(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao ler memória.";
      this.client.notifyToast(msg);
    }
  }

  private renderBundle(data: MemoryBundleResponse): void {
    const cofre = data.cofre;
    const dateTag = cofre.date ? `${cofre.date} · ` : "";
    this.cofreMetaEl.textContent = `${dateTag}${cofre.pending_count ?? 0} pendentes`;

    const warnings = Array.isArray(cofre.warnings) ? cofre.warnings : [];
    this.warningsEl.textContent = "";
    if (warnings.length > 0) {
      this.warningsEl.hidden = false;
      for (const w of warnings) {
        const badge = document.createElement("span");
        badge.className = "badge badge-warn";
        badge.textContent = w;
        this.warningsEl.append(badge);
      }
    } else {
      this.warningsEl.hidden = true;
    }

    this.currentNextStep = (cofre.next_step || "").trim();
    if (this.currentNextStep) {
      this.nextStepTextEl.textContent = this.currentNextStep;
      this.useNextStepBtn.disabled = false;
    } else {
      this.nextStepTextEl.textContent = cofre.available
        ? "Nenhum próximo passo definido em _hot.md."
        : "Cofre não encontrado neste ambiente.";
      this.useNextStepBtn.disabled = true;
    }

    this.renderBulletList(this.urgentListEl, cofre.urgent, "Sem itens urgentes.");
    this.renderBulletList(this.fiosListEl, cofre.fios, "Sem fios abertos.");

    const dream = data.dream;
    if (dream.available) {
      const originLabel = dream.source === "projeto" ? "Projeto" : "Geral";
      this.dreamOriginBadge.textContent = originLabel;
      this.dreamOriginBadge.className =
        dream.source === "projeto" ? "badge badge-accent" : "badge";
      this.dreamOriginBadge.title = dream.path || "";
      this.dreamSummaryEl.textContent = dream.summary || "(MEMORY.md vazio)";
    } else {
      this.dreamOriginBadge.textContent = "indisponível";
      this.dreamOriginBadge.className = "badge";
      this.dreamSummaryEl.textContent = "Nenhum MEMORY.md consolidado encontrado.";
    }
  }

  private renderBulletList(
    ul: HTMLElement,
    items: string[] | undefined,
    emptyText: string,
  ): void {
    ul.textContent = "";
    const list = Array.isArray(items) ? items : [];
    if (list.length === 0) {
      const li = document.createElement("li");
      li.className = "muted-text";
      li.textContent = emptyText;
      ul.append(li);
      return;
    }
    for (const item of list) {
      const li = document.createElement("li");
      li.textContent = item;
      ul.append(li);
    }
  }

  private async submitNote(): Promise<void> {
    const title = this.noteTitleInput.value.trim();
    const body = this.noteBodyInput.value.trim();
    if (!title && !body) {
      this.client.notifyToast("Escreva um título ou conteúdo para a nota.");
      return;
    }
    try {
      const res = await this.client.callTool<CaptureNoteResponse>("app_capture_note", {
        title: title || body.slice(0, 40),
        body,
      });
      this.noteTitleInput.value = "";
      this.noteBodyInput.value = "";
      const savedPath = res.path || "Raw/Notas/";
      this.noteStatusEl.textContent = `Salvo: ${savedPath}`;
      this.noteStatusEl.title = savedPath;
      this.client.notifyToast("Nota salva em Raw/Notas/.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao salvar nota.";
      this.client.notifyToast(msg);
    }
  }
}
