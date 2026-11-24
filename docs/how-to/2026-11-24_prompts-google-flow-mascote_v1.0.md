# Prompts Calibrados — Google Flow (Veo) & Nano Banana Pro para Mascote Brainiact

Guia operacional para gerar novos clipes animados (Rota 1) ou folhas de poses em grade `4×2` (Rota 2) mantendo silhueta, proporção, âncora de skin e recorte limpo para spritesheet WebP (`< 1 MiB`).

---

## 1. Regras Mestras de Estilo & Chroma-Key Lock

Cole ou anexe a imagem-âncora da skin (`ar-board/previews/estilo-3-toy-*.png` ou `ui/src/assets/skins.ts`) sempre que o gerador permitir **Image-to-Video / Reference Image** e respeite estes 5 bloqueios:

1. **Fundo sólido uniforme:** Studio chroma-key green `#00B140` plano, sem vinheta, sem sombra projetada no chão, sem reflexo de piso e sem partículas atingindo as bordas da imagem.
2. **Câmera estática frontal (`0°`):** Zero zoom, zero pan, zero rotação de câmera e zero profundidade de campo desfocando bordas.
3. **Margem mínima de segurança (`12%`–`15%`):** Mascote 100% contido dentro do quadro; efeitos (hologramas, orbes, faíscas) devem orbitar próximos ao casco/garras sem encostar nas bordas.
4. **Silhueta & Materiais Toy-Art (Estilo 3):** Caranguejo robótico compacto (`chibi/toy-art`) com cúpula de vidro, cérebro visível, garras articuladas e 4 patas frontais visíveis.
5. **Proteção de cor verde (MilSpec Radar):** Na skin `milspec-radar` (verde-oliva), mantenha o corpo bem escuro/dessaturado (`olive drab #2d3a2a`) e prefira efeitos âmbar/esmeralda contidos; se houver vazamento de chave verde, use fundo `#FF00FF` (magenta-key) e ajuste `--hue-min / --hue-max` ou rode sem chroma em fundo escuro único.

---

## 2. Rota 1 — Google Flow (Veo Video Loops em Chroma-Key)

> **Parâmetros recomendados no Google Flow:** Aspect `16:9` ou `1:1` · Câmara `Static / Tripod` · Anexar a imagem da skin desejada como *First Frame / Character Reference* · Gerar de `4s` a `8s` em loop limpo.

### Clipe 1 — `idle` (Respiração / Prontidão)
```text
Front-facing static camera shot on a completely flat, solid uniform #00B140 chroma-key green studio background, no floor, no cast shadows, no vignette. Keep the exact stylized toy-art cybernetic brain-crab mascot centered with generous 15% empty green margin around all sides. Subtle seamless looping idle animation: gentle rhythmic vertical hover-breathing of the glass dome, soft neural pulse inside the exposed brain, tiny idle micro-taps of the articulated front claws, blinking glowing eyes once calmly, returning cleanly to the exact starting pose. Crisp sharp edges, zero motion blur, zero camera movement.
```

### Clipe 2 — `work_holo` (Processamento / Tool Active)
```text
Front-facing static camera shot on a flat, uniform #00B140 chroma-key green background, no floor, no cast shadows. Keep the exact stylized toy-art cybernetic brain-crab mascot centered with 15% margin on all sides. Seamless loop: the mascot rapidly types and manipulates a compact translucent cyan holographic code ring floating directly in front of its claws, eyes focused intently, brain glowing brightly in sync with the hologram. Keep all holographic light elements tight near the mascot claws so nothing clips frame borders. Sharp focus, zero camera movement.
```

### Clipe 3 — `think_orb` (Raciocínio / Planejamento)
```text
Front-facing static camera shot on a flat, uniform #00B140 chroma-key green background, no floor, no shadows. Keep the exact stylized toy-art cybernetic brain-crab mascot centered with 15% margin. Seamless loop: the mascot tilts its domed head slightly while a compact glowing amber-gold energy orb gently orbits just above its right claw, illuminating the glass dome subtly while the eyes track the orb rhythmically. Clean silhouette edges, crisp studio lighting, zero camera movement.
```

### Clipe 4 — `success` (Entrega Concluída)
```text
Front-facing static camera shot on a flat, uniform #00B140 chroma-key green background, no floor, no shadows. Keep the exact toy-art cybernetic brain-crab mascot centered with 15% margin. Cheerful celebratory loop: the mascot raises both articulated claws triumphantly with happy glowing eyes, while 6 to 8 small bright sparkles pop softly right around the glass dome (strictly close to the mascot, never touching image edges), then settles smoothly back to neutral pose. Sharp edges, zero camera zoom.
```

### Clipe 5 — `boop` (Interação / Clique no Mascote)
```text
Front-facing static camera shot on a flat, uniform #00B140 chroma-key green background, no floor, no shadows. Keep the exact toy-art cybernetic brain-crab mascot centered with 15% margin. Playful tactile reaction loop: the mascot reacts with a quick cute squash-and-bounce hop in place, blinks wide surprised eyes, snaps both front claws softly once, and settles smoothly back to idle stance. Zero green reflections on dark armor, zero camera shake.
```

### Clipe 6 — `error_alert` (Bug Lock / Atenção Crítica)
```text
Front-facing static camera shot on a flat, uniform #00B140 chroma-key green background, no floor, no shadows. Keep the exact toy-art cybernetic brain-crab mascot centered with 15% margin. Alert defensive loop: the mascot lowers its chassis slightly in guard stance, raises both claws defensively, eyes pulse warning amber-crimson in a tight steady rhythm, small warning ring pulses near the dome top without touching frame borders. Clean crisp silhouette, zero smoke, zero green spill.
```

### Ingestão automática pós-download
Depois de baixar o `.mp4` gerado pelo Google Flow para `assets/`, extraia todos os clipes, contact-sheet e laboratório com:

```powershell
python scripts/extract_mascot_spritesheet.py `
  --video "assets/meu-clipe-flow.mp4" `
  --out-dir "ar-board/spritesheets" `
  --frame-size 160 --fps 8 --quality 78 `
  --clips "idle=0.5:1.6,work_holo=2.5:2.0,think_orb=5.0:1.6,success=7.0:1.6"
```

---

## 3. Rota 2 — Nano Banana Pro (`4×2` 8-Pose Keyframe Sheet por Skin)

Use esta rota quando quiser gerar **8 poses distintas em uma única imagem `16:9`** para recortar em spritesheet de poses-chave sem depender de vídeo.

### Prompt Mestre `4×2` (Anexar imagem da skin alvo)
```text
Create a clean 4 columns by 2 rows (4x2) character keyframe sprite sheet on a completely flat, solid uniform #00B140 chroma-key green background. NO grid lines, NO borders, NO text labels, NO drop shadows on ground. Maintain strict identical character scale, front-facing studio toy-art rendering, and exact proportions of the attached Brainiact crab-brain mascot across all 8 cells, perfectly centered in each cell with 15% empty green margin:
Row 1 (Left to Right):
1. Neutral idle stance, calm glowing eyes.
2. Deep breath hover pose, glass dome slightly raised, brain glowing brighter.
3. Left-tilt thinking pose, one claw raised beside dome with small orb.
4. Working pose, both claws forward typing on compact translucent holographic code ring.
Row 2 (Left to Right):
5. Processing surge pose, bright cyan/accent ring under dome, focused narrow eyes.
6. Happy success pose, both claws lifted joyfully, happy arched eyes, small tight sparkles.
7. Cute surprised boop pose, compact squash bounce, wide bright eyes.
8. Alert guard pose, claws defensive in front, warning eye glow.
Crisp sharp silhouettes, zero anti-aliasing halo, consistent front studio lighting across all 8 cells.
```

### Adaptação por Skin (anexar referência + acrescentar o bloco da skin)

| Skin | Bloco de Material & Paleta (acrescentar ao Prompt Mestre) | Observação de Contraste |
| :--- | :--- | :--- |
| **`brainiact-neon`** | Matte carbon-fiber & gunmetal chassis, clear glass dome, glowing amber-orange/magenta brain convolutions, `#00F0FF` cyan holographic accents. | Base oficial já validada no lab. |
| **`aero-glass`** | Glossy ceramic pearl-white & brushed silver-aluminum shell, frosted sky-blue glass visor, luminous cobalt-aqua brain, crisp `#38BDF8` ice-blue prism accents. | Verificar recorte no fundo claro `#f8fafc`. |
| **`milspec-radar`** | Matte dark olive-drab `#2A3528` tactical armor, smoked amber-tint dome, warm `#FF9D00` tactical radar ring & emerald telemetry core (keep chassis dark desaturated olive, distinct from `#00B140` green screen). | Conferir se `--hue-min 44 --hue-max 80` preserva o verde-oliva escuro. |
| **`obsidian-gold`** | Satin obsidian black armor with brushed 24k champagne-gold trim, warm violet-gold glowing brain, `#F59E0B` gold particle accents. | Excelente contraste no chroma `#00B140`. |
| **`industrial`** | Brushed raw steel & weathered safety-amber yellow chassis panels, copper rivets, thick industrial dome, `#FB923C` warm orange spark accents. | Atenção para amarelo não vazar no canal verde se `--hue-min < 34`. |
| **`cyber-crab`** | Matte amber-gold (`#FE9D00`) & dark titanium-gunmetal hexagonal armored carapace, glowing `#00F0FF` cyan biomechanical seams and visor optics, **NO glass dome** (fully opaque shell). | Silhueta 100% opaca — candidata ideal para recorte limpo em chroma `#00B140`. |

### Prompt dedicado de pose única — `cyber-crab` Blindado (gerador externo `#FFFFFF` / `#00B140`)
```text
Square 1:1 stylized toy-art 3D render of a compact tactical armored cybernetic crab mascot centered with 15% empty margin on a completely flat solid pure #FFFFFF white studio background (swap to #00B140 for Google Flow video). NO glass dome: fully opaque brushed amber-gold (#FE9D00) and dark titanium-gunmetal hexagonal armor carapace, glowing #00F0FF cyan biomechanical seams and quad tactical visor optics, two heavy articulated front pincer claws and 4 armored legs grounded symmetrically. Zero cast shadows, zero floor, zero text, zero UI overlays.
```

---

## 4. Orçamento & Arquitetura no Bundle (`< 1 MiB`)

- **Teto rígido do plugin (`scripts/sync_plugin.py`):** `mcp-app.html <= 1.048.576 bytes (1 MiB)`.
- **Meta para spritesheet:** `160×160 px` por frame, `8 fps`, `WebP quality=78` (tira horizontal `<clip>.webp`).
- **Estratégia recomendada na V1.3:**
  - Skin padrão (`brainiact-neon`) ou fallback estático no `mcp-app.html` (~260 KB para 5 clipes de tira contínua).
  - Demais skins animadas servidas **sob demanda via MCP** (`app_get_mascot_atlas(skin)`), mantendo o HTML inicial leve independentemente de quantas skins animadas forem adicionadas.
