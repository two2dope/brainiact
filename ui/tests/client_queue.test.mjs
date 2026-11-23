import test from "node:test";
import assert from "node:assert/strict";

import {
  PollCoordinator,
  RequestQueue,
  deliverPromptOrContext,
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
