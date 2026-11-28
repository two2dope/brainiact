import "./styles/skins.css";
import "./styles/layout.css";

import { getSkinAsset } from "./assets/skins.ts";
import { McpAppClient, type PollSnapshot, type RecentSession } from "./bridge/mcpClient.ts";
import { FleetStrip } from "./components/FleetStrip.ts";
import { GaugesGrid, hasTurnError } from "./components/GaugesGrid.ts";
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
  brandGroup.title = "Brainiact — Cockpit sináptico e telemetria da sessão";
  const brandDot = document.createElement("span");
  brandDot.className = "brand-dot";
  const brandTitle = document.createElement("span");
  brandTitle.className = "brand-title";
  brandTitle.textContent = "Brainiact";
  const brandSubPill = document.createElement("span");
  brandSubPill.className = "brand-sub-pill";
  brandSubPill.textContent = "MATRIX HUD";
  brandGroup.append(brandDot, brandTitle, brandSubPill);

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
  sessionSelect.title = "Selecionar ou fixar conversa monitorada neste painel";
  sessionSelect.hidden = true;

  const sessionPinBtn = document.createElement("button");
  sessionPinBtn.type = "button";
  sessionPinBtn.className = "session-pin-btn";
  sessionPinBtn.setAttribute("aria-label", "Fixar sessão no painel");
  sessionPinBtn.setAttribute("aria-pressed", "false");
  sessionPinBtn.textContent = "🔄";
  sessionPinBtn.hidden = true;

  badgesGroup.append(profileBadge, silenceBadge, sessionSelect, sessionPinBtn);
  header.append(brandGroup, badgesGroup);

  // Workspace grid (single-col when drawer is closed or on narrow viewports; 2-col on >=720px when drawer is open)
  const workspaceGrid = document.createElement("div");
  workspaceGrid.className = "workspace-grid";
  workspaceGrid.dataset.drawer = "closed";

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
    onMascotClick: (snapshot) => {
      const skinMeta = getSkinAsset(snapshot.skin || snapshot.prefs?.skin);
      const label = snapshot.synaptic?.label || "STANDBY CÓSMICO";
      client.notifyToast(`${skinMeta.name} · ${label}`);
    },
    loadSkinAtlas: (skinId) => client.getMascotAtlas(skinId),
  });

  const fleetStrip = new FleetStrip(hudColumn);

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

  const gaugesGrid = new GaugesGrid(
    {
      leftWing: mascotStage.leftWingEl,
      rightWing: mascotStage.rightWingEl,
      telemetryFooter: mascotStage.telemetryFooterEl,
    },
    {
      onContextClick: () => {
        tabsShell.openTab("acoes");
        actionsTab.openBreakdown();
      },
      onTurnClick: (snapshot) => {
        if (hasTurnError(snapshot)) {
          const parts = ["Investigue o erro atual do turno na sessão."];
          if (snapshot.last_error) parts.push(`Erro: ${snapshot.last_error}`);
          if (snapshot.last_cmd) parts.push(`Comando: ${snapshot.last_cmd}`);
          if (snapshot.last_file) parts.push(`Arquivo: ${snapshot.last_file}`);
          void client.deliverPromptOrContext(parts.join(" "), true);
          return;
        }
        const target = snapshot.last_file || snapshot.last_cmd;
        if (target) {
          void client.copyText(target);
        } else {
          tabsShell.openTab("acoes");
        }
      },
      onFleetClick: (snapshot) => {
        fleetStrip.highlight();
        const fleet = snapshot.fleet || [];
        let activeCount = 0;
        let doneCount = 0;
        let failedCount = 0;
        for (const item of fleet) {
          const st = String(item.status ?? item.state ?? "").toLowerCase();
          if (st === "running" || st === "waiting") activeCount += 1;
          else if (st === "done") doneCount += 1;
          else if (st === "failed") failedCount += 1;
        }
        client.notifyToast(
          `Frota: ${activeCount} ativo(s), ${doneCount} concluído(s), ${failedCount} falha(s)`,
        );
      },
      onTimerClick: () => {
        tabsShell.openTab("timer");
      },
      onModelClick: (modelName) => {
        void client.copyText(modelName);
      },
    },
  );

  const initialSkinMeta = getSkinAsset(client.getSnapshot().skin || client.getSnapshot().prefs?.skin);
  const initialIsLight = document.documentElement.dataset.theme === "light";
  tabsShell.setThemePalette(
    initialIsLight ? initialSkinMeta.tabLightColors : initialSkinMeta.tabColors,
    initialIsLight,
  );

  const syncPinButton = (snapshot: PollSnapshot): void => {
    const hasSession = Boolean(snapshot.session_id);
    sessionPinBtn.hidden = !hasSession;
    if (!hasSession) {
      return;
    }
    const pinned = client.isSessionPinned();
    sessionPinBtn.textContent = pinned ? "📌" : "🔄";
    sessionPinBtn.setAttribute("aria-pressed", pinned ? "true" : "false");
    sessionPinBtn.title = pinned
      ? "Sessão fixada no painel (skin travada nesta conversa). Clique para seguir a conversa ativa automaticamente"
      : "Seguindo a conversa ativa automaticamente. Clique para fixar esta sessão e travar a skin";
  };

  sessionSelect.addEventListener("change", () => {
    const val = sessionSelect.value;
    if (val) {
      void client.pinSession(val);
      syncPinButton(client.getSnapshot());
    }
  });

  sessionPinBtn.addEventListener("click", () => {
    const current = client.getSnapshot();
    if (client.isSessionPinned()) {
      void client.pinSession(null);
      client.notifyToast("Seguindo conversa ativa automaticamente.");
      syncPinButton(current);
    } else if (current.session_id) {
      void client.pinSession(current.session_id);
      client.notifyToast("Sessão fixada no painel (skin travada nesta conversa).");
      syncPinButton(current);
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
    shell.dataset.hudMode = skinMeta.id === "cyber-crab" ? "hex-matrix" : "command-deck";
    brandSubPill.textContent = skinMeta.id === "cyber-crab" ? "MATRIX HUD" : "COMMAND DECK";
    shell.dataset.synaptic = snapshot.synaptic?.state || "idle";
    const isLight = document.documentElement.dataset.theme === "light";
    tabsShell.setThemePalette(
      isLight ? skinMeta.tabLightColors : skinMeta.tabColors,
      isLight,
    );

    const profile = (snapshot.prefs?.cognitive_profile || "padrao").toLowerCase();
    if (profile !== "padrao" && PROFILE_LABELS[profile]) {
      profileBadge.hidden = false;
      profileBadge.textContent = PROFILE_LABELS[profile];
      profileBadge.title = `Perfil cognitivo ativo: ${PROFILE_LABELS[profile]}`;
    } else {
      profileBadge.hidden = true;
    }

    const silence = (snapshot.prefs?.silence_mode || "normal").toLowerCase();
    if (silence !== "normal" && SILENCE_LABELS[silence]) {
      silenceBadge.hidden = false;
      silenceBadge.textContent = SILENCE_LABELS[silence];
      silenceBadge.title = `Modo de silêncio ativo: ${SILENCE_LABELS[silence]}`;
    } else {
      silenceBadge.hidden = true;
    }

    syncPinButton(snapshot);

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
      if (snapshot.session_id) {
        for (const opt of Array.from(sessionSelect.options)) {
          opt.selected = opt.value === snapshot.session_id;
        }
        sessionSelect.value = snapshot.session_id;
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
    tabsShell.setThemePalette(
      isLight ? skinMeta.tabLightColors : skinMeta.tabColors,
      isLight,
    );
  });

  void client.connect().then(() => {
    tabsShell.setViewMode(Boolean(client.getCapabilities()?.updateModelContext));
    client.startPolling(1000);
  });

  window.addEventListener("pagehide", () => {
    client.stopPolling();
    mascotStage.destroy();
    fleetStrip.destroy();
    gaugesGrid.destroy();
    timerTab.destroy();
    tabsShell.destroy();
  });
}

bootstrap();
