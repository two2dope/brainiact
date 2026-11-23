---
name: triz
description: Aplica princípios de Resolução de Problemas Inventivos (TRIZ) e Resultado Final Ideal (IFR) sob demanda para arquitetura de software, remoção de contradições técnicas e refatoração enxuta. Invoque apenas quando o usuário pedir análise TRIZ, IFR ou resolução de contradição — nunca dispara automaticamente nem conflita com /goal ou outras skills.
---

# Brainiact TRIZ (`triz`)

O **TRIZ** (Teoria da Resolução de Problemas Inventivos) resolve contradições técnicas sem aceitar concessões degradantes (*trade-offs* preguiçosos). Esta skill é **exclusivamente on-demand**: aplique-a apenas quando explicitamente invocada pelo usuário ou pelo prompt sugerido, sem interferir em `/goal` ou no fluxo padrão de outras skills.

## Quando Invocar

- Quando o usuário pedir explicitamente: *"analise via TRIZ"*, *"use a skill triz"*, *"qual o IFR?"* ou *"como resolver essa contradição técnica?"*.
- Durante decisões arquiteturais ou refatorações em que melhorar um parâmetro (ex.: latência, isolamento, riqueza visual) degrada outro (ex.: simplicidade, tamanho do bundle, uso de memória).

## 1. Resultado Final Ideal (IFR — Ideal Final Result)

> *"O sistema ideal é aquele cuja função é entregue perfeitamente sem que o próprio sistema precise existir."*

### Pergunta Reguladora

Antes de adicionar uma nova camada, dependência, daemon ou abstração:

> **"Como esta função seria entregue sem adicionar nenhum código ou infraestrutura nova?"**

1. Já existe um recurso nativo, convenção da plataforma ou biblioteca já instalada que resolve o problema?
2. O dado ou estado já existe em outro artefato e pode ser derivado por leitura em vez de duplicado?
3. Se novo código for inevitável, mantenha a superfície mínima, coesa e reversível.

## 2. Resolução de Contradições Técnicas

Uma contradição técnica ocorre quando **melhorar o Parâmetro A prejudica o Parâmetro B**. Em vez de aceitar um meio-termo ruim, aplique os **4 Princípios de Separação** do TRIZ:

1. **Separação no Tempo**:
   - Execute trabalho pesado antes ou depois do caminho crítico (ex.: pré-compilar bundle inline em build-time para leitura O(1) no servidor; postergar limpeza ou telemetria fora do caminho síncrono).
2. **Separação no Espaço**:
   - Isole responsabilidades conflitantes em fronteiras distintas (ex.: hooks rápidos e fail-open escrevendo em `${PLUGIN_DATA}`, UI interativa isolada em iframe sandboxed, memória do Cofre em Read-Only separado de `Raw/Notas/`).
3. **Separação entre as Partes e o Todo**:
   - Mantenha módulos individuais mínimos e independentes, compondo capacidades complexas via contratos simples (JSON-RPC, snapshots versionados, pipeline explícito).
4. **Separação sob Condição**:
   - Ative recursos, detalhes ou alertas apenas quando a condição real exigir (ex.: lazy loading de abas pesadas, curto-circuito por `mtime`, silêncio padrão até gatilhos de limiar ou trava cirúrgica).

## Formato de Saída Recomendado

Ao responder com análise `triz`:

1. **Contradição**: formule `Parâmetro A vs. Parâmetro B` em 1 frase.
2. **IFR**: responda à Pergunta Reguladora com a opção mais enxuta viável.
3. **Princípio(s) de Separação**: indique qual dos 4 princípios resolve o impasse e a mudança concreta proposta.
