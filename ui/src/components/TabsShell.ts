import type { PollSnapshot } from "../bridge/mcpClient.ts";
import {
  destroyKubaiIcon,
  mountKubaiIcon,
  setKubaiAccent,
  setKubaiHover,
  type KubaiInstance,
} from "../icons/kubaiEngine.ts";
import { TAB_KUBAI_ICONS } from "../icons/tabIcons.ts";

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
  tooltip: string;
}

export const TACTICAL_TABS: readonly TabDescriptor[] = [
  {
    id: "acoes",
    icon: "⚡",
    label: "Ações",
    tooltip: "Ações Táticas — Raio-X /context, /compact, Handoff e atalhos da sessão",
  },
  {
    id: "prompts",
    icon: "💬",
    label: "Prompts",
    tooltip: "Prompts — Atalhos rápidos para colar ou anexar no próximo prompt",
  },
  {
    id: "cola",
    icon: "⌘",
    label: "Cola",
    tooltip: "Cola — Catálogo de skills e comandos do ecossistema Antigravity",
  },
  {
    id: "timer",
    icon: "⏱",
    label: "Timer",
    tooltip: "Timer — Cronômetros e ciclos Pomodoro persistentes sem drift",
  },
  {
    id: "agenda",
    icon: "📅",
    label: "Agenda",
    tooltip: "Agenda — Prazos locais, lembretes e prazos do Cofre",
  },
  {
    id: "skins",
    icon: "🎨",
    label: "Skins",
    tooltip: "Skins — Aparência do cérebro e trava visual por conversa",
  },
  {
    id: "memoria",
    icon: "🔐",
    label: "Memória",
    tooltip: "Memória — Cofre _hot.md, memória Dream e notas rápidas",
  },
  {
    id: "ajustes",
    icon: "⚙",
    label: "Ajustes",
    tooltip: "Ajustes — Perfil cognitivo, modo de silêncio, alertas e áudio",
  },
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

export function resolveInitialDrawerOpen(view?: string | null): boolean {
  if (!view) {
    return false;
  }
  const key = view.trim().toLowerCase();
  if (!key || key === "hud") {
    return false;
  }
  return true;
}

export function computeTabClickTransition(
  currentTab: TabId,
  isOpen: boolean,
  clickedTab: TabId,
): { activeTab: TabId; isOpen: boolean } {
  if (!isOpen || clickedTab !== currentTab) {
    return { activeTab: clickedTab, isOpen: true };
  }
  return { activeTab: clickedTab, isOpen: false };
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

export const BRAINIACT_VERSION = "1.3.0";
export const BRAINIACT_REPO_URL = "https://github.com/two2dope/brainiact";
export const CLAUDIN_REPO_URL = "https://github.com/two2dope/claud-in";

export interface SobreItem {
  key: string;
  label: string;
  href?: string;
  text?: boolean;
}

export const SOBRE_ITEMS: readonly SobreItem[] = [
  {
    key: "sb-v",
    label: `Brainiact ${BRAINIACT_VERSION} · caranguejo cibernético com cérebro`,
    text: true,
  },
  {
    key: "sb-o",
    label: "Cockpit sináptico e HUD tático do Antigravity, feito no mangue de Recife em espírito.",
    text: true,
  },
  {
    key: "sb-git",
    label: "repositório no GitHub",
    href: BRAINIACT_REPO_URL,
  },
  {
    key: "sb-hero",
    label: "página do projeto (README)",
    href: `${BRAINIACT_REPO_URL}#readme`,
  },
  {
    key: "sb-rel",
    label: "novidades (releases)",
    href: `${BRAINIACT_REPO_URL}/releases`,
  },
  {
    key: "sb-claudin",
    label: "Claudin (claud-in), o projeto irmão no Claude Code",
    href: CLAUDIN_REPO_URL,
  },
];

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
  private readonly panelsHost: HTMLElement;
  private readonly infoPanelEl: HTMLElement;
  private readonly infoToggleBtn: HTMLButtonElement;
  private readonly drawerToggleBtn: HTMLButtonElement;
  private readonly kubaiInstances: KubaiInstance[] = [];

  private activeTab: TabId = "acoes";
  private drawerOpen = false;
  private infoOpen = false;
  private viewMode: "aux_pane" | "global" = "aux_pane";
  private modeHintText = "";
  private initialViewApplied = false;
  private lastPaletteKey = "";

  constructor(container: HTMLElement, panels: Record<TabId, TacticalTabPanel>) {
    this.panels = panels;
    container.textContent = "";

    this.root = document.createElement("div");
    this.root.className = "tabs-shell";
    this.root.dataset.drawer = "closed";

    const tabBar = document.createElement("div");
    tabBar.className = "tabs-bar";

    const tabsList = document.createElement("div");
    tabsList.className = "tabs-list";
    tabsList.setAttribute("role", "tablist");
    tabsList.setAttribute("aria-label", "Caixa Tática");

    const isLight =
      typeof document !== "undefined" && document.documentElement.dataset.theme === "light";

    TACTICAL_TABS.forEach((tab, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab-btn";
      btn.id = `tab-btn-${tab.id}`;
      btn.dataset.tab = tab.id;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", `tab-panel-${tab.id}`);
      btn.setAttribute("aria-label", tab.label);
      btn.title = tab.tooltip;

      const iconEl = document.createElement("span");
      iconEl.className = "tab-icon";
      iconEl.setAttribute("aria-hidden", "true");
      const kubaiInst = mountKubaiIcon(
        TAB_KUBAI_ICONS[tab.id],
        index,
        iconEl,
        "#00f0ff",
        isLight,
      );
      this.kubaiInstances.push(kubaiInst);

      const labelEl = document.createElement("span");
      labelEl.className = "tab-label";
      labelEl.textContent = tab.label;

      btn.append(iconEl, labelEl);

      let isHovered = false;
      let isFocused = false;
      const syncKubaiHover = (): void => {
        setKubaiHover(kubaiInst, isHovered || isFocused);
      };

      btn.addEventListener("pointerenter", (ev) => {
        if ((ev as PointerEvent).pointerType === "touch") {
          return;
        }
        isHovered = true;
        syncKubaiHover();
      });
      btn.addEventListener("pointerleave", (ev) => {
        if ((ev as PointerEvent).pointerType === "touch") {
          return;
        }
        isHovered = false;
        syncKubaiHover();
      });
      btn.addEventListener("focus", () => {
        isFocused = true;
        syncKubaiHover();
      });
      btn.addEventListener("blur", () => {
        isFocused = false;
        syncKubaiHover();
      });
      btn.addEventListener("click", () => {
        if (this.infoOpen) {
          this.infoOpen = false;
          this.activeTab = tab.id;
          this.drawerOpen = true;
        } else {
          const next = computeTabClickTransition(this.activeTab, this.drawerOpen, tab.id);
          this.activeTab = next.activeTab;
          this.drawerOpen = next.isOpen;
        }
        this.applyDrawerState();
        if (this.drawerOpen && !this.infoOpen) {
          this.panels[this.activeTab].onActivate?.();
        }
      });
      btn.addEventListener("keydown", (ev) => {
        this.handleTabKeydown(ev, tab.id);
      });

      this.tabButtons.set(tab.id, btn);
      tabsList.append(btn);
    });

    this.infoToggleBtn = document.createElement("button");
    this.infoToggleBtn.type = "button";
    this.infoToggleBtn.className = "tabs-info-btn";
    this.infoToggleBtn.setAttribute("aria-label", "Sobre o Brainiact");
    this.infoToggleBtn.setAttribute("aria-pressed", "false");
    this.infoToggleBtn.title = "Sobre o Brainiact — versão, links e projeto irmão Claudin";
    this.infoToggleBtn.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="4.7" r="1" fill="currentColor"/><rect x="7.2" y="6.8" width="1.6" height="5" rx="0.6" fill="currentColor"/></svg>`;
    this.infoToggleBtn.addEventListener("click", () => {
      this.toggleInfo();
    });

    this.drawerToggleBtn = document.createElement("button");
    this.drawerToggleBtn.type = "button";
    this.drawerToggleBtn.className = "tabs-drawer-toggle";
    this.drawerToggleBtn.addEventListener("click", () => {
      this.drawerOpen = !this.drawerOpen;
      if (!this.drawerOpen) {
        this.infoOpen = false;
      }
      this.applyDrawerState();
      if (this.drawerOpen && !this.infoOpen) {
        this.panels[this.activeTab].onActivate?.();
      }
    });
    tabBar.append(tabsList, this.infoToggleBtn, this.drawerToggleBtn);

    this.modeNoteEl = document.createElement("div");
    this.modeNoteEl.className = "tabs-mode-note";
    this.modeNoteEl.hidden = true;

    this.panelsHost = document.createElement("div");
    this.panelsHost.className = "tabs-panels";
    this.panelsHost.hidden = true;

    for (const tab of TACTICAL_TABS) {
      const panelEl = document.createElement("section");
      panelEl.className = "tab-panel";
      panelEl.id = `tab-panel-${tab.id}`;
      panelEl.setAttribute("role", "tabpanel");
      panelEl.setAttribute("aria-labelledby", `tab-btn-${tab.id}`);
      panelEl.hidden = true;

      this.panels[tab.id].mount(panelEl);
      this.tabPanelsEl.set(tab.id, panelEl);
      this.panelsHost.append(panelEl);
    }

    this.infoPanelEl = document.createElement("section");
    this.infoPanelEl.className = "tab-panel info-panel";
    this.infoPanelEl.id = "tab-panel-sobre";
    this.infoPanelEl.setAttribute("aria-label", "Sobre o Brainiact");
    this.infoPanelEl.hidden = true;
    this.mountInfoPanel(this.infoPanelEl);
    this.panelsHost.append(this.infoPanelEl);

    this.root.append(tabBar, this.modeNoteEl, this.panelsHost);
    container.append(this.root);

    this.applyDrawerState();
  }

  getActiveTab(): TabId {
    return this.activeTab;
  }

  isDrawerOpen(): boolean {
    return this.drawerOpen;
  }

  isInfoOpen(): boolean {
    return this.drawerOpen && this.infoOpen;
  }

  toggleInfo(): void {
    if (this.drawerOpen && this.infoOpen) {
      this.infoOpen = false;
      this.drawerOpen = false;
    } else {
      this.infoOpen = true;
      this.drawerOpen = true;
    }
    this.applyDrawerState();
  }

  openTab(tabId: TabId): void {
    this.infoOpen = false;
    this.activeTab = tabId;
    this.drawerOpen = true;
    this.applyDrawerState();
    this.panels[tabId].onActivate?.();
  }

  activate(tabId: TabId): void {
    this.openTab(tabId);
  }

  setViewMode(hasUpdateModelContext: boolean): void {
    const meta = getViewDeliveryMeta(hasUpdateModelContext);
    this.viewMode = meta.viewMode;
    this.modeHintText = meta.hintText;
    this.root.dataset.viewMode = meta.viewMode;
    this.applyDrawerState();
  }

  setThemePalette(colors: Record<TabId, string>, isLight: boolean): void {
    const key = `${isLight ? "L" : "D"}:${TACTICAL_TABS.map((t) => `${t.id}=${colors[t.id]}`).join(",")}`;
    if (this.lastPaletteKey === key) {
      return;
    }
    this.lastPaletteKey = key;
    TACTICAL_TABS.forEach((tab, index) => {
      const inst = this.kubaiInstances[index];
      if (inst) {
        setKubaiAccent(inst, colors[tab.id], isLight);
      }
    });
  }

  setThemeAccent(accentHex: string, isLight: boolean): void {
    const uniform = Object.fromEntries(
      TACTICAL_TABS.map((tab) => [tab.id, accentHex]),
    ) as Record<TabId, string>;
    this.setThemePalette(uniform, isLight);
  }

  destroy(): void {
    for (const inst of this.kubaiInstances) {
      destroyKubaiIcon(inst);
    }
  }

  update(snapshot: PollSnapshot): void {
    if (!this.initialViewApplied && snapshot.view) {
      this.initialViewApplied = true;
      if (resolveInitialDrawerOpen(snapshot.view)) {
        this.activeTab = resolveTabFromView(snapshot.view);
        this.drawerOpen = true;
        this.applyDrawerState();
        this.panels[this.activeTab].onActivate?.();
      } else {
        this.drawerOpen = false;
        this.applyDrawerState();
      }
    }
    for (const tab of TACTICAL_TABS) {
      this.panels[tab.id].update?.(snapshot);
    }
  }

  private applyDrawerState(): void {
    const stateValue = this.drawerOpen ? "open" : "closed";
    this.root.dataset.drawer = stateValue;
    const workspaceGrid =
      typeof this.root.closest === "function"
        ? (this.root.closest(".workspace-grid") as HTMLElement | null)
        : null;
    if (workspaceGrid) {
      workspaceGrid.dataset.drawer = stateValue;
    }
    this.panelsHost.hidden = !this.drawerOpen;
    this.modeNoteEl.hidden = !this.drawerOpen || this.viewMode !== "global";
    if (this.viewMode === "global" && this.modeHintText) {
      this.modeNoteEl.textContent = this.modeHintText;
    }

    this.drawerToggleBtn.textContent = this.drawerOpen ? "▴" : "▾";
    const toggleLabel = this.drawerOpen
      ? "Recolher caixa tática"
      : "Expandir caixa tática";
    const toggleTooltip = this.drawerOpen
      ? "Recolher caixa tática"
      : "Expandir caixa tática (abas e ferramentas)";
    this.drawerToggleBtn.setAttribute("aria-expanded", this.drawerOpen ? "true" : "false");
    this.drawerToggleBtn.setAttribute("aria-label", toggleLabel);
    this.drawerToggleBtn.title = toggleTooltip;

    this.infoToggleBtn.setAttribute("aria-pressed", this.isInfoOpen() ? "true" : "false");
    this.infoPanelEl.hidden = !this.isInfoOpen();

    for (const tab of TACTICAL_TABS) {
      const isSelected = this.drawerOpen && !this.infoOpen && tab.id === this.activeTab;
      const isFocusedTab = tab.id === this.activeTab;
      const btn = this.tabButtons.get(tab.id);
      const panelEl = this.tabPanelsEl.get(tab.id);
      if (btn) {
        btn.setAttribute("aria-selected", isSelected ? "true" : "false");
        btn.tabIndex = isFocusedTab ? 0 : -1;
      }
      if (panelEl) {
        panelEl.hidden = !isSelected;
      }
    }
  }

  private mountInfoPanel(host: HTMLElement): void {
    const card = document.createElement("div");
    card.className = "panel-card sobre-card";

    const header = document.createElement("div");
    header.className = "section-header";
    const title = document.createElement("span");
    title.className = "section-title";
    title.textContent = "Sobre o Brainiact";
    const verBadge = document.createElement("span");
    verBadge.className = "badge badge-accent tabular";
    verBadge.textContent = `v${BRAINIACT_VERSION}`;
    header.append(title, verBadge);

    const list = document.createElement("div");
    list.className = "sobre-list";

    for (const item of SOBRE_ITEMS) {
      if (item.href) {
        const link = document.createElement("a");
        link.className = "sobre-link-row";
        link.href = item.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `↗ ${item.label}`;
        link.title = item.href;
        list.append(link);
      } else {
        const line = document.createElement("div");
        line.className = item.key === "sb-v" ? "sobre-lead" : "sobre-desc";
        line.textContent = item.label;
        list.append(line);
      }
    }

    card.append(header, list);
    host.append(card);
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
