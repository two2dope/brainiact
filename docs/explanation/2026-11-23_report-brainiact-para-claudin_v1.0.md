# Brainiact → Claudin: Relatório de Evolução e Portabilidade (v1.0)

- **Data:** 2026-11-23
- **Origem:** `brainiact` V1 (`c:/Users/thomaz/Projetos/01_dev-systems/01_skills-dev/brainiact`, branch `main`, commit `d58da8b`)
- **Destino:** `claudin-mod` v0.8.2 (`two2dope/claud-in`)
- **Objetivo:** Documentar o que o `brainiact` criou, evoluiu e blindou na arquitetura para portar de volta ao **Claudin** sem perder o DNA nativo do Claude Code Desktop.

---

## 1. Contexto & Escopo

O `brainiact` nasceu unificando os princípios anti-ruído do **Claudin** (`v0.8.2`), a telemetria Python *fail-open* do **Synapp** (`v2.6`) e a suíte cognitiva modular do **Navigator** (`v1.0.0`).

No caminho de retorno (**Brainiact → Claudin**), a regra é manter intactos os 3 princípios do Claudin e preservar tudo que ele já faz melhor nativamente no Claude Code Desktop:

- **Princípios mantidos:**
  1. *Quem decide é você* (botões sugerem/preenchem, nunca enviam prompts nem gastam tokens sozinhos).
  2. *Aviso, não cobrança* (tom curto, sóbrio, sem culpa ou gamificação ruidosa).
  3. *Atenção a menos, não a mais* (sucesso silencioso; falhas e riscos com destaque cirúrgico).
- **O que permanece exclusivo/nativo no Claudin:**
  - QG interativo no Mangue (`assets/qg.svg`, bancadas da frota, vaga-lumes e interruptores).
  - Leitura direta de cota global (`5h` / `7d`), custo da sessão e `%` de contexto via `$.session.usage()`.
  - Preenchimento direto do input do usuário no Claude Code Desktop.

---

## 2. O que o Brainiact implementa de novo e agrega

### 2.1 Suíte Cognitiva sob demanda (Opção C — Separação sob Condição)
Hoje o `claudin-mod` não possui perfis cognitivos selecionáveis nem framework TRIZ (`0` referências em `hooks/register.tsx`). No Brainiact, a suíte entra com custo zero quando desligada:

- **Alternador de perfil (`Padrão` / `ADHD` / `PTS-STE`):**
  - Em `Padrão`: **0 tokens injetados** (silêncio absoluto).
  - Na troca para `ADHD` ou `PTS-STE`: injeta uma instrução curta (`<= 60` palavras) **uma única vez** por transição e grava `injected_profile` na sessão.
  - No retorno para `Padrão`: emite **um único reset** cancelando a diretriz anterior e volta ao silêncio total.
- **Skill `triz` sob demanda (`skills/triz/SKILL.md`):** análise estruturada de contradições (IFR + 4 Princípios de Separação: Tempo, Espaço, Partes/Todo e Condição), carregada apenas quando invocada.

### 2.2 Memória Persistente Unificada: Cofre + Dream (`MEMORY.md`)
Hoje `hooks/cofre.ts` (234 linhas) no Claudin lê apenas o Cofre, sem integração com a memória consolidada do Claude (`0` ocorrências de `Dream`/`MEMORY.md` em `hooks/register.tsx`).

- **`core/memory.py` no Brainiact** lê em bloco único somente leitura:
  1. Cofre: `Wiki/_hot.md`, contagem `[ ]` em `Raw/_pending.md` e checagem de idade útil com tolerância de fim de semana (sexta → segunda manhã).
  2. Dream: resolve `~/.claude/projects/<slug>/memory/MEMORY.md` a partir do workspace ativo, com fallback automático para `C--Users-thomaz-Projetos/memory/MEMORY.md`.

### 2.3 Captura rápida segura em `Raw/Notas/`
No Claudin o Cofre é estritamente leitura. O Brainiact adiciona captura rápida **append-only** diretamente do painel:

- Grava exclusivamente arquivos novos em `<cofre>/Raw/Notas/AAAA-MM-DD - <slug> (brainiact).md` usando criação exclusiva (`os.O_CREAT | os.O_EXCL` com desambiguação incremental).
- Nunca altera `Wiki/`, `Raw/_pending.md` ou `MEMORY.md`, preservando a imutabilidade do cofre.

### 2.4 Raio-X de Contexto + Cache Hit Rate + Handoff dedicado
Enquanto `hooks/contexto.ts` (54 linhas) no Claudin monitora a ocupação (`50/70/85%` com rearmamento após `/compact` ou `/clear`), o Brainiact acrescenta diagnóstico acionável em `core/context_meter.py`:

- **Cache Hit Rate:** cálculo real de eficiência de cache (`cache_read / (input + cache_read)`).
- **Totais acumulados da sessão:** `in`, `cache_read` e `output`.
- **Raio-X sob demanda (`/context`-style):** quebra proporcional por categoria (`sistema/baseline`, `USER_INPUT`, `PLANNER_RESPONSE/thinking`, tool outputs, `invoke_subagent`) + ranking **Top 5 maiores consumidores** do turno, rodando somente ao clicar (sem pesar no polling de 1s).
- **Ação Handoff separada de Compactar:** botão `Compactar` copia `/compact`; botão `Handoff (Novo chat)` prepara pedido de resumo estruturado para transição limpa de janela.

---

## 3. O que complementa, aprimora e melhora

- **Modularização de UI e domínio:** no `claudin-mod`, `hooks/register.tsx` concentra ~1.978 linhas num único arquivo. No Brainiact, cada aba (`ActionsTab.ts`, `PromptsTab.ts`, `ColaTab.ts`, `TimerTab.ts`, `AgendaTab.ts`, `SkinsTab.ts`, `MemoryTab.ts`, `SettingsTab.ts`) e cada domínio (`core/state.py`, `core/memory.py`, `core/agenda.py`, `core/cola.py`, `core/context_meter.py`) vivem isolados e testáveis unitariamente.
- **`bug_lock` persistente no turno:** um erro de ferramenta trava o estado em `bug_lock` (`error_lock = True`) e mantém destaque + botão `Investigar` visíveis mesmo que outras ferramentas de leitura rodem no mesmo turno — só destrava num novo turno limpo ou limpeza manual pelo usuário.
- **Semântica explícita de Skin por Sessão vs. Padrão Global:** selecionar uma skin durante a conversa altera apenas `session.skin` sem sobrescrever `prefs.skin`; há controle dedicado `"Herdar global"` e `"Aplicar como padrão global"` (`server/mcp_server.py` + `SkinsTab.ts`).
- **Web Audio sintetizado (`ui/src/audio/synth.ts`):** substitui arquivo externo (`sounds/timer.wav` no Claudin) por síntese pura `AudioContext` (acorde 880Hz/440Hz, zero asset de áudio externo).
- **Pipeline visual não-pixel reutilizável:** fluxo de curadoria via AR Board + geração em estilo Toy-Art 2.5D Translúcido + recorte transparente WebP (`scripts/prepare_mascot_assets.py`) + anéis SVG cinéticos em camadas atrás/frente, caso o Claudin receba skins alternativas no futuro.
- **Cola filtrada por plataforma:** `core/cola.py` aceita filtro explícito (`"antigravity"` no Brainiact; `"claude-code"` já usado em `hooks/cola.ts` no Claudin) mantendo cache por `mtime` e tolerância de JSON Windows.

---

## 4. O que corrige e blinda (Lições da auditoria `pro` e runtime Windows)

1. **Escrita atômica blindada contra `WinError 32` / `WinError 5`:** `atomic_json_save` em `core/platform_compat.py` grava em arquivo temporário no mesmo diretório, faz `os.replace` com backoff exponencial de 5 tentativas para locks transitórios (antivírus/polling no Windows) e remove sobras `.tmp` em caso de exaustão.
2. **Proibição de sucesso falso em persistência:** todas as mutações de timers e agenda (`core/agenda.py`) verificam o retorno booleano de `atomic_json_save` e restauram estado anterior em caso de falha, evitando limpar formulários da UI quando há erro de gravação.
3. **Datas em fuso local (fim do drift após 21h em UTC-3):** `formatLocalIsoDate()` (`AgendaTab.ts`) formata `YYYY-MM-DD` em horário local em vez de `toISOString().slice(0, 10)` (UTC), mantendo alinhamento com `date.today()` e Cofre `_hot.md` à noite.
4. **Coerção numérica e normalização defensiva:** `_safe_int` e `_safe_float` (`core/state.py`, `core/context_meter.py`) impedem crash por strings ou objetos inesperados em JSONs válidos de estado.
5. **Concorrência assíncrona sem condição de corrida (`PollCoordinator` + `RequestQueue`):** fencing por geração na troca de sessão impede que um poll lento antigo sobrescreva estado/mtime da sessão recém-selecionada.
6. **Contraste WCAG AA em modo claro e navegação por teclado:** tokens dedicados `--skin-accent-text` escurecidos no tema claro (`ui/src/styles/skins.css`) + contornos `:focus-visible`.
7. **Guarda destrutiva Windows + prevenção de falso positivo:** regex em `hooks/dispatch.py` cobre `del /f /s /q *.*` no Windows sem bloquear `git push --force-with-lease`.
8. **Defesa de tamanho de payload:** truncamento progressivo garantido (`< 1 MiB`) em mensagens de erro e listas (`_tool_open_brainiact`) com revalidação pós-corte.
9. **Observação de contrato Antigravity (registro histórico):** no Antigravity, `PreToolUse` exige `"decision"` explícito (sem passthrough `{}`), motivo pelo qual o Brainiact operou 100% observacional via `SessionStart` / `PreInvocation` / `PostToolUse` / `Stop` (`hooks.json`). No Claude Code / Claudin, essa limitação não se aplica da mesma forma — manter validação direta da API do desktop.

---

## 5. Mapa de Referência (`brainiact` → `claudin-mod`)

| Capacidade no Brainiact | Arquivo(s) Fonte no Brainiact | Alvo / Encaixe no `claudin-mod` |
| :--- | :--- | :--- |
| Perfis `Padrão`/`ADHD`/`PTS-STE` | `hooks/dispatch.py` (`_handle_pre_invocation`), `core/state.py` | Módulo novo de perfil cognitivo + injeção no turno / settings do `register.tsx` |
| Skill TRIZ sob demanda | `skills/triz/SKILL.md` | Skill acoplável no pacote do plugin / atalho na aba de Prompts |
| Leitura do Dream (`MEMORY.md`) | `core/memory.py` (`resolve_dream_slug`, `read_dream_memory`) | `hooks/cofre.ts` + aba Cofre em `hooks/register.tsx` |
| Captura rápida `Raw/Notas/` | `core/memory.py` (`capture_cofre_note`) | `hooks/cofre.ts` + formulário compacto na aba Cofre |
| Raio-X contexto + Cache Hit | `core/context_meter.py` (`read_context_breakdown`) | `hooks/contexto.ts` + painel de monitores / ações |
| Handoff vs `/compact` | `ui/src/components/tabs/ActionsTab.ts` (`executeHandoffAction`, `executeCompactAction`) | Botão dedicado na aba Ações / balão de contexto |
| Áudio sintetizado sem `.wav` | `ui/src/audio/synth.ts` | Substituição opcional para `sounds/timer.wav` |
| Persistência Windows-safe & fuso local | `core/platform_compat.py`, `core/agenda.py`, `ui/src/components/tabs/AgendaTab.ts` | Persistência de estado, `hooks/timers.ts` e `hooks/agenda.ts` |
| Frota por eventos + `bug_lock` | `core/state.py` (`apply_fleet_event`, `apply_synaptic_state`) | Complemento à conciliação de `hooks/frota.ts` |

---

## 6. Roadmap Sugerido para Evolução no Claude Code

1. **Onda 1 — Suíte Cognitiva Opção C (`ADHD` / `PTS-STE` + `triz`):** maior diferencial prático com zero ruído no modo `Padrão`.
2. **Onda 2 — Memória Completa (Dream `MEMORY.md` + Captura `Raw/Notas/`):** fecha o ciclo leitura + anotação rápida sem tocar em `Wiki/`.
3. **Onda 3 — Diagnóstico de Contexto (Cache Hit + Raio-X sob demanda + Handoff):** transforma o alerta de `%` em ação cirúrgica antes de estourar a janela.
4. **Onda 4 — Refatoração Modular & Blindagens:** fatiar `hooks/register.tsx` por abas/domínio, aplicar fuso local na agenda, checagem de gravação atômica e contraste AA.
