"""Tests for core.agenda (zero-drift timers/Pomodoro, deduplicated deadlines, recurring reminders)."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core.agenda import manage_agenda, manage_timers


class AgendaTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp_ctx.name)
        self.data_dir = self.tmp / "plugin_data"
        self.data_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_agenda_deduplicates_local_and_cofre_deadlines_and_pomodoro_drift(self) -> None:
        # Local deadline + matching Cofre deadline -> appears once
        manage_agenda(
            self.data_dir,
            "add_deadline",
            payload={"date": "2026-11-25", "title": "Entrega"},
        )
        manage_agenda(
            self.data_dir,
            "add_deadline",
            payload={"date": "2026-11-28", "title": "Apresentação"},
        )
        cofre_deadlines = [
            {"id": "cofre-1", "date": "2026-11-25", "title": "  entrega  ", "source": "cofre"},
            {"id": "cofre-2", "date": "2026-12-01", "title": "Fechamento", "source": "cofre"},
        ]
        listed = manage_agenda(self.data_dir, "list", cofre_deadlines=cofre_deadlines)
        self.assertTrue(listed["ok"])
        self.assertEqual(len(listed["deadlines"]), 3)
        matching = [d for d in listed["deadlines"] if d["date"] == "2026-11-25"]
        self.assertEqual(len(matching), 1)
        self.assertEqual(matching[0]["source"], "cofre")

        # Pomodoro started at t0 for 25min, paused at t0+60s keeps remaining_ms == 1440_000
        t0 = 1_000_000
        started = manage_timers(
            self.data_dir,
            "start",
            payload={"id": "pomo-1", "label": "Pomodoro", "kind": "pomodoro", "duration_ms": 25 * 60_000},
            now_ms=t0,
        )
        self.assertTrue(started["ok"])
        self.assertEqual(started["timer"]["ends_at_ms"], t0 + 1_500_000)

        paused = manage_timers(
            self.data_dir,
            "pause",
            payload={"id": "pomo-1"},
            now_ms=t0 + 60_000,
        )
        self.assertTrue(paused["ok"])
        self.assertEqual(paused["timer"]["status"], "paused")
        self.assertEqual(paused["timer"]["paused_remaining_ms"], 1_440_000)
        self.assertEqual(paused["timer"]["remaining_ms"], 1_440_000)

        # Resumed 60s later -> ends_at_ms shifts cleanly without losing any millisecond
        resumed = manage_timers(
            self.data_dir,
            "resume",
            payload={"id": "pomo-1"},
            now_ms=t0 + 120_000,
        )
        self.assertEqual(resumed["timer"]["status"], "running")
        self.assertEqual(resumed["timer"]["ends_at_ms"], t0 + 120_000 + 1_440_000)

        # Checked 30s after resume -> remaining_ms == 1_410_000
        checked = manage_timers(self.data_dir, "list", now_ms=t0 + 150_000)
        self.assertEqual(checked["timers"][0]["remaining_ms"], 1_410_000)

    def test_timers_reset_finish_clear_finished_and_delete(self) -> None:
        t0 = 5_000_000
        manage_timers(
            self.data_dir,
            "start",
            payload={"id": "t1", "label": "Curto", "duration_ms": 10_000},
            now_ms=t0,
        )
        manage_timers(
            self.data_dir,
            "start",
            payload={"id": "t2", "label": "Longo", "duration_ms": 60_000},
            now_ms=t0,
        )

        # At t0 + 15s, t1 has finished while t2 is still running
        listed = manage_timers(self.data_dir, "list", now_ms=t0 + 15_000)
        statuses = {t["id"]: t["status"] for t in listed["timers"]}
        self.assertEqual(statuses["t1"], "finished")
        self.assertEqual(statuses["t2"], "running")

        cleared = manage_timers(self.data_dir, "clear_finished", now_ms=t0 + 15_000)
        self.assertEqual([t["id"] for t in cleared["timers"]], ["t2"])

        reset = manage_timers(self.data_dir, "reset", payload={"id": "t2"}, now_ms=t0 + 20_000)
        self.assertEqual(reset["timer"]["status"], "paused")
        self.assertEqual(reset["timer"]["remaining_ms"], 60_000)

        deleted = manage_timers(self.data_dir, "delete", payload={"id": "t2"}, now_ms=t0 + 20_000)
        self.assertEqual(deleted["timers"], [])

    def test_agenda_reminders_and_local_deadline_removal(self) -> None:
        add_dl = manage_agenda(
            self.data_dir,
            "add_deadline",
            payload={"id": "local-1", "date": "2026-12-10", "title": "Deploy"},
        )
        self.assertEqual(len(add_dl["deadlines"]), 1)

        rem_add = manage_agenda(
            self.data_dir,
            "add_reminder",
            payload={"id": "rem-1", "title": "Pausa água", "time": "15:00", "recurrence": "daily"},
        )
        self.assertEqual(len(rem_add["reminders"]), 1)

        acked = manage_agenda(
            self.data_dir,
            "ack_reminder",
            payload={"id": "rem-1", "date": "2026-11-22"},
        )
        self.assertEqual(acked["reminders"][0]["last_ack_date"], "2026-11-22")

        removed_dl = manage_agenda(self.data_dir, "remove_deadline", payload={"id": "local-1"})
        self.assertEqual(removed_dl["deadlines"], [])

        removed_rem = manage_agenda(self.data_dir, "remove_reminder", payload={"id": "rem-1"})
        self.assertEqual(removed_rem["reminders"], [])

    def test_agenda_and_timers_return_error_when_atomic_json_save_fails(self) -> None:
        # Seed initial agenda and timer entries while save works
        manage_agenda(
            self.data_dir,
            "add_deadline",
            payload={"id": "dl-seed", "date": "2026-12-10", "title": "Seed"},
        )
        manage_agenda(
            self.data_dir,
            "add_reminder",
            payload={"id": "rem-seed", "title": "Seed Rem"},
        )
        manage_timers(
            self.data_dir,
            "start",
            payload={"id": "tmr-seed", "label": "Seed Timer", "duration_ms": 60_000},
            now_ms=1_000,
        )

        with mock.patch("core.agenda.atomic_json_save", return_value=False):
            for action, payload in (
                ("add_deadline", {"date": "2026-12-12", "title": "Fail DL"}),
                ("remove_deadline", {"id": "dl-seed"}),
                ("add_reminder", {"title": "Fail Rem"}),
                ("remove_reminder", {"id": "rem-seed"}),
                ("ack_reminder", {"id": "rem-seed", "date": "2026-11-22"}),
            ):
                res = manage_agenda(self.data_dir, action, payload=payload)
                self.assertFalse(res["ok"], f"Expected ok=False for agenda {action}")
                self.assertEqual(res["action"], action)
                self.assertEqual(res["error"], "Falha ao gravar arquivo.")

            for action, payload in (
                ("start", {"id": "tmr-new", "minutes": 5}),
                ("pause", {"id": "tmr-seed"}),
                ("reset", {"id": "tmr-seed"}),
                ("delete", {"id": "tmr-seed"}),
                ("clear_finished", {}),
            ):
                res = manage_timers(self.data_dir, action, payload=payload, now_ms=2_000)
                self.assertFalse(res["ok"], f"Expected ok=False for timer {action}")
                self.assertEqual(res["action"], action)
                self.assertEqual(res["error"], "Falha ao gravar arquivo.")


if __name__ == "__main__":
    unittest.main()
