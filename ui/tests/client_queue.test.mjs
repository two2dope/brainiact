import test from "node:test";
import assert from "node:assert/strict";

import {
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
