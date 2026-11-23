# Brainiact

Cockpit sináptico e HUD de memória para **Google Antigravity** (MCP App + Lifecycle Hooks + Skill `triz` on-demand).

---

## Tutorial — Início Rápido

1. Abra o painel com o prompt sugerido **"Abra o painel do Brainiact"** ou invocando a tool `open_brainiact`.
2. Acompanhe o mascote reativo (8 estados sinápticos), a barra de contexto (`/context`), os contadores da sessão e a lista de subagentes ativos (*Fleet*).
3. Use a Caixa Tática (8 abas) para disparar prompts rápidos, consultar a Cola de skills, gerenciar timers/agenda ou ler o estado do Cofre e do Dream.

## How-To — Instalação, Build da UI e Sync

### Compilar a interface (`ui/`)

```bash
cd ui
npm ci
npm run build
```

O build gera `ui/dist/index.html` autocontido (`< 1 MiB`, sem `<script src=...>` externo).

### Validar e sincronizar o bundle do plugin

Simulação sem gravar em disco:

```bash
python scripts/sync_plugin.py --dry-run
```

Instalação limpa para `~/.gemini/config/plugins/brainiact/` (remove órfãos no destino e preserva `${PLUGIN_DATA}` intacto):

```bash
python scripts/sync_plugin.py
```

Para instalar em um diretório alternativo:

```bash
python scripts/sync_plugin.py --target /caminho/destino
```

## Referência

### Arquitetura do Bundle Runtime

| Caminho | Função |
| --- | --- |
| `plugin.json` | Manifesto Antigravity (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts`). |
| `assets/logo.svg` | Ícone vetorial quadrado (`128x128`, fundo transparente, alto contraste claro/escuro). |
| `hooks.json` | Liga `SessionStart`, `PreInvocation`, `PostToolUse` e `Stop` a `hooks/dispatch.py` (modo observacional, sem `PreToolUse`). |
| `mcp_config.json` | Registra o servidor stdio `brainiact` (`server/mcp_server.py --data-dir ${PLUGIN_DATA}`). |
| `core/` | Motor de estado (`state.py`), medidor de contexto (`context_meter.py`), memória Cofre/Dream (`memory.py`), cola (`cola.py`), agenda/timers (`agenda.py`) e compatibilidade Windows/POSIX (`platform_compat.py`). |
| `hooks/dispatch.py` | Dispatcher síncrono *fail-open* dos hooks de ciclo de vida. |
| `server/mcp_server.py` | Servidor MCP App puro em Python stdlib (JSON-RPC 2.0 NDJSON). |
| `skills/triz/SKILL.md` | Skill on-demand `triz` (IFR + 4 Princípios de Separação). |
| `ui/dist/index.html` | UI compilada (5 skins WebP embutidas + arcos SVG cinéticos + Web Audio). |

### Ferramentas MCP

- **Visível no modelo (`entrypoint`):** `open_brainiact` (`aux_pane` e `global`).
- **Exclusivas da UI (`visibility: ["app"]`):**
  - `app_poll_state`
  - `app_read_context_breakdown`
  - `app_set_prefs`
  - `app_clear_bug_lock`
  - `app_manage_timers`
  - `app_manage_agenda`
  - `app_read_memory`
  - `app_capture_note`
  - `app_read_cola`
  - `app_open_folder`

### Abas do Painel (Caixa Tática)

`Ações` · `Prompts` · `Cola` · `Timer` · `Agenda` · `Skins` (`brainiact-neon`, `aero-glass`, `milspec-radar`, `obsidian-gold`, `industrial`) · `Memória` · `Ajustes`.

### Comandos de Teste

```bash
# Suíte completa Python
python -m unittest discover -s tests -p "test_*.py" -v

# Testes de empacotamento e sync
python -m unittest tests/test_packaging.py -v

# Testes de UI (Vitest + TypeScript + build)
cd ui && npm test && npm run build
```

## Explicação — Invariantes de Segurança e Escopo

- **Fail-open nos hooks e permissões nativas preservadas:** `hooks/dispatch.py` sempre retorna JSON válido com saída `0`; `hooks.json` não registra `PreToolUse` (no Antigravity, `PreToolUse` exige `"decision"` explícito sem passthrough `{}`), preservando integralmente as permissões nativas do usuário, e `Stop` nunca emite `continue: true`.
- **Sem `rules/AGENTS.md`:** o plugin não injeta regras globais implícitas no prompt de sistema.
- **Cofre e Dream em leitura segura:** `Raw/` e `Wiki/` nunca são alterados; capturas criam apenas novos arquivos append-only em `<Cofre>/Raw/Notas/`.
- **Separação Runtime vs. Dev:** `scripts/sync_plugin.py` exclui `tests/`, `ar-board/`, `00_geral/`, `docs/`, `ui/node_modules/`, `ui/src/` e `__pycache__/`.
