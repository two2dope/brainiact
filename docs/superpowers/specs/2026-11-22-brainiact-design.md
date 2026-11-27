# Design Doc — `brainiact` (V1)

- **Data:** 2026-11-22
- **Status:** Aprovado (2026-11-22)
- **Repositório fonte:** `c:\Users\thomaz\Projetos\01_dev-systems\01_skills-dev\brainiact`
- **Plugin instalado (Alvo Antigravity):** `~/.gemini/config/plugins/brainiact/`
- **Linhagem:** Evolução do `synapp-acif` (v2.6), absorvendo recursos maduros do projeto mãe `claudin-mod` (v0.8.2 / `two2dope/claud-in`) e a suíte cognitiva modular do `navigator-agy` (v1.0.0).

---

## 1. Intenção e Porquê (Intent & Why)

O **`brainiact`** é um assistente cognitivo nativo para o ecossistema **Antigravity**, projetado para uso real por desenvolvedores neurodivergentes (foco em TDAH e controle de carga cognitiva) que trabalham em múltiplas frentes paralelas com agentes autônomos.

Durante sessões longas com IA, perdem-se três referências essenciais: **o tempo que passou**, **o que está acontecendo nos bastidores** (ferramentas, subagentes, erros, ocupação da janela) e **o que vem depois** (prazos, próximo passo do projeto, memória entre sessões). O `brainiact` transforma essa atividade invisível em feedback visual e tático imediato na barra lateral (`aux_pane`) e na aba global (`global`) do Antigravity, sem poluir a conversa.

Três princípios herdados do **Claudin** governam todo o desenho:
1. **Quem decide é você:** nenhuma ação do painel dispara prompts sozinha nem consome tokens de forma autônoma. Botões operacionais apenas anexam contexto ao próximo turno do usuário (`app.updateModelContext()`) ou copiam para a área de transferência.
2. **Aviso, não cobrança:** linguagem curta, sóbria e direta — sem culpa, sem insistência e sem gamificação ruidosa.
3. **Atenção a menos, não a mais:** sucesso é silencioso ou sutil; falhas e riscos recebem destaque cirúrgico com ação pronta para investigar.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (V1)
- **Plugin nativo do Antigravity:** empacotado segundo o contrato oficial (`plugin.json`, `hooks.json`, `mcp_config.json`, `skills/`), sem depender de servidor HTTP paralelo nem de abertura manual do Simple Browser.
- **UI embarcada como MCP App (`ui://brainiact/app.html`):** aplicação HTML single-file (`text/html;profile=mcp-app`) abrindo em `aux_pane` e `global`, sincronizada com as variáveis de tema do host.
- **Mascote Caranguejo-Cérebro + Mostradores + Skins na V1:** união visual do DNA Mangue Beat (`claudin-mod`) com o núcleo bio-digital (`synapp-acif`), partindo das referências em `assets/ref-01.jpg`, `assets/ref-01b.jpg` e `assets/ref-02.jpg`, precedido por curadoria em **AR Board** testando os 3 estilos não-pixel escolhidos combinados às skins.
- **Telemetria Python fail-open (<50 ms):** herdada do núcleo blindado do `synapp-acif` (concorrência segura no Windows contra `WinError 32`, entradas adversariais, gravação atômica em `${PLUGIN_DATA}`).
- **Frota Automática:** rastreamento de subagentes (`invoke_subagent`) em faixa automática no HUD (oculta quando vazia; aparece ao vivo com agentes em execução ou falha recente).
- **Memória Persistente Unificada (Cofre + Dream):** leitura de `Wiki/_hot.md`, `Raw/_pending.md` e prazos do Cofre + captura segura append-only em `Raw/Notas/AAAA-MM-DD - <titulo> (brainiact).md`, somada à leitura da memória consolidada do Dream (`MEMORY.md` do projeto e fallback geral).
- **Cola da Oficina + Contexto + Timer/Agenda:** leitor colapsável do `catalogo.json`, monitor da janela de contexto com alertas configuráveis (`50/70/85%`), Pomodoro com compensação de drift, Web Audio sintetizado e prazos/lembretes persistentes.
- **Suíte Cognitiva Sob Demanda (Opção C):** perfis cognitivos (`Padrão`, `ADHD`, `PTS-STE`) chaveáveis no painel (zero injeção no modo `Padrão`) + skill `triz` carregada apenas sob demanda.

### Não-Objetivos (Fora da V1)
- **Sem QG / Cenário interativo de sala:** o espaço visual da V1 foca no palco do mascote, faixa de frota automática, mostradores do HUD e caixa tática com skins (sem mapa clicável de cabana/QG).
- **Sem Knowledge Graph paralelo:** o `.agent/knowledge/graph.json` do `navigator-agy` é descartado para evitar duplicação com Cofre + Dream.
- **Sem `Loop Mode` na V1:** o hook `Stop` não força continuação de turno (`decision: "continue"`), evitando sobreposição com o comando nativo `/goal` do Antigravity.
- **Sem `rules/AGENTS.md` always-on no plugin:** nenhuma regra fixa é carregada na janela de contexto por padrão.
- **Sem escrita na Wiki ou em `MEMORY.md`:** `Wiki/`, `Raw/_pending.md` e arquivos do Dream são estritamente somente leitura pelo `brainiact`.

### Anti-Objetivos (O que caracteriza falha mesmo se o código compilar)
- Injetar instruções de perfil ou texto extra no contexto do modelo quando o perfil estiver em `Padrão`.
- Conflitar com `/goal`, `/plan`, permissões nativas do Antigravity (`PreToolUse` devolvendo `"allow"` indevido) ou regras globais do usuário.
- Bloquear ou quebrar a execução de ferramentas se o arquivo de estado falhar ou estiver travado.
- Gastar tokens em background ou disparar mensagens para o modelo sem clique intencional ou comando do usuário.
- Sobrescrever preferências pessoais, timers, agenda ou atalhos ao atualizar o plugin.

---

## 3. Abordagens Consideradas (Approaches)

Foram avaliadas três arquiteturas para equilibrar poder cognitivo e zero ruído:

| Abordagem | Descrição | Prós | Trade-offs / Riscos |
| :--- | :--- | :--- | :--- |
| **Opção A — Companheiro Passivo Enxuto** | Apenas UI observacional (`claudin` + `synapp`) sem hooks de injeção nem skills cognitivas. | Zero risco de ruído ou interferência no loop do agente; implementação mais curta. | Descarta o principal diferencial do `navigator-agy` (adaptação cognitiva ADHD/PTS e análise TRIZ). |
| **Opção B — Suíte Cognitiva Sempre Ativa** | Replica o `navigator-agy` integral: `PreInvocation` sempre injetando perfil/estado, `Stop` governando Loop Mode e grafo próprio. | Entrega todo o aparato de orquestração desde o primeiro turno. | Consumo constante de contexto, risco de *context rot*, atrito com regras globais e conflito direto com `/goal`. |
| **Opção C — Núcleo Passivo + Suíte Cognitiva Sob Demanda** *(Escolhida)* | Aplica o princípio TRIZ de **Separação sob Condição**: núcleo visual, telemetria e ferramentas `["app"]` operam em zero-token; perfis `ADHD`/`PTS-STE` e skill `triz` só entram em cena quando explicitamente ativados. | Combina higiene estrita de contexto do Claudin com a potência cognitiva do Navigator; modular e portável de volta ao ecossistema Claude/Claudin no futuro. | Exige fronteira rigorosa nos hooks e nos tests para garantir silêncio absoluto quando o perfil está em `Padrão`. |

---

## 4. Matriz de Herança, Evolução e Ecossistema

### 4.1 De onde vem cada peça

| Capacidade | Origem | Ação | Como fica no `brainiact` |
| :--- | :--- | :--- | :--- |
| **Princípios anti-ruído / zero-token** | `claudin-mod` v0.8.2 | **Absorver** | Ferramentas `visibility: ["app"]` + `app.updateModelContext()` sem envio automático. |
| **Mascote & 8 estados sinápticos** | `synapp-acif` + `claudin-mod` (`assets/ref-*`) | **Evoluir** | Caranguejo-cérebro em estilo não-pixel (curado no AR Board) com `idle`, `think`, `read`, `code`, `run`, `bug_lock`, `alert`, `harmonic_success`. |
| **Mostradores HUD + Skins visuais** | `navigator-agy` + `claudin-mod` | **Adaptar** | 4 mostradores compactos (`tabular-nums`, `@container`) + aba dedicada `🎨 Skins` (5 skins iniciais). |
| **Frota em tempo real** | `claudin-mod` (`hooks/frota.ts`) | **Adaptar** | Rastreamento de `invoke_subagent` via hooks; faixa automática no HUD (sem aba fixa); falhas geram ação `investigar`. |
| **Cofre + Captura segura** | `claudin-mod` (`hooks/cofre.ts`) | **Absorver** | Lê `_hot.md`, `_pending.md` (alerta >40 itens, tolerância de fim de semana) + captura append-only em `Raw/Notas/AAAA-MM-DD - <titulo> (brainiact).md`; tolera BOM e `\` no JSON. |
| **Memória consolidada (Dream)** | Padrão global do usuário | **Novo** | Aba `🔐 Memória` exibe resumo só-leitura de `~/.claude/projects/<slug>/memory/MEMORY.md` (ou fallback geral). |
| **Cola da Oficina** | `claudin-mod` (`hooks/cola.ts`) | **Adaptar** | *(Decisão 1A)* Lê `catalogo.json`, filtra skills com `"antigravity"` em `plataformas` (+ scripts e grupo `brainiact`), busca por nome/descrição/exemplo e anexa `"Use a skill <nome>: <descricao>"` via `updateModelContext()` no `aux_pane` (ou copia no `global`). |
| **Monitor de Contexto (`50/70/85%`)** | `claudin-mod` (`hooks/contexto.ts`) | **Evoluir** | Lê números reais do `transcript.jsonl` (`PLANNER_RESPONSE`: `model`, `input_tokens`, `cache_read_tokens`, `output_tokens`), calcula ocupação exata da janela, taxa de cache e totais da sessão, e gera raio-X estilo `/context` sob demanda; avisa no balão e rearma após compactação (nota: `/usage` de cota global da conta não existe localmente). |
| **Pomodoro, Timers, Agenda e Som** | `synapp-acif` + `claudin-mod` | **Unificar** | Web Audio API sintetizado (880Hz/440Hz) sem `.wav` externo + compensação de drift + prazos do `_hot` deduplicados com prazos locais + lembretes recorrentes. |
| **Guarda de comandos destrutivos** | `claudin-mod` + `navigator-agy` | **Adaptar** | `PreToolUse` específico em `run_command` devolvendo `force_ask` só para padrões destrutivos (`rm -rf`, `git push --force`, `git reset --hard`, `drop table`). |
| **Perfis Cognitivos (`ADHD` / `PTS-STE`)** | `navigator-agy` (`nav-profile`) | **Evoluir** | Toggle no HUD; mudo em `Padrão`, injeção curta em `PreInvocation` somente quando ativado pelo usuário. |
| **Framework TRIZ (`IFR` e Separação)** | `navigator-agy` (`nav-triz`) | **Absorver** | Skill `skills/triz/SKILL.md` sob demanda (carregada só quando invocada). |
| **Base Python fail-open & testes** | `synapp-acif` + `navigator-agy` | **Absorver** | Núcleo `platform_compat` + `state` com lock seguro no Windows (`WinError 32`), UTF-8, escrita atômica e <50 ms. |
| **Daemon SSE `:49152` + Simple Browser** | `navigator-agy` | **Descartar** | Substituído por MCP App nativo (`aux_pane` + `global`) + polling leve por `mtime`. |
| **Knowledge Graph JSON + Loop Mode** | `navigator-agy` | **Descartar (V1)** | Grafo substituído por Cofre + Dream; Loop Mode omitido para não conflitar com `/goal`. |
| **QG interativo (cenário de palafita)** | `claudin-mod` v0.8.2 | **Fora da V1** | Mantido apenas o palco do mascote + mostradores + skins. |

### 4.2 Skills, plugins e ferramentas do ambiente que aceleram a construção

- **Estrutura e empacotamento nativo:** `mcp-app-development` (SDK `@modelcontextprotocol/ext-apps`, CSP, entrypoints, bundling single-file) + `plugin` (manifesto `plugin.json`, verificação via `GetAllPlugins`).
- **Direção e curadoria visual:** `ar-board` (painel interativo WCAG AA para escolher estilo do mascote e calibrar skins) + `flow-assets` / `image-generator` (geração de sprites/conceitos no estilo 3 e testes) + `kubai-icons` / `make-interfaces-feel-better` (ícones vetoriais limpos, animações em CSS, hierarquia tátil e zero layout shift).
- **Engenharia, qualidade e entrega:** `superpowers` (`writing-plans`, `test-driven-development`, `verification-before-completion`) + `audit-suite` (auditoria nas lentes Frontend, Backend, UX, Design, Performance, Acessibilidade, DX, Repo Maintainer e Prod Readiness antes da entrega) + `file-fit` (nomenclatura e organização limpa) + `release-app` (checklist de versão/publicação).

---

## 5. Arquitetura e Contratos Técnicos

### 5.1 Estrutura de Arquivos (Fonte vs. Instalação vs. Dados do Usuário)

```text
Repositório fonte (c:\Users\thomaz\Projetos\01_dev-systems\01_skills-dev\brainiact\):
├── plugin.json                  # Metadados oficiais do plugin Antigravity
├── hooks.json                   # Registro dos 5 lifecycle hooks (command)
├── mcp_config.json              # Servidor MCP local do brainiact (${PLUGIN_ROOT})
├── assets/                      # Referências visuais (ref-01, ref-01b, ref-02) e logo.svg
├── skills/
│   └── triz/SKILL.md            # Skill on-demand de análise TRIZ / IFR
├── hooks/
│   └── dispatch.py              # Ponto único de entrada para hooks (stdin JSON -> stdout JSON)
├── core/                        # Biblioteca Python compartilhada (hooks + server ou testes)
│   ├── platform_compat.py       # UTF-8 stdin, atomic JSON write, Windows lock/retry (WinError 32)
│   ├── state.py                 # Máquina de estados sinápticos, frota, turno, perfil cognitivo
│   ├── memory.py                # Leitura segura Cofre (_hot, _pending, captura Raw/Notas) + Dream
│   ├── cola.py                  # Leitura/busca de catalogo.json da Oficina
│   ├── agenda.py                # Timers, Pomodoro, prazos deduplicados e lembretes
│   └── context_meter.py         # Parser incremental de tokens reais (transcript.jsonl) e raio-X (transcript_full.jsonl)
├── server/                      # Servidor MCP App (Python FastMCP ou Node/TS) servindo ui:// e tools
├── ui/                          # Fonte do MCP App (HTML/CSS/TS + SVG rigs) compilado em single-file
├── scripts/                     # Build do bundle UI, AR Board de curadoria e sync -> ~/.gemini/config/plugins/brainiact/
└── tests/                       # Suíte Python (hooks, concorrência, adversarial, Cofre/Cola/Frota) + testes UI
```

**Dados pessoais persistentes em `${PLUGIN_DATA}`** (nunca dentro do código-fonte nem sobrescritos em updates):
- `active_session.json` + `sessions/<conversationId>.json` *(decisão do arquiteto)*: como o Antigravity chama `open_brainiact({})` sem argumentos e `hostContext` não expõe `conversationId` nem `workspacePaths`, os hooks gravam o estado de cada conversa em `sessions/<conversationId>.json` (`workspace_paths`, `transcript_path`, `model_name`, `context_tokens`, `context_limit`, `context_pct`, `cache_hit_pct`, `session_totals`, `transcript_offset`, `mood`, `detail`, `error_lock`, `last_error`, `turn_stats`, `last_user_input`, `injected_profile`, `skin`, `fleet[]`, `last_cmd`, `last_file`, `updated_at_ms`) e atualizam `active_session.json` com a sessão mais recente. A UI segue automaticamente `active_session.json` e exibe um seletor compacto no cabeçalho caso haja múltiplas sessões ativas recentes (para fixar uma conversa/workspace se desejado, incluindo resolução do `<slug>` do Dream).
- `prefs.json`: perfil cognitivo global (`padrao` | `adhd` | `pts`), modo de silêncio (`normal` | `foco` | `pausa` | `silencio`), skin padrão, limiares de contexto (`50/70/85`, `60/80/90`, `70/85/95`, `off`), som on/off.
- `timers.json` e `agenda.json`: timers, estado do Pomodoro, prazos locais e lembretes.
- `config.json` (ou arquivos opcionais `cofre.json`, `cola.json`, `shortcuts.json`): caminhos pessoais com suporte a BOM (`\uFEFF`), `~/` e barras invertidas do Windows sem escape (`C:\Users\...`), exatamente como no `claudin-mod`.

### 5.2 Contrato dos Lifecycle Hooks (`hooks.json`)

Todos os hooks rodam via `python hooks/dispatch.py <EventName>`, leem `stdin` em UTF-8, atuam em **<50 ms** e garantem **fail-open** (qualquer exceção interna devolve `{}` com exit code `0` para jamais interromper o Antigravity).

| Evento | Matcher | O que faz no estado (`${PLUGIN_DATA}`) | Retorno JSON (`stdout`) |
| :--- | :--- | :--- | :--- |
| `SessionStart` | — | Inicializa `sessions/<conversationId>.json`, lê resumo inicial do `_hot`/agenda para saudação no painel e atualiza `active_session.json`. | Sempre `{}` (sem injeção no chat). |
| `PreInvocation` | — | *(Decisão do arquiteto)* Se for início de novo turno do usuário (`lastUserInput` alterado ou `invocationNum == 1`), zera `turn_errors` e muda para `think`; dentro de retentativas do mesmo turno com `turn_errors > 0`, mantém `bug_lock` visível. Compara o perfil ativo em `prefs.json` com `injected_profile` da sessão. | Se `padrao` e `injected_profile` vazio/`padrao`: `{}` (0 tokens). Se mudou para `adhd` ou `pts`: injeta **uma única vez** `systemMessage` curto (≤ 80 tokens) e grava `injected_profile`. Se voltou para `padrao` no meio do chat: injeta **uma única vez** `systemMessage` de reset cancelando o perfil anterior, limpa `injected_profile = "padrao"` e volta ao silêncio absoluto (`{}`). |
| `PreToolUse` | `.*` (ou separado: `run_command` para guarda + `.*` para telemetria) | Mapeia ferramenta para estado (`read`, `code`, `run`, `think`) se `turn_errors == 0`. Se `toolCall.name == "invoke_subagent"`, registra novo agente em `fleet[]` (`running`). Se `run_command`, testa `RISKY_CMD_REGEX` (`rm -rf`, `git push --force`, `git reset --hard`, `drop table`, `format`, etc.). | **Regra crítica de segurança:** quando NÃO casar padrão destrutivo, retorna `{}` (nunca retornar `"decision": "allow"`, preservando integralmente as permissões nativas do Antigravity). Quando casar padrão destrutivo em `run_command`, muda estado para `alert` e retorna `{"decision": "force_ask", "reason": "..."}`. |
| `PostToolUse` | `.*` | Atualiza contadores de turno, `last_cmd`, `last_file`. Se `error` presente: ativa `bug_lock` (`error_lock=True`), incrementa `turn_errors` e guarda `last_error` (para botão `investigar`). Atualiza `fleet[]` quando `invoke_subagent` conclui ou falha. Lê incrementalmente por byte offset os novos registros `PLANNER_RESPONSE` de `transcriptPath` (`model`, `input_tokens`, `cache_read_tokens`, `output_tokens`) para atualizar janela, cache hit e totais da sessão. | Sempre `{}`. |
| `Stop` | — | *(Decisão do arquiteto)* Atualiza leitura final de tokens em `transcriptPath`. Se `turn_errors == 0`: limpa `error_lock=False` e fecha o turno como `harmonic_success`. Se `turn_errors > 0`: mantém `bug_lock` (`error_lock=True`) visível até o próximo turno ou limpeza manual. | Sempre `{}` (nunca `decision: "continue"` na V1 — zero conflito com `/goal`). |

> **Armadilha de contrato a validar na implementação:** confirmar no runtime real do Antigravity que retornar `{}` em `PreToolUse` faz passthrough limpo para a política padrão de permissões; se o motor exigir ausência de retorno de decisão ou matcher restrito, isolar a guarda de risco com `"matcher": "run_command"` apenas para comandos destrutivos e manter telemetria observacional em `PostToolUse`.
> **Decisão validada no runtime real (2026-11-22, Opção A):** confirmado ao vivo com `docs/hooks.md` que `PreToolUse` no Antigravity exige `"decision"` (`allow | deny | ask | force_ask`) e bloqueia qualquer chamada caso receba `{}`. Para não burlar permissões nativas com `allow` nem adicionar prompts extras, a V1 remove `PreToolUse` de `hooks.json` e opera 100% em modo observacional (`SessionStart`, `PreInvocation`, `PostToolUse` e `Stop`), preenchendo metadados da frota também em `PostToolUse`.

### 5.3 Contrato do Servidor MCP App e Comunicação Zero-Token

- **Recurso UI:** `ui://brainiact/app.html` (`mime_type: "text/html;profile=mcp-app"`, `_meta.ui.prefersBorder: false`). Bundle único HTML+CSS+JS gerado por Vite + `vite-plugin-singlefile` usando `@modelcontextprotocol/ext-apps` (sem scripts ou fontes externas bloqueadas pela CSP `default-src 'none'`).
- **Entrypoints (ferramenta visível ao modelo):**
  - `open_brainiact`: todos os argumentos opcionais (entrypoints são chamados com `{}`). Meta:
    - `ui.resourceUri`: `"ui://brainiact/app.html"`
    - `com.google.antigravity/ui.entrypoints`: `aux_pane` (title: `"Brainiact"`) e `global` (title: `"Brainiact"`).
  - Retorna resumo curto em `content` + estado inicial em `structuredContent`.
- **Ferramentas exclusivas da UI (`_meta: {"ui": {"visibility": ["app"]}}` — 0 tokens gastos, invisíveis ao modelo):**
  - `app_poll_state(session_id?, since_mtime?)`: retorna `{ changed: false }` em curto-circuito se o arquivo não mudou; se mudou, envia estado sináptico, mostradores (incluindo modelo ativo, tokens reais/janela, `%` de contexto e cache hit), frota, alertas de contexto, lista resumida de sessões recentes e prefs (por padrão resolve via `active_session.json` quando `session_id` é omitido). Polling padrão ~1000 ms (pausado quando aba oculta / `document.visibilityState === 'hidden'`, respeitando o limite de 4 chamadas `callServerTool` em voo).
  - `app_read_context_breakdown(session_id?)`: lê sob demanda `transcript.jsonl` / `transcript_full.jsonl` da sessão para gerar o raio-X detalhado estilo `/context` (baseline fixo de sistema/rules/skills, proporção por categoria `USER_INPUT`, `PLANNER_RESPONSE`/`thinking`, `GENERIC`/tool outputs e `invoke_subagent`, mais ranking dos maiores consumidores do turno), sem pesar no polling de 1 s.
  - `app_set_prefs(patch)` e `app_clear_bug_lock(session_id?)`: salvam perfil cognitivo, modo de silêncio, skin (global ou por sessão), limiar de contexto e som em `${PLUGIN_DATA}/prefs.json` / sessão, além de permitir dispensar `bug_lock` manualmente no painel *(decisão do arquiteto)*.
  - `app_manage_timers(action, payload)` e `app_manage_agenda(action, payload)`: CRUD de Pomodoro, timers, prazos locais e lembretes (sincronizado imediatamente — sem depender de `ui/resource-teardown`, que o Antigravity não envia).
  - `app_read_memory(workspace_path?)`: lê Cofre (`_hot.md`, contagem `[ ]` de `_pending.md`, checagem de idade útil com tolerância de sábado/domingo/segunda-manhã) e Dream (`MEMORY.md` do `<slug>` do workspace ativo ou do fallback geral).
  - `app_capture_note(title, body)`: cria **apenas arquivo novo** em `<cofre>/Raw/Notas/AAAA-MM-DD - <slug> (brainiact).md`, sem tocar em `Wiki/` ou `_pending.md`.
  - `app_read_cola(query?)`: lê `catalogo.json` da Oficina com cache leve por `mtime` *(decisão 1A: filtra skills com `"antigravity"` em `plataformas`, além de `scripts` e grupo `brainiact`)*.
  - `app_open_folder(path)`: abre pasta no Explorer (Windows) / gerenciador local.
- **Comunicação UI → Conversa (sem gastar tokens sozinha):**
  - Antes de exibir ações que enviam contexto ao chat (`investigar`, **Handoff**, prompt rápido, skill da Cola), a UI checa `app.getHostCapabilities()`.
  - Quando `updateModelContext` está disponível (`aux_pane` / inline): anexa o texto como pílula de contexto no próximo prompt do usuário (`1A`: `"Use a skill <nome>: <descricao>"`; `2A`: botão **Handoff** anexa pedido de resumo para chat novo, enquanto botão **Compactar** sempre copia `/compact` para a área de transferência).
  - Quando ausente (view `global`, que não tem conversa vinculada): todos os botões degradam automaticamente para cópia na área de transferência (com fallback `<textarea>` + feedback tátil `"Copiado"`).

### 5.4 Superfície Visual, Mostradores, Frota Automática e 8 Abas

- **Container Queries (`@container`):**
  - Largura estreita (`aux_pane`, `< 420px`): layout vertical compacto (Palco + Faixa de Frota condicional + Grid 2x2 de Mostradores + Abas por ícone).
  - Largura ampla (`global`, `>= 480px`): grid tático em 2 colunas (Esquerda: Palco ampliado + Mostradores + Frota; Direita: Caixa Tática com labels visíveis).
- **Palco do Mascote + Balão:**
  - Caranguejo-cérebro animado nos 8 estados sinápticos com as cores e adereços da skin ativa.
  - Balão curto de 1 linha (respeita Modo de Silêncio: `Foco` reduz frequência; `Pausa`/`Silêncio` só mostram erro `bug_lock` e risco `alert`) + no máximo 1 botão contextual.
- **Faixa Automática de Frota:**
  - Não ocupa espaço nem existe como aba fixa. Aparece automaticamente quando há subagentes `running`/`waiting` ou um `failed` recente no turno (até 6 linhas + `+N agentes`). Sucesso é silencioso (entra apenas na contagem do turno); erro acende botão `investigar`.
- **4 Mostradores Compactos (`font-variant-numeric: tabular-nums`):**
  1. **Contexto (%) + Modelo** + barra de calor (`50%` atenção, `70%` compacto, `85%` crítico — rearmável), tokens exatos/janela e taxa de cache (`cache_read / total_in`).
  2. **Turno** (tools executadas / erros abertos).
  3. **Frota** (quantidade ativa + último estado).
  4. **Timer / Pomodoro** (contagem regressiva ao vivo com compensação de drift por timestamp `endsAt`).
- **8 Abas da Caixa Tática (ordem aprovada):**
  1. `⚡ Ações`: modelo ativo, tokens exatos/janela (`%`), taxa de cache, totais da sessão (`in/cache/out`), raio-X detalhado estilo `/context` via `app_read_context_breakdown` (nota explícita: cota global da conta `/usage` não é exposta localmente), *(decisão 2A)* botão **Compactar** (copia `/compact` para colar no chat) + botão **Handoff** (anexa pedido de resumo para novo chat via `updateModelContext`), copiar último comando, copiar último arquivo, abrir pasta.
  2. `💬 Prompts`: atalhos rápidos + lista pessoal de `shortcuts.json`.
  3. `⌘ Cola`: catálogo da Oficina (`catalogo.json`) colapsado por categoria/plugin, *(decisão 1A)* filtrado por `"antigravity"` em `plataformas` + busca em nome/descrição/exemplo + grupo `brainiact`; clique anexa `"Use a skill <nome>: <descricao>"` via `updateModelContext` no `aux_pane` (ou copia no `global`).
  4. `⏱ Timer`: Pomodoro (25/5 ou custom) + timers livres + toggle de som sintetizado (Web Audio 880Hz/440Hz).
  5. `📅 Agenda`: prazos locais + prazos de `_hot.md` marcados como `do cofre` e deduplicados por `(data, título)` + lembretes recorrentes.
  6. `🎨 Skins`: galeria interativa com as 5 skins (*Brainiact Neon*, *Aero Glass*, *Mil-Spec Radar*, *Obsidian Gold*, *Industrial*), aplicada ao vivo no mascote e nos mostradores.
  7. `🔐 Memória`: bloco **Cofre** (próximo passo, urgentes, fios ativos, aviso de saúde `_hot`/`_pending` + input `capturar nota…`) e bloco **Dream** (resumo só-leitura de `MEMORY.md`).
  8. `⚙ Ajustes`: seletor de **Perfil Cognitivo** (`Padrão` | `ADHD` | `PTS-STE`), **Modo de Silêncio** (`Normal` | `Foco` | `Pausa` | `Silêncio`), limiares de contexto (`50/70/85` | `60/80/90` | `70/85/95` | `off`), som e caminhos personalizados.

---

## 6. Gate Visual Obrigatório (AR Board de Mascote + Skins)

Antes de produzir as poses finais do mascote, a primeira entrega da fase de execução é um **AR Board interativo autocontido** (seguindo estritamente a skill `ar-board`: cards comparáveis, atalhos `A`/`R`/`S`, `aria-pressed`, contraste WCAG AA, campo de justificativa obrigatório e exportação com fallback duplo de clipboard) cruzando as referências em [assets/ref-01.jpg](file:///c:/Users/thomaz/Projetos/01_dev-systems/01_skills-dev/brainiact/assets/ref-01.jpg), [assets/ref-01b.jpg](file:///c:/Users/thomaz/Projetos/01_dev-systems/01_skills-dev/brainiact/assets/ref-01b.jpg) e [assets/ref-02.jpg](file:///c:/Users/thomaz/Projetos/01_dev-systems/01_skills-dev/brainiact/assets/ref-02.jpg) com os **3 estilos não-pixel escolhidos**:

1. **Estilo 1 — Vetor Cel-Shaded / Contorno Limpo:** rig SVG em camadas nomeadas (carapaça, lóbulos/sulcos cerebrais, visor/olhos, garras, arcos orbitais). Anima todos os 8 estados a 60 fps e herda 100% das 5 skins por variáveis CSS.
2. **Estilo 2 — Line-Art Técnico / Bio-Blueprint:** traço vetorial fino de alta densidade técnica com preenchimento translúcido e circuitos sinápticos. Integra-se diretamente à estética dos mostradores aviônicos/radar e também reage 100% a tokens CSS.
3. **Estilo 3 — Toy-Art / Sticker 2.5D Translúcido:** geração com volume e cúpula vítrea (via `flow-assets` / `image-generator` usando `ref-01`/`Synapp.jpg` como âncora) + overlay animado de estado e visor.

O AR Board mostrará cada estilo já aplicado em pelo menos 2–3 skins (ex.: *Brainiact Neon*, *Aero Glass*, *Mil-Spec Radar*) para o usuário aprovar um vencedor ou combinar direção antes de congelarmos os 8 estados finais.

---

## 7. Decisões Deixadas ao Builder & Riscos Conhecidos

### Decisões a Cargo do Plano / Builder (não mudam o produto)
- **Linguagem do Servidor MCP:** implementar o servidor MCP em **Python** (ex.: `mcp` / `FastMCP` reutilizando `core/` diretamente, zero duplicação de lógica de Cofre/Agenda/Estado) ou **Node/TypeScript** (se o ambiente preferir SDK TS direto sobre os JSONs em `${PLUGIN_DATA}`). *Recomendação arquitetural:* avaliar disponibilidade do pacote Python `mcp` no ambiente; se presente, Python unifica tudo em um runtime só; caso contrário, TS para o MCP server + núcleo Python para os hooks com contrato JSON versionado.
- **Tabela de janela de contexto por família de modelo:** o esquema do `transcript.jsonl` já está verificado (`type: "PLANNER_RESPONSE"` grava `model`, `input_tokens`, `cache_read_tokens` e `output_tokens`, onde a ocupação real da janela equivale a `input_tokens + cache_read_tokens + output_tokens` do último passo e o cache hit equivale a `cache_read_tokens / (input_tokens + cache_read_tokens)`). Fica a cargo do builder definir a tabela de capacidade por família de `model` (ex.: `200k` vs `1M`, com override configurável em `prefs.json`) e o cálculo do baseline fixo de entrada para o raio-X de `app_read_context_breakdown`.
- **Script de sincronização/instalação:** criar script único de build + cópia/link para `~/.gemini/config/plugins/brainiact/` + comando de refresh do MCP server (`RefreshMcpServers`) quando aplicável.
- **Formato exato de identificação de subagente:** inspecionar os campos reais de `toolCall.args` e resposta em `invoke_subagent` no Antigravity para mapear `id`, `Role`, `TypeName` e `Model` para `fleet[]`.

### Restrições e Armadilhas Críticas do Runtime (Obrigatório no Plano)
1. **Sem persistência no navegador do iframe:** `localStorage`, `IndexedDB` e cookies são descartados/isolados no MCP App, e `ui/resource-teardown` **não é enviado** pelo Antigravity. Toda mutação na UI (timers, agenda, skin, perfil) deve chamar a tool `visibility: ["app"]` imediatamente na ação.
2. **Limite de concorrência no MCP App:** no máximo **4 chamadas `app.callServerTool()` em voo** simultaneamente; implementar fila/gate no cliente para que o polling de 1 s nunca empilhe chamadas nem atropele cliques do usuário.
3. **Limites de payload:** HTML `ui://` ≤ 10 MiB (alvo < 150 KB); `CallToolResult` salvo no trajectory ≤ 1 MiB (manter `open_brainiact` enxuto e delegar cargas grandes para tools `["app"]`).
4. **Higiene Windows no Cofre/Cola/State:** manter `atomic_json_save` com retry para `WinError 32`, leitura de configs tolerando UTF-8 BOM (`\uFEFF`) e barras `\` não escapadas em JSON, e regra de fim de semana/segunda-manhã para não acusar `_hot.md` da sexta como atrasado.
5. **Segurança em `PreToolUse`:** nunca emitir `"decision": "allow"` por padrão; usar `{}` (ou limitar o `matcher` a `run_command`) e só retornar `"decision": "force_ask"` em comandos destrutivos.

---

## 8. Roadmap Macro e Estratégia de Verificação

| Marco | Escopo | Critério de Verificação |
| :--- | :--- | :--- |
| **M0 — AR Board Visual** | Painel HTML comparando Estilos 1, 2 e 3 do caranguejo-cérebro + prévias nas 5 skins. | Decisão aprovada pelo usuário no AR Board antes da produção dos 8 estados. |
| **M1 — Núcleo & Hooks Python** | `core/` + `hooks/dispatch.py` + `hooks.json` (telemetria, concorrência, Cofre+Dream, Cola, Contexto, guarda destrutiva, toggle `Padrão/ADHD/PTS-STE`). | Portar e expandir os **61 testes do `synapp-acif`** + testes de Cofre/Cola/Frota/Perfil (exigindo 0 injeção em `Padrão` e `force_ask` só em risco), tudo passando. |
| **M2 — Servidor MCP App** | `mcp_config.json` + servidor MCP (`open_brainiact`, `ui://brainiact/app.html`, tools `visibility: ["app"]`). | Testes unitários e de contrato das tools + verificação da descoberta do plugin no Antigravity (`GetAllPlugins`). |
| **M3 — UI Single-File & 8 Abas** | Interface completa Vite singlefile com `@modelcontextprotocol/ext-apps`, mascote aprovado, mostradores `@container`, auto-frota, Web Audio Pomodoro e 8 abas. | Build limpo, verificação de bundle < 1 MiB, auditoria visual/funcional em `aux_pane` e `global` (light/dark, capacidades de host). |
| **M4 — Suíte Cognitiva, Auditoria & Homologação** | Skill `skills/triz/SKILL.md`, integração final `ADHD`/`PTS-STE`, auditoria via `audit-suite` e smoke test de ponta a ponta no Antigravity. | Passagem limpa nas lentes do `audit-suite`, zero regressão na suíte automatizada e validação ao vivo com o usuário. |
