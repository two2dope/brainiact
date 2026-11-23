import test from "node:test";
import assert from "node:assert/strict";

import {
  TACTICAL_TABS,
  getViewDeliveryMeta,
  resolveTabFromView,
} from "../src/components/TabsShell.ts";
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
