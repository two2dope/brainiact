# Prompts Revisados — 5 Skins Brain-Crab (Flow, multi-referência)

Vale para `neon`, `industrial`, `milspec`, `obsidian` e `aero`. A `cyber-crab` tem guia próprio: `2026-11-26_prompts-cyber-crab_v1.0.md`.
Base da revisão: lote `assets/Br41n14c7/` (40 clipes) e folhas em `assets/Br41n14c7/_review/`.

## 1. Defeitos encontrados e correção

| Defeito | Onde apareceu | Correção no prompt |
| :--- | :--- | :--- |
| Auréola / arco / anel sobre a cúpula | #2 #4 #5 #11 #13 #23 #28–31 | Não citar `halo/ring/aura`. Dizer em positivo: `empty clear space above the dome, nothing floating above the head`. |
| Boca / sorriso | #13 | `smooth solid faceplate below the eyes` (sem citar `mouth` ou `smile`). |
| Olhos "fofos" ou que mudam de forma/cor | #2 #3 #11 #16 #22 #25 #28–31 | Olhos = `two narrow angular glowing slits, same shape and size in every frame`. Cor só muda no clipe de alerta. |
| Mais de 3 pares de patas | #0 #4 #17 #18 #26 #31 | `exactly three pairs of legs (six thin legs) plus two front pincers, nothing else`. |
| Patas/unhas douradas (obsidian) | #17 #18 | Ponteiras e garras em preto carbono fosco; ouro só em filetes finos nas ombreiras. |
| **Terceira pinça** ao levantar as garras | vários clipes (success/guard) | Fixar `exactly two front pincers (one left, one right)` na regra mestre e repetir nas ações com braço erguido. Não escrever "claws" no plural solto, nem "multiple". |
| Morph no meio do clipe (cor/membros mudam) | rodada 2: #4 #7 #8 | `identical design, colors and number of limbs in every frame`; clipes de 4–5 s. |
| Projeção holográfica cobrindo o rosto | rodada 2: #3 #11 | Projeção `in front of the pincers, below the eyes, never covering the face`. |
| Texto "00B140" na imagem | #21 | Não escrever hex no prompt nem na regra mestre. |
| Escudo/anel de energia em volta da cúpula | #22 #27 | Efeitos só na frente das garras, abaixo da cúpula. |
| `chibi` na regra mestre | regra atual | Trocar por `compact toy-art robot, serious tactical character`. |

## 2. Regra mestre (substituir no Flow; manter as 5 referências)

```text
Static front-facing camera, tripod, no zoom. Compact toy-art cybernetic crab robot with a clear glass dome showing a glowing brain on top of an armored body, serious tactical character. Anatomy locked: six legs in total, three on the left side and three on the right side, each leg clearly separated, plus exactly two front pincers (one left, one right); each pincer is a single claw with two fingers and the count stays two even when the arms are raised. The character keeps the identical design, colors and number of limbs in every frame. Eyes are two narrow angular glowing slits, same shape and size in every frame. Smooth solid faceplate below the eyes. Empty clear space above the dome, nothing floating above the head. Solid flat pure chroma-key green background, no floor, no ground shadow, no text anywhere. Robot centered with 15% empty margin on every side, effects stay close to the body and below the dome. Sharp edges, no motion blur.
```

Notas: removi `#00B140`, `chibi`, as regras de `hue-min/max` e a de `MilSpec Radar` (viram bloco por skin, abaixo). Se o Flow aceitar, mantenha as 5 referências na regra; cada prompt escolhe uma.

## 3. Seletor de referência (primeira linha de todo prompt)

Com várias referências, o gerador mistura. Sempre abrir o prompt com:

```text
Use ONLY the reference image whose [COR] dome brain matches; ignore the other reference images for colors and materials.
```

| Skin | `[COR]` | Bloco de material (colar depois do seletor) |
| :--- | :--- | :--- |
| `neon` | cyan-magenta | `Matte carbon-fiber gunmetal body, thin cyan light seams, amber-orange eyes.` |
| `aero` | blue | `Glossy pearl-white and brushed aluminum body with ice-blue seams, cobalt-aqua brain, pale cyan eyes.` |
| `milspec` | green | `Matte dark olive-drab armor, smoked dome, emerald brain, amber eyes. Body stays dark and desaturated.` |
| `obsidian` | purple | `Satin black carbon armor, violet brain. All leg tips and pincers matte black carbon fiber; gold only as thin trim lines on the shoulder plates; amber eyes.` |
| `industrial` | orange | `Brushed raw steel body with weathered safety-yellow panels, copper rivets, orange brain, amber eyes.` |

## 4. Ações (as 5 cenas; anexar depois do bloco da skin)

| Cena | Ação |
| :--- | :--- |
| 1 `idle` | `Seamless loop: body rises and lowers slightly as if breathing, brain pulses softly once, pincers make a tiny slow open-close, then return exactly to the starting pose.` |
| 2 `work_holo` | `Seamless loop: pincers move quickly in front of the body typing on a small cyan code projection floating just in front of the pincers, brain brightens in rhythm. Projection stays below the dome.` |
| 3 `think_orb` | `Seamless loop: body leans slightly left, right pincer lifts while a small amber energy orb orbits close to the pincer tip, eyes narrow and follow the orb, then return to the starting pose.` |
| 4 `success` | `Short loop (4–5 s): the left pincer and the right pincer rise high and open, still exactly two pincers, body lifts slightly, brain flashes brighter once, six small sparks pop close to the body, then settle to the starting pose.` |
| 5 `error_alert` | `Loop: body lowers into a guard stance, both pincers close in front of the body, eyes and brain shift to amber-red and pulse steadily, then return to the starting pose.` |

Prompt final = seletor + bloco da skin + ação (a regra mestre já vai embutida no Flow).

## 5. Quais skins rodar de novo

Associação por cor do cérebro (confirme se `neon` = ciano e `aero` = azul na ordem das miniaturas).

| Skin | Clipes com defeito | Rodar de novo | Manter |
| :--- | :--- | :--- | :--- |
| `obsidian` (roxo) | #0 patas, #17 #18 unhas douradas, #23 auréola | [ ] cena 1, [ ] cena 2, [ ] cena 4, [ ] cena 5 | #3, #12, #21 (revisar olhos) |
| `industrial` (laranja) | #2 #11 #31 auréola | [ ] cena 5 (guard) e [ ] toda cena com auréola | #9, #20, #24, #33, #35 |
| `milspec` (verde) | #5 auréola, #14 patas, #22 e #27 escudo/anel | [ ] cena 4, [ ] cena 5, [ ] cena 2 | #8, #36, #39 |
| `neon` (ciano) | #4 auréola e patas extras, #13 boca e auréola, #28–30 auréola/arco | [ ] cena 4, [ ] cena 5 | #6, #10, #32, #34 |
| `aero` (azul) | #16 #25 olhos arredondados, #37 e #38 a confirmar | [ ] cena 1 e [ ] cena 4 (se confirmado) | #15, #25 (rever olhos) |

Resumo: **obsidian** e **milspec** voltam inteiras para a fila; **industrial**, **neon** e **aero** só nas cenas de guarda/vitória e nos clipes com auréola ou boca.

## 6. Checklist de aceite

- [ ] Exatamente 3 patas de cada lado (6 no total) + 2 pinças, **também com as garras erguidas** (conferir o frame do pico do gesto; sem terceira pinça).
- [ ] Nada acima da cúpula (sem auréola, arco ou anel).
- [ ] Sem boca; olhos sempre em fenda, mesma forma.
- [ ] Obsidian sem patas ou unhas douradas.
- [ ] Sem texto na imagem; efeitos a ≥10% da borda.
- [ ] Cor do cérebro e do corpo iguais à referência da skin escolhida.
