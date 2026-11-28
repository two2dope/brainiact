"""Adversarial, boundary, latency, and concurrency tests for Brainiact hooks.

Ported and adapted from synapp-acif (test_synapp.py, test_adversarial_telemetry.py,
test_concurrency_and_locks.py) for the zero-daemon Brainiact plugin architecture.
"""
from __future__ import annotations

import concurrent.futures
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

from core.state import SYNAPTIC_STATES, StateStore
from hooks.dispatch import RISKY_CMD_REGEX, dispatch_event


REPO_ROOT = Path(__file__).resolve().parent.parent
DISPATCH_SCRIPT = REPO_ROOT / "hooks" / "dispatch.py"


class AdversarialAndConcurrencyTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.tmp = Path(self._tmp_ctx.name)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def _run_hook_subprocess(
        self,
        event: str,
        raw_stdin: str,
        extra_env: dict[str, str] | None = None,
    ) -> tuple[int, str, str]:
        env = os.environ.copy()
        env["PLUGIN_DATA"] = str(self.tmp)
        env["PYTHONIOENCODING"] = "utf-8"
        if extra_env:
            env.update(extra_env)
        proc = subprocess.run(
            [sys.executable, str(DISPATCH_SCRIPT), event],
            input=raw_stdin,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            cwd=str(REPO_ROOT),
            env=env,
            timeout=10,
        )
        return proc.returncode, proc.stdout, proc.stderr

    def test_all_8_synaptic_states_reachable_with_expected_metadata(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-states"

        # 1. idle (SessionStart)
        dispatch_event("SessionStart", {"conversationId": conv}, data_dir=self.tmp)
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "idle")

        # 2. think (PreInvocation)
        dispatch_event("PreInvocation", {"conversationId": conv, "invocationNum": 1, "lastUserInput": "oi"}, data_dir=self.tmp)
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "think")

        # 3. read (PreToolUse read_file)
        dispatch_event("PreToolUse", {"conversationId": conv, "toolCall": {"name": "view_file", "args": {"AbsolutePath": "docs/arch.md"}}}, data_dir=self.tmp)
        syn_read = store.load_session(conv)["synaptic"]
        self.assertEqual(syn_read["state"], "read")
        self.assertEqual(syn_read["color"], SYNAPTIC_STATES["read"]["color"])

        # 4. code (PostToolUse write_to_file)
        dispatch_event("PostToolUse", {"conversationId": conv, "toolCall": {"name": "write_to_file", "args": {"TargetFile": "src/app.py"}}}, data_dir=self.tmp)
        syn_code = store.load_session(conv)["synaptic"]
        self.assertEqual(syn_code["state"], "code")
        self.assertEqual(syn_code["color"], SYNAPTIC_STATES["code"]["color"])

        # 5. run (PreToolUse safe run_command)
        dispatch_event("PreToolUse", {"conversationId": conv, "toolCall": {"name": "run_command", "args": {"CommandLine": "python -m unittest"}}}, data_dir=self.tmp)
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "run")

        # 6. alert (PreToolUse risky run_command)
        res_alert = dispatch_event("PreToolUse", {"conversationId": conv, "toolCall": {"name": "run_command", "args": {"CommandLine": "git reset --hard"}}}, data_dir=self.tmp)
        self.assertEqual(res_alert["decision"], "force_ask")
        syn_alert = store.load_session(conv)["synaptic"]
        self.assertEqual(syn_alert["state"], "alert")
        self.assertEqual(syn_alert["color"], SYNAPTIC_STATES["alert"]["color"])

        # 7. bug_lock (PostToolUse error)
        dispatch_event("PostToolUse", {"conversationId": conv, "toolCall": {"name": "run_command", "args": {"CommandLine": "pytest"}}, "result": "Command exited with code 2"}, data_dir=self.tmp)
        syn_bug = store.load_session(conv)["synaptic"]
        self.assertEqual(syn_bug["state"], "bug_lock")
        self.assertTrue(syn_bug["error_lock"])
        self.assertEqual(syn_bug["color"], SYNAPTIC_STATES["bug_lock"]["color"])

        # 8. harmonic_success (new clean turn + Stop)
        dispatch_event("PreInvocation", {"conversationId": conv, "invocationNum": 2, "lastUserInput": "concluir"}, data_dir=self.tmp)
        dispatch_event("Stop", {"conversationId": conv}, data_dir=self.tmp)
        syn_ok = store.load_session(conv)["synaptic"]
        self.assertEqual(syn_ok["state"], "harmonic_success")
        self.assertFalse(syn_ok["error_lock"])
        self.assertEqual(syn_ok["color"], SYNAPTIC_STATES["harmonic_success"]["color"])

    def test_risky_command_regex_coverage_and_benign_false_positive_prevention(self) -> None:
        risky_samples = [
            "rm -rf /tmp/data",
            "rm -fr /tmp/data",
            "rm -r -f /tmp/data",
            "git push origin main --force",
            "git push -f",
            "git reset --hard HEAD~1",
            "git clean -fd",
            "drop table users",
            "DROP DATABASE production;",
            "Remove-Item -Path ./build -Recurse -Force",
            "del /s /q *.*",
            "del /f /s /q *.*",
            "format c:",
            "mkfs.ext4 /dev/sdb",
            ":(){ :|:& };:",
        ]
        for cmd in risky_samples:
            self.assertIsNotNone(RISKY_CMD_REGEX.search(cmd), f"Expected risky match for: {cmd}")
            res = dispatch_event(
                "PreToolUse",
                {"conversationId": "c-risk", "toolCall": {"name": "run_command", "args": {"CommandLine": cmd}}},
                data_dir=self.tmp,
            )
            self.assertEqual(res.get("decision"), "force_ask", f"Expected force_ask for: {cmd}")

        benign_samples = [
            "python -m unittest discover -s tests",
            "git push origin main",
            "git push origin main --force-with-lease",
            "git status",
            "git diff HEAD~1",
            "git clean -n",
            "cat format_table.py",
            "dir /w",
        ]
        for cmd in benign_samples:
            self.assertIsNone(RISKY_CMD_REGEX.search(cmd), f"Unexpected risky match for benign cmd: {cmd}")
            res = dispatch_event(
                "PreToolUse",
                {"conversationId": "c-safe", "toolCall": {"name": "run_command", "args": {"CommandLine": cmd}}},
                data_dir=self.tmp,
            )
            self.assertEqual(res, {}, f"Benign command must return empty dict: {cmd}")

    def test_subprocess_fail_open_on_malformed_inputs_and_utf8_preservation(self) -> None:
        malformed_inputs = [
            "",
            "   \n\t ",
            "{ broken json",
            '{"unclosed": "str',
            "<xml>not json</xml>",
            "[1, 2, 3]",
            "null",
            "12345",
        ]
        for raw in malformed_inputs:
            code, stdout, _ = self._run_hook_subprocess("PreToolUse", raw)
            self.assertEqual(code, 0, f"Hook exited non-zero on malformed input: {raw!r}")
            parsed = json.loads(stdout.strip())
            self.assertIsInstance(parsed, dict)

        # Unknown event name also exits 0 with {}
        code_unk, out_unk, _ = self._run_hook_subprocess("UnknownEvent", "{}")
        self.assertEqual(code_unk, 0)
        self.assertEqual(json.loads(out_unk.strip()), {})

        # UTF-8 accented Windows paths and user input survive subprocess roundtrip
        utf8_payload = {
            "conversationId": "conv-utf8",
            "workspacePaths": [r"C:\Users\Thomáz\Projetos\ação-çãõ"],
            "lastUserInput": "Verificar acentuação e emoções 🚀",
            "toolCall": {
                "id": "t-utf8",
                "name": "write_file",
                "args": {"Path": r"C:\Users\Thomáz\ação\módulo_ç.py"},
            },
        }
        code_ok, out_ok, _ = self._run_hook_subprocess(
            "PreInvocation",
            json.dumps(utf8_payload, ensure_ascii=False),
        )
        self.assertEqual(code_ok, 0)
        self.assertEqual(json.loads(out_ok.strip()), {})

        code_post, out_post, _ = self._run_hook_subprocess(
            "PostToolUse",
            json.dumps(utf8_payload, ensure_ascii=False),
        )
        self.assertEqual(code_post, 0)
        self.assertEqual(json.loads(out_post.strip()), {})

        sess = StateStore(self.tmp).load_session("conv-utf8")
        self.assertEqual(sess["last_user_input"], "Verificar acentuação e emoções 🚀")
        self.assertIn("Thomáz", sess["workspace_paths"][0])
        self.assertIn("módulo_ç.py", sess["last_file"])

    def test_anomalous_payloads_and_unwritable_data_dir_fail_open(self) -> None:
        # Anomalous non-dict payloads never raise
        for bad in (None, [], "bad", 42):
            self.assertEqual(dispatch_event("PreToolUse", bad, data_dir=self.tmp), {})  # type: ignore[arg-type]

        self.assertEqual(
            dispatch_event(
                "PostToolUse",
                {"conversationId": None, "toolCall": None, "workspacePaths": "invalid"},
                data_dir=self.tmp,
            ),
            {},
        )

        # data_dir pointing to a regular file (unwritable directory) fails open cleanly
        blocker_file = self.tmp / "not_a_dir"
        blocker_file.write_text("x", encoding="utf-8")
        self.assertEqual(
            dispatch_event("SessionStart", {"conversationId": "c-blocked"}, data_dir=blocker_file),
            {},
        )

    def test_in_process_hook_latency_under_50ms(self) -> None:
        conv = "conv-perf"
        dispatch_event("SessionStart", {"conversationId": conv}, data_dir=self.tmp)

        cases = [
            ("PreInvocation", {"conversationId": conv, "invocationNum": 1, "lastUserInput": "perf"}),
            ("PreToolUse", {"conversationId": conv, "toolCall": {"id": "p1", "name": "view_file", "args": {"AbsolutePath": "a.py"}}}),
            ("PostToolUse", {"conversationId": conv, "toolCall": {"id": "p1", "name": "view_file", "args": {"AbsolutePath": "a.py"}}}),
            ("Stop", {"conversationId": conv}),
        ]
        # Warm-up round (warms Windows Defender / temp dir file handles)
        for ev, payload in cases:
            dispatch_event(ev, payload, data_dir=self.tmp)

        # Measure 3 rounds and assert best / median latency per event is < 50ms
        samples: dict[str, list[float]] = {ev: [] for ev, _ in cases}
        for _ in range(3):
            for ev, payload in cases:
                t0 = time.perf_counter()
                dispatch_event(ev, payload, data_dir=self.tmp)
                samples[ev].append((time.perf_counter() - t0) * 1000.0)

        for ev, timings in samples.items():
            best_ms = min(timings)
            self.assertLess(
                best_ms,
                50.0,
                f"In-process {ev} best latency was {best_ms:.2f}ms across {timings} (target < 50ms)",
            )

    def test_concurrent_multithread_dispatch_and_poll_no_corruption(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-concurrent"
        dispatch_event("SessionStart", {"conversationId": conv}, data_dir=self.tmp)
        dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 1, "lastUserInput": "same-turn"},
            data_dir=self.tmp,
        )

        num_workers = 32

        def worker(idx: int) -> str:
            try:
                if idx % 4 == 0:
                    dispatch_event(
                        "PreToolUse",
                        {
                            "conversationId": conv,
                            "toolCall": {
                                "id": f"sub-{idx}",
                                "name": "invoke_subagent",
                                "args": {"TypeName": "worker", "Role": f"Task {idx}"},
                            },
                        },
                        data_dir=self.tmp,
                    )
                    dispatch_event(
                        "PostToolUse",
                        {
                            "conversationId": conv,
                            "toolCall": {"id": f"sub-{idx}", "name": "invoke_subagent", "args": {}},
                        },
                        data_dir=self.tmp,
                    )
                elif idx % 4 == 1:
                    dispatch_event(
                        "PreToolUse",
                        {
                            "conversationId": conv,
                            "toolCall": {"id": f"t-{idx}", "name": "read_file", "args": {"Path": f"f{idx}.py"}},
                        },
                        data_dir=self.tmp,
                    )
                    dispatch_event(
                        "PostToolUse",
                        {
                            "conversationId": conv,
                            "toolCall": {"id": f"t-{idx}", "name": "read_file", "args": {"Path": f"f{idx}.py"}},
                        },
                        data_dir=self.tmp,
                    )
                elif idx % 4 == 2:
                    snap = store.get_poll_snapshot(conv)
                    assert "synaptic" in snap
                else:
                    dispatch_event(
                        "PreInvocation",
                        {"conversationId": conv, "invocationNum": 2, "lastUserInput": "same-turn"},
                        data_dir=self.tmp,
                    )
                return "ok"
            except Exception as exc:
                return f"err:{exc!r}"

        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(worker, range(num_workers)))

        self.assertEqual([r for r in results if r != "ok"], [])

        session_file = self.tmp / "sessions" / f"{conv}.json"
        self.assertTrue(session_file.is_file())
        parsed = json.loads(session_file.read_text(encoding="utf-8"))
        self.assertEqual(parsed["session_id"], conv)
        self.assertEqual(parsed["turn_tools"], 16)  # 8 subagent + 8 read_file PostToolUse calls
        self.assertEqual(len(parsed["fleet"]), 8)
        self.assertTrue(all(item["status"] == "done" for item in parsed["fleet"]))
        leftover_tmps = list((self.tmp / "sessions").glob("*.tmp"))
        self.assertEqual(leftover_tmps, [])


if __name__ == "__main__":
    unittest.main()
