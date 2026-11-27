"""Unit and contract tests for Brainiact lifecycle hooks (hooks/dispatch.py & hooks.json)."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from core.state import SYNAPTIC_STATES, StateStore
from hooks.dispatch import dispatch_event


REPO_ROOT = Path(__file__).resolve().parent.parent


class HooksDispatchTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.tmp = Path(self._tmp_ctx.name)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_hooks_json_root_contract(self) -> None:
        hooks_path = REPO_ROOT / "hooks.json"
        self.assertTrue(hooks_path.is_file(), "hooks.json must exist at repository root")
        data = json.loads(hooks_path.read_text(encoding="utf-8"))
        self.assertIsInstance(data, dict)
        self.assertIn("brainiact", data)

        hook_cfg = data["brainiact"]
        for flat_event, expected_timeout in (
            ("SessionStart", 15),
            ("PreInvocation", 10),
            ("Stop", 10),
        ):
            self.assertIn(flat_event, hook_cfg)
            handlers = hook_cfg[flat_event]
            self.assertIsInstance(handlers, list)
            self.assertEqual(len(handlers), 1)
            self.assertEqual(handlers[0]["type"], "command")
            self.assertEqual(handlers[0]["command"], f"python hooks/dispatch.py {flat_event}")
            self.assertEqual(handlers[0]["timeout"], expected_timeout)

        self.assertNotIn("PreToolUse", hook_cfg, "Option A removes PreToolUse so Antigravity permissions stay untouched")

        groups = hook_cfg["PostToolUse"]
        self.assertIsInstance(groups, list)
        self.assertEqual(len(groups), 1)
        self.assertEqual(groups[0]["matcher"], ".*")
        handlers = groups[0]["hooks"]
        self.assertEqual(len(handlers), 1)
        self.assertEqual(handlers[0]["type"], "command")
        self.assertEqual(handlers[0]["command"], "python hooks/dispatch.py PostToolUse")
        self.assertEqual(handlers[0]["timeout"], 10)

    def test_session_start_initializes_session_and_active_pointer_silently(self) -> None:
        res = dispatch_event(
            "SessionStart",
            {
                "conversationId": "conv-start-1",
                "workspacePaths": [r"C:\Users\thomaz\Projetos\brainiact"],
                "transcriptPath": r"C:\Users\thomaz\.gemini\antigravity\transcript.jsonl",
            },
            data_dir=self.tmp,
        )
        self.assertEqual(res, {})

        store = StateStore(self.tmp)
        self.assertEqual(store.get_active_session_id(), "conv-start-1")
        session = store.load_session("conv-start-1")
        self.assertEqual(len(session["workspace_paths"]), 1)
        self.assertNotIn("\\", session["workspace_paths"][0])
        self.assertIn("transcript.jsonl", session["transcript_path"])
        self.assertEqual(session["synaptic"]["state"], "idle")

    def test_pre_invocation_silent_in_padrao_and_deduplicated_on_profile_toggle(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-profile"

        # 1. Padrão -> retorna {} (0 tokens)
        r1 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 1, "lastUserInput": "Olá"},
            data_dir=self.tmp,
        )
        self.assertEqual(r1, {})
        self.assertIsNone(store.load_session(conv)["injected_profile"])
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "think")

        # 2. Troca prefs para "adhd" -> chamada 1 injeta systemMessage curto; chamada 2 retorna {}
        store.save_prefs({"cognitive_profile": "adhd"})
        r2 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 2, "lastUserInput": "Olá"},
            data_dir=self.tmp,
        )
        self.assertIn("injectSteps", r2)
        msg_adhd = r2["injectSteps"][0]["systemMessage"]["systemMessage"]
        self.assertTrue(msg_adhd)
        self.assertLessEqual(len(msg_adhd.split()), 60)
        self.assertEqual(store.load_session(conv)["injected_profile"], "adhd")

        r3 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 3, "lastUserInput": "Novo turno"},
            data_dir=self.tmp,
        )
        self.assertEqual(r3, {})

        # 3. Troca prefs para "pts" -> injeta 1 vez e deduplica na seguinte
        store.save_prefs({"cognitive_profile": "pts"})
        r4 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 4, "lastUserInput": "Novo turno"},
            data_dir=self.tmp,
        )
        self.assertIn("injectSteps", r4)
        msg_pts = r4["injectSteps"][0]["systemMessage"]["systemMessage"]
        self.assertTrue(msg_pts)
        self.assertLessEqual(len(msg_pts.split()), 60)
        self.assertEqual(store.load_session(conv)["injected_profile"], "pts")

        r5 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 5, "lastUserInput": "Outro turno"},
            data_dir=self.tmp,
        )
        self.assertEqual(r5, {})

        # 4. Troca prefs de volta para "padrao" -> injeta 1 único reset e chamada seguinte retorna {}
        store.save_prefs({"cognitive_profile": "padrao"})
        r6 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 6, "lastUserInput": "Outro turno"},
            data_dir=self.tmp,
        )
        self.assertEqual(
            r6,
            {
                "injectSteps": [
                    {
                        "systemMessage": {
                            "systemMessage": "[Brainiact] Perfil cognitivo restaurado para Padrão. Desconsidere a diretriz anterior de perfil."
                        }
                    }
                ]
            },
        )
        self.assertEqual(store.load_session(conv)["injected_profile"], "padrao")

        r7 = dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 7, "lastUserInput": "Mais um turno"},
            data_dir=self.tmp,
        )
        self.assertEqual(r7, {})

    def test_pre_tool_use_never_returns_allow_and_forces_ask_on_destructive_cmd(self) -> None:
        store = StateStore(self.tmp)
        r_safe = dispatch_event(
            "PreToolUse",
            {
                "conversationId": "c1",
                "toolCall": {"id": "t1", "name": "run_command", "args": {"CommandLine": "git status"}},
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_safe, {})
        self.assertNotIn("decision", r_safe)
        self.assertEqual(store.load_session("c1")["synaptic"]["state"], "run")

        r_read = dispatch_event(
            "PreToolUse",
            {
                "conversationId": "c1",
                "toolCall": {"id": "t2", "name": "read_file", "args": {"Path": "core/state.py"}},
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_read, {})
        self.assertEqual(store.load_session("c1")["synaptic"]["state"], "read")

        r_code = dispatch_event(
            "PreToolUse",
            {
                "conversationId": "c1",
                "toolCall": {"id": "t3", "name": "edit_file", "args": {"Path": "hooks/dispatch.py"}},
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_code, {})
        self.assertEqual(store.load_session("c1")["synaptic"]["state"], "code")

        r_other = dispatch_event(
            "PreToolUse",
            {
                "conversationId": "c1",
                "toolCall": {"id": "t4", "name": "custom_tool", "args": {}},
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_other, {})
        self.assertEqual(store.load_session("c1")["synaptic"]["state"], "think")

        r_risk = dispatch_event(
            "PreToolUse",
            {
                "conversationId": "c1",
                "toolCall": {"id": "t5", "name": "run_command", "args": {"CommandLine": "rm -rf ./dist"}},
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_risk.get("decision"), "force_ask")
        self.assertTrue(r_risk.get("reason"))
        syn = store.load_session("c1")["synaptic"]
        self.assertEqual(syn["state"], "alert")
        self.assertEqual(syn["color"], SYNAPTIC_STATES["alert"]["color"])

    def test_bug_lock_turn_lifecycle_and_stop_never_continues(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-bug"

        # Turno 1 inicia
        dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 1, "lastUserInput": "Rodar testes"},
            data_dir=self.tmp,
        )
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "think")

        # PostToolUse com erro -> ativa bug_lock
        r_err = dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "toolCall": {"id": "t1", "name": "run_command", "args": {"CommandLine": "python -m unittest"}},
                "error": "Command exited with code 1",
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_err, {})
        s1 = store.load_session(conv)
        self.assertEqual(s1["turn_errors"], 1)
        self.assertEqual(s1["last_error"], "Command exited with code 1")
        self.assertEqual(s1["synaptic"]["state"], "bug_lock")
        self.assertTrue(s1["synaptic"]["error_lock"])

        # Tool intermediária sem erro no mesmo turno NÃO pode apagar bug_lock
        dispatch_event(
            "PreToolUse",
            {"conversationId": conv, "toolCall": {"id": "t2", "name": "view_file", "args": {"AbsolutePath": "a.py"}}},
            data_dir=self.tmp,
        )
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "bug_lock")
        self.assertTrue(store.load_session(conv)["synaptic"]["error_lock"])

        dispatch_event(
            "PostToolUse",
            {"conversationId": conv, "toolCall": {"id": "t2", "name": "view_file", "args": {"AbsolutePath": "a.py"}}},
            data_dir=self.tmp,
        )
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "bug_lock")
        self.assertTrue(store.load_session(conv)["synaptic"]["error_lock"])

        # Retentativa no mesmo turno mantém bug_lock visível
        dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 2, "lastUserInput": "Rodar testes"},
            data_dir=self.tmp,
        )
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "bug_lock")
        self.assertTrue(store.load_session(conv)["synaptic"]["error_lock"])

        # Stop no turno com erro mantém bug_lock e NUNCA retorna decision=="continue"
        r_stop_err = dispatch_event("Stop", {"conversationId": conv}, data_dir=self.tmp)
        self.assertEqual(r_stop_err, {})
        self.assertNotIn("decision", r_stop_err)
        self.assertEqual(store.load_session(conv)["synaptic"]["state"], "bug_lock")
        self.assertTrue(store.load_session(conv)["synaptic"]["error_lock"])

        # Novo turno (lastUserInput mudou) -> PreInvocation zera turn_errors e muda para think
        dispatch_event(
            "PreInvocation",
            {"conversationId": conv, "invocationNum": 3, "lastUserInput": "Tentar correção"},
            data_dir=self.tmp,
        )
        s2 = store.load_session(conv)
        self.assertEqual(s2["turn_errors"], 0)
        self.assertEqual(s2["synaptic"]["state"], "think")
        self.assertFalse(s2["synaptic"]["error_lock"])

        # Tool ok + Stop limpo -> harmonic_success e retorno {}
        dispatch_event(
            "PostToolUse",
            {"conversationId": conv, "toolCall": {"id": "t3", "name": "run_command", "args": {"CommandLine": "ok"}}},
            data_dir=self.tmp,
        )
        r_stop_ok = dispatch_event("Stop", {"conversationId": conv}, data_dir=self.tmp)
        self.assertEqual(r_stop_ok, {})
        s3 = store.load_session(conv)
        self.assertEqual(s3["synaptic"]["state"], "harmonic_success")
        self.assertFalse(s3["synaptic"]["error_lock"])

    def test_invoke_subagent_updates_fleet_without_changing_main_state_to_error_on_ok(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-fleet"

        r_pre = dispatch_event(
            "PreToolUse",
            {
                "conversationId": conv,
                "toolCall": {
                    "id": "sub-1",
                    "name": "invoke_subagent",
                    "args": {
                        "TypeName": "implementer",
                        "Role": "Implementar Task 5",
                        "Model": "gemini-2.5-flash",
                    },
                },
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_pre, {})
        s_pre = store.load_session(conv)
        self.assertEqual(len(s_pre["fleet"]), 1)
        self.assertEqual(s_pre["fleet"][0]["agent_id"], "sub-1")
        self.assertEqual(s_pre["fleet"][0]["status"], "running")
        self.assertEqual(s_pre["fleet"][0]["agent_type"], "implementer")
        self.assertEqual(s_pre["fleet"][0]["description"], "Implementar Task 5")
        self.assertEqual(s_pre["fleet"][0]["model"], "gemini-2.5-flash")

        r_post_ok = dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "toolCall": {
                    "id": "sub-1",
                    "name": "invoke_subagent",
                    "args": {"TypeName": "implementer", "Role": "Implementar Task 5"},
                },
            },
            data_dir=self.tmp,
        )
        self.assertEqual(r_post_ok, {})
        s_ok = store.load_session(conv)
        self.assertEqual(s_ok["fleet"][0]["status"], "done")
        self.assertEqual(s_ok["turn_errors"], 0)
        self.assertNotEqual(s_ok["synaptic"]["state"], "bug_lock")
        self.assertFalse(s_ok["synaptic"]["error_lock"])

        # Falha em outro subagente marca status="failed" e ativa bug_lock
        dispatch_event(
            "PreToolUse",
            {
                "conversationId": conv,
                "toolCall": {"id": "sub-2", "name": "invoke_subagent", "args": {"TypeName": "reviewer", "Role": "Revisar"}},
            },
            data_dir=self.tmp,
        )
        dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "toolCall": {"id": "sub-2", "name": "invoke_subagent", "args": {"TypeName": "reviewer"}},
                "error": "Subagent timeout",
            },
            data_dir=self.tmp,
        )
        s_fail = store.load_session(conv)
        self.assertEqual(len(s_fail["fleet"]), 2)
        self.assertEqual(s_fail["fleet"][1]["status"], "failed")
        self.assertEqual(s_fail["fleet"][1]["error"], "Subagent timeout")
        self.assertEqual(s_fail["synaptic"]["state"], "bug_lock")

    def test_post_tool_use_and_stop_update_transcript_tokens_and_last_targets(self) -> None:
        transcript = self.tmp / "transcript.jsonl"
        transcript.write_text(
            json.dumps(
                {
                    "type": "PLANNER_RESPONSE",
                    "model": "gemini-2.5-pro",
                    "input_tokens": 1000,
                    "cache_read_tokens": 4000,
                    "output_tokens": 500,
                }
            )
            + "\n",
            encoding="utf-8",
        )
        conv = "conv-tokens"
        dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "transcriptPath": str(transcript),
                "toolCall": {"id": "t1", "name": "run_command", "args": {"CommandLine": "pytest -q"}},
            },
            data_dir=self.tmp,
        )
        dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "transcriptPath": str(transcript),
                "toolCall": {"id": "t2", "name": "write_file", "args": {"Path": "hooks/dispatch.py"}},
            },
            data_dir=self.tmp,
        )

        store = StateStore(self.tmp)
        s1 = store.load_session(conv)
        self.assertEqual(s1["turn_tools"], 2)
        self.assertEqual(s1["last_cmd"], "pytest -q")
        self.assertEqual(s1["last_file"], "hooks/dispatch.py")
        self.assertEqual(s1["model_name"], "gemini-2.5-pro")
        self.assertEqual(s1["context_tokens"], 5500)
        self.assertGreater(s1["transcript_offset"], 0)

        with open(transcript, "a", encoding="utf-8") as fh:
            fh.write(
                json.dumps(
                    {
                        "type": "PLANNER_RESPONSE",
                        "model": "gemini-2.5-pro",
                        "input_tokens": 2000,
                        "cache_read_tokens": 6000,
                        "output_tokens": 500,
                    }
                )
                + "\n"
            )

        dispatch_event(
            "Stop",
            {"conversationId": conv, "transcriptPath": str(transcript)},
            data_dir=self.tmp,
        )
        s2 = store.load_session(conv)
        self.assertEqual(s2["context_tokens"], 8500)
        self.assertEqual(s2["synaptic"]["state"], "harmonic_success")

    def test_stop_dict_error_and_empty_tool_id_subagent_matching(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-edge"

        # PreToolUse + PostToolUse for invoke_subagent when tool_id is empty
        dispatch_event(
            "PreToolUse",
            {
                "conversationId": conv,
                "toolCall": {
                    "id": "",
                    "name": "invoke_subagent",
                    "args": {"TypeName": "implementer", "Role": "Fix bug"},
                },
            },
            data_dir=self.tmp,
        )
        pre_fleet = store.load_session(conv)["fleet"]
        self.assertEqual(len(pre_fleet), 1)
        self.assertEqual(pre_fleet[0]["status"], "running")
        spawned_id = pre_fleet[0]["agent_id"]

        dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "toolCall": {
                    "id": "",
                    "name": "invoke_subagent",
                    "args": {"TypeName": "implementer", "Role": "Fix bug"},
                },
            },
            data_dir=self.tmp,
        )
        post_fleet = store.load_session(conv)["fleet"]
        self.assertEqual(len(post_fleet), 1)
        self.assertEqual(post_fleet[0]["agent_id"], spawned_id)
        self.assertEqual(post_fleet[0]["status"], "done")

        # Stop with dict error triggers bug_lock
        dispatch_event(
            "Stop",
            {"conversationId": conv, "error": {"message": "Stop crashed", "code": 500}},
            data_dir=self.tmp,
        )
        stopped = store.load_session(conv)
        self.assertGreaterEqual(stopped["turn_errors"], 1)
        self.assertIn("Stop crashed", stopped["last_error"])
        self.assertEqual(stopped["synaptic"]["state"], "bug_lock")
        self.assertTrue(stopped["synaptic"]["error_lock"])

    def test_post_tool_use_only_records_subagent_metadata_without_pre_tool_use(self) -> None:
        store = StateStore(self.tmp)
        conv = "conv-post-only-subagent"

        res_ok = dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "toolCall": {
                    "id": "sub-post-1",
                    "name": "invoke_subagent",
                    "args": {
                        "TypeName": "research",
                        "Role": "Explorar arquitetura",
                        "Model": "gemini-2.5-flash",
                    },
                },
            },
            data_dir=self.tmp,
        )
        self.assertEqual(res_ok, {})

        res_fail = dispatch_event(
            "PostToolUse",
            {
                "conversationId": conv,
                "toolCall": {
                    "id": "sub-post-2",
                    "name": "invoke_subagent",
                    "args": {
                        "TypeName": "reviewer",
                        "Role": "Revisao final",
                        "Model": "pro",
                    },
                },
                "error": "Timeout ao revisar",
            },
            data_dir=self.tmp,
        )
        self.assertEqual(res_fail, {})

        fleet = store.load_session(conv)["fleet"]
        self.assertEqual(len(fleet), 2)
        self.assertEqual(fleet[0]["agent_id"], "sub-post-1")
        self.assertEqual(fleet[0]["agent_type"], "research")
        self.assertEqual(fleet[0]["description"], "Explorar arquitetura")
        self.assertEqual(fleet[0]["model"], "gemini-2.5-flash")
        self.assertEqual(fleet[0]["status"], "done")
        self.assertEqual(fleet[1]["agent_id"], "sub-post-2")
        self.assertEqual(fleet[1]["agent_type"], "reviewer")
        self.assertEqual(fleet[1]["description"], "Revisao final")
        self.assertEqual(fleet[1]["model"], "pro")
        self.assertEqual(fleet[1]["status"], "failed")
        self.assertEqual(fleet[1]["error"], "Timeout ao revisar")


if __name__ == "__main__":
    unittest.main()
