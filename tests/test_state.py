"""Tests for core.state (StateStore, SYNAPTIC_STATES, bug_lock, fleet, poll snapshot)."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from core.platform_compat import atomic_json_save
from core.state import SYNAPTIC_STATES, StateStore


class StateStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp_ctx.name)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_poll_snapshot_handles_missing_active_session_and_short_circuits_mtime(self) -> None:
        store = StateStore(self.tmp)
        snap0 = store.get_poll_snapshot()
        self.assertIsNone(snap0["session_id"])
        self.assertEqual(snap0["synaptic"]["state"], "idle")
        self.assertTrue(snap0["changed"])
        self.assertEqual(snap0["prefs"]["cognitive_profile"], "padrao")
        self.assertEqual(snap0["prefs"]["skin"], "brainiact-neon")
        self.assertTrue(len(snap0["shortcuts"]) >= 1)

        store.set_synaptic_state("conv-1", "code", tool="write_file", target="a.py")
        snap1 = store.get_poll_snapshot()
        self.assertEqual(snap1["session_id"], "conv-1")
        self.assertTrue(snap1["changed"])
        self.assertEqual(snap1["synaptic"]["state"], "code")
        self.assertEqual(snap1["synaptic"]["tool"], "write_file")
        self.assertEqual(snap1["synaptic"]["target"], "a.py")

        snap2 = store.get_poll_snapshot(since_mtime=snap1["mtime"])
        self.assertFalse(snap2["changed"])
        self.assertEqual(snap2["mtime"], snap1["mtime"])

    def test_bug_lock_persists_until_clear_or_clean_stop(self) -> None:
        store = StateStore(self.tmp)
        self.assertEqual(
            set(SYNAPTIC_STATES.keys()),
            {"idle", "think", "read", "code", "run", "bug_lock", "alert", "harmonic_success"},
        )

        st = store.set_synaptic_state("conv-1", "bug_lock", detail="exit 1")
        self.assertTrue(st["error_lock"])
        self.assertEqual(st["state"], "bug_lock")

        # Subsequent non-clear transitions keep error_lock True
        still_locked = store.set_synaptic_state("conv-1", "think")
        self.assertTrue(still_locked["error_lock"])

        cleared = store.clear_bug_lock("conv-1")
        self.assertEqual(cleared["state"], "idle")
        self.assertFalse(cleared["error_lock"])
        self.assertEqual(store.load_session("conv-1")["turn_errors"], 0)

        # harmonic_success also clears error_lock
        store.set_synaptic_state("conv-1", "bug_lock", detail="boom")
        done = store.set_synaptic_state("conv-1", "harmonic_success")
        self.assertFalse(done["error_lock"])
        self.assertEqual(done["state"], "harmonic_success")

    def test_fleet_event_lifecycle_and_shortcuts_loading(self) -> None:
        store = StateStore(self.tmp)
        fleet = store.record_fleet_event(
            "conv-1",
            "spawn",
            "agent-1",
            agent_type="implementer",
            description="Build core",
            model="gemini-2.5-pro",
        )
        self.assertEqual(len(fleet), 1)
        self.assertEqual(fleet[0]["status"], "running")
        self.assertEqual(fleet[0]["tools"], 0)

        fleet = store.record_fleet_event("conv-1", "tool", "agent-1", tool_name="write_file")
        self.assertEqual(fleet[0]["tools"], 1)
        self.assertEqual(fleet[0]["last_tool"], "write_file")

        fleet = store.record_fleet_event("conv-1", "waiting", "agent-1")
        self.assertEqual(fleet[0]["status"], "waiting")

        fleet = store.record_fleet_event("conv-1", "done", "agent-1")
        self.assertEqual(fleet[0]["status"], "done")

        store.record_fleet_event("conv-1", "spawn", "agent-2", agent_type="reviewer")
        fleet = store.record_fleet_event("conv-1", "fail", "agent-2", error="exit code 1")
        self.assertEqual(len(fleet), 2)
        self.assertEqual(fleet[1]["status"], "failed")
        self.assertEqual(fleet[1]["error"], "exit code 1")

        # Load custom shortcuts with UTF-8 BOM
        (self.tmp / "shortcuts.json").write_text(
            '\ufeff[{"id": "custom1", "label": "Meu Atalho", "prompt": "Rodar smoke test"}]',
            encoding="utf-8",
        )
        snap = store.get_poll_snapshot("conv-1")
        labels = [item["label"] for item in snap["shortcuts"]]
        self.assertIn("Meu Atalho", labels)
        self.assertEqual(len(snap["fleet"]), 2)

    def test_session_schema_prefs_inheritance_and_recent_sessions(self) -> None:
        store = StateStore(self.tmp)
        session = store.load_session("conv-init")
        required_keys = {
            "session_id",
            "workspace_paths",
            "transcript_path",
            "model_name",
            "context_tokens",
            "context_limit",
            "context_pct",
            "cache_hit_pct",
            "session_totals",
            "transcript_offset",
            "warned_level",
            "last_user_input",
            "injected_profile",
            "turn_errors",
            "turn_tools",
            "last_error",
            "last_cmd",
            "last_file",
            "skin",
            "fleet",
            "synaptic",
            "updated_at_ms",
        }
        self.assertTrue(required_keys.issubset(set(session.keys())))
        self.assertEqual(session["session_totals"], {"input": 0, "cache_read": 0, "output": 0})
        self.assertIsNone(session["skin"])

        updated_prefs = store.save_prefs({"cognitive_profile": "adhd", "skin": "dark-glass", "sound_enabled": False})
        self.assertEqual(updated_prefs["cognitive_profile"], "adhd")
        self.assertEqual(updated_prefs["skin"], "dark-glass")
        self.assertFalse(updated_prefs["sound_enabled"])

        # Corrupt prefs.json safely falls back to defaults
        (self.tmp / "prefs.json").write_text("{corrupt", encoding="utf-8")
        self.assertEqual(store.load_prefs()["cognitive_profile"], "padrao")

        # Save sessions and check recent ordering and skin inheritance
        s1 = store.load_session("conv-a")
        s1["updated_at_ms"] = 100
        atomic_json_save(self.tmp / "sessions" / "conv-a.json", s1)
        store.save_session("conv-b", store.load_session("conv-b"))
        store.set_active_session("conv-b", workspace_paths=["C:\\Users\\Thomáz\\repo"])
        self.assertEqual(store.get_active_session_id(), "conv-b")

        # Corrupt session file in sessions/ is skipped cleanly by list_recent_sessions
        (self.tmp / "sessions" / "broken.json").write_text("{broken", encoding="utf-8")
        recent = store.list_recent_sessions(limit=5)
        self.assertEqual([item["session_id"] for item in recent], ["conv-b", "conv-a"])

        # Inheritance from prefs when session skin is None, and per-session override
        store.save_prefs({"skin": "dark-glass"})
        snap = store.get_poll_snapshot("conv-b")
        self.assertEqual(snap["skin"], "dark-glass")

        s_b = store.load_session("conv-b")
        s_b["skin"] = "crt-phosphor"
        store.save_session("conv-b", s_b)
        snap_override = store.get_poll_snapshot("conv-b")
        self.assertEqual(snap_override["skin"], "crt-phosphor")
        self.assertEqual(snap_override["session_skin"], "crt-phosphor")


if __name__ == "__main__":
    unittest.main()
