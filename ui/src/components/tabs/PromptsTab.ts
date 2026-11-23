import type { DeliveryResult, PollSnapshot, ShortcutItem } from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export interface PromptsTabClient {
  deliverPromptOrContext(text: string, preferContextPill?: boolean): Promise<DeliveryResult>;
  copyText(text: string): Promise<boolean>;
}

type RawShortcut = ShortcutItem & { text?: string };

function resolveShortcutText(item: RawShortcut): string {
  return String(item.prompt || item.text || "").trim();
}

export class PromptsTab implements TacticalTabPanel {
  private readonly client: PromptsTabClient;
  private listEl!: HTMLElement;
  private emptyEl!: HTMLElement;
  private lastKey: string | null = null;

  constructor(client: PromptsTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    const card = document.createElement("div");
    card.className = "panel-card";

    const header = document.createElement("div");
    header.className = "section-header";
    const title = document.createElement("div");
    title.className = "section-title";
    title.textContent = "Atalhos de Prompt";
    const sub = document.createElement("span");
    sub.className = "muted-text";
    sub.textContent = "shortcuts.json + padrões";
    header.append(title, sub);

    this.listEl = document.createElement("div");
    this.listEl.className = "prompt-list";

    this.emptyEl = document.createElement("div");
    this.emptyEl.className = "muted-text";
    this.emptyEl.textContent = "Nenhum atalho configurado.";
    this.emptyEl.hidden = true;

    card.append(header, this.listEl, this.emptyEl);
    stack.append(card);
    container.append(stack);
  }

  update(snapshot: PollSnapshot): void {
    const items = (snapshot.shortcuts || []) as RawShortcut[];
    const key = items
      .map((item) => `${item.id}:${item.label}:${resolveShortcutText(item)}`)
      .join("|");
    if (key === this.lastKey) {
      return;
    }
    this.lastKey = key;

    this.listEl.textContent = "";
    if (items.length === 0) {
      this.emptyEl.hidden = false;
      return;
    }
    this.emptyEl.hidden = true;

    for (const item of items) {
      const text = resolveShortcutText(item);
      if (!text) {
        continue;
      }

      const row = document.createElement("div");
      row.className = "prompt-item";

      const sendBtn = document.createElement("button");
      sendBtn.type = "button";
      sendBtn.className = "prompt-send-btn";
      sendBtn.addEventListener("click", () => {
        void this.client.deliverPromptOrContext(text, true);
      });

      const titleRow = document.createElement("div");
      titleRow.className = "prompt-title-row";
      const labelEl = document.createElement("span");
      labelEl.className = "prompt-label";
      labelEl.textContent = item.label;

      if (item.category) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = item.category;
        titleRow.append(labelEl, badge);
      } else {
        titleRow.append(labelEl);
      }

      const preview = document.createElement("div");
      preview.className = "prompt-preview";
      preview.textContent = text;
      preview.title = text;

      sendBtn.append(titleRow, preview);

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-icon";
      copyBtn.textContent = "Copiar";
      copyBtn.title = `Copiar "${item.label}"`;
      copyBtn.addEventListener("click", () => {
        void this.client.copyText(text);
      });

      row.append(sendBtn, copyBtn);
      this.listEl.append(row);
    }
  }
}
