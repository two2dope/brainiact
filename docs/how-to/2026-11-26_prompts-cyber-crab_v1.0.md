# Prompts Cyber Crab — Google Flow (Veo) & Nano Banana Pro

Guia exclusivo da 6ª skin `cyber-crab` (carapaça 100% opaca). Âncora: `ar-board/previews/Tactical_cybernetic_crab_mascot.jpg`. Substitui a entrada `cyber-crab` de `2026-11-24_prompts-google-flow-mascote_v1.0.md`.

## 1. Regras (aprendidas na prática)

1. **Vocabulário banido nos prompts:** `brain`, `Brainiact`, `dome`, `glass`, `transparent`, `translucent`, `visor glass`. Negar também induz (`no dome` cria cúpula). Descreva só o que existe.
2. **Também evitar** (geraram "infantilização"): `cute`, `happy`, `smile`, `mouth`, `halo`, `aura`, `crown`, `cartoon`, `chibi`, `kawaii`, `wide eyes`. Emoção = só intensidade de luz e postura.
3. **Anatomia travada** (descrita em positivo, igual à âncora): carapaça hexagonal baixa e larga, 2 antenas curtas no topo, 4 luzes ciano frontais (2 maiores, 2 menores), 2 garras pesadas frontais, **exatamente 4 patas visíveis (2 de cada lado)**, ponteiras das patas amber-gold iguais às da âncora.
4. **Fundo:** cor pura, chroma verde, plana. **Não escreva o código hex no prompt** (o clipe `#21` anterior imprimiu "00B140" na imagem). Configure a cor na ferramenta/imagem de referência.
5. **Câmera:** estática, frontal, sem zoom/pan; mascote com 15% de margem; efeitos ciano colados ao corpo.
6. **Sem sombra no chão, sem texto, sem UI.** Corpo amber/titânio já contrasta com o verde; não usar tons verdes nos efeitos.
7. Anexar a âncora como *First Frame / Character Reference* em todo clipe.

## 2. Bloco-base (colar no início de todo prompt)

```text
Static front-facing camera, tripod, no zoom. Compact armored tactical crab robot exactly matching the reference image: low wide hexagonal plated carapace in matte amber-gold and dark titanium gunmetal, two short antennas on top, four small cyan light optics on the front plate, exactly two heavy articulated front pincers (one left, one right, the count stays two even when raised), two short stubby antennas with round amber tips, exactly four visible legs with amber-gold tips, thin cyan light seams between plates. Solid flat pure chroma-key green background, no floor, no ground shadow, no text. Robot centered with 15% empty margin on every side. Sharp edges, no motion blur.
```

## 3. Clipes (Rota 1 — Flow, 4–8 s, loop)

Cada prompt = bloco-base + frase abaixo.

| Clipe | Frase de ação |
| :--- | :--- |
| `idle` | `Seamless idle loop: the carapace rises and lowers very slightly as if breathing, cyan seams pulse softly once, the pincers make a tiny slow open-close, the antennas twitch once, then return exactly to the starting pose.` |
| `work_holo` | `Seamless working loop: both pincers move quickly in front of the body as if typing on a compact cyan light-ring projection floating just in front of the pincers, the four front optics brighten and flicker in rhythm, seams pulse faster. Projection stays close to the body.` |
| `think_orb` | `Seamless thinking loop: the body leans slightly left, the right pincer lifts a little while a small amber-gold energy orb orbits close to the pincer tip, optics dim to narrow bars and track the orb, then return to the starting pose.` |
| `success` | `Short celebration loop (4–5 s): the left pincer and the right pincer rise high and open wide, still exactly two pincers, body lifts slightly, cyan seams flash bright once, six small cyan sparks pop close to the carapace, then settle back to the starting pose.` |
| `boop` | `Quick reaction loop: body squashes down and hops once in place, the two pincers snap shut once, optics flash brighter for a moment, then settle back to the starting pose.` |
| `error_alert` | `Alert loop: body lowers into a guard stance, both pincers close and cross in front of the body, front optics and seams shift from cyan to amber-red and pulse in a steady rhythm, then return to the starting pose.` |

## 4. Folha 4×2 (Rota 2 — Nano Banana Pro)

```text
Create a clean 4 columns by 2 rows character pose sheet on a solid flat pure chroma-key green background. No grid lines, no borders, no text, no ground shadows. Keep the identical armored tactical crab robot from the reference image in all 8 cells: same scale, same colors, exactly four visible legs, two heavy pincers, four cyan front optics, two top antennas; centered in each cell with 15% empty margin. Front-facing studio 3D render, same lighting in every cell.
Row 1: 1) neutral idle stance. 2) body raised slightly, seams glowing brighter. 3) leaning left, right pincer lifted beside the body with a small amber-gold energy orb. 4) both pincers forward typing on a compact cyan light-ring projection.
Row 2: 5) processing surge, seams and optics at maximum cyan brightness, optics narrowed. 6) both pincers raised high and open, small cyan sparks close to the body. 7) squashed low mid-hop, pincers snapped shut. 8) guard stance, pincers crossed in front, optics and seams amber-red.
Crisp silhouettes, no outline halo.
```

## 5. Checklist de revisão (reprovar o clipe se falhar)

- [ ] Sem cúpula, vidro, cérebro ou qualquer volume translúcido.
- [ ] Sem boca, sorriso ou olhos arredondados "fofos"; só as 4 luzes ciano.
- [ ] Sem auréola, arco ou anel acima do corpo.
- [ ] Exatamente 2 pares de patas visíveis + 2 pinças, **sem terceira pinça ao erguer** (conferir o pico do gesto).
- [ ] Mesmo design em todos os frames (sem mudança de cor ou de número de membros).
- [ ] Projeção/anel ciano abaixo dos olhos, nunca sobre o rosto.
- [ ] Cores da âncora (amber-gold + titânio + ciano); sem vazamento verde.
- [ ] Sem texto/hex na imagem; efeitos a ≥10% da borda.

## 6. Ingestão

```powershell
python scripts/extract_mascot_spritesheet.py --video "assets/cyber-crab-idle.mp4" --out-dir "ar-board/spritesheets/cyber-crab" --frame-size 160 --fps 8 --quality 78 --clips "idle=0.5:1.6"
```

Validar no `ar-board/mascot-spritesheet-lab.html` antes de integrar na UI.
