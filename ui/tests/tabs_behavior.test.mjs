import test from "node:test";
import assert from "node:assert/strict";

import {
  PollCoordinator,
  shouldAutoPinSession,
} from "../src/bridge/mcpClient.ts";
import { SKIN_META } from "../src/assets/skins.ts";
import { MascotStage } from "../src/components/MascotStage.ts";
import { SkinsTab } from "../src/components/tabs/SkinsTab.ts";
import {
  TabsShell,
  TACTICAL_TABS,
  computeTabClickTransition,
  getViewDeliveryMeta,
  resolveInitialDrawerOpen,
  resolveTabFromView,
} from "../src/components/TabsShell.ts";
import {
  GaugesGrid,
  computeArcOffset,
  computeTimerProgress,
  extractActivityBasename,
  formatSessionTotalsCompact,
} from "../src/components/GaugesGrid.ts";
import {
  derivePalette,
  destroyKubaiIcon,
  mountKubaiIcon,
  setKubaiAccent,
  setKubaiHover,
  tint,
} from "../src/icons/kubaiEngine.ts";
import { TAB_KUBAI_ICONS } from "../src/icons/tabIcons.ts";
import {
  COMPACT_COMMAND,
  CONTEXT_CATEGORIES_ORDER,
  CONTEXT_QUOTA_NOTE,
  HANDOFF_PROMPT,
  executeCompactAction,
  executeHandoffAction,
  normalizeContextBreakdown,
} from "../src/components/tabs/ActionsTab.ts";
import {
  buildSkillPrompt,
  formatColaGroupHeader,
  resolveCommandCopyText,
  resolveGroupExpanded,
} from "../src/components/tabs/ColaTab.ts";
import {
  detectCompletedTimers,
  formatRemaining,
} from "../src/components/tabs/TimerTab.ts";
import { formatLocalIsoDate } from "../src/components/tabs/AgendaTab.ts";
import { resolveBubbleDisplay } from "../src/components/mascotBubble.ts";

test("TACTICAL_TABS defines the exact 8 tabs in tactical order", () => {
  assert.deepEqual(
    TACTICAL_TABS.map((t) => ({ id: t.id, icon: t.icon, label: t.label })),
    [
      { id: "acoes", icon: "⚡", label: "Ações" },
      { id: "prompts", icon: "💬", label: "Prompts" },
      { id: "cola", icon: "⌘", label: "Cola" },
      { id: "timer", icon: "⏱", label: "Timer" },
      { id: "agenda", icon: "📅", label: "Agenda" },
      { id: "skins", icon: "🎨", label: "Skins" },
      { id: "memoria", icon: "🔐", label: "Memória" },
      { id: "ajustes", icon: "⚙", label: "Ajustes" },
    ],
  );
});

test("resolveTabFromView maps open_brainiact view hints to tactical tabs", () => {
  assert.equal(resolveTabFromView("context"), "acoes");
  assert.equal(resolveTabFromView("memory"), "memoria");
  assert.equal(resolveTabFromView("cola"), "cola");
  assert.equal(resolveTabFromView("agenda"), "agenda");
  assert.equal(resolveTabFromView("timer"), "timer");
  assert.equal(resolveTabFromView("skins"), "skins");
  assert.equal(resolveTabFromView("prompts"), "prompts");
  assert.equal(resolveTabFromView("settings"), "ajustes");
  assert.equal(resolveTabFromView("hud"), "acoes");
  assert.equal(resolveTabFromView(undefined), "acoes");
});

test("getViewDeliveryMeta degrades cleanly between aux_pane and global view", () => {
  const aux = getViewDeliveryMeta(true);
  assert.equal(aux.viewMode, "aux_pane");
  assert.equal(aux.canAttachContext, true);
  assert.equal(aux.handoffMode, "context");

  const global = getViewDeliveryMeta(false);
  assert.equal(global.viewMode, "global");
  assert.equal(global.canAttachContext, false);
  assert.equal(global.handoffMode, "clipboard");
  assert.match(global.hintText, /área de transferência/i);
});

test("2A ActionsTab: executeCompactAction ALWAYS copies '/compact' and never touches updateModelContext", async () => {
  const copied = [];
  const res = await executeCompactAction(async (text) => {
    copied.push(text);
    return true;
  });

  assert.equal(COMPACT_COMMAND, "/compact");
  assert.deepEqual(copied, ["/compact"]);
  assert.deepEqual(res, {
    ok: true,
    mode: "clipboard",
    text: "/compact",
  });
});

test("2A ActionsTab: executeHandoffAction attaches pill in aux_pane and degrades to clipboard in global", async () => {
  const pillCalls = [];
  const auxRes = await executeHandoffAction({
    capabilities: { updateModelContext: { text: {} } },
    async updateModelContext(params) {
      pillCalls.push(params);
      return {};
    },
    async copyText() {
      throw new Error("Should not fall back to clipboard when aux_pane succeeds");
    },
  });

  assert.equal(auxRes.ok, true);
  assert.equal(auxRes.mode, "context");
  assert.equal(pillCalls.length, 1);
  assert.equal(pillCalls[0].content[0].text, HANDOFF_PROMPT);

  const copied = [];
  const globalRes = await executeHandoffAction({
    capabilities: { serverTools: {} },
    async copyText(text) {
      copied.push(text);
      return true;
    },
  });

  assert.equal(globalRes.ok, true);
  assert.equal(globalRes.mode, "clipboard");
  assert.deepEqual(copied, [HANDOFF_PROMPT]);
});

test("2A ActionsTab: normalizeContextBreakdown preserves all 5 categories, top 5 consumers, and quota note", () => {
  const raw = {
    model_name: "gemini-2.5-pro",
    context_tokens: 12000,
    context_limit: 1000000,
    context_pct: 1.2,
    cache_hit_pct: 45.5,
    categories: {
      baseline_system: { tokens: 2000, pct_of_context: 16.67, pct_of_limit: 0.2, bytes: 8000, items: 1 },
      user_input: { tokens: 1000, pct_of_context: 8.33, pct_of_limit: 0.1, bytes: 4000, items: 2 },
      planner_thinking: { tokens: 4000, pct_of_context: 33.33, pct_of_limit: 0.4, bytes: 16000, items: 4 },
      tool_outputs: { tokens: 3500, pct_of_context: 29.17, pct_of_limit: 0.35, bytes: 14000, items: 5 },
      subagents: { tokens: 1500, pct_of_context: 12.5, pct_of_limit: 0.15, bytes: 6000, items: 1 },
    },
    top_consumers: [
      { step_index: 1, category: "tool_outputs", label: "run_command: pytest", approx_tokens: 1800 },
      { step_index: 2, category: "planner_thinking", label: "planner: analysis", approx_tokens: 1200 },
      { step_index: 3, category: "subagents", label: "invoke_subagent: explore", approx_tokens: 900 },
      { step_index: 4, category: "user_input", label: "user: prompt", approx_tokens: 500 },
      { step_index: 5, category: "tool_outputs", label: "read_file: state.py", approx_tokens: 400 },
      { step_index: 6, category: "tool_outputs", label: "extra item", approx_tokens: 100 },
    ],
  };

  const normalized = normalizeContextBreakdown(raw);
  assert.deepEqual(
    normalized.categories.map((c) => c.key),
    [...CONTEXT_CATEGORIES_ORDER],
  );
  assert.equal(normalized.topConsumers.length, 5);
  assert.equal(normalized.note, CONTEXT_QUOTA_NOTE);
  assert.equal(normalized.note, "Cota global da conta (/usage) não é exposta localmente.");
});

test("1A ColaTab: buildSkillPrompt and formatColaGroupHeader follow exact Decision 1A contract", () => {
  assert.equal(
    buildSkillPrompt({ name: "triz", descricao: "Análise TRIZ / IFR para destravar conflitos." }),
    "Use a skill triz: Análise TRIZ / IFR para destravar conflitos.",
  );

  assert.equal(
    formatColaGroupHeader(
      { plugin: "brainiact", titulo: "Brainiact", versao: "1.0.0", skills: [{ name: "triz" }] },
      false,
    ),
    "▸ Brainiact · v1.0.0 · 1",
  );

  assert.equal(
    formatColaGroupHeader(
      { plugin: "superpowers", titulo: "Superpowers", versao: "v2.1.0", skills: [{ name: "a" }, { name: "b" }] },
      true,
    ),
    "▾ Superpowers · v2.1.0 · 2",
  );
});

test("1A ColaTab: groups start collapsed, toggle cleanly, and auto-expand during search", () => {
  const expanded = new Set();
  assert.equal(resolveGroupExpanded("brainiact", "", expanded), false);

  expanded.add("brainiact");
  assert.equal(resolveGroupExpanded("brainiact", "", expanded), true);
  assert.equal(resolveGroupExpanded("superpowers", "", expanded), false);

  // Search forces groups open even if not in expandedSet
  assert.equal(resolveGroupExpanded("superpowers", "tdd", new Set()), true);

  assert.equal(
    resolveCommandCopyText({ nome: "Oficina", descricao: "Listar", exemplo: "python oficina.py list" }),
    "python oficina.py list",
  );
  assert.equal(
    resolveCommandCopyText({ nome: "open_brainiact", descricao: "Abrir", exemplo: "" }),
    "open_brainiact",
  );
});

test("TimerTab: formatRemaining computes zero-drift countdown from ends_at_ms - now_ms", () => {
  const now = 1_700_000_000_000;
  // Running timer with 24m 59.2s left -> rounds up to 25:00
  const running = formatRemaining(now + 1_499_200, null, now);
  assert.equal(running.remainingMs, 1_499_200);
  assert.equal(running.clock, "25:00");

  // Running timer 65 seconds left -> 01:05
  const sixtyFive = formatRemaining(now + 65_000, null, now);
  assert.equal(sixtyFive.remainingMs, 65_000);
  assert.equal(sixtyFive.clock, "01:05");

  // Running timer over 1 hour -> 01:00:00
  const oneHour = formatRemaining(now + 3_600_000, null, now);
  assert.equal(oneHour.clock, "01:00:00");

  // Expired running timer clamps to 0 without negative values
  const expired = formatRemaining(now - 5_000, null, now);
  assert.equal(expired.remainingMs, 0);
  assert.equal(expired.clock, "00:00");

  // Paused timer uses paused_remaining_ms when ends_at_ms is null
  const paused = formatRemaining(null, 300_000, now);
  assert.equal(paused.remainingMs, 300_000);
  assert.equal(paused.clock, "05:00");
});

test("TimerTab: detectCompletedTimers detects newly finished timers without chiming on initial finished load", () => {
  const now = 1_700_000_100_000;

  // Initial load with an already-finished timer should not fire completion
  const initialFinished = [
    { id: "t1", label: "Old", kind: "pomodoro", duration_ms: 1000, status: "finished", started_at_ms: 100, ends_at_ms: null, paused_remaining_ms: 0, remaining_ms: 0 },
  ];
  assert.deepEqual(detectCompletedTimers([], initialFinished, now), []);

  // Transition from running -> finished fires completion
  const prevRunning = [
    { id: "t2", label: "Focus", kind: "pomodoro", duration_ms: 1500000, status: "running", started_at_ms: 200, ends_at_ms: now + 500, paused_remaining_ms: null, remaining_ms: 500 },
  ];
  const nextFinished = [
    { id: "t2", label: "Focus", kind: "pomodoro", duration_ms: 1500000, status: "finished", started_at_ms: 200, ends_at_ms: null, paused_remaining_ms: 0, remaining_ms: 0 },
  ];
  const completed = detectCompletedTimers(prevRunning, nextFinished, now + 1000);
  assert.equal(completed.length, 1);
  assert.equal(completed[0].id, "t2");

  // Running timer whose ends_at_ms <= now also triggers completion
  const expiredRunning = detectCompletedTimers(prevRunning, prevRunning, now + 600);
  assert.equal(expiredRunning.length, 1);
  assert.equal(expiredRunning[0].id, "t2");
});

test("AgendaTab: formatLocalIsoDate uses local calendar date even late at night in UTC-3", () => {
  // 2026-11-22 23:30 local time (which in UTC-3 is 2026-11-23T02:30:00Z in toISOString)
  const lateEvening = new Date(2026, 10, 22, 23, 30, 0);
  assert.equal(formatLocalIsoDate(lateEvening), "2026-11-22");
  if (lateEvening.getTimezoneOffset() >= 180) {
    assert.equal(lateEvening.toISOString().slice(0, 10), "2026-11-23");
  }

  // Pads single-digit month and day
  assert.equal(formatLocalIsoDate(new Date(2026, 0, 5, 22, 15, 0)), "2026-01-05");
});

test("MascotStage: resolveBubbleDisplay handles normal, foco, pausa, and silencio with warn/critical thresholds", () => {
  const makeSnap = (overrides = {}) => ({
    changed: true,
    mtime: 1,
    session_id: "s1",
    workspace_paths: [],
    model_name: "gemini-3-pro",
    context_tokens: 0,
    context_limit: 1000000,
    context_pct: 10,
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
      label: "STANDBY",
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
    },
    shortcuts: [],
    recent_sessions: [],
    ...overrides,
  });

  // normal + warn (55% >= 50) while idle -> warn alert
  const normalWarnIdle = resolveBubbleDisplay(makeSnap({ context_pct: 55 }));
  assert.equal(normalWarnIdle.visible, true);
  assert.equal(normalWarnIdle.text, "Contexto em 55% — considere /compact em breve");

  // normal + warn while harmonic_success -> warn alert
  const normalWarnHarmonic = resolveBubbleDisplay(
    makeSnap({
      context_pct: 60,
      synaptic: { state: "harmonic_success", label: "OK", detail: "Turno concluído", tool: null, target: null, error_lock: false, color: "#10b981", pulse_hz: 1.2 },
    }),
  );
  assert.equal(normalWarnHarmonic.text, "Contexto em 60% — considere /compact em breve");

  // normal + warn while active tool (read/think) -> keeps tool/think message
  const normalWarnActive = resolveBubbleDisplay(
    makeSnap({
      context_pct: 60,
      synaptic: { state: "read", label: "READ", detail: "Lendo", tool: "read_file", target: "a.py", error_lock: false, color: "#38bdf8", pulse_hz: 1.4 },
    }),
  );
  assert.equal(normalWarnActive.text, "Lendo · read_file: a.py");

  // normal + critical (85% >= 85) -> overrides think!
  const normalCriticalThink = resolveBubbleDisplay(
    makeSnap({
      context_pct: 86,
      synaptic: { state: "think", label: "THINK", detail: "Analisando...", tool: null, target: null, error_lock: false, color: "#f59e0b", pulse_hz: 2.5 },
    }),
  );
  assert.equal(normalCriticalThink.visible, true);
  assert.equal(normalCriticalThink.text, "Contexto crítico em 86% — considere /compact");

  // bug_lock still wins over critical context
  const normalBugLock = resolveBubbleDisplay(
    makeSnap({
      context_pct: 92,
      last_error: "Exit code 1",
      synaptic: { state: "bug_lock", label: "BUG", detail: "Falha", tool: "run_command", target: "pytest", error_lock: true, color: "#ef4444", pulse_hz: 4.0 },
    }),
  );
  assert.equal(normalBugLock.text, "Exit code 1");

  // foco: critical overrides think; warn shows during read; read below warn is hidden
  const focoCriticalThink = resolveBubbleDisplay(
    makeSnap({
      context_pct: 88,
      prefs: { cognitive_profile: "padrao", silence_mode: "foco", skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      synaptic: { state: "think", label: "THINK", detail: "Analisando...", tool: null, target: null, error_lock: false, color: "#f59e0b", pulse_hz: 2.5 },
    }),
  );
  assert.equal(focoCriticalThink.visible, true);
  assert.equal(focoCriticalThink.text, "Contexto crítico em 88% — considere /compact");

  const focoReadLow = resolveBubbleDisplay(
    makeSnap({
      context_pct: 20,
      prefs: { cognitive_profile: "padrao", silence_mode: "foco", skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      synaptic: { state: "read", label: "READ", detail: "Lendo", tool: "read_file", target: "a.py", error_lock: false, color: "#38bdf8", pulse_hz: 1.4 },
    }),
  );
  assert.equal(focoReadLow.visible, false);

  // pausa / silencio: hidden below critical, visible at critical and error
  for (const mode of ["pausa", "silencio"]) {
    const hiddenWarn = resolveBubbleDisplay(
      makeSnap({
        context_pct: 75,
        prefs: { cognitive_profile: "padrao", silence_mode: mode, skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      }),
    );
    assert.equal(hiddenWarn.visible, false);

    const shownCrit = resolveBubbleDisplay(
      makeSnap({
        context_pct: 90,
        prefs: { cognitive_profile: "padrao", silence_mode: mode, skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      }),
    );
    assert.equal(shownCrit.visible, true);
    assert.equal(shownCrit.text, "Contexto crítico em 90% — considere /compact");
  }
});

test("V1.1 TabsShell: resolveInitialDrawerOpen keeps HUD collapsed by default and opens explicit tab views", () => {
  assert.equal(resolveInitialDrawerOpen(undefined), false);
  assert.equal(resolveInitialDrawerOpen(null), false);
  assert.equal(resolveInitialDrawerOpen(""), false);
  assert.equal(resolveInitialDrawerOpen("   "), false);
  assert.equal(resolveInitialDrawerOpen("hud"), false);
  assert.equal(resolveInitialDrawerOpen("HUD"), false);

  for (const view of [
    "acoes",
    "context",
    "cola",
    "memory",
    "memoria",
    "timer",
    "agenda",
    "skins",
    "prompts",
    "settings",
    "ajustes",
  ]) {
    assert.equal(resolveInitialDrawerOpen(view), true, `Expected view "${view}" to open drawer`);
  }
});

test("V1.1 TabsShell: computeTabClickTransition opens on click, switches tabs, and collapses on active tab re-click", () => {
  assert.deepEqual(computeTabClickTransition("acoes", false, "acoes"), {
    activeTab: "acoes",
    isOpen: true,
  });
  assert.deepEqual(computeTabClickTransition("acoes", false, "timer"), {
    activeTab: "timer",
    isOpen: true,
  });
  assert.deepEqual(computeTabClickTransition("acoes", true, "cola"), {
    activeTab: "cola",
    isOpen: true,
  });
  assert.deepEqual(computeTabClickTransition("cola", true, "cola"), {
    activeTab: "cola",
    isOpen: false,
  });
});

test("V1.1 GaugesGrid: extractActivityBasename strips Windows/POSIX paths and preserves short commands", () => {
  assert.equal(
    extractActivityBasename("C:\\Users\\Thomáz\\Projetos\\01_dev-systems\\brainiact\\ui\\src\\main.ts"),
    "main.ts",
  );
  assert.equal(
    extractActivityBasename("/Users/dev/project/server.py"),
    "server.py",
  );
  assert.equal(
    extractActivityBasename("C:\\Users\\Thomáz\\Projetos\\brainiact\\"),
    "brainiact",
  );
  assert.equal(
    extractActivityBasename('"C:\\Program Files\\Brainiact App\\run_tests.py"'),
    "run_tests.py",
  );
  assert.equal(
    extractActivityBasename('python "C:\\Program Files\\Brainiact App\\run_tests.py" --fast'),
    'python "run_tests.py" --fast',
  );
  assert.equal(
    extractActivityBasename("pytest /Users/dev/project/tests/test_api.py -q"),
    "pytest test_api.py -q",
  );
  assert.equal(
    extractActivityBasename('bash "/Users/dev/my scripts/deploy.sh" --dry-run'),
    'bash "deploy.sh" --dry-run',
  );
  assert.equal(extractActivityBasename("pytest -q"), "pytest -q");
  assert.equal(extractActivityBasename("Sem atividade no turno"), "Sem atividade no turno");
  assert.equal(extractActivityBasename(""), "");
});

test("V1.1 GaugesGrid: computeArcOffset and computeTimerProgress calculate clamped SVG dial geometry", () => {
  const zero = computeArcOffset(0, 32);
  const full = computeArcOffset(100, 32);
  const half = computeArcOffset(50, 32);
  const over = computeArcOffset(140, 32);
  const under = computeArcOffset(-20, 32);

  assert.ok(Math.abs(zero.circumference - 2 * Math.PI * 32) < 1e-6);
  assert.ok(Math.abs(zero.offset - zero.circumference) < 1e-6);
  assert.ok(Math.abs(full.offset) < 1e-6);
  assert.ok(Math.abs(half.offset - half.circumference * 0.5) < 1e-6);
  assert.equal(over.offset, full.offset);
  assert.equal(under.offset, zero.offset);

  assert.equal(computeTimerProgress(1500_000, 1500_000), 100);
  assert.equal(computeTimerProgress(750_000, 1500_000), 50);
  assert.equal(computeTimerProgress(0, 1500_000), 0);
  assert.equal(computeTimerProgress(-500, 1500_000), 0);
  assert.equal(computeTimerProgress(2000_000, 1500_000), 100);
  assert.equal(computeTimerProgress(500, 0), 0);
});

test("V1.1 GaugesGrid: formatSessionTotalsCompact formats compact summary and full integer tooltip", () => {
  const formatted = formatSessionTotalsCompact({
    input: 9_910_000,
    cache_read: 116_020_000,
    output: 250_000,
  });
  assert.equal(formatted.compact, "in 9.9M · cache 116.0M · out 250k");
  assert.match(formatted.full, /9[.,]910[.,]000/);
  assert.match(formatted.full, /116[.,]020[.,]000/);
  assert.match(formatted.full, /250[.,]000/);

  const empty = formatSessionTotalsCompact(undefined);
  assert.equal(empty.compact, "in 0 · cache 0 · out 0");
});

test("V1.1 Kubai Icons: TAB_KUBAI_ICONS covers all 8 TACTICAL_TABS and evaluates cleanly in Node", () => {
  const mockU = {
    loS: "url(#loS-test)",
    upS: "url(#upS-test)",
    sh: "url(#sh-test)",
    hi: "url(#hi-test)",
    pure: (hex) => `url(#pure-test-${hex.slice(1)})`,
    id: (n) => `${n}-test`,
    lo: () => "url(#lo-test)",
    up: () => "url(#up-test)",
  };

  for (const tab of TACTICAL_TABS) {
    const def = TAB_KUBAI_ICONS[tab.id];
    assert.ok(def, `Missing Kubai icon for tab "${tab.id}"`);
    const svgMarkup = def.svg(mockU);
    assert.equal(typeof svgMarkup, "string");
    assert.ok(svgMarkup.length > 20, `Empty SVG for tab "${tab.id}"`);

    const rest = def.target(false, {});
    const hover = def.target(true, {});
    assert.equal(typeof rest, "object");
    assert.equal(typeof hover, "object");

    assert.doesNotThrow(() => {
      def.draw(rest, {}, {});
      def.draw(hover, {}, {});
    });
  }
});

function hexToRelativeLuminance(hexColor) {
  const clean = hexColor.replace(/^#/, "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = Number.parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastOnWhite(hexColor) {
  const lum = hexToRelativeLuminance(hexColor);
  return 1.05 / (lum + 0.05);
}

function createDomStub() {
  class StubElement {
    constructor(tagName, namespaceURI = null) {
      this.tagName = tagName;
      this.namespaceURI = namespaceURI;
      this.children = [];
      this.parentNode = null;
      this.attrs = new Map();
      this.dataset = {};
      this.listeners = new Map();
      this.className = "";
      this.id = "";
      this.type = "";
      this.title = "";
      this.hidden = false;
      this.disabled = false;
      this.style = {};
      this.tabIndex = 0;
      this.focused = false;
      this._textContent = "";
      this._innerHTML = "";
    }
    get textContent() {
      return this._textContent;
    }
    set textContent(val) {
      this._textContent = String(val ?? "");
      if (this._textContent === "") {
        this.children = [];
      }
    }
    get innerHTML() {
      return this._innerHTML;
    }
    set innerHTML(val) {
      this._innerHTML = String(val ?? "");
    }
    setAttribute(name, value) {
      const str = String(value);
      this.attrs.set(name, str);
      if (name === "class") {
        this.className = str;
      } else if (name === "id") {
        this.id = str;
      } else if (name.startsWith("data-")) {
        const camel = name
          .slice(5)
          .replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }
    getAttribute(name) {
      if (name === "class") return this.className || null;
      if (name === "id") return this.id || null;
      return this.attrs.has(name) ? this.attrs.get(name) : null;
    }
    append(...nodes) {
      for (const node of nodes) {
        if (node && typeof node === "object") {
          node.parentNode = this;
          this.children.push(node);
        }
      }
    }
    appendChild(node) {
      this.append(node);
      return node;
    }
    addEventListener(type, fn) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    dispatch(type, eventOverrides = {}) {
      let prevented = false;
      const ev = {
        type,
        target: this,
        preventDefault() {
          prevented = true;
        },
        get defaultPrevented() {
          return prevented;
        },
        ...eventOverrides,
      };
      for (const fn of this.listeners.get(type) ?? []) {
        fn(ev);
      }
      return ev;
    }
    focus() {
      this.focused = true;
      this.dispatch("focus");
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    }
    querySelectorAll(selector) {
      const results = [];
      const visit = (node) => {
        for (const child of node.children) {
          if (matchesSelector(child, selector)) {
            results.push(child);
          }
          visit(child);
        }
      };
      visit(this);
      return results;
    }
  }

  function matchesSelector(el, selector) {
    if (selector.startsWith(".")) {
      const cls = selector.slice(1);
      return el.className.split(/\s+/).includes(cls);
    }
    const attrMatch = selector.match(/^\[([^=\]]+)="([^"]+)"\]$/);
    if (attrMatch) {
      return el.getAttribute(attrMatch[1]) === attrMatch[2];
    }
    return el.tagName.toLowerCase() === selector.toLowerCase();
  }

  let activeFocusEl = null;
  class TrackingStubElement extends StubElement {
    focus() {
      if (activeFocusEl && activeFocusEl !== this) {
        activeFocusEl.focused = false;
        activeFocusEl.dispatch("blur");
      }
      activeFocusEl = this;
      super.focus();
    }
  }

  return {
    documentElement: new TrackingStubElement("html"),
    createElement(tag) {
      return new TrackingStubElement(tag);
    },
    createElementNS(ns, tag) {
      return new TrackingStubElement(tag, ns);
    },
  };
}

test("V1.1 Kubai Engine: tint, derivePalette contrast, Node fallback, hover, mid-hover accent, and destroy", () => {
  assert.equal(tint("#5393FF", [14, 107, 132]), "#0E6B84");

  const darkPal = derivePalette("#00f0ff", false);
  assert.match(darkPal.fill, /^#[0-9A-F]{6}$/);
  assert.match(darkPal.edge, /^#[0-9A-F]{6}$/);
  assert.equal(darkPal.fill, "#00F0FF");
  assert.equal(darkPal.deepMarks, false);

  for (const lightAccent of ["#0e6b84", "#0369a1", "#157338", "#8a4f0a", "#9a3412"]) {
    const lightPal = derivePalette(lightAccent, true);
    assert.match(lightPal.fill, /^#[0-9A-F]{6}$/);
    assert.match(lightPal.edge, /^#[0-9A-F]{6}$/);
    assert.equal(lightPal.deepMarks, true);
    assert.ok(
      contrastOnWhite(lightPal.fill) >= 4.5,
      `Expected light fill ${lightPal.fill} (from ${lightAccent}) to keep >= 4.5:1 AA contrast on #fff, got ${contrastOnWhite(lightPal.fill).toFixed(2)}`,
    );
    assert.ok(
      contrastOnWhite(lightPal.edge) >= 7.0,
      `Expected light edge ${lightPal.edge} (from ${lightAccent}) to stay crisp >= 7:1 on #fff, got ${contrastOnWhite(lightPal.edge).toFixed(2)}`,
    );
  }

  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  const prevMatchMedia = globalThis.matchMedia;
  const rafQueue = new Map();
  let nextRafId = 1;

  globalThis.matchMedia = () => ({ matches: false });
  globalThis.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };

  try {
    const inst = mountKubaiIcon(TAB_KUBAI_ICONS.acoes, 0, {}, "#00F0FF", false);
    assert.equal(inst.destroyed, false);
    assert.equal(inst.hover, 0);
    assert.equal(inst.cur.o, 0);

    // Start hover animation so RAF is pending
    setKubaiHover(inst, true);
    assert.equal(inst.hover, 1);
    assert.ok(inst.raf > 0, "Expected RAF to be scheduled when hover starts");

    // Switch accent mid-hover
    setKubaiAccent(inst, "#8a4f0a", true);
    const expectedPal = derivePalette("#8a4f0a", true);
    assert.equal(inst.palette.fill, expectedPal.fill);
    assert.equal(inst.palette.edge, expectedPal.edge);
    const cAfterAccent = [...inst.cur.c];
    const eAfterAccent = [...inst.cur.e];

    // Fire pending RAF tick; geometry advances, colors must NOT revert to old accent
    const [[firstId, firstTick]] = [...rafQueue.entries()];
    assert.equal(typeof firstTick, "function");
    rafQueue.delete(firstId);
    firstTick(performance.now() + 230);
    assert.deepEqual(inst.cur.c, cAfterAccent);
    assert.deepEqual(inst.cur.e, eAfterAccent);
    assert.ok(typeof inst.cur.o === "number" && inst.cur.o > 0, "Geometry should animate forward");

    // Destroy cancels pending RAF and ignores subsequent calls
    destroyKubaiIcon(inst);
    assert.equal(inst.destroyed, true);
    assert.equal(inst.raf, 0);
    assert.equal(rafQueue.size, 0);
    setKubaiHover(inst, false);
    assert.equal(inst.hover, 1);
  } finally {
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
    globalThis.matchMedia = prevMatchMedia;
  }
});

test("V1.1 TabsShell DOM: ARIA tablist structure, drawer toggle, keyboard nav, touch/focus isolation, memoization, and destroy", () => {
  const prevDoc = globalThis.document;
  const stubDoc = createDomStub();
  globalThis.document = stubDoc;

  try {
    const container = stubDoc.createElement("div");
    const activated = [];
    const panels = Object.fromEntries(
      TACTICAL_TABS.map((tab) => [
        tab.id,
        {
          mount(el) {
            el.dataset.mounted = tab.id;
          },
          onActivate() {
            activated.push(tab.id);
          },
        },
      ]),
    );

    const shell = new TabsShell(container, panels);
    const root = container.querySelector(".tabs-shell");
    assert.ok(root);
    assert.equal(root.dataset.drawer, "closed");
    assert.equal(shell.isDrawerOpen(), false);

    // .tabs-bar contains .tabs-list (role="tablist") and .tabs-drawer-toggle outside tablist
    const tabsBar = root.querySelector(".tabs-bar");
    const tabList = root.querySelector('[role="tablist"]');
    const toggleBtn = root.querySelector(".tabs-drawer-toggle");
    assert.ok(tabsBar);
    assert.ok(tabList);
    assert.ok(toggleBtn);
    assert.equal(tabsBar.getAttribute("role"), null);
    assert.equal(tabList.getAttribute("aria-label"), "Caixa Tática");
    assert.equal(tabList.children.length, 8);
    assert.ok(tabsBar.children.includes(tabList));
    assert.ok(tabsBar.children.includes(toggleBtn));
    assert.ok(!tabList.children.includes(toggleBtn));
    assert.equal(toggleBtn.getAttribute("aria-expanded"), "false");

    const tabBtns = tabList.children;
    for (const btn of tabBtns) {
      assert.equal(btn.getAttribute("role"), "tab");
      assert.equal(btn.getAttribute("aria-expanded"), null);
      assert.equal(btn.getAttribute("aria-selected"), "false");
    }
    assert.equal(tabBtns[0].tabIndex, 0);
    assert.equal(tabBtns[1].tabIndex, -1);

    // Click inactive tab -> opens drawer, selects only clicked tab
    tabBtns[2].dispatch("click");
    assert.equal(shell.isDrawerOpen(), true);
    assert.equal(shell.getActiveTab(), "cola");
    assert.equal(root.dataset.drawer, "open");
    assert.equal(toggleBtn.getAttribute("aria-expanded"), "true");
    assert.equal(tabBtns[2].getAttribute("aria-selected"), "true");
    assert.equal(tabBtns[0].getAttribute("aria-selected"), "false");
    assert.deepEqual(activated, ["cola"]);

    // Re-click active tab -> collapses
    tabBtns[2].dispatch("click");
    assert.equal(shell.isDrawerOpen(), false);
    assert.equal(root.dataset.drawer, "closed");
    assert.equal(toggleBtn.getAttribute("aria-expanded"), "false");

    // Toggle button opens and closes cleanly
    toggleBtn.dispatch("click");
    assert.equal(shell.isDrawerOpen(), true);
    toggleBtn.dispatch("click");
    assert.equal(shell.isDrawerOpen(), false);

    // Keyboard navigation updates active tab, focus, and roving tabIndex
    tabBtns[2].dispatch("keydown", { key: "ArrowRight" });
    assert.equal(shell.getActiveTab(), "timer");
    assert.equal(tabBtns[3].tabIndex, 0);
    assert.equal(tabBtns[2].tabIndex, -1);
    assert.equal(tabBtns[3].focused, true);

    tabBtns[3].dispatch("keydown", { key: "ArrowLeft" });
    assert.equal(shell.getActiveTab(), "cola");
    assert.equal(tabBtns[2].tabIndex, 0);

    tabBtns[2].dispatch("keydown", { key: "End" });
    assert.equal(shell.getActiveTab(), "ajustes");
    assert.equal(tabBtns[7].tabIndex, 0);

    tabBtns[7].dispatch("keydown", { key: "Home" });
    assert.equal(shell.getActiveTab(), "acoes");
    assert.equal(tabBtns[0].tabIndex, 0);

    // Hover vs focus isolation & touch ignore
    const inst0 = shell.kubaiInstances[0];
    tabBtns[0].focus();
    assert.equal(inst0.hover, 1);
    tabBtns[0].dispatch("pointerenter", { pointerType: "mouse" });
    tabBtns[0].dispatch("pointerleave", { pointerType: "mouse" });
    assert.equal(inst0.hover, 1, "pointerleave must not drop keyboard focus animation");
    tabBtns[0].dispatch("blur");
    assert.equal(inst0.hover, 0);

    tabBtns[0].dispatch("pointerenter", { pointerType: "touch" });
    assert.equal(inst0.hover, 0, "touch pointerenter must not trigger hover");

    // setThemeAccent memoizes identical calls
    shell.setThemeAccent("#0e6b84", true);
    inst0.painted = "sentinel";
    shell.setThemeAccent("#0e6b84", true);
    assert.equal(inst0.painted, "sentinel", "Identical setThemeAccent call should be a no-op");
    shell.setThemeAccent("#00f0ff", false);
    assert.notEqual(inst0.painted, "sentinel", "Changed accent/theme should repaint");

    // destroy cleans up all kubai instances
    shell.destroy();
    assert.ok(shell.kubaiInstances.every((inst) => inst.destroyed));
  } finally {
    globalThis.document = prevDoc;
  }
});

test("V1.1 GaugesGrid DOM: turnRingEl is wrapped in <g transform='rotate(-90 30 30)'>", () => {
  const prevDoc = globalThis.document;
  const stubDoc = createDomStub();
  globalThis.document = stubDoc;

  try {
    const container = stubDoc.createElement("div");
    const grid = new GaugesGrid(container);
    const ring = container.querySelector(".dial-pulse-ring");
    assert.ok(ring);
    assert.equal(ring.getAttribute("transform"), null);
    assert.ok(ring.parentNode);
    assert.equal(ring.parentNode.tagName.toLowerCase(), "g");
    assert.equal(ring.parentNode.getAttribute("transform"), "rotate(-90 30 30)");
    grid.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test("V1.2 shouldAutoPinSession auto-pins once in aux_pane only and respects manual unpin", () => {
  assert.equal(shouldAutoPinSession("aux_pane", null, "sess-1", false), true);
  assert.equal(shouldAutoPinSession("aux_pane", null, "sess-1", true), false);
  assert.equal(shouldAutoPinSession("aux_pane", "sess-0", "sess-1", false), false);
  assert.equal(shouldAutoPinSession("aux_pane", null, null, false), false);
  assert.equal(shouldAutoPinSession("aux_pane", null, "", false), false);
  assert.equal(shouldAutoPinSession("global", null, "sess-1", false), false);
});

test("V1.2 PollCoordinator.pinSessionQuiet sets selectedSessionId without clearing lastMtime", () => {
  const coord = new PollCoordinator();
  coord.setLastMtime(4200);
  coord.pinSessionQuiet("sess-pin");
  assert.equal(coord.getSelectedSessionId(), "sess-pin");
  assert.equal(coord.getLastMtime(), 4200);
});

test("V1.2 SKIN_META exposes 8 distinct valid hex colors in tabColors and AA-safe tabLightColors across all 5 skins", () => {
  assert.equal(SKIN_META.length, 5);
  const tabIds = TACTICAL_TABS.map((t) => t.id);

  for (const skin of SKIN_META) {
    assert.ok(skin.tabColors, `Missing tabColors for skin ${skin.id}`);
    assert.ok(skin.tabLightColors, `Missing tabLightColors for skin ${skin.id}`);

    const darkSet = new Set();
    const lightSet = new Set();

    for (const id of tabIds) {
      const darkHex = skin.tabColors[id];
      const lightHex = skin.tabLightColors[id];
      assert.match(darkHex, /^#[0-9a-fA-F]{6}$/, `Invalid dark hex for ${skin.id}.${id}: ${darkHex}`);
      assert.match(lightHex, /^#[0-9a-fA-F]{6}$/, `Invalid light hex for ${skin.id}.${id}: ${lightHex}`);
      darkSet.add(darkHex.toLowerCase());
      lightSet.add(lightHex.toLowerCase());

      const lightPal = derivePalette(lightHex, true);
      assert.ok(
        contrastOnWhite(lightPal.fill) >= 4.5,
        `Expected ${skin.id}.tabLightColors.${id} (${lightHex} -> ${lightPal.fill}) >= 4.5:1 on #fff, got ${contrastOnWhite(lightPal.fill).toFixed(2)}`,
      );
    }

    assert.equal(darkSet.size, 8, `Expected 8 distinct dark tabColors in ${skin.id}`);
    assert.equal(lightSet.size, 8, `Expected 8 distinct light tabLightColors in ${skin.id}`);
  }
});

test("V1.2 TabsShell: TACTICAL_TABS tooltips, openTab(), and setThemePalette() per-tab tinting + memoization", () => {
  for (const tab of TACTICAL_TABS) {
    assert.equal(typeof tab.tooltip, "string");
    assert.ok(tab.tooltip.trim().length > 10, `Expected non-empty tooltip for tab ${tab.id}`);
  }

  const prevDoc = globalThis.document;
  const stubDoc = createDomStub();
  globalThis.document = stubDoc;

  try {
    const container = stubDoc.createElement("div");
    const activated = [];
    const panels = Object.fromEntries(
      TACTICAL_TABS.map((tab) => [
        tab.id,
        {
          mount() {},
          onActivate() {
            activated.push(tab.id);
          },
        },
      ]),
    );

    const shell = new TabsShell(container, panels);
    const tabBtns = container.querySelector('[role="tablist"]').children;
    TACTICAL_TABS.forEach((tab, idx) => {
      assert.equal(tabBtns[idx].title, tab.tooltip);
    });

    shell.openTab("timer");
    assert.equal(shell.isDrawerOpen(), true);
    assert.equal(shell.getActiveTab(), "timer");
    assert.deepEqual(activated, ["timer"]);

    const palette = SKIN_META[0].tabColors;
    shell.setThemePalette(palette, false);
    const fills = shell.kubaiInstances.map((inst) => inst.palette.fill);
    assert.equal(new Set(fills).size, 8, "Expected 8 distinct per-tab Kubai fills");
    assert.equal(shell.kubaiInstances[0].palette.fill, palette.acoes.toUpperCase());
    assert.equal(shell.kubaiInstances[3].palette.fill, palette.timer.toUpperCase());

    // Memoization: identical palette + theme skips repaint
    shell.kubaiInstances[0].painted = "sentinel";
    shell.setThemePalette({ ...palette }, false);
    assert.equal(shell.kubaiInstances[0].painted, "sentinel");

    // Switching to light palette repaints
    shell.setThemePalette(SKIN_META[0].tabLightColors, true);
    assert.notEqual(shell.kubaiInstances[0].painted, "sentinel");

    shell.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test("V1.2 GaugesGrid orbital slots mount into cockpit wings, wire all click callbacks, and preserve turnRingEl rotation", () => {
  const prevDoc = globalThis.document;
  const stubDoc = createDomStub();
  globalThis.document = stubDoc;

  try {
    const leftWing = stubDoc.createElement("div");
    const rightWing = stubDoc.createElement("div");
    const telemetryFooter = stubDoc.createElement("div");
    const events = [];

    const grid = new GaugesGrid(
      { leftWing, rightWing, telemetryFooter },
      {
        onContextClick: () => events.push("context"),
        onTurnClick: (snap) => events.push(`turn:${snap.turn_tools}`),
        onFleetClick: (snap) => events.push(`fleet:${snap.fleet.length}`),
        onTimerClick: () => events.push("timer"),
        onModelClick: (model) => events.push(`model:${model}`),
      },
    );

    assert.equal(leftWing.querySelectorAll(".cockpit-dial").length, 2);
    assert.equal(rightWing.querySelectorAll(".cockpit-dial").length, 2);
    assert.ok(telemetryFooter.querySelector(".hero-model-badge"));
    assert.ok(telemetryFooter.querySelector(".gauge-bar-fill"));

    const ring = leftWing.querySelector(".dial-pulse-ring");
    assert.ok(ring);
    assert.equal(ring.parentNode.tagName.toLowerCase(), "g");
    assert.equal(ring.parentNode.getAttribute("transform"), "rotate(-90 30 30)");

    grid.update({
      changed: true,
      mtime: 10,
      session_id: "s1",
      workspace_paths: [],
      model_name: "gemini-3-pro",
      context_tokens: 134497,
      context_limit: 1000000,
      context_pct: 13.45,
      cache_hit_pct: 98.3,
      session_totals: { input: 9900000, cache_read: 116000000, output: 250000 },
      turn_tools: 7,
      turn_errors: 0,
      last_error: null,
      last_cmd: "npm test",
      last_file: "main.ts",
      skin: "brainiact-neon",
      synaptic: { state: "code", color: "#00f0ff", pulse_hz: 1.5, label: "CODE", detail: "", tool: null, target: null, error_lock: false },
      fleet: [{ id: "a1", status: "running" }],
      prefs: { cognitive_profile: "padrao", silence_mode: "normal", skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      shortcuts: [],
      recent_sessions: [],
    });

    leftWing.querySelectorAll(".cockpit-dial")[0].dispatch("click");
    leftWing.querySelectorAll(".cockpit-dial")[1].dispatch("click");
    rightWing.querySelectorAll(".cockpit-dial")[0].dispatch("click");
    rightWing.querySelectorAll(".cockpit-dial")[1].dispatch("click");
    telemetryFooter.querySelector(".hero-model-badge").dispatch("click");

    assert.deepEqual(events, [
      "context",
      "turn:7",
      "fleet:1",
      "timer",
      "model:gemini-3-pro",
    ]);

    grid.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test("V1.2 MascotStage hosts orbital wings, interactive mascot trigger, and 8 state reaction SVG layers", () => {
  const prevDoc = globalThis.document;
  const stubDoc = createDomStub();
  globalThis.document = stubDoc;

  try {
    const container = stubDoc.createElement("div");
    let clickedSnap = null;
    const stage = new MascotStage(container, {
      onInvestigate() {},
      onClearBugLock() {},
      onMascotClick(snap) {
        clickedSnap = snap;
      },
    });

    assert.ok(stage.leftWingEl);
    assert.ok(stage.rightWingEl);
    assert.ok(stage.telemetryFooterEl);
    assert.ok(container.querySelector(".cockpit-stage"));
    const backSvg = container.querySelector(".orbital-layer-back");
    const frontSvg = container.querySelector(".orbital-layer-front");
    assert.ok(backSvg);
    assert.ok(frontSvg);
    assert.ok(backSvg.innerHTML.includes("orbital-think-waves"));
    assert.ok(backSvg.innerHTML.includes("orbital-aura"));
    assert.ok(frontSvg.innerHTML.includes("orbital-scanline"));
    assert.ok(frontSvg.innerHTML.includes("orbital-code-sparks"));
    assert.ok(frontSvg.innerHTML.includes("orbital-reticle"));
    assert.ok(frontSvg.innerHTML.includes("orbital-success-stars"));
    assert.ok(backSvg.innerHTML.includes("var(--mascot-aura-color"));

    const trigger = container.querySelector(".mascot-trigger");
    assert.ok(trigger);
    assert.equal(trigger.tagName.toLowerCase(), "button");

    const snap = {
      changed: true,
      mtime: 1,
      session_id: "s1",
      workspace_paths: [],
      model_name: "claude-sonnet-4",
      context_tokens: 1000,
      context_limit: 1000000,
      context_pct: 0.1,
      cache_hit_pct: 0,
      session_totals: { input: 0, cache_read: 0, output: 0 },
      turn_tools: 1,
      turn_errors: 0,
      last_error: null,
      last_cmd: "",
      last_file: "",
      skin: "brainiact-neon",
      synaptic: { state: "think", color: "#f59e0b", pulse_hz: 1.5, label: "PENSANDO", detail: "", tool: null, target: null, error_lock: false },
      fleet: [],
      prefs: { cognitive_profile: "padrao", silence_mode: "normal", skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      shortcuts: [],
      recent_sessions: [],
    };
    stage.update(snap);
    trigger.dispatch("click");
    assert.equal(clickedSnap, snap);
    assert.equal(trigger.dataset.boop, "true");
  } finally {
    globalThis.document = prevDoc;
  }
});

test("V1.2 SkinsTab pins active session when applying session skin and exposes Portuguese tooltips", async () => {
  const prevDoc = globalThis.document;
  const stubDoc = createDomStub();
  globalThis.document = stubDoc;

  try {
    const container = stubDoc.createElement("div");
    const prefsCalls = [];
    const pinCalls = [];
    const tab = new SkinsTab({
      async setPrefs(patch) {
        prefsCalls.push(patch);
      },
      async pinSession(sid) {
        pinCalls.push(sid);
      },
      notifyToast() {},
    });
    tab.mount(container);
    tab.update({
      changed: true,
      mtime: 1,
      session_id: "sess-xyz",
      workspace_paths: [],
      model_name: "",
      context_tokens: 0,
      context_limit: 1000000,
      context_pct: 0,
      cache_hit_pct: 0,
      session_totals: { input: 0, cache_read: 0, output: 0 },
      turn_tools: 0,
      turn_errors: 0,
      last_error: null,
      last_cmd: "",
      last_file: "",
      skin: "brainiact-neon",
      session_skin: null,
      synaptic: { state: "idle", color: "#00f0ff", pulse_hz: 0.8, label: "IDLE", detail: "", tool: null, target: null, error_lock: false },
      fleet: [],
      prefs: { cognitive_profile: "padrao", silence_mode: "normal", skin: "brainiact-neon", context_preset: "50/70/85", sound_enabled: true },
      shortcuts: [],
      recent_sessions: [],
    });

    const cards = container.querySelectorAll(".skin-card");
    assert.equal(cards.length, 5);
    cards[1].dispatch("click");
    await new Promise((r) => setTimeout(r, 10));

    assert.deepEqual(prefsCalls, [{ skin: "aero-glass", session_id: "sess-xyz" }]);
    assert.deepEqual(pinCalls, ["sess-xyz"]);

    const footerBtns = container.querySelector(".skins-footer").children;
    assert.ok(footerBtns[0].title.includes("override"));
    assert.ok(footerBtns[1].title.includes("padrão"));
  } finally {
    globalThis.document = prevDoc;
  }
});
