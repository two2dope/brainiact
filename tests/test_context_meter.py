"""Tests for core.context_meter (incremental transcript telemetry and /context breakdown)."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from core.context_meter import (
    CONTEXT_PRESETS,
    read_context_breakdown,
    resolve_model_limit,
    update_context_from_transcript,
)


def _fresh_session() -> dict:
    return {
        "session_id": "conv-test",
        "model_name": "",
        "context_tokens": 0,
        "context_limit": 1_000_000,
        "context_pct": 0.0,
        "cache_hit_pct": 0.0,
        "session_totals": {"input": 0, "cache_read": 0, "output": 0},
        "transcript_offset": 0,
        "warned_level": 0,
    }


class ContextMeterTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_ctx = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp_ctx.name)

    def tearDown(self) -> None:
        self._tmp_ctx.cleanup()

    def test_incremental_parse_computes_exact_occupancy_cache_hit_and_thresholds(self) -> None:
        self.assertEqual(
            CONTEXT_PRESETS,
            {
                "50/70/85": (50, 70, 85),
                "60/80/90": (60, 80, 90),
                "70/85/95": (70, 85, 95),
                "off": (),
            },
        )

        jsonl_path = self.tmp / "transcript.jsonl"
        records = [
            {"type": "USER_INPUT", "text": "Analise o repositorio"},
            {
                "type": "PLANNER_RESPONSE",
                "model": "gemini-4-neon-high",
                "input_tokens": 20_000,
                "cache_read_tokens": 0,
                "output_tokens": 2_000,
            },
            {"type": "GENERIC", "tool": "read_file", "output": "ok"},
            {
                "type": "PLANNER_RESPONSE",
                "model": "gemini-4-neon-high",
                "input_tokens": 50_000,
                "cache_read_tokens": 500_000,
                "output_tokens": 10_000,
            },
        ]
        jsonl_path.write_text(
            "\n".join(json.dumps(r) for r in records) + "\n",
            encoding="utf-8",
        )

        session_data = _fresh_session()
        res = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")

        self.assertEqual(res["model_name"], "gemini-4-neon-high")
        self.assertEqual(res["context_tokens"], 560_000)
        self.assertEqual(res["context_limit"], 1_000_000)
        self.assertAlmostEqual(res["context_pct"], 56.0, places=1)
        self.assertAlmostEqual(res["cache_hit_pct"], 90.91, places=1)
        self.assertEqual(
            res["session_totals"],
            {"input": 70_000, "cache_read": 500_000, "output": 12_000},
        )
        self.assertEqual(res["crossed_threshold"], 50)
        self.assertEqual(res["warned_level"], 50)
        self.assertEqual(res["transcript_offset"], jsonl_path.stat().st_size)

        # Re-reading without growth does not re-fire threshold 50
        res_same = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertIsNone(res_same["crossed_threshold"])
        self.assertEqual(res_same["warned_level"], 50)

        # Partial/incomplete trailing line without newline must not advance offset or fail
        partial = '{"type": "PLANNER_RESPONSE", "model": "gemini-4-neon-high", "input_tokens": 8'
        with open(jsonl_path, "ab") as fh:
            fh.write(partial.encode("utf-8"))
        offset_before_partial = res_same["transcript_offset"]
        res_partial = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertEqual(res_partial["transcript_offset"], offset_before_partial)
        self.assertEqual(res_partial["context_tokens"], 560_000)

        # Completing that line jumps straight across 70 and 85 -> returns highest crossed (85)
        rest = '0000, "cache_read_tokens": 780000, "output_tokens": 20000}\n'
        with open(jsonl_path, "ab") as fh:
            fh.write(rest.encode("utf-8"))
        res_jump = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertEqual(res_jump["context_tokens"], 880_000)
        self.assertAlmostEqual(res_jump["context_pct"], 88.0, places=1)
        self.assertEqual(res_jump["crossed_threshold"], 85)
        self.assertEqual(res_jump["warned_level"], 85)
        self.assertEqual(
            res_jump["session_totals"],
            {"input": 150_000, "cache_read": 1_280_000, "output": 32_000},
        )

        # "off" preset never fires thresholds
        off_session = _fresh_session()
        res_off = update_context_from_transcript(jsonl_path, off_session, preset="off")
        self.assertIsNone(res_off["crossed_threshold"])

    def test_threshold_rearms_when_context_drops_after_compaction_or_truncation(self) -> None:
        jsonl_path = self.tmp / "transcript.jsonl"
        first_turn = {
            "type": "PLANNER_RESPONSE",
            "model": "gemini-2.5-pro",
            "input_tokens": 100_000,
            "cache_read_tokens": 600_000,
            "output_tokens": 20_000,
        }
        jsonl_path.write_text(json.dumps(first_turn) + "\n", encoding="utf-8")

        session_data = _fresh_session()
        res1 = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertEqual(res1["crossed_threshold"], 70)
        self.assertEqual(res1["warned_level"], 70)

        # Context compaction drops occupancy below minimum threshold (50%)
        compacted_turn = {
            "type": "PLANNER_RESPONSE",
            "model": "gemini-2.5-pro",
            "input_tokens": 50_000,
            "cache_read_tokens": 200_000,
            "output_tokens": 10_000,
        }
        with open(jsonl_path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(compacted_turn) + "\n")

        res2 = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertAlmostEqual(res2["context_pct"], 26.0, places=1)
        self.assertEqual(res2["warned_level"], 0)
        self.assertIsNone(res2["crossed_threshold"])

        # Crossing 50% again triggers threshold 50 after re-arm
        regrown_turn = {
            "type": "PLANNER_RESPONSE",
            "model": "gemini-2.5-pro",
            "input_tokens": 60_000,
            "cache_read_tokens": 450_000,
            "output_tokens": 15_000,
        }
        with open(jsonl_path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(regrown_turn) + "\n")

        res3 = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertAlmostEqual(res3["context_pct"], 52.5, places=1)
        self.assertEqual(res3["crossed_threshold"], 50)
        self.assertEqual(res3["warned_level"], 50)

        # Truncation / reset: shorter file resets offset, session_totals, and warned_level
        reset_turn = {
            "type": "PLANNER_RESPONSE",
            "model": "gemini-2.5-pro",
            "input_tokens": 10_000,
            "cache_read_tokens": 0,
            "output_tokens": 1_000,
        }
        jsonl_path.write_text(json.dumps(reset_turn) + "\n", encoding="utf-8")
        res4 = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
        self.assertEqual(res4["context_tokens"], 11_000)
        self.assertEqual(res4["warned_level"], 0)
        self.assertEqual(
            res4["session_totals"],
            {"input": 10_000, "cache_read": 0, "output": 1_000},
        )
        self.assertEqual(res4["transcript_offset"], jsonl_path.stat().st_size)
        self.assertEqual(res4["cache_hit_pct"], 0.0)

    def test_model_limit_lookup_and_overrides(self) -> None:
        self.assertEqual(resolve_model_limit("claude-sonnet-4-5"), 200_000)
        self.assertEqual(resolve_model_limit("Claude-Opus-4-1M"), 1_000_000)
        self.assertEqual(resolve_model_limit("gemini-2.5-pro"), 1_000_000)
        self.assertEqual(resolve_model_limit("unknown-model"), 1_000_000)
        self.assertEqual(resolve_model_limit(""), 1_000_000)

        overrides = {
            "claude-sonnet": 300_000,
            "claude-sonnet-4-5": 250_000,
            "neon": 1_500_000,
        }
        # Exact match wins over prefix
        self.assertEqual(resolve_model_limit("Claude-Sonnet-4-5", overrides), 250_000)
        # Prefix match
        self.assertEqual(resolve_model_limit("claude-sonnet-3-7", overrides), 300_000)
        # Substring match
        self.assertEqual(resolve_model_limit("gemini-4-neon-high", overrides), 1_500_000)

    def test_breakdown_reports_categories_and_top_consumers(self) -> None:
        short_path = self.tmp / "transcript.jsonl"
        full_path = self.tmp / "transcript_full.jsonl"

        # Sibling transcript.jsonl has stale data; transcript_full.jsonl must be preferred
        short_path.write_text(
            json.dumps(
                {
                    "type": "PLANNER_RESPONSE",
                    "model": "gemini-2.5-flash",
                    "input_tokens": 1000,
                    "cache_read_tokens": 0,
                    "output_tokens": 100,
                }
            )
            + "\n",
            encoding="utf-8",
        )

        initial_user_text = "x" * 400  # ~100 tokens
        full_records = [
            {"type": "USER_INPUT", "step_index": 0, "text": initial_user_text},
            {
                "type": "PLANNER_RESPONSE",
                "step_index": 1,
                "model": "claude-sonnet-4-5",
                "input_tokens": 10_100,
                "cache_read_tokens": 0,
                "output_tokens": 2_000,
                "thinking": "T" * 1200,
                "text": "R" * 800,
            },
            {
                "type": "GENERIC",
                "step_index": 2,
                "tool": "read_file",
                "target": "core/state.py",
                "output": "O" * 8000,
            },
            {
                "type": "GENERIC",
                "step_index": 3,
                "tool": "invoke_subagent",
                "label": "implementer: core/context_meter.py",
                "output": "S" * 4000,
            },
            {
                "type": "USER_INPUT",
                "step_index": 4,
                "text": "U" * 800,
            },
            {
                "type": "GENERIC",
                "step_index": 5,
                "tool": "run_command",
                "command": "python -m unittest",
                "output": "P" * 2400,
            },
            {
                "type": "PLANNER_RESPONSE",
                "step_index": 6,
                "model": "claude-sonnet-4-5",
                "input_tokens": 10_000,
                "cache_read_tokens": 40_000,
                "output_tokens": 5_000,
                "thinking": "K" * 1600,
                "text": "Final response " * 40,
            },
        ]
        full_path.write_text(
            "\n".join(json.dumps(r) for r in full_records) + "\n",
            encoding="utf-8",
        )

        bd = read_context_breakdown(short_path)
        self.assertEqual(bd["model_name"], "claude-sonnet-4-5")
        self.assertEqual(bd["context_tokens"], 55_000)
        self.assertEqual(bd["context_limit"], 200_000)
        self.assertAlmostEqual(bd["context_pct"], 27.5, places=1)
        self.assertAlmostEqual(bd["cache_hit_pct"], 80.0, places=1)
        self.assertEqual(bd["note"], "Cota global da conta (/usage) não é exposta localmente.")

        cats = bd["categories"]
        for expected_cat in (
            "baseline_system",
            "user_input",
            "planner_thinking",
            "tool_outputs",
            "subagents",
        ):
            self.assertIn(expected_cat, cats)

        self.assertEqual(cats["baseline_system"]["tokens"], 10_000)
        self.assertGreater(cats["tool_outputs"]["tokens"], cats["user_input"]["tokens"])
        self.assertGreater(cats["subagents"]["tokens"], 0)
        self.assertGreater(cats["planner_thinking"]["tokens"], 0)
        self.assertEqual(
            sum(c["tokens"] for c in cats.values()),
            55_000,
        )

        top = bd["top_consumers"]
        self.assertEqual(len(top), 5)
        self.assertEqual(top[0]["step_index"], 2)
        self.assertEqual(top[0]["category"], "tool_outputs")
        self.assertIn("read_file", top[0]["label"])
        self.assertGreater(top[0]["approx_tokens"], top[1]["approx_tokens"])
        for item in top:
            self.assertIn("step_index", item)
            self.assertIn("category", item)
            self.assertIn("label", item)
            self.assertIn("approx_tokens", item)

        # Missing transcript returns empty safe structure
        missing_bd = read_context_breakdown(self.tmp / "does-not-exist.jsonl")
        self.assertEqual(missing_bd["context_tokens"], 0)
        self.assertEqual(missing_bd["top_consumers"], [])
        self.assertEqual(missing_bd["note"], "Cota global da conta (/usage) não é exposta localmente.")

        # Fallback to transcript.jsonl when no sibling transcript_full.jsonl exists
        isolated_dir = self.tmp / "isolated"
        isolated_dir.mkdir()
        isolated_transcript = isolated_dir / "transcript.jsonl"
        isolated_transcript.write_text(
            "\n".join(
                [
                    json.dumps({"type": "USER_INPUT", "text": "Hello"}),
                    json.dumps(
                        {
                            "type": "PLANNER_RESPONSE",
                            "model": "gemini-2.5-pro",
                            "input_tokens": 2000,
                            "cache_read_tokens": 8000,
                            "output_tokens": 500,
                            "text": "World",
                        }
                    ),
                ]
            )
            + "\n",
            encoding="utf-8",
        )
        fallback_bd = read_context_breakdown(isolated_transcript)
        self.assertEqual(fallback_bd["model_name"], "gemini-2.5-pro")
        self.assertEqual(fallback_bd["context_tokens"], 10_500)
        self.assertEqual(sum(c["tokens"] for c in fallback_bd["categories"].values()), 10_500)


if __name__ == "__main__":
    unittest.main()
