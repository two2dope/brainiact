import { getSkinAsset } from "../assets/skins.ts";
import type { PollSnapshot } from "../bridge/mcpClient.ts";

export interface MascotStageCallbacks {
  onInvestigate: (prompt: string) => void;
  onClearBugLock: () => void;
}

function parseContextThresholds(preset: string): { warn: number; critical: number } {
  if (!preset || preset === "off") {
    return { warn: Number.POSITIVE_INFINITY, critical: Number.POSITIVE_INFINITY };
  }
  const nums = preset
    .split("/")
    .map((part) => Number.parseFloat(part.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) {
    return { warn: 50, critical: 85 };
  }
  return {
    warn: nums[0],
    critical: nums[nums.length - 1],
  };
}

export function resolveBubbleDisplay(snapshot: PollSnapshot): {
  visible: boolean;
  text: string;
} {
  const syn = snapshot.synaptic;
  const state = syn?.state || "idle";
  const mode = (snapshot.prefs?.silence_mode || "normal").toLowerCase();
  const { warn, critical } = parseContextThresholds(
    snapshot.prefs?.context_preset || "50/70/85",
  );
  const pct = Number(snapshot.context_pct || 0);
  const isCriticalError = state === "bug_lock" || state === "alert" || Boolean(syn?.error_lock);

  const rawParts: string[] = [];
  if (syn?.detail) {
    rawParts.push(syn.detail);
  } else if (syn?.label) {
    rawParts.push(syn.label);
  }
  if (syn?.tool && syn?.target) {
    rawParts.push(`${syn.tool}: ${syn.target}`);
  } else if (syn?.tool) {
    rawParts.push(syn.tool);
  }
  const fallbackText = rawParts.join(" · ") || "Aguardando comando";

  if (mode === "pausa" || mode === "silencio") {
    if (isCriticalError) {
      return {
        visible: true,
        text: snapshot.last_error || fallbackText,
      };
    }
    if (pct >= critical) {
      return {
        visible: true,
        text: `Contexto crítico em ${pct.toFixed(0)}% — considere /compact`,
      };
    }
    return { visible: false, text: "" };
  }

  if (mode === "foco") {
    const isRelevantState =
      isCriticalError || state === "think" || state === "harmonic_success";
    if (isRelevantState) {
      return {
        visible: true,
        text: state === "bug_lock" && snapshot.last_error ? snapshot.last_error : fallbackText,
      };
    }
    if (pct >= warn) {
      return {
        visible: true,
        text: `Contexto em ${pct.toFixed(0)}% (${snapshot.model_name || "sessão"})`,
      };
    }
    return { visible: false, text: "" };
  }

  // normal
  return {
    visible: true,
    text: state === "bug_lock" && snapshot.last_error ? snapshot.last_error : fallbackText,
  };
}

function buildInvestigatePrompt(snapshot: PollSnapshot): string {
  const pieces: string[] = ["Investigue a trava bug_lock atual na sessão."];
  if (snapshot.last_error) {
    pieces.push(`Último erro: ${snapshot.last_error}`);
  }
  if (snapshot.last_cmd) {
    pieces.push(`Último comando: ${snapshot.last_cmd}`);
  }
  if (snapshot.last_file) {
    pieces.push(`Último arquivo: ${snapshot.last_file}`);
  }
  if (snapshot.synaptic?.target) {
    pieces.push(`Alvo: ${snapshot.synaptic.target}`);
  }
  return pieces.join(" ");
}

export class MascotStage {
  private readonly root: HTMLElement;
  private readonly spriteEl: HTMLImageElement;
  private readonly pillLabelEl: HTMLElement;
  private readonly bubbleEl: HTMLElement;
  private readonly bugBarEl: HTMLElement;
  private readonly bugMsgEl: HTMLElement;
  private latestSnapshot: PollSnapshot | null = null;
  private currentSkinSrc = "";

  constructor(container: HTMLElement, callbacks: MascotStageCallbacks) {
    this.root = document.createElement("section");
    this.root.className = "mascot-card";
    this.root.setAttribute("aria-label", "Palco do Mascote Sináptico");

    const arena = document.createElement("div");
    arena.className = "mascot-arena";

    const glow = document.createElement("div");
    glow.className = "mascot-glow";
    glow.setAttribute("aria-hidden", "true");

    const svgNS = "http://www.w3.org/2000/svg";
    const backSvg = document.createElementNS(svgNS, "svg");
    backSvg.setAttribute("class", "orbital-layer orbital-layer-back");
    backSvg.setAttribute("viewBox", "0 0 240 240");
    backSvg.setAttribute("aria-hidden", "true");
    backSvg.innerHTML = `
      <g class="orbital-ring-outer" fill="none" stroke="var(--synaptic-color)" stroke-linecap="round">
        <circle cx="120" cy="120" r="106" stroke-width="1.6" stroke-opacity="0.32" stroke-dasharray="36 18 10 18" />
        <path d="M 38 64 A 100 100 0 0 1 182 40" stroke-width="2.4" stroke-opacity="0.8" />
        <path d="M 202 174 A 100 100 0 0 1 58 200" stroke-width="2" stroke-opacity="0.55" />
      </g>
      <g class="orbital-ring-inner" fill="none" stroke="var(--skin-secondary)" stroke-linecap="round">
        <circle cx="120" cy="120" r="88" stroke-width="1.3" stroke-opacity="0.38" stroke-dasharray="18 14 4 14" />
        <circle cx="120" cy="32" r="2.8" fill="var(--synaptic-color)" stroke="none" />
        <circle cx="120" cy="208" r="2.2" fill="var(--skin-secondary)" stroke="none" />
      </g>
      <g class="orbital-pulse" fill="none" stroke="var(--synaptic-color)">
        <circle cx="120" cy="120" r="72" stroke-width="1.2" stroke-opacity="0.4" />
      </g>
      <g class="orbital-aura" fill="none" stroke="var(--synaptic-color)">
        <circle cx="120" cy="120" r="97" stroke-width="2.2" stroke-opacity="0.55" stroke-dasharray="6 10" />
      </g>
    `;

    const frontSvg = document.createElementNS(svgNS, "svg");
    frontSvg.setAttribute("class", "orbital-layer orbital-layer-front");
    frontSvg.setAttribute("viewBox", "0 0 240 240");
    frontSvg.setAttribute("aria-hidden", "true");
    frontSvg.innerHTML = `
      <g class="orbital-scanline">
        <line x1="42" y1="120" x2="198" y2="120" stroke="var(--synaptic-color)" stroke-width="2.2" stroke-opacity="0.9" />
      </g>
      <g class="orbital-reticle" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round">
        <path d="M 52 72 L 52 52 L 72 52" />
        <path d="M 168 52 L 188 52 L 188 72" />
        <path d="M 188 168 L 188 188 L 168 188" />
        <path d="M 72 188 L 52 188 L 52 168" />
        <line x1="120" y1="26" x2="120" y2="42" />
        <line x1="120" y1="198" x2="120" y2="214" />
        <line x1="26" y1="120" x2="42" y2="120" />
        <line x1="198" y1="120" x2="214" y2="120" />
      </g>
    `;

    this.spriteEl = document.createElement("img");
    this.spriteEl.className = "mascot-sprite";
    this.spriteEl.width = 126;
    this.spriteEl.height = 126;
    this.spriteEl.alt = "Mascote Brainiact";

    arena.append(glow, backSvg, this.spriteEl, frontSvg);

    const statusRow = document.createElement("div");
    statusRow.className = "mascot-status-row";
    const pill = document.createElement("div");
    pill.className = "synaptic-pill";
    const dot = document.createElement("span");
    dot.className = "synaptic-dot";
    this.pillLabelEl = document.createElement("span");
    pill.append(dot, this.pillLabelEl);
    statusRow.append(pill);

    this.bubbleEl = document.createElement("div");
    this.bubbleEl.className = "speech-bubble";

    this.bugBarEl = document.createElement("div");
    this.bugBarEl.className = "bug-lock-bar";
    this.bugBarEl.hidden = true;

    this.bugMsgEl = document.createElement("span");
    this.bugMsgEl.className = "bug-lock-msg";

    const bugActions = document.createElement("div");
    bugActions.className = "bug-lock-actions";

    const investigateBtn = document.createElement("button");
    investigateBtn.type = "button";
    investigateBtn.className = "btn btn-primary";
    investigateBtn.textContent = "Investigar";
    investigateBtn.addEventListener("click", () => {
      if (this.latestSnapshot) {
        callbacks.onInvestigate(buildInvestigatePrompt(this.latestSnapshot));
      }
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "btn btn-danger";
    clearBtn.textContent = "Limpar";
    clearBtn.addEventListener("click", () => {
      callbacks.onClearBugLock();
    });

    bugActions.append(investigateBtn, clearBtn);
    this.bugBarEl.append(this.bugMsgEl, bugActions);

    this.root.append(arena, statusRow, this.bubbleEl, this.bugBarEl);
    container.append(this.root);
  }

  update(snapshot: PollSnapshot): void {
    this.latestSnapshot = snapshot;
    const skinMeta = getSkinAsset(snapshot.skin || snapshot.prefs?.skin);
    if (this.currentSkinSrc !== skinMeta.src) {
      this.currentSkinSrc = skinMeta.src;
      this.spriteEl.src = skinMeta.src;
      this.spriteEl.alt = `Mascote Brainiact (${skinMeta.name})`;
    }

    const syn = snapshot.synaptic;
    const state = syn?.state || "idle";
    const isErrorLock = state === "bug_lock" || Boolean(syn?.error_lock);

    this.root.dataset.synaptic = state;
    this.root.dataset.errorLock = isErrorLock ? "true" : "false";

    this.pillLabelEl.textContent = syn?.label || "STANDBY CÓSMICO";

    const bubble = resolveBubbleDisplay(snapshot);
    this.bubbleEl.hidden = !bubble.visible;
    if (bubble.visible) {
      this.bubbleEl.textContent = bubble.text;
      this.bubbleEl.title = bubble.text;
    }

    this.bugBarEl.hidden = !isErrorLock;
    if (isErrorLock) {
      const msg = snapshot.last_error || syn?.detail || "Falha detectada na execução";
      this.bugMsgEl.textContent = msg;
      this.bugMsgEl.title = msg;
    }
  }
}
