"""TDD tests for Brainiact MCP App stdio server (Task 6 / M2)."""
from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from core.state import StateStore  # noqa: E402


class TestMCPServer(unittest.TestCase):
    def test_initialize_tools_list_and_resource_metadata(self) -> None:
        from server.mcp_server import build_tools_list, handle_jsonrpc_message

        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp) / "data"
            plugin_root = Path(tmp) / "plugin"
            data_dir.mkdir()
            plugin_root.mkdir()

            init_resp = handle_jsonrpc_message(
                {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "initialize",
                    "params": {"protocolVersion": "2025-03-26", "capabilities": {}},
                },
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            self.assertIsNotNone(init_resp)
            self.assertEqual(init_resp["id"], 1)
            result = init_resp["result"]
            self.assertEqual(result["protocolVersion"], "2025-03-26")
            self.assertEqual(result["capabilities"], {"tools": {}, "resources": {}})
            self.assertEqual(result["serverInfo"], {"name": "brainiact", "version": "1.0.0"})

            notif_resp = handle_jsonrpc_message(
                {"jsonrpc": "2.0", "method": "notifications/initialized"},
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            self.assertIsNone(notif_resp)

            ping_resp = handle_jsonrpc_message(
                {"jsonrpc": "2.0", "id": 2, "method": "ping"},
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            self.assertEqual(ping_resp, {"jsonrpc": "2.0", "id": 2, "result": {}})

            res_list = handle_jsonrpc_message(
                {"jsonrpc": "2.0", "id": 3, "method": "resources/list"},
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            resources = res_list["result"]["resources"]
            self.assertEqual(len(resources), 1)
            ui_res = resources[0]
            self.assertEqual(ui_res["uri"], "ui://brainiact/app.html")
            self.assertEqual(ui_res["mimeType"], "text/html;profile=mcp-app")
            self.assertEqual(ui_res["_meta"], {"ui": {"prefersBorder": False}})

            # Fallback HTML when ui/dist/index.html is not yet built
            res_read = handle_jsonrpc_message(
                {
                    "jsonrpc": "2.0",
                    "id": 4,
                    "method": "resources/read",
                    "params": {"uri": "ui://brainiact/app.html"},
                },
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            contents = res_read["result"]["contents"]
            self.assertEqual(len(contents), 1)
            self.assertEqual(contents[0]["uri"], "ui://brainiact/app.html")
            self.assertEqual(contents[0]["mimeType"], "text/html;profile=mcp-app")
            self.assertEqual(contents[0]["_meta"], {"ui": {"prefersBorder": False}})
            html = contents[0]["text"]
            self.assertIn("<html", html.lower())
            self.assertIn("ui/dist/index.html", html)
            self.assertLess(len(html.encode("utf-8")), 10 * 1024 * 1024)

            # Reads <plugin_root>/ui/dist/index.html when present
            dist_html = plugin_root / "ui" / "dist" / "index.html"
            dist_html.parent.mkdir(parents=True)
            dist_html.write_text("<!doctype html><html><body>Built UI</body></html>", encoding="utf-8")
            res_dist = handle_jsonrpc_message(
                {
                    "jsonrpc": "2.0",
                    "id": 5,
                    "method": "resources/read",
                    "params": {"uri": "ui://brainiact/app.html"},
                },
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            self.assertIn("Built UI", res_dist["result"]["contents"][0]["text"])

            # BRAINIACT_APP_HTML overrides plugin_root dist
            override_html = Path(tmp) / "override.html"
            override_html.write_text("<!doctype html><html><body>Env Override</body></html>", encoding="utf-8")
            with mock.patch.dict(os.environ, {"BRAINIACT_APP_HTML": str(override_html)}):
                res_env = handle_jsonrpc_message(
                    {
                        "jsonrpc": "2.0",
                        "id": 6,
                        "method": "resources/read",
                        "params": {"uri": "ui://brainiact/app.html"},
                    },
                    data_dir=data_dir,
                    plugin_root=plugin_root,
                )
            self.assertIn("Env Override", res_env["result"]["contents"][0]["text"])

            # Tools list verification
            tools = build_tools_list()
            tools_resp = handle_jsonrpc_message(
                {"jsonrpc": "2.0", "id": 7, "method": "tools/list"},
                data_dir=data_dir,
                plugin_root=plugin_root,
            )
            self.assertEqual(tools_resp["result"]["tools"], tools)

            by_name = {t["name"]: t for t in tools}
            self.assertIn("open_brainiact", by_name)
            open_tool = by_name["open_brainiact"]
            self.assertEqual(
                open_tool["_meta"],
                {
                    "ui": {"resourceUri": "ui://brainiact/app.html"},
                    "com.google.antigravity/ui": {
                        "entrypoints": [
                            {"type": "aux_pane", "title": "Brainiact"},
                            {"type": "global", "title": "Brainiact"},
                        ]
                    },
                },
            )
            self.assertEqual(open_tool["inputSchema"].get("required", []), [])

            expected_app_tools = {
                "app_poll_state",
                "app_read_context_breakdown",
                "app_set_prefs",
                "app_clear_bug_lock",
                "app_manage_timers",
                "app_manage_agenda",
                "app_read_memory",
                "app_capture_note",
                "app_read_cola",
                "app_open_folder",
                "app_get_mascot_atlas",
            }
            app_tools = [t for t in tools if t["name"] != "open_brainiact"]
            self.assertEqual(len(app_tools), 11)
            self.assertEqual({t["name"] for t in app_tools}, expected_app_tools)
            for t in app_tools:
                self.assertEqual(t["_meta"], {"ui": {"visibility": ["app"]}})

            # Validate mcp_config.json at plugin root
            cfg_path = PLUGIN_ROOT / "mcp_config.json"
            self.assertTrue(cfg_path.is_file(), "mcp_config.json must exist")
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            self.assertEqual(
                cfg,
                {
                    "mcpServers": {
                        "brainiact": {
                            "command": "python",
                            "args": ["${PLUGIN_ROOT}/server/mcp_server.py", "--data-dir", "${PLUGIN_DATA}"],
                            "env": {
                                "PYTHONUNBUFFERED": "1",
                                "PYTHONIOENCODING": "utf-8",
                            },
                        }
                    }
                },
            )

    def test_app_tools_end_to_end_roundtrip_and_zero_args_open(self) -> None:
        from server.mcp_server import handle_jsonrpc_message

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "data"
            data_dir.mkdir()

            def call_tool(name: str, arguments: dict | None = None) -> dict:
                resp = handle_jsonrpc_message(
                    {
                        "jsonrpc": "2.0",
                        "id": 100,
                        "method": "tools/call",
                        "params": {"name": name, "arguments": arguments if arguments is not None else {}},
                    },
                    data_dir=data_dir,
                    plugin_root=PLUGIN_ROOT,
                )
                self.assertIsNotNone(resp)
                self.assertNotIn("error", resp, f"Unexpected JSON-RPC error for {name}: {resp}")
                return resp["result"]

            # 1. Cold boot without active_session.json
            boot_open = call_tool("open_brainiact", {})
            self.assertFalse(boot_open.get("isError", False))
            self.assertTrue(boot_open["content"][0]["text"])
            self.assertIn("synaptic", boot_open["structuredContent"])
            self.assertLess(len(json.dumps(boot_open["structuredContent"]).encode("utf-8")), 1024 * 1024)

            boot_poll = call_tool("app_poll_state", {})
            self.assertTrue(boot_poll["structuredContent"]["changed"])
            self.assertIsNone(boot_poll["structuredContent"]["session_id"])

            # app_capture_note without Cofre configured returns isError=True
            with mock.patch("core.memory.Path.home", return_value=root / "empty_home"):
                no_cofre_note = call_tool("app_capture_note", {"title": "Teste", "body": "Sem cofre"})
                self.assertTrue(no_cofre_note.get("isError"))

            # 2. Configure fake Cofre, Catalogo, Workspace, Transcript and Active Session
            cofre_dir = root / "cofre"
            (cofre_dir / "Wiki").mkdir(parents=True)
            (cofre_dir / "Raw").mkdir(parents=True)
            today_str = dt.date.today().isoformat()
            (cofre_dir / "Wiki" / "_hot.md").write_text(
                f"# Hoje — {today_str}\n\n"
                "**Próximo passo:** Concluir Milestone M2.\n\n"
                "## Prazos\n"
                "- 2026-12-01 · Entrega v1.0\n\n"
                "## Urgente\n"
                "- Validar MCP stdio\n",
                encoding="utf-8",
            )
            (cofre_dir / "Raw" / "_pending.md").write_text("- [ ] Revisar PR\n", encoding="utf-8")
            (data_dir / "cofre.json").write_text(json.dumps({"path": str(cofre_dir)}), encoding="utf-8")

            catalogo_path = root / "catalogo.json"
            catalogo_path.write_text(
                json.dumps(
                    {
                        "plugins": {"super": {"titulo": "Super", "versao": "1.0", "lead": "Lead"}},
                        "skills": {
                            "alpha": {
                                "plugin": "super",
                                "plataformas": ["antigravity"],
                                "status": "estavel",
                                "descricao": "Skill alfa antigravity",
                                "exemplo": "/alpha",
                            },
                            "claude-only": {
                                "plugin": "super",
                                "plataformas": ["claude-code"],
                                "status": "estavel",
                                "descricao": "Apenas claude",
                                "exemplo": "/claude",
                            },
                        },
                        "scripts": [{"nome": "sync", "descricao": "Sincroniza", "exemplo": "sync.py"}],
                    }
                ),
                encoding="utf-8",
            )
            (data_dir / "cola.json").write_text(json.dumps({"path": str(catalogo_path)}), encoding="utf-8")

            ws_dir = root / "workspace_proj"
            ws_dir.mkdir()
            transcript_path = root / "transcript.jsonl"
            transcript_path.write_text(
                "\n".join(
                    [
                        json.dumps({"type": "USER_INPUT", "step_index": 1, "text": "Implementar MCP"}),
                        json.dumps(
                            {
                                "type": "PLANNER_RESPONSE",
                                "step_index": 2,
                                "model": "gemini-3-pro",
                                "input_tokens": 1200,
                                "cache_read_tokens": 800,
                                "output_tokens": 300,
                                "thinking": "Planejando servidor stdio.",
                            }
                        ),
                        json.dumps({"type": "TOOL_OUTPUT", "step_index": 3, "tool": "read_file", "output": "ok"}),
                    ]
                )
                + "\n",
                encoding="utf-8",
            )

            store = StateStore(data_dir)
            sess = store.load_session("sess-1")
            sess["workspace_paths"] = [str(ws_dir).replace("\\", "/")]
            sess["transcript_path"] = str(transcript_path).replace("\\", "/")
            sess["model_name"] = "gemini-3-pro"
            sess["context_pct"] = 42.5
            sess["turn_errors"] = 2
            sess["last_error"] = "Command exited with code 1"
            store.save_session("sess-1", sess)
            store.set_active_session("sess-1", sess["workspace_paths"])
            store.set_synaptic_state("sess-1", "bug_lock", detail="Falha teste")

            # open_brainiact with session + view
            opened = call_tool("open_brainiact", {"view": "context"})
            self.assertIn("bug_lock", opened["content"][0]["text"])
            self.assertEqual(opened["structuredContent"]["session_id"], "sess-1")
            self.assertEqual(opened["structuredContent"].get("view"), "context")

            # app_set_prefs with session_id + skin updates ONLY session["skin"], leaving global prefs["skin"] unchanged
            prefs_res = call_tool(
                "app_set_prefs",
                {
                    "patch": {
                        "cognitive_profile": "adhd",
                        "model_limits": {"gemini-3-pro": 500_000},
                        "skin": "brainiact-milspec",
                        "session_id": "sess-1",
                    }
                },
            )
            self.assertFalse(prefs_res.get("isError", False))
            self.assertEqual(store.load_prefs()["cognitive_profile"], "adhd")
            self.assertEqual(store.load_prefs()["skin"], "brainiact-neon")
            self.assertEqual(store.load_session("sess-1")["skin"], "brainiact-milspec")

            # Passing skin: None with session_id clears session override back to inheriting global
            clear_skin_res = call_tool(
                "app_set_prefs",
                {"patch": {"session_id": "sess-1", "skin": None}},
            )
            self.assertFalse(clear_skin_res.get("isError", False))
            self.assertIsNone(store.load_session("sess-1")["skin"])
            self.assertEqual(store.load_prefs()["skin"], "brainiact-neon")

            # Re-apply session override for subsequent assertions
            call_tool("app_set_prefs", {"patch": {"session_id": "sess-1", "skin": "brainiact-milspec"}})

            # app_poll_state full + mtime short-circuit
            poll_full = call_tool("app_poll_state", {})
            mtime = poll_full["structuredContent"]["mtime"]
            self.assertTrue(poll_full["structuredContent"]["changed"])
            self.assertEqual(poll_full["structuredContent"]["skin"], "brainiact-milspec")
            poll_unchanged = call_tool("app_poll_state", {"since_mtime": mtime})
            self.assertFalse(poll_unchanged["structuredContent"]["changed"])

            # app_clear_bug_lock (resolves active session)
            cleared = call_tool("app_clear_bug_lock", {})
            self.assertFalse(cleared.get("isError", False))
            self.assertEqual(store.load_session("sess-1")["synaptic"]["state"], "idle")
            self.assertFalse(store.load_session("sess-1")["synaptic"]["error_lock"])
            self.assertEqual(store.load_session("sess-1")["turn_errors"], 0)

            # app_read_context_breakdown honors prefs.model_limits override (500_000)
            ctx_res = call_tool("app_read_context_breakdown", {})
            ctx_data = ctx_res["structuredContent"]
            self.assertEqual(ctx_data["context_limit"], 500_000)
            self.assertEqual(ctx_data["context_tokens"], 2300)
            self.assertIn("baseline_system", ctx_data["categories"])

            # app_read_memory resolves active session workspace_paths[0]
            mem_res = call_tool("app_read_memory", {})
            mem_data = mem_res["structuredContent"]
            self.assertTrue(mem_data["cofre"]["available"])
            self.assertEqual(mem_data["cofre"]["next_step"], "Concluir Milestone M2")

            # app_capture_note writes inside Raw/Notas/
            note_res = call_tool("app_capture_note", {"title": "Ideia MCP", "body": "Testar fluxo completo."})
            self.assertFalse(note_res.get("isError", False))
            note_path = Path(note_res["structuredContent"]["path"])
            self.assertTrue(note_path.is_file())
            self.assertIn("Ideia MCP", note_path.read_text(encoding="utf-8"))

            # app_read_cola filters platform="antigravity" (1A) and includes brainiact group
            cola_all = call_tool("app_read_cola", {})
            cola_data = cola_all["structuredContent"]
            self.assertTrue(cola_data["available"])
            self.assertEqual(cola_data["platform"], "antigravity")
            skill_names = {s["name"] for g in cola_data["groups"] for s in g["skills"]}
            self.assertIn("alpha", skill_names)
            self.assertIn("triz", skill_names)
            self.assertNotIn("claude-only", skill_names)

            cola_query = call_tool("app_read_cola", {"query": "alpha"})
            self.assertEqual(cola_query["structuredContent"]["total_skills"], 1)

            # app_manage_timers
            tmr_start = call_tool("app_manage_timers", {"action": "start", "payload": {"minutes": 25, "label": "Foco"}})
            self.assertTrue(tmr_start["structuredContent"]["ok"])
            tmr_id = tmr_start["structuredContent"]["timer"]["id"]
            tmr_pause = call_tool("app_manage_timers", {"action": "pause", "payload": {"id": tmr_id}})
            self.assertEqual(tmr_pause["structuredContent"]["timer"]["status"], "paused")

            # app_manage_agenda merges Cofre deadlines with local deadlines
            ag_add = call_tool(
                "app_manage_agenda",
                {"action": "add_deadline", "payload": {"date": "2026-12-15", "title": "Revisao"}},
            )
            self.assertTrue(ag_add["structuredContent"]["ok"])
            titles = {d["title"] for d in ag_add["structuredContent"]["deadlines"]}
            self.assertIn("Entrega v1.0", titles)
            self.assertIn("Revisao", titles)

            # app_open_folder (dry_run, mocked startfile, and error on missing path)
            open_ok = call_tool("app_open_folder", {"path": str(ws_dir), "dry_run": True})
            self.assertFalse(open_ok.get("isError", False))
            self.assertTrue(open_ok["structuredContent"]["ok"])

            if hasattr(os, "startfile"):
                with mock.patch("os.startfile") as mock_startfile:
                    open_live = call_tool("app_open_folder", {"path": str(ws_dir)})
                    self.assertFalse(open_live.get("isError", False))
                    mock_startfile.assert_called_once()

            open_missing = call_tool("app_open_folder", {"path": str(root / "does_not_exist")})
            self.assertTrue(open_missing.get("isError"))

            # app_open_folder rejects a regular file path
            open_file = call_tool("app_open_folder", {"path": str(transcript_path), "dry_run": True})
            self.assertTrue(open_file.get("isError"))

            # open_brainiact trims huge last_error / last_cmd / fleet errors to stay strictly < 1 MiB
            huge_sess = store.load_session("sess-huge")
            huge_sess["last_error"] = "E" * 1_200_000
            huge_sess["last_cmd"] = "C" * 50_000
            huge_sess["fleet"] = [
                {"agent_id": f"a-{i}", "status": "failed", "error": "F" * 10_000}
                for i in range(15)
            ]
            store.save_session("sess-huge", huge_sess)
            huge_open = call_tool("open_brainiact", {"session_id": "sess-huge"})
            self.assertFalse(huge_open.get("isError", False))
            encoded_len = len(json.dumps(huge_open["structuredContent"], ensure_ascii=False).encode("utf-8"))
            self.assertLess(encoded_len, 1024 * 1024)
            self.assertLessEqual(len(huge_open["structuredContent"]["last_error"]), 8192)
            self.assertLessEqual(len(huge_open["structuredContent"]["last_cmd"]), 2048)

            # app_get_mascot_atlas loads on-demand animated strips for a skin
            atlas_res = call_tool("app_get_mascot_atlas", {"skin": "brainiact-neon"})
            self.assertFalse(atlas_res.get("isError", False))
            atlas_sc = atlas_res["structuredContent"]
            self.assertEqual(atlas_sc["skin"], "brainiact-neon")
            self.assertIn("clips", atlas_sc)
            if atlas_sc["ok"]:
                self.assertIn("idle", atlas_sc["clips"])
                self.assertTrue(atlas_sc["clips"]["idle"]["atlas_uri"].startswith("data:image/webp;base64,"))

            # Unknown method / unknown tool return JSON-RPC errors
            unknown_method = handle_jsonrpc_message(
                {"jsonrpc": "2.0", "id": 999, "method": "does/not/exist"},
                data_dir=data_dir,
                plugin_root=PLUGIN_ROOT,
            )
            self.assertEqual(unknown_method["error"]["code"], -32601)

            unknown_tool = handle_jsonrpc_message(
                {
                    "jsonrpc": "2.0",
                    "id": 998,
                    "method": "tools/call",
                    "params": {"name": "no_such_tool", "arguments": {}},
                },
                data_dir=data_dir,
                plugin_root=PLUGIN_ROOT,
            )
            self.assertEqual(unknown_tool["error"]["code"], -32602)

    def test_stdio_subprocess_roundtrip(self) -> None:
        server_script = PLUGIN_ROOT / "server" / "mcp_server.py"
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp) / "data"
            data_dir.mkdir()

            requests = [
                json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}),
                json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
                "",
                json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": 3,
                        "method": "tools/call",
                        "params": {"name": "open_brainiact", "arguments": {}},
                    }
                ),
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": 4,
                        "method": "tools/call",
                        "params": {"name": "app_poll_state", "arguments": {}},
                    }
                ),
            ]
            stdin_payload = "\n".join(requests) + "\n"

            env = {
                **os.environ,
                "PYTHONUNBUFFERED": "1",
                "PYTHONIOENCODING": "utf-8",
            }
            proc = subprocess.run(
                [sys.executable, str(server_script), "--data-dir", str(data_dir)],
                input=stdin_payload,
                text=True,
                encoding="utf-8",
                capture_output=True,
                env=env,
                timeout=15,
            )
            self.assertEqual(proc.returncode, 0, f"stderr={proc.stderr}")
            lines = [line for line in proc.stdout.splitlines() if line.strip()]
            self.assertEqual(len(lines), 4, f"Expected 4 NDJSON responses, got: {lines}")

            parsed = [json.loads(line) for line in lines]
            self.assertEqual([item["id"] for item in parsed], [1, 2, 3, 4])
            self.assertEqual(parsed[0]["result"]["serverInfo"]["name"], "brainiact")
            self.assertEqual(len(parsed[1]["result"]["tools"]), 12)
            self.assertIn("synaptic", parsed[2]["result"]["structuredContent"])
            self.assertTrue(parsed[3]["result"]["structuredContent"]["changed"])


if __name__ == "__main__":
    unittest.main()
