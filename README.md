<p align="center">
  <img src="assets/readme/banner.svg" alt="Brainiact: wordmark técnico ao lado de uma antena parabólica nas raízes do mangue enviando sinal para o caranguejo cibernético com cérebro em órbita" width="100%">
</p>

# Brainiact

Brainiact é o cockpit sináptico e HUD de memória persistente para **Google Antigravity** (MCP App + Lifecycle Hooks observacionais + skill `triz` sob demanda). Um caranguejo cibernético com cérebro translúcido vive num painel lateral ou global, mostra o estado real do agente fora do chat, mede janela de contexto e *cache hit* pelo `transcript.jsonl`, acompanha subagentes e reúne atalhos, timers, agenda, Cofre e memória Dream num único lugar.

O tom é o de um copiloto tático sóbrio que reduz ruído, nunca o de uma tela pedindo atenção.

<p align="center">
  <img src="assets/readme/cockpit.svg" alt="Cockpit Orbital do Brainiact v1.3 com quatro mostradores laterais (Contexto, Turno, Frota e Timer), arena hexagonal com o mascote, Hardware Deck de tokens e console tático" width="100%">
</p>

## Por que ele existe

O Brainiact nasceu como ferramenta de uso real em sessões longas de engenharia com agentes, feito por uma cabeça com TDAH e para ela. Quem pensa em várias direções ao mesmo tempo costuma perder o fio em seis pontos bem concretos — e cada bloco do painel responde a um deles:

| Dificuldade | Como o Brainiact ajuda |
|---|---|
| Perder a noção do tempo | Timers sem drift e Pomodoro persistente com acorde Web Audio (`880/440 Hz`) |
| Estourar a janela de contexto às cegas | Leitura real do `transcript.jsonl` com taxa de *Cache Hit*, limiar configurável e Raio-X `/context` |
| Perder o fio entre projetos e sessões | Aba **Memória** lê Cofre (`Wiki/_hot.md`) e **Dream** (`MEMORY.md`) do projeto em bloco único |
| Erro engolido no meio de dezenas de tools | Trava cirúrgica `bug_lock` mantém o alerta e o botão **Investigar** acesos até o fim do turno |
| Excesso de estímulo e ruído visual | Modos **Normal**, **Foco**, **Pausa** e **Silêncio**, além de perfis cognitivos sob demanda |
| Travar em contradição de arquitetura | Skill `triz` carregada apenas quando invocada (`IFR` + 4 Princípios de Separação) |

Três princípios herdados do projeto irmão guiam todo o desenho:

- **Quem decide é você.** Botões como **Investigar**, **Compactar**, **Handoff** ou **Usar no próximo prompt** só anexam pílula no `aux_pane` ou copiam em modo `global`. O Brainiact não envia prompts nem gasta tokens sozinho.
- **Aviso, não cobrança.** Texto curto, sóbrio e acionável, sem gamificação ruidosa ou culpa.
- **Atenção a menos, não a mais.** Sucesso fecha em silêncio harmônico; falhas, risco e saturação de contexto ganham destaque cirúrgico.

> O Brainiact é uma ferramenta de apoio pessoal. Não é tratamento e não substitui acompanhamento profissional.

## Caranguejos com cérebro: do mangue à órbita

Assim como o [**Claudin (`two2dope/claud-in`)**](https://github.com/two2dope/claud-in), o Brainiact bebe no manifesto *Caranguejos com cérebro*, assinado por Fred Zero Quatro em Recife, em 1992, texto fundador do Mangue Beat de Chico Science & Nação Zumbi. O manifesto coloca uma antena parabólica enfiada na lama como símbolo da ponte entre a raiz local e o sinal que circula pelo mundo. O texto integral do manifesto pode ser lido na [Wikisource](https://pt.wikisource.org/wiki/Caranguejos_com_c%C3%A9rebro), sob licença CC BY-SA 4.0.

Os dois projetos são irmãos de verdade, em diálogo de mão dupla:

- No **Claude Code Desktop**, o **Claudin** mora em pixel art `16x12` numa cabana de palafita no mangue.
- No **Google Antigravity**, o **Brainiact** leva o mesmo caranguejo pensante para uma carapaça cibernética 2.5D em órbita — unindo o DNA anti-ruído do Claudin, a telemetria Python *fail-open* do **Synapp** e a suíte cognitiva modular do **Navigator**.
- O que foi criado e blindado aqui — perfis `ADHD` e `PTS-STE`, memória Dream, *Cache Hit*, Raio-X de contexto e atalho `triz` — seguiu o caminho de volta e foi portado para o Claudin na versão `0.9.0`.

## O visual e as 6 skins

O mascote nasceu em rodadas de curadoria no **AR Board** até consolidar o **Estilo 3 (Toy-Art 2.5D Translúcido)** — cúpula de vidro sobre cérebro bipartido luminoso, base em fibra de carbono fosca e quatro olhos frontais âmbar — somado à 6ª skin blindada **Cyber Crab**, que alterna todo o painel para o modo **HEX Matrix HUD**. As tiras animadas a **8 fps** são carregadas sob demanda via MCP (`app_get_mascot_atlas`), mantendo o HTML compilado leve.

<p align="center">
  <img src="assets/readme/skins-vitrine.webp" alt="Vitrine animada a 8 fps com as seis skins reais do Brainiact: Brainiact Neon, Aero Glass, Milspec Radar, Obsidian Gold, Industrial e Cyber Crab" width="100%">
</p>

<p align="center">
  <img src="assets/readme/cyber-crab-poses.webp" alt="Atlas de 8 poses táticas da skin Cyber Crab: idle, read, think, code, run, sync ok, boop e bug lock" width="100%">
</p>

| Skin | Modo do HUD | Paleta principal | Visual e comportamento |
|---|---|---|---|
| `brainiact-neon` (padrão) | `COMMAND DECK` | `#00f0ff` · `#ff007f` | Cúpula cristal, cérebro ciano & magenta, base carbono |
| `aero-glass` | `COMMAND DECK` | `#38bdf8` · `#e0f2fe` | Cúpula azul-gelo translúcida sobre titânio polido |
| `milspec-radar` | `COMMAND DECK` | `#4ade80` · `#f59e0b` | Cúpula fumê com fósforo verde tático e visor âmbar |
| `obsidian-gold` | `COMMAND DECK` | `#facc15` · `#a855f7` | Cúpula obsidiana, lóbulos ametista e circuitos ouro |
| `industrial` | `COMMAND DECK` | `#facc15` · `#f97316` | Cúpula rebitada em titânio escovado, âmbar & cobre |
| `cyber-crab` | `HEX MATRIX HUD` | `#00f0ff` · `#fe9d00` | Carapaça blindada, retícula hexagonal, 8 poses + tiras 8 fps |

- **Skin por sessão vs. padrão global:** clicar numa skin aplica o visual apenas na conversa atual (travando a sessão com `📌` para que trocas automáticas de conversa não mudem sua skin). Na aba **Skins**, os botões **Herdar global** e **Aplicar como padrão global** controlam quando a escolha vale só para aquela conversa ou para novas sessões.
- **Layout responsivo e dual-theme:** no painel lateral (`aux_pane`), o cockpit empilha em coluna única; em janelas largas (`>= 720px`) com a gaveta aberta, o layout passa automaticamente para 2 colunas lado a lado, com tokens dedicados de contraste WCAG AA para tema claro e escuro.

## O que ele faz

As ilustrações abaixo são geradas por código (`assets/readme/build-readme-svgs.mjs` e `assets/readme/build_vitrine_webp.py`) a partir das definições reais do projeto e respeitam `prefers-reduced-motion`.

### 8 estados sinápticos e camadas orbitais

Cada evento de ciclo de vida (`SessionStart`, `PreInvocation`, `PostToolUse`, `Stop`) atualiza o estado sináptico em `core/state.py`. Por cima da arte do mascote, duas camadas SVG (`orbital-layer-back` e `orbital-layer-front`) animam anéis contra-rotativos, ondas de raciocínio, *scanline* de leitura, chevrons de código, estrelas de sincronia e a retícula vermelha de `bug_lock`. Clicar no mascote dispara a pose **boop** por `640 ms`.

<p align="center">
  <img src="assets/readme/estados.svg" alt="Grade com os oito estados sinápticos do Brainiact: idle, think, read, code, run, harmonic_success, alert e bug_lock" width="100%">
</p>

### Console tático, limiar de contexto e trava cirúrgica (`bug_lock`)

As chamadas de ferramenta saem do fluxo mental do chat e aparecem em linha única no console (`> LOG > ...`). Se alguma ferramenta falha no turno, `bug_lock` trava o alerta em vermelho com os botões **Investigar** (preenche diagnóstico com erro, último comando e arquivo) e **Limpar** — e não desaparece mesmo se outras ferramentas de leitura rodarem em seguida.

<p align="center">
  <img src="assets/readme/console-alertas.svg" alt="Ciclo de quatro cenas do console tático: varredura silenciosa de ferramentas, limiar de contexto, alerta de comando de risco e trava cirúrgica bug_lock" width="100%">
</p>

### Mostradores de telemetria, Hardware Deck e Frota de Subagentes

- **Asas laterais (`MOD_01` a `MOD_04`):**
  - `MOD_01 Contexto` (*Capacitor Ring*): % ocupada, tokens usados/limite, *Cache Hit* e 6 slots de buffer; clicar abre o **Raio-X `/context`**.
  - `MOD_02 Turno` (*Signal Pulse Dial*): contagem de tools do turno, erros e último alvo (`extractActivityBasename`); clicar copia o último caminho/comando ou dispara investigação em caso de erro.
  - `MOD_03 Frota` (*Azimuth Radar Scope*): varredura angular com blips verdes/vermelhos dos subagentes (`invoke_subagent`); clicar destaca a faixa **Frota** (`FleetStrip`, até 6 linhas visíveis + `+N agentes`).
  - `MOD_04 Timer` (*Spin Cooldown Dial*): contagem regressiva em tempo real do timer/Pomodoro ativo e barras equalizadoras; clicar abre a aba **Timer**.
- **Hardware Deck:** barra unificada exibindo tag `LLM`, badge do modelo ativo (clicável para copiar), tokens totais, pílula de `%`, pílula de **Cache Hit** (`cache_read / (input + cache_read)`), barra de progresso e legenda compacta `IN · CACHE · OUT`.

### Caixa Tática (8 abas + Kubai Icons + painel Sobre)

A barra recolhível traz 8 abas com ícones vetoriais animados em camadas (**Kubai Icons** em `ui/src/icons/tabIcons.ts`) tintados dinamicamente pela cor de cada aba e skin, mais o botão `ⓘ` (**Sobre**, com versão, links do repo e referência ao **Claudin**):

<p align="center">
  <img src="assets/readme/caixa-tatica.svg" alt="Ciclo animado da Caixa Tática com as abas Ações (Raio-X /context), Memória (Cofre e Dream), Cola da Oficina e Timer/Agenda usando Kubai Icons" width="100%">
</p>

| Aba | O que entrega |
|---|---|
| `Ações` | **Raio-X `/context`** sob demanda (Sistema, Prompt usuário, Planner, Tools, Subagentes + Top 5 consumidores), **Compactar** (`/compact`), **Handoff (Novo chat)**, copiar último comando/caminho e abrir pasta |
| `Prompts` | Atalhos prontos (`TRIZ`, `Revisar diff`, `Compactar sessão`, `Gerar handoff`) + seus atalhos personalizados em `shortcuts.json` |
| `Cola` | Catálogo da Oficina (`catalogo.json`) filtrado para `antigravity`, cache por `mtime`, busca instantânea e grupo embutido `brainiact` |
| `Timer` | Timers rápidos e **Pomodoro (25 min)** sem drift (`ends_at_ms`), com pausar, retomar, reiniciar, cancelar e acorde Web Audio (`880/440 Hz`) |
| `Agenda` | Prazos locais em fuso horário local (sem drift após 21h UTC-3), deduplicados com os prazos do Cofre, e lembretes recorrentes |
| `Skins` | Seletor visual das **6 skins**, swatches de cor, override isolado por sessão e controles **Herdar global** / **Aplicar como padrão global** |
| `Memória` | Leitura unificada do **Cofre** (`Wiki/_hot.md`, pendências `Raw/_pending.md`, idade útil com tolerância de fim de semana), **Dream** (`MEMORY.md` do projeto ou geral) e captura rápida *append-only* em `Raw/Notas/` |
| `Ajustes` | **Perfil Cognitivo** (`Padrão`, `ADHD`, `PTS-STE`), **Modo de Silêncio** (`Normal`, `Foco`, `Pausa`, `Silêncio`), **Limiar de Contexto** (`50/70/85`, `60/80/90`, `70/85/95`, `Off`) e teste de som Web Audio |

### Suíte cognitiva sob condição, modos de silêncio e skill `triz`

Inspirada no princípio TRIZ de **Separação sob Condição**, a camada cognitiva não custa nada quando desligada:

<p align="center">
  <img src="assets/readme/perfis-modos.svg" alt="Comparativo dos perfis cognitivos Padrão (0 tokens), ADHD e PTS-STE, dos quatro modos de silêncio e da skill sob demanda triz" width="100%">
</p>

- **Perfis Cognitivos (`PreInvocation`):** em `Padrão`, **0 tokens** são injetados. Ao trocar para `ADHD` (uma próxima ação clara no topo, listas `<= 5` itens, negrito em termos-chave) ou `PTS-STE` (Português Técnico Simplificado, ordem S-V-O, voz ativa, zero prolixidade), o hook injeta uma diretriz curta **uma única vez** na transição; ao voltar para `Padrão`, emite **um único reset** e volta ao silêncio total.
- **Skill `triz` (`skills/triz/SKILL.md`):** invocada apenas sob demanda para destravar contradições técnicas e arquiteturais via **IFR (Resultado Final Ideal)** e os **4 Princípios de Separação** (Tempo, Espaço, Partes e o Todo, e Condição).

## Como abrir, instalar e sincronizar

### 1. Abrir o painel no Google Antigravity

Use um dos prompts sugeridos do plugin (como **"Abra o painel do Brainiact"**) ou invoque a tool `open_brainiact` (aceita `view` opcional: `hud`, `acoes`, `context`, `prompts`, `cola`, `timer`, `agenda`, `skins`, `memoria`, `ajustes`):

- No entrypoint **`aux_pane`** (painel auxiliar lateral), o Brainiact anexa prompts e contextos diretamente como pílula para o próximo envio.
- No entrypoint **`global`**, as ações de prompt copiam o texto automaticamente para a área de transferência.

### 2. Compilar a interface (`ui/`)

```bash
cd ui
npm ci
npm run build
```

O build via Vite (`vite-plugin-singlefile`) gera `ui/dist/index.html` totalmente autocontido (`< 1 MiB`, sem `<script src=...>` externo).

### 3. Validar e sincronizar o bundle runtime

Simulação sem gravar em disco:

```bash
python scripts/sync_plugin.py --dry-run
```

Instalação limpa em `~/.gemini/config/plugins/brainiact/` (remove órfãos no destino e preserva `${PLUGIN_DATA}` intacto):

```bash
python scripts/sync_plugin.py
```

Para instalar em outro diretório:

```bash
python scripts/sync_plugin.py --target /caminho/destino
```

### 4. Integrações locais opcionais (`${PLUGIN_DATA}`)

Sem configuração extra, o Brainiact detecta os caminhos padrão quando existem em disco e funciona normalmente sem eles:

- **Cofre:** `<PLUGIN_DATA>/cofre.json` (`{ "path": "~/Projetos/00_cofre" }`) — leitura segura de `Wiki/_hot.md` e `Raw/_pending.md`; capturas gravam apenas arquivos novos `AAAA-MM-DD - <slug> (brainiact).md` em `Raw/Notas/`.
- **Dream:** resolve automaticamente `~/.claude/projects/<slug>/memory/MEMORY.md` pelo workspace ativo, com fallback para `C--Users-thomaz-Projetos/memory/MEMORY.md`.
- **Cola da Oficina:** `<PLUGIN_DATA>/cola.json` (`{ "path": "~/Projetos/01_dev-systems/oficina-skills/catalogo.json" }`).
- **Atalhos pessoais:** `<PLUGIN_DATA>/shortcuts.json` (lista de `{ "id", "label", "prompt", "category" }`).

## Arquitetura, Ferramentas MCP e Invariantes

### Arquitetura do Bundle Runtime

| Caminho | Função |
|---|---|
| `plugin.json` | Manifesto Antigravity (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts`). |
| `assets/logo.svg` | Ícone vetorial quadrado (`128x128`, fundo transparente, alto contraste claro/escuro). |
| `assets/spritesheets/` | Tiras horizontais WebP a `8 fps` + `manifest.json` das 6 skins, carregadas sob demanda. |
| `hooks.json` | Liga `SessionStart`, `PreInvocation`, `PostToolUse` e `Stop` a `hooks/dispatch.py` (modo observacional). |
| `mcp_config.json` | Registra o servidor stdio `brainiact` (`server/mcp_server.py --data-dir ${PLUGIN_DATA}`). |
| `core/` | Estado multi-sessão (`state.py`), medidor de contexto (`context_meter.py`), Cofre/Dream (`memory.py`), Cola (`cola.py`), timers/agenda (`agenda.py`) e compatibilidade Windows/POSIX (`platform_compat.py`). |
| `hooks/dispatch.py` | Dispatcher síncrono *fail-open* em Python stdlib (`< 50 ms`, sempre retorna JSON válido com saída `0`). |
| `server/mcp_server.py` | Servidor MCP App puro em Python stdlib (JSON-RPC 2.0 NDJSON, `PROTOCOL_VERSION = "2025-03-26"`). |
| `skills/triz/SKILL.md` | Skill on-demand `triz` (IFR + 4 Princípios de Separação). |
| `ui/dist/index.html` | UI compilada (`< 1 MiB`, 6 skins WebP + atlas 8 poses + arcos SVG + Kubai Icons + Web Audio). |

### Ferramentas MCP

- **Visível no modelo (`entrypoint`):** `open_brainiact` (`aux_pane` e `global`).
- **Exclusivas da UI (`visibility: ["app"]`):** `app_poll_state`, `app_read_context_breakdown`, `app_set_prefs`, `app_clear_bug_lock`, `app_manage_timers`, `app_manage_agenda`, `app_read_memory`, `app_capture_note`, `app_read_cola`, `app_open_folder` e `app_get_mascot_atlas`.

### Invariantes de Segurança e Blindagem Windows

- **Hooks 100% observacionais e *fail-open*:** `hooks.json` não registra `PreToolUse` (no Antigravity, `PreToolUse` exige `"decision"` explícito sem passthrough `{}`), preservando integralmente as permissões nativas do usuário; `Stop` nunca emite `continue: true`.
- **Sem `rules/AGENTS.md`:** o plugin não injeta regras implícitas no prompt de sistema quando desligado.
- **Cofre e Dream em leitura segura:** `Wiki/`, `Raw/_pending.md` e `MEMORY.md` nunca são modificados; capturas criam arquivos exclusivos via `os.O_CREAT | os.O_EXCL`.
- **Escrita atômica Windows-safe (`atomic_json_save`):** gravação temporária no mesmo diretório com `os.replace` e *backoff* exponencial de 5 tentativas para `WinError 32/5`, sem limpar formulários da UI em falha de gravação.
- **Concorrência sem race e datas locais:** `PollCoordinator` + `RequestQueue` com *fencing* por geração na troca de sessão; datas ISO em horário local (`formatLocalIsoDate`) sem drift após 21h em `UTC-3`.
- **Separação Runtime vs. Dev:** `scripts/sync_plugin.py` exclui `tests/`, `ar-board/`, `00_geral/`, `docs/`, `scripts/`, `assets/readme/`, `ui/node_modules/`, `ui/src/` e `__pycache__/`.

### Desenvolvimento, Testes e Rebuild das Artes

```bash
# Suíte completa Python (estado, hooks, contexto, memória, agenda, empacotamento)
python -m unittest discover -s tests -p "test_*.py" -v

# Testes de empacotamento e sync
python -m unittest tests/test_packaging.py -v

# Testes da UI (Vitest + comportamento + TypeScript + build singlefile)
cd ui && npm test && npm run build

# Regerar vitrines WebP e ilustrações SVG animadas deste README
python assets/readme/build_vitrine_webp.py
node assets/readme/build-readme-svgs.mjs
```

## Como ele cresceu

O caranguejo saiu da palafita no mangue e foi ganhando blindagem orbital etapa por etapa:

<p align="center">
  <img src="assets/readme/evolucao.svg" alt="Evolução do Brainiact de v1.0 a v1.3: fundação e AR Board, mostradores e Kubai Icons, cockpit orbital, HEX Matrix com Cyber Crab e porte para o Claudin 0.9" width="100%">
</p>

| Fase | Data | O que mudou |
|---|---|---|
| `v1.0` Fundação & AR Board | `2026-11-22` | Hooks *fail-open*, servidor MCP App stdio, Cofre + Dream, Cola, Raio-X `/context`, Agenda sem drift, `triz`, 5 skins Toy-Art 2.5D e remoção de `PreToolUse` |
| `v1.1` Mostradores & Kubai | `2026-11-23` | Dials temáticos (`MOD_01`–`MOD_04`), gaveta recolhível sem scroll e 8 **Kubai Icons** coloridos |
| `v1.2` Cockpit Orbital | `2026-11-23` | Arcos SVG 60 fps em camadas, skin travada por conversa (`📌`), seletor de sessões e blindagem de concorrência |
| `v1.3` HEX Matrix & Porte | `2026-11-24` a `2026-11-28` | Interface HEX Matrix HUD, 6ª skin **Cyber Crab** (atlas de 8 poses), extração de tiras `8 fps` sob demanda via `app_get_mascot_atlas`, painel **Sobre** e porte das novidades para o **Claudin 0.9.0** |

## Limitações conhecidas

- A cota global da conta (`/usage`) não é exposta localmente pelo runtime; o painel informa essa restrição no Raio-X e mede uso real da sessão pelo `transcript.jsonl`.
- No entrypoint `global` (fora do `aux_pane`), `updateModelContext` não está disponível, então prompts e ações copiam para a área de transferência em vez de anexar pílula.
- Como os hooks rodam em modo estritamente observacional (sem `PreToolUse`), o estado `alert` para comandos destrutivos registra aviso tático sem bloquear ou substituir a confirmação nativa do Antigravity.
- Timers continuam válidos entre sessões via timestamp `ends_at_ms`, mas o bipe Web Audio (`880/440 Hz`) só toca com o painel aberto e áudio desbloqueado por interação do usuário.

## Status e Créditos

Em uso real desde `2026-11-22` (`manifesto 1.0.0`, UI `1.3.0`). A especificação inicial e os estudos visuais ficam em [`docs/`](docs/) e [`ar-board/`](ar-board/).

- [**Claudin (`two2dope/claud-in`)**](https://github.com/two2dope/claud-in) — projeto irmão no Claude Code Desktop, origem dos três princípios anti-ruído, da leitura de Cofre/Cola e do diálogo de mão dupla que levou o porte do Brainiact ao Claudin `0.9.0`.
- **Synapp** & **Navigator** — base da telemetria Python *fail-open* e da suíte cognitiva modular (`ADHD`, `PTS-STE` e `triz`).
- [**legends-claude**](https://github.com/leolegends/legends-claude) (de `leolegends`, MIT) — inspiração original na conversa com o Claudin sobre mostrar a frota de subagentes em tempo real.
- **Kubai Icons** (`Kubai087`, Kubai Icons License em `ui/src/icons/`) — motor e geometria dos 8 ícones vetoriais em camadas com morph no hover.
- **AR Board + Google Flow** — curadoria das 6 skins 2.5D/3D e extração dos spritesheets transparentes.
- **Mangue Beat** — o manifesto *Caranguejos com cérebro* (Fred Zero Quatro, 1992) e Chico Science & Nação Zumbi seguem como raiz estética e conceitual.

---

Licença [MIT](LICENSE). © 2026 two2Dope
