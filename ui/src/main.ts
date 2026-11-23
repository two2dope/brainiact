import "./styles/skins.css";
import "./styles/layout.css";

import { getSkinAsset } from "./assets/skins.ts";
import { McpAppClient, type PollSnapshot, type RecentSession } from "./bridge/mcpClient.ts";
import { FleetStrip } from "./components/FleetStrip.ts";
import { GaugesGrid } from "./components/GaugesGrid.ts";
import { MascotStage } from "./components/MascotStage.ts";
import { TabsShell } from "./components/TabsShell.ts";
import { ActionsTab } from "./components/tabs/ActionsTab.ts";
import { AgendaTab } from "./components/tabs/AgendaTab.ts";
import { ColaTab } from "./components/tabs/ColaTab.ts";
import { MemoryTab } from "./components/tabs/MemoryTab.ts";
import { PromptsTab } from "./components/tabs/PromptsTab.ts";
import { SettingsTab } from "./components/tabs/SettingsTab.ts";
import { SkinsTab } from "./components/tabs/SkinsTab.ts";
import { TimerTab } from "./components/tabs/TimerTab.ts";

const PROFILE_LABELS: Record<string, string> = {
  adhd: "ADHD",
  pts: "PTS-STE",
};

const SILENCE_LABELS: Record<string, string> = {
  foco: "Foco",
  pausa: "Pausa",
  silencio: "Silêncio",
};

function formatSessionLabel(item: RecentSession): string {
  const ws = item.workspace_paths?.[0] || "";
  const folder = ws ? ws.split(/[\\/]/).filter(Boolean).pop() || ws : "";
  const shortId = item.session_id.slice(0, 8);
  const name = folder || shortId;
  const pct = Number(item.context_pct || 0).toFixed(0);
  return `${name} (${pct}%)`;
}

function bootstrap(): void {
  const mount = document.getElementById("app");
  if (!mount) {
    return;
  }

  const shell = document.createElement("main");
  shell.className = "shell";
  shell.dataset.skin = "brainiact-neon";
  shell.dataset.synaptic = "idle";

  // Header
  const header = document.createElement("header");
  header.className = "shell-header";

  const brandGroup = document.createElement("div");
  brandGroup.className = "brand-group";
  const brandDot = document.createElement("span");
  brandDot.className = "brand-dot";
  const brandTitle = document.createElement("span");
  brandTitle.className = "brand-title";
  brandTitle.textContent = "Brainiact";
  brandGroup.append(brandDot, brandTitle);

  const badgesGroup = document.createElement("div");
  badgesGroup.className = "header-badges";

  const profileBadge = document.createElement("span");
  profileBadge.className = "badge badge-accent";
  profileBadge.hidden = true;

  const silenceBadge = document.createElement("span");
  silenceBadge.className = "badge badge-warn";
  silenceBadge.hidden = true;

  const sessionSelect = document.createElement("select");
  sessionSelect.className = "session-select";
  sessionSelect.setAttribute("aria-label", "Selecionar sessão");
  sessionSelect.hidden = true;

  badgesGroup.append(profileBadge, silenceBadge, sessionSelect);
  header.append(brandGroup, badgesGroup);

  // Workspace grid (single-col <420px aux_pane, 2-col >=480px global)
  const workspaceGrid = document.createElement("div");
  workspaceGrid.className = "workspace-grid";

  const hudColumn = document.createElement("div");
  hudColumn.id = "hud-column";
  hudColumn.className = "hud-column";

  const tabsSlot = document.createElement("section");
  tabsSlot.id = "tabs-slot";
  tabsSlot.className = "tabs-slot";
  tabsSlot.setAttribute("aria-label", "Caixa Tática");

  workspaceGrid.append(hudColumn, tabsSlot);

  // Toast
  const toastEl = document.createElement("div");
  toastEl.id = "toast-banner";
  toastEl.className = "toast-banner";
  toastEl.setAttribute("role", "status");
  toastEl.setAttribute("aria-live", "polite");
  toastEl.hidden = true;

  shell.append(header, workspaceGrid, toastEl);
  mount.append(shell);

  const client = new McpAppClient();

  const mascotStage = new MascotStage(hudColumn, {
    onInvestigate: (prompt) => {
      void client.deliverPromptOrContext(prompt, true);
    },
    onClearBugLock: () => {
      void client.clearBugLock();
    },
  });

  const fleetStrip = new FleetStrip(hudColumn);
  const gaugesGrid = new GaugesGrid(hudColumn);

  const actionsTab = new ActionsTab(client);
  const promptsTab = new PromptsTab(client);
  const colaTab = new ColaTab(client);
  const timerTab = new TimerTab(client);
  const agendaTab = new AgendaTab(client);
  const skinsTab = new SkinsTab(client);
  const memoryTab = new MemoryTab(client);
  const settingsTab = new SettingsTab(client);

  const tabsShell = new TabsShell(tabsSlot, {
    acoes: actionsTab,
    prompts: promptsTab,
    cola: colaTab,
    timer: timerTab,
    agenda: agendaTab,
    skins: skinsTab,
    memoria: memoryTab,
    ajustes: settingsTab,
  });

  const initialSkinMeta = getSkinAsset(client.getSnapshot().skin || client.getSnapshot().prefs?.skin);
  const initialIsLight = document.documentElement.dataset.theme === "light";
  tabsShell.setThemeAccent(
    initialIsLight ? initialSkinMeta.lightAccent : initialSkinMeta.accent,
    initialIsLight,
  );

  sessionSelect.addEventListener("change", () => {
    const val = sessionSelect.value;
    if (val) {
      void client.selectSession(val);
    }
  });

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  client.subscribeToast((message) => {
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
      toastTimer = null;
    }, 2600);
  });

  let lastSessionOptionsKey = "";

  const updateShellHeader = (snapshot: PollSnapshot): void => {
    const skinMeta = getSkinAsset(snapshot.skin || snapshot.prefs?.skin);
    shell.dataset.skin = skinMeta.id;
    shell.dataset.synaptic = snapshot.synaptic?.state || "idle";
    const isLight = document.documentElement.dataset.theme === "light";
    tabsShell.setThemeAccent(
      isLight ? skinMeta.lightAccent : skinMeta.accent,
      isLight,
    );

    const profile = (snapshot.prefs?.cognitive_profile || "padrao").toLowerCase();
    if (profile !== "padrao" && PROFILE_LABELS[profile]) {
      profileBadge.hidden = false;
      profileBadge.textContent = PROFILE_LABELS[profile];
    } else {
      profileBadge.hidden = true;
    }

    const silence = (snapshot.prefs?.silence_mode || "normal").toLowerCase();
    if (silence !== "normal" && SILENCE_LABELS[silence]) {
      silenceBadge.hidden = false;
      silenceBadge.textContent = SILENCE_LABELS[silence];
    } else {
      silenceBadge.hidden = true;
    }

    const sessions = snapshot.recent_sessions || [];
    if (sessions.length > 1) {
      sessionSelect.hidden = false;
      const optionsKey =
        sessions.map((s) => `${s.session_id}:${formatSessionLabel(s)}`).join("|") +
        `::${snapshot.session_id || ""}`;
      if (optionsKey !== lastSessionOptionsKey) {
        lastSessionOptionsKey = optionsKey;
        sessionSelect.textContent = "";
        for (const s of sessions) {
          const opt = document.createElement("option");
          opt.value = s.session_id;
          opt.textContent = formatSessionLabel(s);
          if (s.session_id === snapshot.session_id) {
            opt.selected = true;
          }
          sessionSelect.append(opt);
        }
      }
    } else {
      sessionSelect.hidden = true;
      lastSessionOptionsKey = "";
    }
  };

  client.subscribe((snapshot) => {
    updateShellHeader(snapshot);
    mascotStage.update(snapshot);
    fleetStrip.update(snapshot);
    gaugesGrid.update(snapshot);
    tabsShell.update(snapshot);
  });

  client.subscribeTimers((timers, nowMs) => {
    gaugesGrid.updateTimers(timers, nowMs);
    timerTab.updateTimers(timers, nowMs);
  });

  client.subscribeTheme(() => {
    const snap = client.getSnapshot();
    const skinMeta = getSkinAsset(snap.skin || snap.prefs?.skin);
    const isLight = document.documentElement.dataset.theme === "light";
    tabsShell.setThemeAccent(
      isLight ? skinMeta.lightAccent : skinMeta.accent,
      isLight,
    );
  });

  void client.connect().then(() => {
    tabsShell.setViewMode(Boolean(client.getCapabilities()?.updateModelContext));
    client.startPolling(1000);
  });

  window.addEventListener("pagehide", () => {
    client.stopPolling();
    gaugesGrid.destroy();
    timerTab.destroy();
    tabsShell.destroy();
  });
}

bootstrap();
