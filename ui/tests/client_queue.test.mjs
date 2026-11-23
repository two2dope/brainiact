import test from "node:test";
import assert from "node:assert/strict";

import {
  McpAppClient,
  PollCoordinator,
  RequestQueue,
  deliverPromptOrContext,
  shouldAutoPinSession,
} from "../src/bridge/mcpClient.ts";

test("RequestQueue enforces max 4 concurrent in-flight calls across 10 tasks", async () => {
  const queue = new RequestQueue(4);
  let inFlight = 0;
  let maxInFlight = 0;
  const started = [];

  const tasks = Array.from({ length: 10 }, (_, idx) =>
    queue.enqueue(async () => {
      started.push(idx);
      inFlight += 1;
      if (inFlight > maxInFlight) {
        maxInFlight = inFlight;
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
      inFlight -= 1;
      return `ok-${idx}`;
    }),
  );

  const results = await Promise.all(tasks);
  assert.equal(results.length, 10);
  assert.deepEqual(
    results,
    Array.from({ length: 10 }, (_, idx) => `ok-${idx}`),
  );
  assert.deepEqual(
    started,
    Array.from({ length: 10 }, (_, idx) => idx),
  );
  assert.ok(maxInFlight <= 4, `Expected maxInFlight <= 4, got ${maxInFlight}`);
  assert.equal(maxInFlight, 4, `Expected queue to saturate at 4, got ${maxInFlight}`);
  assert.equal(queue.inFlight, 0);
  assert.equal(queue.pending, 0);
});

test("RequestQueue continues draining after a rejected task", async () => {
  const queue = new RequestQueue(4);
  const outcomes = await Promise.allSettled([
    queue.enqueue(async () => "a"),
    queue.enqueue(async () => {
      throw new Error("boom");
    }),
    queue.enqueue(async () => "b"),
    queue.enqueue(async () => "c"),
    queue.enqueue(async () => "d"),
    queue.enqueue(async () => "e"),
  ]);

  assert.equal(outcomes[0].status, "fulfilled");
  assert.equal(outcomes[1].status, "rejected");
  assert.equal(outcomes[2].status, "fulfilled");
  assert.equal(outcomes[5].status, "fulfilled");
  assert.equal(outcomes[5].value, "e");
  assert.equal(queue.inFlight, 0);
  assert.equal(queue.pending, 0);
});

test("deliverPromptOrContext falls back to clipboard in global view without updateModelContext", async () => {
  const copied = [];
  let modelContextCalled = false;
  const host = {
    capabilities: { serverTools: {} },
    async updateModelContext() {
      modelContextCalled = true;
    },
    async copyText(text) {
      copied.push(text);
      return true;
    },
  };

  const res = await deliverPromptOrContext(host, "Investigar erro no hook", true);
  assert.equal(modelContextCalled, false);
  assert.deepEqual(copied, ["Investigar erro no hook"]);
  assert.deepEqual(res, {
    ok: true,
    mode: "clipboard",
    text: "Investigar erro no hook",
  });
});

test("deliverPromptOrContext uses updateModelContext in aux_pane when capability is present", async () => {
  const contextUpdates = [];
  const copied = [];
  const host = {
    capabilities: {
      serverTools: {},
      updateModelContext: { text: {} },
    },
    async updateModelContext(params) {
      contextUpdates.push(params);
      return {};
    },
    async copyText(text) {
      copied.push(text);
      return true;
    },
  };

  const res = await deliverPromptOrContext(host, "Analisar bug_lock atual", true);
  assert.equal(copied.length, 0);
  assert.equal(contextUpdates.length, 1);
  assert.deepEqual(contextUpdates[0], {
    content: [{ type: "text", text: "Analisar bug_lock atual" }],
  });
  assert.deepEqual(res, {
    ok: true,
    mode: "context",
    text: "Analisar bug_lock atual",
  });
});

test("deliverPromptOrContext uses clipboard when preferContextPill is false even if capable", async () => {
  const copied = [];
  let modelContextCalled = false;
  const host = {
    capabilities: { updateModelContext: { text: {} } },
    async updateModelContext() {
      modelContextCalled = true;
    },
    async copyText(text) {
      copied.push(text);
      return true;
    },
  };

  const res = await deliverPromptOrContext(host, "/compact", false);
  assert.equal(modelContextCalled, false);
  assert.deepEqual(copied, ["/compact"]);
  assert.equal(res.mode, "clipboard");
  assert.equal(res.ok, true);
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("PollCoordinator discards stale in-flight poll on selectSession and executes pending forced poll", async () => {
  const coord = new PollCoordinator();
  const calls = [];
  const applied = [];
  const d1 = deferred();
  const d2 = deferred();

  const runner = (args) => {
    calls.push({ ...args });
    return calls.length === 1 ? d1.promise : d2.promise;
  };

  // Start background poll for old session (mtime 500)
  coord.selectSession("sess-old");
  // Seed initial mtime via quick synchronous resolution test? No, test fresh switch:
  const pOld = coord.poll(false, runner, (snap) => applied.push(snap));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { session_id: "sess-old" });

  // While pOld is still in flight, user switches to sess-new (triggers forced poll)
  coord.selectSession("sess-new");
  const pNew = coord.poll(true, runner, (snap) => applied.push(snap));

  // Old poll resolves with old session snapshot & higher mtime=999
  d1.resolve({
    changed: true,
    mtime: 999,
    session_id: "sess-old",
    synaptic: { state: "idle" },
  });
  await Promise.resolve();
  await Promise.resolve();

  // Forced poll for sess-new should now have started WITHOUT since_mtime=999
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { session_id: "sess-new" });

  // Resolve new session poll
  d2.resolve({
    changed: true,
    mtime: 120,
    session_id: "sess-new",
    synaptic: { state: "think" },
  });

  await Promise.all([pOld, pNew]);

  // Only sess-new was applied; old snapshot and old mtime=999 were discarded
  assert.equal(applied.length, 1);
  assert.equal(applied[0].session_id, "sess-new");
  assert.equal(coord.getLastMtime(), 120);

  // Subsequent normal poll for sess-new uses since_mtime=120 (not 999!)
  const pNext = coord.poll(
    false,
    async (args) => {
      calls.push({ ...args });
      return { changed: false, mtime: 120 };
    },
    (snap) => applied.push(snap),
  );
  await pNext;
  assert.deepEqual(calls[2], { session_id: "sess-new", since_mtime: 120 });
});

test("PollCoordinator queues pendingForcedPoll when poll(true) arrives during in-flight poll", async () => {
  const coord = new PollCoordinator();
  const calls = [];
  const applied = [];
  const d1 = deferred();
  const d2 = deferred();

  const runner = (args) => {
    calls.push({ ...args });
    return calls.length === 1 ? d1.promise : d2.promise;
  };

  const p1 = coord.poll(false, runner, (snap) => applied.push(snap));
  const pForced = coord.poll(true, runner, (snap) => applied.push(snap));

  // First poll resolves with pre-mutation state; because forced poll incremented generation, it is discarded
  d1.resolve({
    changed: true,
    mtime: 10,
    session_id: "s1",
    synaptic: { state: "bug_lock" },
  });
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {});

  d2.resolve({
    changed: true,
    mtime: 20,
    session_id: "s1",
    synaptic: { state: "idle" },
  });
  await Promise.all([p1, pForced]);

  assert.equal(applied.length, 1);
  assert.equal(applied[0].synaptic.state, "idle");
  assert.equal(coord.getLastMtime(), 20);
});

test("shouldAutoPinSession rejects whitespace-only incomingSessionId", () => {
  assert.equal(shouldAutoPinSession("aux_pane", null, "   ", false), false);
  assert.equal(shouldAutoPinSession("aux_pane", null, "\t\n", false), false);
  assert.equal(shouldAutoPinSession("aux_pane", null, "sess-1", false), true);
});

test("PollCoordinator.pinSessionQuiet trims empty strings to null and bumps pollGeneration to fence stale in-flight poll", async () => {
  const coord = new PollCoordinator();
  coord.setLastMtime(100);
  const d1 = deferred();
  const applied = [];

  // Start an unpinned background poll
  const pUnpinned = coord.poll(
    false,
    () => d1.promise,
    (snap) => applied.push(snap),
  );

  // Mid-flight, auto-pin or pinSessionLocally locks sess-A quietly
  coord.pinSessionQuiet("   ");
  assert.equal(coord.getSelectedSessionId(), null);
  coord.pinSessionQuiet("  sess-A  ");
  assert.equal(coord.getSelectedSessionId(), "sess-A");
  assert.equal(coord.getLastMtime(), 100);

  // Stale unpinned poll resolves with sess-B and higher mtime=999 -> must be discarded!
  d1.resolve({
    changed: true,
    mtime: 999,
    session_id: "sess-B",
    synaptic: { state: "code" },
  });
  await pUnpinned;

  assert.equal(applied.length, 0);
  assert.equal(coord.getLastMtime(), 100);
});

function makeSnap(sessionId, mtime = 10, state = "idle") {
  return {
    changed: true,
    mtime,
    session_id: sessionId,
    workspace_paths: [],
    model_name: "gemini-3-pro",
    context_tokens: 100,
    context_limit: 1_000_000,
    context_pct: 0.01,
    cache_hit_pct: 0,
    session_totals: { input: 100, cache_read: 0, output: 0 },
    turn_tools: 0,
    turn_errors: 0,
    last_error: null,
    last_cmd: "",
    last_file: "",
    skin: "brainiact-neon",
    synaptic: {
      state,
      color: "#00f0ff",
      pulse_hz: 0.8,
      label: "IDLE",
      detail: "",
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
  };
}

test("McpAppClient.connect() auto-pins sess-A from ontoolresult during connect() and polls sess-A explicitly", async () => {
  const toolCalls = [];
  const mockApp = {
    ontoolinput: undefined,
    ontoolresult: undefined,
    onhostcontextchanged: undefined,
    getHostCapabilities() {
      return { updateModelContext: { text: {} }, serverTools: {} };
    },
    getHostContext() {
      return undefined;
    },
    async connect() {
      // Simulate host delivering initial tool result BEFORE connect() resolves (while connected === false)
      mockApp.ontoolresult?.({
        structuredContent: makeSnap("sess-A", 50, "think"),
      });
    },
    async callServerTool(req) {
      toolCalls.push(req);
      if (req.name === "app_poll_state") {
        return { structuredContent: makeSnap("sess-A", 55, "idle") };
      }
      if (req.name === "app_manage_timers") {
        return { structuredContent: { ok: true, now_ms: 1000, timers: [] } };
      }
      return { structuredContent: { ok: true } };
    },
    async updateModelContext() {
      return {};
    },
  };

  const client = new McpAppClient(mockApp);
  await client.connect();

  assert.equal(client.isConnected(), true);
  assert.equal(client.getViewMode(), "aux_pane");
  assert.equal(client.isSessionPinned(), true);
  assert.equal(client.getPinnedSessionId(), "sess-A");

  const pollCall = toolCalls.find((c) => c.name === "app_poll_state");
  assert.ok(pollCall, "Expected app_poll_state during connect()");
  assert.deepEqual(pollCall.arguments, { session_id: "sess-A" });
});

test("McpAppClient.pinSessionLocally locks session without extra poll and fences stale in-flight unpinned poll returning sess-B", async () => {
  const d2 = deferred();
  const d3 = deferred();
  const toolCalls = [];
  let pollSeq = 0;
  const mockApp = {
    ontoolinput: undefined,
    ontoolresult: undefined,
    onhostcontextchanged: undefined,
    getHostCapabilities() {
      return { serverTools: {} };
    },
    getHostContext() {
      return undefined;
    },
    async connect() {},
    async callServerTool(req) {
      toolCalls.push(req);
      if (req.name === "app_poll_state") {
        pollSeq += 1;
        if (pollSeq === 1) {
          return { structuredContent: makeSnap("sess-A", 10, "idle") };
        }
        if (pollSeq === 2) {
          return d2.promise;
        }
        return d3.promise;
      }
      return { structuredContent: { ok: true, now_ms: 1000, timers: [] } };
    },
    async updateModelContext() {
      return {};
    },
  };

  const client = new McpAppClient(mockApp);
  await client.connect();
  assert.equal(client.getSnapshot().session_id, "sess-A");
  assert.equal(client.isSessionPinned(), false);

  // Start an unpinned poll and wait one microtask so RequestQueue dispatches callServerTool
  const inFlightPoll = client.pollOnce(false);
  await Promise.resolve();
  const pollCountBefore = toolCalls.filter((c) => c.name === "app_poll_state").length;
  assert.equal(pollCountBefore, 2);

  // Lock locally (e.g. from SkinsTab before setPrefs) — must NOT fire an extra pollOnce
  client.pinSessionLocally("sess-A");
  assert.equal(client.isSessionPinned(), true);
  assert.equal(client.getPinnedSessionId(), "sess-A");
  assert.equal(toolCalls.filter((c) => c.name === "app_poll_state").length, 2);

  // Stale unpinned poll resolves with sess-B and mtime=999 -> must be discarded!
  d2.resolve({ structuredContent: makeSnap("sess-B", 999, "code") });
  await inFlightPoll;

  assert.equal(client.getSnapshot().session_id, "sess-A");
  assert.equal(client.getSnapshot().mtime, 10);

  // Subsequent poll must use session_id: "sess-A" and since_mtime: 10 (not 999)
  const pNext = client.pollOnce(false);
  d3.resolve({ structuredContent: { changed: false, mtime: 10 } });
  await pNext;

  const thirdPoll = toolCalls.filter((c) => c.name === "app_poll_state")[2];
  assert.deepEqual(thirdPoll.arguments, { session_id: "sess-A", since_mtime: 10 });
});
