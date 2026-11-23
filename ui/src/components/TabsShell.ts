import type { PollSnapshot } from "../bridge/mcpClient.ts";

export type TabId =
  | "acoes"
  | "prompts"
  | "cola"
  | "timer"
  | "agenda"
  | "skins"
  | "memoria"
  | "ajustes";

export interface TabDescriptor {
  id: TabId;
  icon: string;
  label: string;
}

export const TACTICAL_TABS: readonly TabDescriptor[] = [
  { id: "acoes", icon: "⚡", label: "Ações" },
  { id: "prompts", icon: "💬", label: "Prompts" },
  { id: "cola", icon: "⌘", label: "Cola" },
  { id: "timer", icon: "⏱", label: "Timer" },
  { id: "agenda", icon: "📅", label: "Agenda" },
  { id: "skins", icon: "🎨", label: "Skins" },
  { id: "memoria", icon: "🔐", label: "Memória" },
  { id: "ajustes", icon: "⚙", label: "Ajustes" },
];

const VIEW_TO_TAB: Record<string, TabId> = {
  hud: "acoes",
  acoes: "acoes",
  context: "acoes",
  prompts: "prompts",
  cola: "cola",
  timer: "timer",
  agenda: "agenda",
  skins: "skins",
  memoria: "memoria",
  memory: "memoria",
  ajustes: "ajustes",
  settings: "ajustes",
};

export function resolveTabFromView(view?: string | null): TabId {
  if (!view) {
    return "acoes";
  }
  const key = view.trim().toLowerCase();
  return VIEW_TO_TAB[key] ?? "acoes";
}

export interface ViewDeliveryMeta {
  viewMode: "aux_pane" | "global";
  canAttachContext: boolean;
  handoffMode: "context" | "clipboard";
  badgeText: string;
  hintText: string;
}

export function getViewDeliveryMeta(hasUpdateModelContext: boolean): ViewDeliveryMeta {
  if (hasUpdateModelContext) {
    return {
      viewMode: "aux_pane",
      canAttachContext: true,
      handoffMode: "context",
      badgeText: "aux_pane · pílula",
      hintText: "Prompts e skills anexam pílula no próximo prompt.",
    };
  }
  return {
    viewMode: "global",
    canAttachContext: false,
    handoffMode: "clipboard",
    badgeText: "global · cópia",
    hintText: "Modo global: ações de prompt copiam para a área de transferência.",
  };
}

export interface TacticalTabPanel {
  mount(container: HTMLElement): void;
  update?(snapshot: PollSnapshot): void;
  onActivate?(): void;
}

export class TabsShell {
  private readonly root: HTMLElement;
  private readonly tabButtons = new Map<TabId, HTMLButtonElement>();
  private readonly tabPanelsEl = new Map<TabId, HTMLElement>();
  private readonly panels: Record<TabId, TacticalTabPanel>;
  private readonly modeNoteEl: HTMLElement;
  private activeTab: TabId = "acoes";
  private initialViewApplied = false;

  constructor(container: HTMLElement, panels: Record<TabId, TacticalTabPanel>) {
    this.panels = panels;
    container.textContent = "";

    this.root = document.createElement("div");
    this.root.className = "tabs-shell";

    const tabBar = document.createElement("div");
    tabBar.className = "tabs-bar";
    tabBar.setAttribute("role", "tablist");
    tabBar.setAttribute("aria-label", "Caixa Tática");

    for (const tab of TACTICAL_TABS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab-btn";
      btn.id = `tab-btn-${tab.id}`;
      btn.dataset.tab = tab.id;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", `tab-panel-${tab.id}`);
      btn.setAttribute("aria-label", tab.label);
      btn.title = tab.label;

      const iconEl = document.createElement("span");
      iconEl.className = "tab-icon";
      iconEl.setAttribute("aria-hidden", "true");
      iconEl.textContent = tab.icon;

      const labelEl = document.createElement("span");
      labelEl.className = "tab-label";
      labelEl.textContent = tab.label;

      btn.append(iconEl, labelEl);
      btn.addEventListener("click", () => {
        this.activate(tab.id);
      });
      btn.addEventListener("keydown", (ev) => {
        this.handleTabKeydown(ev, tab.id);
      });

      this.tabButtons.set(tab.id, btn);
      tabBar.append(btn);
    }

    this.modeNoteEl = document.createElement("div");
    this.modeNoteEl.className = "tabs-mode-note";
    this.modeNoteEl.hidden = true;

    const panelsHost = document.createElement("div");
    panelsHost.className = "tabs-panels";

    for (const tab of TACTICAL_TABS) {
      const panelEl = document.createElement("section");
      panelEl.className = "tab-panel";
      panelEl.id = `tab-panel-${tab.id}`;
      panelEl.setAttribute("role", "tabpanel");
      panelEl.setAttribute("aria-labelledby", `tab-btn-${tab.id}`);
      panelEl.hidden = true;

      this.panels[tab.id].mount(panelEl);
      this.tabPanelsEl.set(tab.id, panelEl);
      panelsHost.append(panelEl);
    }

    this.root.append(tabBar, this.modeNoteEl, panelsHost);
    container.append(this.root);

    this.activate("acoes");
  }

  getActiveTab(): TabId {
    return this.activeTab;
  }

  activate(tabId: TabId): void {
    this.activeTab = tabId;
    for (const tab of TACTICAL_TABS) {
      const isActive = tab.id === tabId;
      const btn = this.tabButtons.get(tab.id);
      const panelEl = this.tabPanelsEl.get(tab.id);
      if (btn) {
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
        btn.tabIndex = isActive ? 0 : -1;
      }
      if (panelEl) {
        panelEl.hidden = !isActive;
      }
    }
    this.panels[tabId].onActivate?.();
  }

  setViewMode(hasUpdateModelContext: boolean): void {
    const meta = getViewDeliveryMeta(hasUpdateModelContext);
    this.root.dataset.viewMode = meta.viewMode;
    if (meta.viewMode === "global") {
      this.modeNoteEl.hidden = false;
      this.modeNoteEl.textContent = meta.hintText;
    } else {
      this.modeNoteEl.hidden = true;
    }
  }

  update(snapshot: PollSnapshot): void {
    if (!this.initialViewApplied && snapshot.view) {
      this.initialViewApplied = true;
      const resolved = resolveTabFromView(snapshot.view);
      if (resolved !== this.activeTab) {
        this.activate(resolved);
      }
    }
    for (const tab of TACTICAL_TABS) {
      this.panels[tab.id].update?.(snapshot);
    }
  }

  private handleTabKeydown(ev: KeyboardEvent, currentId: TabId): void {
    const idx = TACTICAL_TABS.findIndex((t) => t.id === currentId);
    if (idx < 0) {
      return;
    }
    let nextIdx = idx;
    if (ev.key === "ArrowRight") {
      nextIdx = (idx + 1) % TACTICAL_TABS.length;
    } else if (ev.key === "ArrowLeft") {
      nextIdx = (idx - 1 + TACTICAL_TABS.length) % TACTICAL_TABS.length;
    } else if (ev.key === "Home") {
      nextIdx = 0;
    } else if (ev.key === "End") {
      nextIdx = TACTICAL_TABS.length - 1;
    } else {
      return;
    }
    ev.preventDefault();
    const nextTab = TACTICAL_TABS[nextIdx];
    this.activate(nextTab.id);
    this.tabButtons.get(nextTab.id)?.focus();
  }
}
