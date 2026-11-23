import test from "node:test";
import assert from "node:assert/strict";

import {
  TACTICAL_TABS,
  computeTabClickTransition,
  getViewDeliveryMeta,
  resolveInitialDrawerOpen,
  resolveTabFromView,
} from "../src/components/TabsShell.ts";
import {
  computeArcOffset,
  computeTimerProgress,
  extractActivityBasename,
  formatSessionTotalsCompact,
} from "../src/components/GaugesGrid.ts";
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
