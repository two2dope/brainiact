import type { PollSnapshot } from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export interface AgendaDeadline {
  id: string;
  date: string;
  title: string;
  source: "cofre" | "local" | string;
}

export interface AgendaReminder {
  id: string;
  title: string;
  time?: string;
  recurrence?: string;
  enabled?: boolean;
  last_ack_date?: string | null;
}

export interface AgendaResponse {
  ok?: boolean;
  action?: string;
  deadlines?: AgendaDeadline[];
  reminders?: AgendaReminder[];
  error?: string;
}

export interface AgendaTabClient {
  callTool<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<T>;
  notifyToast(message: string): void;
}

export function formatLocalIsoDate(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export class AgendaTab implements TacticalTabPanel {
  private readonly client: AgendaTabClient;
  private dateInput!: HTMLInputElement;
  private titleInput!: HTMLInputElement;
  private deadlinesListEl!: HTMLElement;
  private deadlinesEmptyEl!: HTMLElement;
  private remindersListEl!: HTMLElement;
  private remindersEmptyEl!: HTMLElement;
  private remTitleInput!: HTMLInputElement;
  private remTimeInput!: HTMLInputElement;
  private loadedOnce = false;

  constructor(client: AgendaTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    // Deadlines card
    const dlCard = document.createElement("div");
    dlCard.className = "panel-card";

    const dlHeader = document.createElement("div");
    dlHeader.className = "section-header";
    const dlTitle = document.createElement("div");
    dlTitle.className = "section-title";
    dlTitle.textContent = "Prazos";
    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "btn";
    refreshBtn.textContent = "↻";
    refreshBtn.title = "Recarregar agenda";
    refreshBtn.setAttribute("aria-label", "Recarregar agenda");
    refreshBtn.addEventListener("click", () => {
      void this.runAgenda("list");
    });
    dlHeader.append(dlTitle, refreshBtn);

    const dlForm = document.createElement("form");
    dlForm.className = "inline-form";
    dlForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const date = this.dateInput.value.trim();
      const title = this.titleInput.value.trim();
      if (!date || !title) {
        this.client.notifyToast("Informe data e título do prazo.");
        return;
      }
      void this.runAgenda("add_deadline", { date, title }).then((ok) => {
        if (ok) {
          this.titleInput.value = "";
        }
      });
    });

    this.dateInput = document.createElement("input");
    this.dateInput.type = "date";
    this.dateInput.className = "text-input input-date";
    this.dateInput.value = formatLocalIsoDate();
    this.dateInput.setAttribute("aria-label", "Data do prazo");

    this.titleInput = document.createElement("input");
    this.titleInput.type = "text";
    this.titleInput.className = "text-input";
    this.titleInput.placeholder = "Novo prazo...";
    this.titleInput.setAttribute("aria-label", "Título do prazo");

    const addDlBtn = document.createElement("button");
    addDlBtn.type = "submit";
    addDlBtn.className = "btn btn-primary";
    addDlBtn.textContent = "Adicionar";

    dlForm.append(this.dateInput, this.titleInput, addDlBtn);

    this.deadlinesListEl = document.createElement("div");
    this.deadlinesListEl.className = "agenda-list";

    this.deadlinesEmptyEl = document.createElement("div");
    this.deadlinesEmptyEl.className = "muted-text";
    this.deadlinesEmptyEl.textContent = "Nenhum prazo cadastrado.";

    dlCard.append(dlHeader, dlForm, this.deadlinesListEl, this.deadlinesEmptyEl);

    // Recurring reminders card
    const remCard = document.createElement("div");
    remCard.className = "panel-card";

    const remTitle = document.createElement("div");
    remTitle.className = "section-title";
    remTitle.textContent = "Lembretes Recorrentes";

    const remForm = document.createElement("form");
    remForm.className = "inline-form";
    remForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const title = this.remTitleInput.value.trim();
      const time = this.remTimeInput.value.trim();
      if (!title) {
        this.client.notifyToast("Informe o título do lembrete.");
        return;
      }
      void this.runAgenda("add_reminder", { title, time, recurrence: "daily" }).then((ok) => {
        if (ok) {
          this.remTitleInput.value = "";
          this.remTimeInput.value = "";
        }
      });
    });

    this.remTitleInput = document.createElement("input");
    this.remTitleInput.type = "text";
    this.remTitleInput.className = "text-input";
    this.remTitleInput.placeholder = "Novo lembrete diário...";
    this.remTitleInput.setAttribute("aria-label", "Título do lembrete");

    this.remTimeInput = document.createElement("input");
    this.remTimeInput.type = "time";
    this.remTimeInput.className = "text-input input-time";
    this.remTimeInput.setAttribute("aria-label", "Horário do lembrete");

    const addRemBtn = document.createElement("button");
    addRemBtn.type = "submit";
    addRemBtn.className = "btn";
    addRemBtn.textContent = "+ Lembrete";

    remForm.append(this.remTitleInput, this.remTimeInput, addRemBtn);

    this.remindersListEl = document.createElement("div");
    this.remindersListEl.className = "agenda-list";

    this.remindersEmptyEl = document.createElement("div");
    this.remindersEmptyEl.className = "muted-text";
    this.remindersEmptyEl.textContent = "Nenhum lembrete recorrente.";

    remCard.append(remTitle, remForm, this.remindersListEl, this.remindersEmptyEl);

    stack.append(dlCard, remCard);
    container.append(stack);
  }

  onActivate(): void {
    if (!this.loadedOnce) {
      void this.runAgenda("list");
    }
  }

  update(_snapshot: PollSnapshot): void {
    // Loaded on tab activation and mutated directly via app_manage_agenda.
  }

  private async runAgenda(
    action: string,
    payload?: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      const res = await this.client.callTool<AgendaResponse>("app_manage_agenda", {
        action,
        payload: payload ?? {},
      });
      this.loadedOnce = true;
      this.renderAgenda(res);
      return res.ok !== false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao atualizar agenda.";
      this.client.notifyToast(msg);
      return false;
    }
  }

  private renderAgenda(data: AgendaResponse): void {
    const deadlines = Array.isArray(data.deadlines) ? data.deadlines : [];
    const reminders = Array.isArray(data.reminders) ? data.reminders : [];

    this.deadlinesListEl.textContent = "";
    if (deadlines.length === 0) {
      this.deadlinesEmptyEl.hidden = false;
    } else {
      this.deadlinesEmptyEl.hidden = true;
      for (const dl of deadlines) {
        const row = document.createElement("div");
        row.className = "agenda-row";

        const dateEl = document.createElement("span");
        dateEl.className = "agenda-date tabular";
        dateEl.textContent = dl.date;

        const titleEl = document.createElement("span");
        titleEl.className = "agenda-title";
        titleEl.textContent = dl.title;
        titleEl.title = dl.title;

        row.append(dateEl, titleEl);

        if (dl.source === "cofre") {
          const badge = document.createElement("span");
          badge.className = "badge badge-accent";
          badge.textContent = "Cofre";
          badge.title = "Sincronizado do Cofre (somente leitura)";
          row.append(badge);
        } else {
          const removeBtn = document.createElement("button");
          removeBtn.type = "button";
          removeBtn.className = "btn btn-danger";
          removeBtn.textContent = "✕";
          removeBtn.title = "Remover prazo local";
          removeBtn.setAttribute("aria-label", `Remover ${dl.title}`);
          removeBtn.addEventListener("click", () => {
            void this.runAgenda("remove_deadline", { id: dl.id });
          });
          row.append(removeBtn);
        }

        this.deadlinesListEl.append(row);
      }
    }

    this.remindersListEl.textContent = "";
    if (reminders.length === 0) {
      this.remindersEmptyEl.hidden = false;
    } else {
      this.remindersEmptyEl.hidden = true;
      const today = formatLocalIsoDate();
      for (const rem of reminders) {
        const row = document.createElement("div");
        row.className = "agenda-row";

        const metaEl = document.createElement("span");
        metaEl.className = "agenda-date tabular";
        metaEl.textContent = rem.time || rem.recurrence || "diário";

        const titleEl = document.createElement("span");
        titleEl.className = "agenda-title";
        titleEl.textContent = rem.title;

        const actions = document.createElement("div");
        actions.className = "agenda-actions";

        const ackedToday = rem.last_ack_date === today;
        const ackBtn = document.createElement("button");
        ackBtn.type = "button";
        ackBtn.className = ackedToday ? "btn" : "btn btn-primary";
        ackBtn.textContent = ackedToday ? "✓ Hoje" : "Concluir";
        ackBtn.disabled = ackedToday;
        ackBtn.addEventListener("click", () => {
          void this.runAgenda("ack_reminder", { id: rem.id, date: today });
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger";
        delBtn.textContent = "✕";
        delBtn.title = "Remover lembrete";
        delBtn.setAttribute("aria-label", `Remover lembrete ${rem.title}`);
        delBtn.addEventListener("click", () => {
          void this.runAgenda("remove_reminder", { id: rem.id });
        });

        actions.append(ackBtn, delBtn);
        row.append(metaEl, titleEl, actions);
        this.remindersListEl.append(row);
      }
    }
  }
}
