# Brainiact V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir o plugin nativo **`brainiact`** V1 para o Antigravity, unindo telemetria Python fail-open, painel embarcado via MCP App (`aux_pane` e `global`), mascote caranguejo-cérebro curado no AR Board, 8 abas táticas (Cofre + Dream, Cola da Oficina `1A`, contexto real do `transcript.jsonl`, Pomodoro/Agenda, Skins, Frota automática) e suíte cognitiva sob demanda (perfis `Padrão`/`ADHD`/`PTS-STE` e skill `triz`).

**Architecture:** Um núcleo Python zero-dep (`core/`) compartilhado entre os lifecycle hooks (`hooks/dispatch.py`) e um servidor MCP stdio em Python stdlib (`server/mcp_server.py`) lê/grava estado por sessão em `${PLUGIN_DATA}`. A interface (`ui/`) é empacotada via Vite + `vite-plugin-singlefile` usando `@modelcontextprotocol/ext-apps` como recurso `ui://brainiact/app.html` com ferramentas `visibility: ["app"]` (zero tokens autônomos).

**Tech Stack:** Python 3.14 (stdlib + `unittest`), Node.js 24 + TypeScript + Vite + `vite-plugin-singlefile` + `@modelcontextprotocol/ext-apps`, HTML/CSS/SVG (`@container`, Web Audio API), `ar-board/scripts/montar_painel.py`.

**Spec:** [2026-11-22-brainiact-design.md](file:///c:/Users/Thomáz/Projetos/01_dev-systems/01_skills-dev/brainiact/docs/superpowers/specs/2026-11-22-brainiact-design.md)

---

## Global Constraints

- Identidade e paths: plugin `brainiact` (`displayName`: `Brainiact`), fonte em `c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact`, instalado em `~/.gemini/config/plugins/brainiact/`, dados persistentes exclusivamente em `${PLUGIN_DATA}`.
- Zero `rules/AGENTS.md` always-on no plugin; `plugin.json` apenas com campos suportados (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts`).
- Hooks Python (`hooks.json` na raiz do plugin): stdlib pura, latência `< 50 ms`, fail-open estrito (exceções devolvem `{}` e exit code `0`).
- `PreInvocation`: zero injeção (`{}`) em `padrao`; injeta `systemMessage` curto (`<= 80` tokens) **uma única vez** na transição para `adhd`/`pts`; emite **um único** reset ao retornar para `padrao` no meio da conversa.
- `PreToolUse`: nunca emitir `"decision": "allow"` em comandos normais (devolver `{}`); emitir `"decision": "force_ask"` somente em `run_command` quando casar padrão destrutivo (`rm -rf`, `git push --force`, `git reset --hard`, `drop table`, `format`).
- `Stop`: nunca emitir `"decision": "continue"` na V1 (zero conflito com `/goal`).
- MCP App: recurso `ui://brainiact/app.html` (`text/html;profile=mcp-app`, `prefersBorder: false`), bundle single-file `< 1 MiB` (limite host `10 MiB`), CSP `default-src 'none'`, teto de `4` chamadas `app.callServerTool()` em voo, sem `localStorage`/`IndexedDB`/cookies persistentes e sem depender de `ui/resource-teardown`.
- Interações `1A` e `2A`: checar `app.getHostCapabilities()` antes de enviar pílulas via `app.updateModelContext()`; `⌘ Cola` filtra `"antigravity"` em `plataformas` (`1A`); botão **Compactar** copia `/compact` e botão **Handoff** anexa pílula de resumo (`2A`); na view `global` (sem `updateModelContext`), tudo degrada para cópia em clipboard com fallback `<textarea>`.
- Cofre e Dream: `Wiki/`, `Raw/_pending.md` e `MEMORY.md` são estritamente somente leitura; a única escrita permitida é criar arquivo novo em `<cofre>/Raw/Notas/AAAA-MM-DD - <slug> (brainiact).md`.
- Git: repositório Git próprio e isolado dentro de `brainiact/` (`00_geral/` e `.superpowers/` no `.gitignore` local), desenvolvimento na branch `feat/v1` sem tocar em nenhum diretório externo.

---

## Review Focus

1. **Concorrência Windows (`WinError 32`) e JSON corrompido entre hooks e `app_poll_state`:** escrita atômica com temp file no mesmo diretório + backoff curto e fallback seguro em leitura parcial (testado na **Task 2** e **Task 5**).
2. **Configs com UTF-8 BOM (`\uFEFF`), barras `\` não escapadas no Windows (`C:\Users\...`) e tolerância de fim de semana em `Wiki/_hot.md`:** não desligar Cofre/Cola nem acusar falso atraso sábado/domingo/segunda-manhã (testado na **Task 3**).
3. **Empilhamento de `systemMessage` em turnos multi-tool e retorno mid-chat para `Padrão`:** `PreInvocation` não pode repetir diretriz nem deixar perfil fantasma ativo após toggle para `padrao` (testado na **Task 5**).
4. **Permissões no `PreToolUse` e ciclo de `bug_lock`:** jamais emitir `"allow"` em chamadas comuns; manter `bug_lock` no turno com erro e destravar apenas em turno limpo ou `clear_bug_lock` (testado na **Task 5**).
5. **View `global` sem `updateModelContext`, boot sem `active_session.json` e fila `<= 4` chamadas no cliente MCP App:** sem crashes, degradação automática para clipboard e teto de concorrência respeitado (testado nas **Tasks 6, 7 e 8**).

---

## File Structure

| Arquivo | Responsabilidade |
| :--- | :--- |
| `ar-board/itens.json`, `ar-board/previews/*`, `ar-board/ar-board-visual-v1.html` | Lote AR Board dos Estilos 1, 2 e 3 + prévias das 5 skins para aprovação humana (M0). |
| `core/__init__.py` | Namespace do pacote Python interno. |
| `core/platform_compat.py` | Leitura UTF-8 de `stdin`, parse tolerante a BOM/barras Windows, `atomic_json_save` com retry `WinError 32`/`WinError 5`, resolução de `PLUGIN_DATA`. |
| `core/state.py` | `StateStore`: sessões (`sessions/<id>.json`), `active_session.json`, `prefs.json`, 8 estados sinápticos, `fleet[]`, `turn_errors`, `bug_lock` e `clear_bug_lock()`. |
| `core/memory.py` | Cofre só-leitura (`_hot.md`, `_pending.md`, tolerância de fim de semana), `capture_cofre_note()` append-only em `Raw/Notas/`, leitura de Dream `MEMORY.md` por `<slug>` + fallback. |
| `core/cola.py` | Leitor de `catalogo.json` com filtro `"antigravity"` (`1A`), cache por `mtime`, busca e grupo `brainiact`. |
| `core/agenda.py` | Timers, Pomodoro (timestamp `endsAt`), prazos deduplicados (`(data, titulo)`) e lembretes recorrentes. |
| `core/context_meter.py` | Leitor incremental por byte offset de `PLANNER_RESPONSE` (`transcript.jsonl`), tabela de janelas por modelo, alertas `50/70/85%` rearmáveis e `read_context_breakdown()` (`transcript_full.jsonl`). |
| `hooks/dispatch.py` & `hooks.json` | Despachante fail-open dos 5 hooks (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `Stop`) + registro raiz. |
| `server/mcp_server.py` & `mcp_config.json` | Servidor MCP JSON-RPC 2.0 stdio em Python stdlib: `open_brainiact`, recurso `ui://brainiact/app.html` e 10 tools `visibility: ["app"]`. |
| `ui/package.json`, `ui/vite.config.ts`, `ui/index.html`, `ui/src/*` | App Vite + TS single-file com `@modelcontextprotocol/ext-apps`: mascote aprovado, 5 skins, 4 mostradores `@container`, auto-frota, fila `<= 4` e 8 abas. |
| `skills/triz/SKILL.md` | Skill on-demand do framework TRIZ / IFR. |
| `plugin.json`, `assets/logo.svg`, `scripts/sync_plugin.py` | Manifesto oficial, logo SVG e build + sincronização para `~/.gemini/config/plugins/brainiact/`. |
| `tests/test_*.py` | Suíte completa Python (portando cobertura do `synapp-acif` + novos módulos + MCP server). |

---

### Task 1 (M0): AR Board Visual — Estilos 1, 2 e 3 do Caranguejo-Cérebro + 5 Skins

**Files:**
- Create: `ar-board/previews/estilo-1-cel-neon.svg`
- Create: `ar-board/previews/estilo-1-cel-aero.svg`
- Create: `ar-board/previews/estilo-2-bp-milspec.svg`
- Create: `ar-board/previews/estilo-2-bp-obsidian.svg`
- Create: `ar-board/previews/estilo-3-toy-neon.png` (via subagente `image-generator` usando `assets/ref-01.jpg` e `synapp-acif/assets/Synapp.jpg` como âncora)
- Create: `ar-board/previews/estilo-3-toy-industrial.png` (via subagente `image-generator`)
- Create: `ar-board/itens.json`
- Create: `ar-board/ar-board-visual-v1.html`

**Interfaces:**
- Consumes: `assets/ref-01.jpg`, `assets/ref-01b.jpg`, `assets/ref-02.jpg`, `synapp-acif/assets/Synapp.jpg`, `C:\Users\Thomáz\.gemini\config\skills\ar-board\scripts\montar_painel.py`.
- Produces: veredito humano (`ar-board.verdict.v1`) definindo o estilo vencedor (1, 2 ou 3) e ajustes das 5 skins que serão consolidados na **Task 7**. *(Tasks 2 a 6 de backend não dependem desta escolha e podem avançar enquanto o usuário avalia o painel.)*

- [ ] **Step 1: Gerar os protótipos visuais dos 3 estilos não-pixel e variações de skin**

Criar:
- `ar-board/previews/estilo-1-cel-neon.svg` e `ar-board/previews/estilo-1-cel-aero.svg`: rig SVG em camadas (`carapace`, `brain-lobes`, `visor`, `claws`, `orbit-arcs`) em estilo Vetor Cel-Shaded / Contorno Limpo nas paletas *Brainiact Neon* e *Aero Glass*.
- `ar-board/previews/estilo-2-bp-milspec.svg` e `ar-board/previews/estilo-2-bp-obsidian.svg`: rig SVG em estilo Line-Art Técnico / Bio-Blueprint nas paletas *Mil-Spec Radar* e *Obsidian Gold*.
- `ar-board/previews/estilo-3-toy-neon.png` e `ar-board/previews/estilo-3-toy-industrial.png`: invocar subagente `image-generator` (especificando o modelo barato conforme regra global) com briefing de Toy-Art / Sticker 2.5D Translúcido ancorado nas referências `assets/ref-01.jpg` e `synapp-acif/assets/Synapp.jpg`, fundo limpo neutro e cúpula vítrea.

- [ ] **Step 2: Montar `ar-board/itens.json` com referências + 6 variações comparáveis**

Incluir os cards de referência (`ref-01`, `ref-02`) como âncora e os 6 cards de avaliação (`1A Cel-Shaded Neon`, `1B Cel-Shaded Aero`, `2A Bio-Blueprint Mil-Spec`, `2B Bio-Blueprint Obsidian`, `3A Toy-Art 2.5D Neon`, `3B Toy-Art 2.5D Industrial`) com caminhos relativos `previews/...` e `../assets/...`, `sev: "dec"` nos candidatos principais e `contexto`/`proposta` explicando prós de animação/skin CSS vs volume 2.5D.

- [ ] **Step 3: Compilar o painel AR Board e validar o HTML**

Run:
```powershell
python "C:\Users\Thomáz\.gemini\config\skills\ar-board\scripts\montar_painel.py" "c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact\ar-board\itens.json" "c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact\ar-board\ar-board-visual-v1.html" "Brainiact V1 — Curadoria de Mascote e Skins" "brainiact-v1-estilo" "Estilos 1 (Cel-Shaded), 2 (Bio-Blueprint) e 3 (Toy-Art 2.5D)"
```
Expected: `painel: ...ar-board-visual-v1.html (8 itens, lote brainiact-v1-estilo)` e existência verificada de todas as imagens referenciadas no disco.

- [ ] **Step 4: Gate humano do AR Board**

Apresentar o link clicável de `ar-board/ar-board-visual-v1.html` ao usuário para triagem (`A`/`R`/`S` + comentário + `Terminei`) antes da **Task 7**.

---

### Task 2 (M1a): Fundação Windows-Safe e Máquina de Estados (`core/platform_compat.py`, `core/state.py`)

**Files:**
- Create: `core/__init__.py`
- Create: `core/platform_compat.py`
- Create: `core/state.py`
- Test: `tests/test_platform_compat.py`
- Test: `tests/test_state.py`

**Interfaces:**
- Produces (`core/platform_compat.py`):
  - `get_utf8_stdin() -> str`
  - `strip_bom_and_parse_config_path(text: str, home: str | None = None) -> str | None`
  - `safe_json_load(path: Path | str, default: Any = None) -> Any`
  - `atomic_json_save(path: Path | str, data: Any, indent: int = 2) -> bool`
  - `normalize_path(path: Path | str) -> str`
  - `resolve_plugin_data_dir(env: Mapping[str, str] | None = None) -> Path`
- Produces (`core/state.py`):
  - `SYNAPTIC_STATES: dict[str, dict[str, Any]]` (`idle`, `think`, `read`, `code`, `run`, `bug_lock`, `alert`, `harmonic_success`)
  - `StateStore(data_dir: Path | str)` com `load_prefs() -> dict`, `save_prefs(patch: dict) -> dict`, `load_session(session_id: str) -> dict`, `save_session(session_id: str, session_data: dict) -> bool`, `get_active_session_id() -> str | None`, `set_active_session(session_id: str, workspace_paths: list[str] | None = None) -> None`, `list_recent_sessions(limit: int = 10) -> list[dict]`, `set_synaptic_state(session_id: str, state_name: str, *, tool: str | None = None, target: str | None = None, detail: str | None = None, error_lock: bool | None = None) -> dict`, `clear_bug_lock(session_id: str) -> dict`, `record_fleet_event(session_id: str, event: str, agent_id: str, *, agent_type: str = "", description: str = "", model: str | None = None, tool_name: str | None = None, error: str | None = None) -> list[dict]`, `get_poll_snapshot(session_id: str | None = None, since_mtime: float | None = None) -> dict`.

- [ ] **Step 1: Escrever testes que falham para `platform_compat` e `StateStore` (incluindo Review Focus #1)**

Em `tests/test_platform_compat.py`:
```python
def test_bom_and_unescaped_windows_path(self):
    raw = '\ufeff{ "path": "C:\\Users\\Thomáz\\00_cofre" }'
    self.assertEqual(strip_bom_and_parse_config_path(raw), "C:/Users/Thomáz/00_cofre")

def test_atomic_save_retries_on_winerror_32_and_preserves_utf8(self):
    # mock os.replace raising PermissionError(13, "locked", None, 32) twice then succeeding
    ok = atomic_json_save(target, {"texto": "ação"})
    self.assertTrue(ok)
    self.assertEqual(safe_json_load(target)["texto"], "ação")
```
Em `tests/test_state.py`:
```python
def test_poll_snapshot_handles_missing_active_session_and_short_circuits_mtime(self):
    store = StateStore(self.tmp)
    snap0 = store.get_poll_snapshot()
    self.assertIsNone(snap0["session_id"])
    self.assertEqual(snap0["synaptic"]["state"], "idle")

    store.set_synaptic_state("conv-1", "code", tool="write_file", target="a.py")
    snap1 = store.get_poll_snapshot()
    self.assertEqual(snap1["session_id"], "conv-1")
    self.assertTrue(snap1["changed"])

    snap2 = store.get_poll_snapshot(since_mtime=snap1["mtime"])
    self.assertFalse(snap2["changed"])

def test_bug_lock_persists_until_clear_or_clean_stop(self):
    store = StateStore(self.tmp)
    st = store.set_synaptic_state("conv-1", "bug_lock", detail="exit 1")
    self.assertTrue(st["error_lock"])
    cleared = store.clear_bug_lock("conv-1")
    self.assertEqual(cleared["state"], "idle")
    self.assertFalse(cleared["error_lock"])
```

- [ ] **Step 2: Rodar os testes para confirmar falha inicial**

Run: `python -m unittest tests/test_platform_compat.py tests/test_state.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'core'`).

- [ ] **Step 3: Implementar `core/__init__.py`, `core/platform_compat.py` e `core/state.py`**

- Em `core/platform_compat.py`: adaptar `navigator-agy/hooks/nav_core/platform_compat.py` adicionando `strip_bom_and_parse_config_path` (regex fallback para barras Windows `\n`/`\t` não escapadas como em `claudin-mod/hooks/cofre.ts`), backoff exponencial curto (3–5 tentativas) em `PermissionError` (`WinError 5` / `WinError 32`), e `resolve_plugin_data_dir()` usando `env["PLUGIN_DATA"]` com fallback `~/.gemini/config/plugin-data/brainiact`.
- Em `core/state.py`: usar as 8 definições `SYNAPTIC_STATES` de `synapp-acif/telemetry/state.py`, layout `sessions/<safe_conversation_id>.json` + `active_session.json` + `prefs.json` (defaults: `cognitive_profile="padrao"`, `silence_mode="normal"`, `skin="brainiact-neon"`, `context_preset="50/70/85"`, `sound_enabled=True`), mais máquina de frota (`running`/`waiting`/`done`/`failed`, contagem `tools` por agente) e `get_poll_snapshot` com curto-circuito por `mtime` (incluindo leitura leve de `shortcuts.json` + defaults em `shortcuts[]`).

- [ ] **Step 4: Rodar os testes e confirmar aprovação**

Run: `python -m unittest tests/test_platform_compat.py tests/test_state.py -v`
Expected: OK (todos os testes passando).

---

### Task 3 (M1b): Memória (Cofre + Dream), Cola `1A` e Agenda/Timers (`core/memory.py`, `core/cola.py`, `core/agenda.py`)

**Files:**
- Create: `core/memory.py`
- Create: `core/cola.py`
- Create: `core/agenda.py`
- Test: `tests/test_memory.py`
- Test: `tests/test_cola.py`
- Test: `tests/test_agenda.py`

**Interfaces:**
- Consumes: `core/platform_compat.py` (`strip_bom_and_parse_config_path`, `safe_json_load`, `atomic_json_save`).
- Produces:
  - `core/memory.py`: `resolve_cofre_root(data_dir: Path, home: str | None = None) -> Path | None`, `read_cofre(cofre_root: Path, today: dt.date | None = None) -> dict[str, Any]`, `capture_cofre_note(cofre_root: Path, title: str, body: str, now: dt.datetime | None = None) -> Path`, `workspace_to_claude_slug(workspace_path: str) -> str`, `read_dream_memory(workspace_path: str | None = None, projects_root: Path | None = None) -> dict[str, Any]`, `read_memory_bundle(data_dir: Path, workspace_path: str | None = None, today: dt.date | None = None) -> dict[str, Any]`.
  - `core/cola.py`: `resolve_cola_path(data_dir: Path, home: str | None = None) -> Path | None`, `read_cola(catalogo_path: Path, query: str = "", platform: str = "antigravity") -> dict[str, Any]`.
  - `core/agenda.py`: `manage_timers(data_dir: Path, action: str, payload: dict[str, Any] | None = None, now_ms: int | None = None) -> dict[str, Any]`, `manage_agenda(data_dir: Path, action: str, payload: dict[str, Any] | None = None, cofre_deadlines: list[dict[str, Any]] | None = None) -> dict[str, Any]`.

- [ ] **Step 1: Escrever testes que falham para Memória, Cola `1A` e Agenda (incluindo Review Focus #2)**

Em `tests/test_memory.py`:
```python
def test_hot_weekend_tolerance_does_not_flag_friday_hot_on_monday(self):
    # _hot.md dated Friday 2026-11-20 evaluated on Saturday, Sunday, and Monday 2026-11-23
    res_mon = read_cofre(self.cofre_root, today=dt.date(2026, 11, 23))
    self.assertFalse(any("atrasado" in n.lower() for n in res_mon["warnings"]))

def test_capture_note_writes_only_new_file_in_raw_notas(self):
    p = capture_cofre_note(self.cofre_root, "Ideia de Áudio", "Usar 880Hz", now=dt.datetime(2026, 11, 22, 19, 0))
    self.assertEqual(p.name, "2026-11-22 - ideia-de-audio (brainiact).md")
    self.assertEqual(p.parent.name, "Notas")
    # assert Wiki/_hot.md and Raw/_pending.md unchanged

def test_read_dream_memory_falls_back_to_general_projetos(self):
    res = read_dream_memory(workspace_path=r"C:\Users\Thomáz\Projetos\inexistente", projects_root=self.claude_projects)
    self.assertEqual(res["source"], "geral")
```
Em `tests/test_cola.py`:
```python
def test_cola_filters_only_antigravity_skills_and_appends_brainiact_group(self):
    data = read_cola(self.catalogo, platform="antigravity")
    names = [s["name"] for g in data["groups"] for s in g["skills"]]
    self.assertIn("ar-board", names)
    self.assertNotIn("gemini-notebook", names)  # claude-code/claude-ai only
    self.assertEqual(data["groups"][-1]["plugin"], "brainiact")
```
Em `tests/test_agenda.py`:
```python
def test_agenda_deduplicates_local_and_cofre_deadlines_and_pomodoro_drift(self):
    # local deadline ("2026-11-25", "Entrega") + cofre deadline ("2026-11-25", "Entrega") -> appears once
    # pomodoro started at t0 for 25min paused at t0+60s keeps remaining_ms == 1440_000
```

- [ ] **Step 2: Rodar os testes para confirmar falha inicial**

Run: `python -m unittest tests/test_memory.py tests/test_cola.py tests/test_agenda.py -v`
Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implementar `core/memory.py`, `core/cola.py` e `core/agenda.py`**

- `core/memory.py`: portar a lógica verificada de `claudin-mod/hooks/cofre.ts` (`_hot.md`, `_pending.md` com `PENDING_MAX=40`, `HOT_STALE_DAYS=1` ignorando sábado/domingo/segunda-manhã para sexta, slug seguro sem acento em `Raw/Notas/AAAA-MM-DD - <slug> (brainiact).md` usando `O_CREAT|O_EXCL` ou sufixo `-2` se já existir no mesmo dia); em `read_dream_memory`, converter `workspace_path` para o slug usado pelo Claude (`C:\Users\Thomáz\...` -> `C--Users-Thom-z-...` ou busca por match normalizado nas subpastas existentes de `~/.claude/projects`) com fallback para `C--Users-Thom-z-Projetos/memory/MEMORY.md`. Default auto-descoberto para Cofre: `C:\Users\Thomáz\Projetos\00_cofre` se `cofre.json` não existir, mas só ativa se existir no disco.
- `core/cola.py`: default `C:\Users\Thomáz\Projetos\01_dev-systems\oficina-skills\catalogo.json` se `cola.json` não existir; filtra skills com `platform in s.get("plataformas", [])`, agrupa por categoria de plugin mantendo colapsável, mantém `scripts` e adiciona grupo `brainiact` (`/triz`, abrir painel).
- `core/agenda.py`: `timers.json` (timestamps `ends_at_ms`, `paused_remaining_ms`) e `agenda.json` (prazos locais + lembretes recorrentes), deduplicando prazos do `_hot.md` por `(date, title.lower().strip())`.

- [ ] **Step 4: Rodar os testes e confirmar aprovação**

Run: `python -m unittest tests/test_memory.py tests/test_cola.py tests/test_agenda.py -v`
Expected: OK.

---

### Task 4 (M1c): Telemetria Real de Contexto (`core/context_meter.py`)

**Files:**
- Create: `core/context_meter.py`
- Test: `tests/test_context_meter.py`

**Interfaces:**
- Consumes: `core/platform_compat.py`.
- Produces (`core/context_meter.py`):
  - `CONTEXT_PRESETS: dict[str, tuple[int, ...]]` (`"50/70/85"`, `"60/80/90"`, `"70/85/95"`, `"off"`)
  - `resolve_model_limit(model_name: str, overrides: dict[str, int] | None = None) -> int`
  - `update_context_from_transcript(transcript_path: str | Path, session_data: dict[str, Any], preset: str = "50/70/85", overrides: dict[str, int] | None = None) -> dict[str, Any]`
  - `read_context_breakdown(transcript_path: str | Path, overrides: dict[str, int] | None = None) -> dict[str, Any]`

- [ ] **Step 1: Escrever testes que falham para leitura real de `PLANNER_RESPONSE` e raio-X `/context`**

Em `tests/test_context_meter.py`:
```python
def test_incremental_parse_computes_exact_occupancy_cache_hit_and_thresholds(self):
    # JSONL com 2 registros PLANNER_RESPONSE: input_tokens=50000, cache_read_tokens=500000, output_tokens=10000 -> total=560000 (56.0% de 1_000_000)
    res = update_context_from_transcript(jsonl_path, session_data, preset="50/70/85")
    self.assertEqual(res["model_name"], "gemini-4-neon-high")
    self.assertEqual(res["context_tokens"], 560000)
    self.assertAlmostEqual(res["context_pct"], 56.0, places=1)
    self.assertAlmostEqual(res["cache_hit_pct"], 90.9, places=1)
    self.assertEqual(res["crossed_threshold"], 50)
    # Nova leitura sem crescer não re-dispara o mesmo nível 50; se cair abaixo de 50 (compactação), rearma
```
```python
def test_breakdown_reports_categories_and_top_consumers(self):
    bd = read_context_breakdown(full_jsonl_path)
    self.assertIn("baseline_system", bd["categories"])
    self.assertGreaterEqual(len(bd["top_consumers"]), 1)
```

- [ ] **Step 2: Rodar teste para confirmar falha inicial**

Run: `python -m unittest tests/test_context_meter.py -v`
Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implementar `core/context_meter.py`**

- Leitura incremental por `transcript_offset` (seek direto para `offset` gravado na sessão, sem reler o arquivo inteiro a cada tool — garante `< 5 ms` nos hooks); se o arquivo encolheu (truncado/compactado), volta `offset = 0` e rearma `warned_level = 0`.
- Ocupação real = `input_tokens + cache_read_tokens + output_tokens` do último `PLANNER_RESPONSE`; totais da sessão acumulam soma de `input_tokens`, `cache_read_tokens`, `output_tokens`.
- `resolve_model_limit`: `1_000_000` para famílias Gemini/modelos 1M (ou `200_000` para Claude caso não especificado), aceitando overrides em `prefs.json`.
- `read_context_breakdown`: prefere `transcript_full.jsonl` irmão de `transcript.jsonl` se existir; calcula baseline fixo (`step 1 input_tokens - peso USER_INPUT inicial`), peso proporcional de `USER_INPUT`, `PLANNER_RESPONSE`/`thinking`, `GENERIC`/tool outputs e `invoke_subagent`, mais top 5 maiores itens.

- [ ] **Step 4: Rodar teste e confirmar aprovação**

Run: `python -m unittest tests/test_context_meter.py -v`
Expected: OK.

---

### Task 5 (M1d): Lifecycle Hooks Python (`hooks/dispatch.py`, `hooks.json`) e Suíte Adversarial/Concorrência

**Files:**
- Create: `hooks/dispatch.py`
- Create: `hooks.json`
- Test: `tests/test_hooks_dispatch.py`
- Test: `tests/test_adversarial_and_concurrency.py`

**Interfaces:**
- Consumes: `core/platform_compat.py`, `core/state.py`, `core/context_meter.py`.
- Produces (`hooks/dispatch.py`): `dispatch_event(event_name: str, payload: dict[str, Any], data_dir: Path | None = None) -> dict[str, Any]`, `main() -> int`.

- [ ] **Step 1: Escrever testes que falham cobrindo os 5 eventos + Review Focus #3 e #4 + stress/fail-open**

Em `tests/test_hooks_dispatch.py`:
```python
def test_pre_invocation_silent_in_padrao_and_deduplicated_on_profile_toggle(self):
    # 1. Padrão -> retorna {}
    # 2. Troca prefs para "adhd" -> chamada 1 injeta systemMessage curto; chamada 2 no mesmo perfil retorna {}
    # 3. Troca prefs de volta para "padrao" -> injeta 1 único reset e chamada seguinte retorna {}

def test_pre_tool_use_never_returns_allow_and_forces_ask_on_destructive_cmd(self):
    r_safe = dispatch_event("PreToolUse", {"conversationId": "c1", "toolCall": {"name": "run_command", "args": {"CommandLine": "git status"}}}, data_dir=self.tmp)
    self.assertEqual(r_safe, {})
    r_risk = dispatch_event("PreToolUse", {"conversationId": "c1", "toolCall": {"name": "run_command", "args": {"CommandLine": "rm -rf ./dist"}}}, data_dir=self.tmp)
    self.assertEqual(r_risk["decision"], "force_ask")

def test_bug_lock_turn_lifecycle_and_stop_never_continues(self):
    # PostToolUse error -> bug_lock; Stop no mesmo turno mantém bug_lock e nunca retorna decision=="continue"
    # Novo turno (lastUserInput mudou) -> PreInvocation zera turn_errors -> Stop limpo retorna {} e muda para harmonic_success
```
Em `tests/test_adversarial_and_concurrency.py`:
Portar os cenários do `synapp-acif` (`test_synapp.py`, `test_adversarial_telemetry.py`, `test_concurrency_and_locks.py` adaptados para o contrato sem daemon `:49152`): stdin vazio/malformado, UTF-8 acentuado, caminhos Windows, 8 estados sinápticos, falhas sem saída, latência `< 50 ms` em chamadas em processo e execução paralela multi-thread.

- [ ] **Step 2: Rodar os testes para confirmar falha inicial**

Run: `python -m unittest tests/test_hooks_dispatch.py tests/test_adversarial_and_concurrency.py -v`
Expected: FAIL (`ModuleNotFoundError` / missing `hooks/dispatch.py`).

- [ ] **Step 3: Implementar `hooks/dispatch.py` e `hooks.json`**

- `hooks.json` na raiz do repositório/plugin com os 5 eventos (`SessionStart`, `PreInvocation`, `PreToolUse` matcher `.*`, `PostToolUse` matcher `.*`, `Stop`) chamando `python hooks/dispatch.py <Evento>`.
- `hooks/dispatch.py`: usa `get_utf8_stdin()` e `resolve_plugin_data_dir()`; mapeia ferramentas do Antigravity (`read_file`/`view_file`/`grep_search`/`search_web` → `read`, `write_file`/`edit_file`/`write_to_file` → `code`, `run_command` → `run`, `invoke_subagent` → atualiza `fleet[]`, etc.); garante `try/except BaseException` devolvendo `{}` com exit `0`.

- [ ] **Step 4: Rodar os testes de hooks e toda a suíte `core/`**

Run: `python -m unittest discover -s tests -p "test_*.py" -v`
Expected: OK (100% PASS).

---

### Task 6 (M2): Servidor MCP App Stdio em Python (`server/mcp_server.py`, `mcp_config.json`)

**Files:**
- Create: `server/__init__.py`
- Create: `server/mcp_server.py`
- Create: `mcp_config.json`
- Test: `tests/test_mcp_server.py`

**Interfaces:**
- Consumes: `core/state.py`, `core/memory.py`, `core/cola.py`, `core/agenda.py`, `core/context_meter.py`.
- Produces (`server/mcp_server.py`):
  - Recurso `ui://brainiact/app.html` (`mimeType: "text/html;profile=mcp-app"`, `_meta: {"ui": {"prefersBorder": False}}`), lendo `os.environ.get("BRAINIACT_APP_HTML")` ou `<plugin_root>/ui/dist/index.html` (fallback placeholder HTML se ainda antes da Task 7).
  - Tool visível `open_brainiact` (args opcionais, `_meta`: `ui.resourceUri` + `com.google.antigravity/ui.entrypoints` para `aux_pane` e `global`).
  - 10 tools com `_meta: {"ui": {"visibility": ["app"]}}`: `app_poll_state`, `app_read_context_breakdown`, `app_set_prefs`, `app_clear_bug_lock`, `app_manage_timers`, `app_manage_agenda`, `app_read_memory`, `app_capture_note`, `app_read_cola`, `app_open_folder`.

- [ ] **Step 1: Escrever testes que falham para o protocolo MCP JSON-RPC 2.0 stdio e todas as tools**

Em `tests/test_mcp_server.py`:
```python
def test_initialize_tools_list_and_resource_metadata(self):
    # Subprocesso ou handle_jsonrpc_message: initialize -> protocolVersion, capabilities.resources/tools
    # tools/list contém open_brainiact com entrypoints aux_pane/global e 10 tools com visibility==["app"]
    # resources/read("ui://brainiact/app.html") devolve mimeType == "text/html;profile=mcp-app"

def test_app_tools_end_to_end_roundtrip_and_zero_args_open(self):
    # open_brainiact({}) retorna structuredContent sem erro
    # app_set_prefs({"cognitive_profile": "adhd"}) -> app_poll_state() reflete adhd
    # app_read_cola(query="ar-board") -> retorna ar-board (1A)
    # app_capture_note -> cria arquivo em Raw/Notas e falha com erro controlado fora do cofre
```

- [ ] **Step 2: Rodar teste para confirmar falha inicial**

Run: `python -m unittest tests/test_mcp_server.py -v`
Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implementar `server/mcp_server.py` e `mcp_config.json`**

- Parser JSON-RPC 2.0 linha-a-linha sobre `sys.stdin.buffer` / `sys.stdout.buffer` em UTF-8 (sem dependência externa de pacote `mcp`, pois checamos no ambiente que `mcp`/`fastmcp` não estão instalados no Python global — zero dependência externa!). Suportar `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`.
- `mcp_config.json`:
  ```json
  {
    "mcpServers": {
      "brainiact": {
        "command": "python",
        "args": ["${PLUGIN_ROOT}/server/mcp_server.py", "--data-dir", "${PLUGIN_DATA}"],
        "env": { "PYTHONUNBUFFERED": "1", "PYTHONIOENCODING": "utf-8" }
      }
    }
  }
  ```

- [ ] **Step 4: Rodar testes do servidor MCP e verificar**

Run: `python -m unittest tests/test_mcp_server.py -v`
Expected: OK.

---

### Task 7 (M3a): Casca UI Single-File (`ui/`), Mascote Aprovado, 5 Skins, Mostradores e Auto-Frota

**Pré-requisito:** Veredito humano do AR Board da **Task 1** para o estilo do mascote (1, 2 ou 3).

**Files:**
- Create: `ui/package.json`
- Create: `ui/tsconfig.json`
- Create: `ui/vite.config.ts`
- Create: `ui/index.html`
- Create: `ui/src/styles/skins.css`
- Create: `ui/src/styles/layout.css`
- Create: `ui/src/bridge/mcpClient.ts`
- Create: `ui/src/components/MascotStage.ts`
- Create: `ui/src/components/FleetStrip.ts`
- Create: `ui/src/components/GaugesGrid.ts`
- Create: `ui/src/main.ts`
- Create: `ui/tests/client_queue.test.mjs` (usando `node --test`)

**Interfaces:**
- Consumes: `@modelcontextprotocol/ext-apps`, `vite`, `vite-plugin-singlefile`, contrato das tools de `server/mcp_server.py`.
- Produces (`ui/src/bridge/mcpClient.ts`):
  - `McpAppClient`: `connect()`, `callTool(name, args)` (fila estrita com máximo `4` chamadas em voo simultâneas), `startPolling(onSnapshot)` (intervalo `1000 ms`, pausa automática em `document.hidden`), `deliverPromptOrContext(text, preferContextPill)` (checa `app.getHostCapabilities()?.updateModelContext`; degrada para `copyText()` com fallback `<textarea>` quando ausente).
- Produces: `ui/dist/index.html` (single-file `< 1 MiB`).

- [ ] **Step 1: Escrever teste unitário Node para a fila de 4 chamadas e fallback de `updateModelContext`**

Em `ui/tests/client_queue.test.mjs`:
```js
// Test 1: dispara 10 callTool simultâneas -> verifica que maxInFlight nunca passa de 4
// Test 2: sem updateModelContext (global view) -> deliverPromptOrContext usa clipboard fallback e retorna { mode: "clipboard" }
// Test 3: com updateModelContext (aux_pane) e preferContextPill=true -> chama updateModelContext e retorna { mode: "context" }
```

- [ ] **Step 2: Instalar deps UI e rodar o teste inicial (falha esperada antes da implementação)**

Run:
```powershell
Set-Location "c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact\ui"
# criar package.json mínimo primeiro com @modelcontextprotocol/ext-apps, vite, vite-plugin-singlefile, typescript
npm install
node --test tests/client_queue.test.mjs
```
Expected: FAIL (`Cannot find module '../src/bridge/mcpClient.ts'` ou similar).

- [ ] **Step 3: Implementar casca MCP App, Mascote (estilo aprovado no AR Board), 5 Skins, Mostradores `@container` e Auto-Frota**

- `bridge/mcpClient.ts`: registra `ontoolinput`, `ontoolresult`, `onhostcontextchanged` ANTES de `await app.connect()`; aplica `applyDocumentTheme` e `applyHostStyleVariables` com fallbacks CSS explícitos.
- `MascotStage.ts`: renderiza o estilo aprovado na Task 1 nos **8 estados sinápticos** (`idle`, `think`, `read`, `code`, `run`, `bug_lock`, `alert`, `harmonic_success`), balão curto de 1 linha respeitando Modo de Silêncio (`normal`, `foco`, `pausa`, `silencio`), botão `investigar` ou `Limpar` (chama `app_clear_bug_lock`).
- `FleetStrip.ts`: invisível quando vazia; aparece automaticamente com agentes `running`/`waiting` ou `failed` recente (até 6 linhas + `+N agentes`), oculta em `pausa`/`silencio` exceto erro.
- `GaugesGrid.ts`: 4 mostradores `tabular-nums` (`Contexto % + Modelo + Cache Hit`, `Turno`, `Frota`, `Timer/Pomodoro`), cabeçalho com seletor compacto de sessão quando houver múltiplas sessões ativas recentes.
- `skins.css`: 5 skins iniciais (*Brainiact Neon*, *Aero Glass*, *Mil-Spec Radar*, *Obsidian Gold*, *Industrial*) aplicadas via `data-skin` no root, com contraste WCAG AA e respeito a `prefers-reduced-motion`.

- [ ] **Step 4: Rodar testes da fila + build Vite single-file e verificar tamanho `< 1 MiB`**

Run:
```powershell
Set-Location "c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact\ui"
node --test tests/client_queue.test.mjs
npx tsc --noEmit
npm run build
```
Expected: PASS nos testes e `ui/dist/index.html` gerado com tamanho `< 1048576` bytes e sem tags `<script src=` externas.

---

### Task 8 (M3b): Caixa Tática com 8 Abas (`1A` + `2A`) e Web Audio Pomodoro

**Files:**
- Create: `ui/src/audio/synth.ts`
- Create: `ui/src/components/TabsShell.ts`
- Create: `ui/src/components/tabs/ActionsTab.ts`
- Create: `ui/src/components/tabs/PromptsTab.ts`
- Create: `ui/src/components/tabs/ColaTab.ts`
- Create: `ui/src/components/tabs/TimerTab.ts`
- Create: `ui/src/components/tabs/AgendaTab.ts`
- Create: `ui/src/components/tabs/SkinsTab.ts`
- Create: `ui/src/components/tabs/MemoryTab.ts`
- Create: `ui/src/components/tabs/SettingsTab.ts`
- Modify: `ui/src/main.ts`
- Create: `ui/tests/tabs_behavior.test.mjs`

**Interfaces:**
- Consumes: `ui/src/bridge/mcpClient.ts` (`McpAppClient`).
- Produces: todas as 8 abas na ordem exata do Design Doc (`⚡ Ações`, `💬 Prompts`, `⌘ Cola`, `⏱ Timer`, `📅 Agenda`, `🎨 Skins`, `🔐 Memória`, `⚙ Ajustes`) integradas no `main.ts`.

- [ ] **Step 1: Escrever testes que falham para comportamento `1A`, `2A` e cálculo de timer sem drift**

Em `ui/tests/tabs_behavior.test.mjs`:
```js
// Test 1 (2A): click Compactar -> sempre copia "/compact" (nunca updateModelContext); click Handoff -> usa updateModelContext no aux_pane e clipboard no global
// Test 2 (1A): click item da Cola -> no aux_pane envia "Use a skill <nome>: <descricao>" via updateModelContext; no global copia para clipboard
// Test 3: Pomodoro formatRemaining(endsAtMs, nowMs) com drift compensation
```

- [ ] **Step 2: Rodar teste inicial para confirmar falha**

Run:
```powershell
Set-Location "c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact\ui"
node --test tests/tabs_behavior.test.mjs
```
Expected: FAIL.

- [ ] **Step 3: Implementar `synth.ts`, `TabsShell.ts` e as 8 abas**

- `synth.ts`: Web Audio API (`880Hz` / `440Hz` senoidal suave) respeitando `sound_enabled`.
- `ActionsTab.ts`: modelo ativo, tokens exatos/janela (`%`), cache hit, totais da sessão (`in/cache/out`), gaveta expansível do Raio-X `/context` (`app_read_context_breakdown` com aviso de que cota global `/usage` não é local), botão **Compactar** (`2A`), botão **Handoff** (`2A`), copiar último comando/arquivo, abrir pasta.
- `PromptsTab.ts` (consome `snapshot.shortcuts` + built-ins e usa `deliverPromptOrContext`), `ColaTab.ts` (`1A` colapsável + busca), `TimerTab.ts` (Pomodoro + timers livres persistidos imediatamente em `app_manage_timers`), `AgendaTab.ts`, `SkinsTab.ts` (galeria das 5 skins persistida por sessão/preferência), `MemoryTab.ts` (Cofre + Dream + input `capturar nota…` chamando `app_capture_note`), `SettingsTab.ts` (Perfil `Padrão`/`ADHD`/`PTS-STE`, Modo de Silêncio, limiares de contexto, som).

- [ ] **Step 4: Rodar testes UI, checagem TypeScript e build single-file**

Run:
```powershell
Set-Location "c:\Users\Thomáz\Projetos\01_dev-systems\01_skills-dev\brainiact\ui"
node --test tests/client_queue.test.mjs tests/tabs_behavior.test.mjs
npx tsc --noEmit
npm run build
```
Expected: 100% PASS e bundle único validado `< 1 MiB`.

---

### Task 9 (M4): Empacotamento do Plugin, Skill TRIZ, Sync, Auditoria (`audit-suite`) e Smoke Test

**Files:**
- Create: `plugin.json`
- Create: `assets/logo.svg`
- Create: `skills/triz/SKILL.md`
- Create: `scripts/sync_plugin.py`
- Modify: `README.md` (se ausente, criar curto seguindo `file-fit`)
- Test: `tests/test_packaging.py`

**Interfaces:**
- Consumes: `ui/dist/index.html`, `hooks.json`, `mcp_config.json`, `core/`, `hooks/`, `server/`.
- Produces: bundle completo instalado em `~/.gemini/config/plugins/brainiact/` pronto para uso no Antigravity.

- [ ] **Step 1: Escrever teste de empacotamento que falha antes de criar manifesto/skill**

Em `tests/test_packaging.py`:
```python
def test_plugin_manifest_has_only_supported_keys_and_root_configs_exist(self):
    allowed = {"name", "displayName", "version", "description", "logo", "suggestedPrompts", "author", "homepage", "repository", "disabled"}
    manifest = json.loads(Path("plugin.json").read_text(encoding="utf-8"))
    self.assertTrue(set(manifest.keys()).issubset(allowed))
    self.assertEqual(manifest["name"], "brainiact")
    self.assertTrue(Path("hooks.json").is_file())
    self.assertTrue(Path("mcp_config.json").is_file())
    self.assertFalse(Path("rules/AGENTS.md").exists())
    self.assertTrue(Path("skills/triz/SKILL.md").is_file())
```

- [ ] **Step 2: Rodar teste de empacotamento para confirmar falha inicial**

Run: `python -m unittest tests/test_packaging.py -v`
Expected: FAIL (`FileNotFoundError: plugin.json`).

- [ ] **Step 3: Criar `plugin.json`, `assets/logo.svg`, `skills/triz/SKILL.md` e `scripts/sync_plugin.py`**

- `plugin.json`: `name: "brainiact"`, `displayName: "Brainiact"`, `version: "1.0.0"`, `logo: "assets/logo.svg"`, 3 `suggestedPrompts` curtas em português.
- `skills/triz/SKILL.md`: adaptada de `navigator-agy/skills/nav-triz/SKILL.md` para uso on-demand (`IFR` + 4 princípios de separação), sem conflito com outras skills.
- `scripts/sync_plugin.py`: verifica build de `ui/dist/index.html` e sincroniza apenas os artefatos de runtime (`plugin.json`, `hooks.json`, `mcp_config.json`, `assets/logo.svg`, `core/`, `hooks/`, `server/`, `skills/`, `ui/dist/index.html`) para `~/.gemini/config/plugins/brainiact/` preservando integralmente `${PLUGIN_DATA}`.

- [ ] **Step 4: Executar suíte completa, sincronizar plugin, rodar `audit-suite` e checar descoberta**

1. Rodar toda a suíte:
   ```powershell
   python -m unittest discover -s tests -p "test_*.py" -v
   python scripts/sync_plugin.py
   ```
   Expected: todos os testes Python + UI passando e pasta `~/.gemini/config/plugins/brainiact/` populada.
2. Verificar descoberta via `GetAllPlugins` (seguindo `plugin/SKILL.md` Step 0) e confirmar ausência de colisões de nome.
3. Executar revisão multi-lente (`audit-suite` em modo repo nas lentes relevantes: Frontend, Backend, Design, UX, Performance, Accessibility, Repo Maintainer e Production Readiness) + link `[Brainiact](customization://brainiact)` ao usuário para abrir/testar ao vivo no Antigravity.

---

## Self-Review Check (Conferência Spec vs Plano)

- **Cobertura da Spec:** Todos os requisitos da spec (`Opção C`, `1A`, `2A`, `transcript.jsonl` real + `/context` breakdown, Cofre + Dream, auto-frota, `🎨 Skins`, 5 skins, AR Board M0 para estilos 1/2/3, 5 lifecycle hooks, MCP App `aux_pane`/`global` + 10 tools `["app"]`, TRIZ skill, sync e auditoria) possuem tarefa e testes dedicados.
- **Consistência de Assinaturas:** `StateStore`, `read_cofre`, `capture_cofre_note`, `read_cola`, `manage_timers`, `manage_agenda`, `update_context_from_transcript`, `read_context_breakdown`, `dispatch_event` e `McpAppClient` mantêm nomes e parâmetros consistentes entre todas as tasks.
- **Review Focus:** Todos os 5 modos de falha críticos mapeados para testes concretos nas Tasks 2, 3, 5, 6, 7 e 8.
