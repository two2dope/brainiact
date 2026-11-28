import { getSkinAsset } from "../assets/skins.ts";
import type { MascotAtlasBundle, MascotClipStrip, PollSnapshot } from "../bridge/mcpClient.ts";
import { resolveBubbleDisplay } from "./mascotBubble.ts";

export { resolveBubbleDisplay };

export interface MascotStageCallbacks {
  onInvestigate: (prompt: string) => void;
  onClearBugLock: () => void;
  onMascotClick?: (snapshot: PollSnapshot) => void;
  loadSkinAtlas?: (skinId: string) => Promise<MascotAtlasBundle | null>;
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

const MATRIX_STATE_BADGES: Record<string, string> = {
  idle: "ONLINE",
  think: "THINK",
  read: "READ",
  code: "CODE",
  run: "RUN",
  alert: "ALERT",
  bug_lock: "BUG LOCK",
  harmonic_success: "SYNC OK",
};

const SYNAPTIC_POSE_INDEX: Record<string, number> = {
  idle: 0,
  read: 1,
  think: 2,
  code: 3,
  run: 4,
  harmonic_success: 5,
  boop: 6,
  alert: 7,
  bug_lock: 7,
};

const SYNAPTIC_CLIP_NAME: Record<string, string> = {
  idle: "idle",
  read: "idle",
  think: "think_orb",
  code: "work_holo",
  run: "work_holo",
  harmonic_success: "success",
  boop: "success",
  alert: "error_alert",
  bug_lock: "error_alert",
};

function isReducedMotionPreferred(): boolean {
  try {
    return (
      typeof globalThis.matchMedia === "function" &&
      globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

export class MascotStage {
  public readonly leftWingEl: HTMLElement;
  public readonly rightWingEl: HTMLElement;
  public readonly telemetryFooterEl: HTMLElement;

  private readonly root: HTMLElement;
  private readonly kickerEl: HTMLElement;
  private readonly lockTagEl: HTMLElement;
  private readonly matrixBadgeEl: HTMLElement;
  private readonly triggerEl: HTMLButtonElement;
  private readonly spriteEl: HTMLImageElement;
  private readonly poseAtlasEl: HTMLElement;
  private readonly pillLabelEl: HTMLElement;
  private readonly bubbleEl: HTMLElement;
  private readonly consoleTextEl: HTMLElement;
  private readonly bugBarEl: HTMLElement;
  private readonly bugMsgEl: HTMLElement;
  private latestSnapshot: PollSnapshot | null = null;
  private currentSkinSrc = "";
  private boopTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly callbacks: MascotStageCallbacks;
  private readonly skinBundles = new Map<string, MascotAtlasBundle>();
  private readonly skinFetchPending = new Set<string>();
  private animTimer: ReturnType<typeof setInterval> | null = null;
  private activeAnimKey = "";
  private activeFrameIdx = 0;
  private activeFrameCount = 1;
  private activeFps = 8;

  constructor(container: HTMLElement, callbacks: MascotStageCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement("section");
    this.root.className = "mascot-card";
    this.root.setAttribute("aria-label", "Cockpit Orbital do Mascote Sináptico");

    const topBar = document.createElement("div");
    topBar.className = "matrix-topbar";

    const topLeft = document.createElement("div");
    topLeft.className = "matrix-topbar-left";
    const pulseDot = document.createElement("span");
    pulseDot.className = "matrix-pulse-dot";
    pulseDot.setAttribute("aria-hidden", "true");
    this.kickerEl = document.createElement("span");
    this.kickerEl.className = "matrix-kicker";
    this.kickerEl.textContent = "HEX RETICLE LOCK";
    topLeft.append(pulseDot, this.kickerEl);

    const topRight = document.createElement("div");
    topRight.className = "matrix-topbar-right";

    const pill = document.createElement("div");
    pill.className = "synaptic-pill";
    const dot = document.createElement("span");
    dot.className = "synaptic-dot";
    this.pillLabelEl = document.createElement("span");
    pill.append(dot, this.pillLabelEl);

    this.matrixBadgeEl = document.createElement("span");
    this.matrixBadgeEl.className = "matrix-status-badge";
    this.matrixBadgeEl.textContent = "ONLINE";

    topRight.append(pill, this.matrixBadgeEl);
    topBar.append(topLeft, topRight);

    const cockpitStage = document.createElement("div");
    cockpitStage.className = "cockpit-stage";

    this.leftWingEl = document.createElement("div");
    this.leftWingEl.className = "cockpit-wing cockpit-wing-left";

    this.rightWingEl = document.createElement("div");
    this.rightWingEl.className = "cockpit-wing cockpit-wing-right";

    const arena = document.createElement("div");
    arena.className = "mascot-arena";

    const hexBg = document.createElement("div");
    hexBg.className = "arena-hex-bg";
    hexBg.setAttribute("aria-hidden", "true");

    const corners = document.createElement("div");
    corners.className = "arena-corners";
    corners.setAttribute("aria-hidden", "true");
    for (const pos of ["corner-tl", "corner-tr", "corner-bl", "corner-br"]) {
      const c = document.createElement("span");
      c.className = `arena-corner ${pos}`;
      corners.append(c);
    }
    for (const [card, label] of [
      ["cardinal-n", "000°"],
      ["cardinal-e", "090°"],
      ["cardinal-s", "180°"],
      ["cardinal-w", "270°"],
    ] as const) {
      const m = document.createElement("span");
      m.className = `arena-cardinal ${card}`;
      m.textContent = label;
      corners.append(m);
    }
    this.lockTagEl = document.createElement("span");
    this.lockTagEl.className = "arena-lock-tag";
    this.lockTagEl.textContent = "LOCK_ON";
    corners.append(this.lockTagEl);

    const glow = document.createElement("div");
    glow.className = "mascot-glow";
    glow.setAttribute("aria-hidden", "true");

    const svgNS = "http://www.w3.org/2000/svg";
    const backSvg = document.createElementNS(svgNS, "svg");
    backSvg.setAttribute("class", "orbital-layer orbital-layer-back");
    backSvg.setAttribute("viewBox", "0 0 240 240");
    backSvg.setAttribute("aria-hidden", "true");
    backSvg.innerHTML = `
      <g class="orbital-ring-outer" fill="none" stroke="var(--mascot-aura-color, var(--skin-accent))" stroke-linecap="round">
        <circle cx="120" cy="120" r="106" stroke-width="1.6" stroke-opacity="0.34" stroke-dasharray="36 18 10 18" />
        <path d="M 38 64 A 100 100 0 0 1 182 40" stroke-width="2.4" stroke-opacity="0.82" />
        <path d="M 202 174 A 100 100 0 0 1 58 200" stroke-width="2" stroke-opacity="0.58" />
      </g>
      <g class="orbital-ring-inner" fill="none" stroke="var(--skin-secondary)" stroke-linecap="round">
        <circle cx="120" cy="120" r="88" stroke-width="1.3" stroke-opacity="0.4" stroke-dasharray="18 14 4 14" />
        <circle cx="120" cy="32" r="2.8" fill="var(--mascot-aura-color, var(--skin-accent))" stroke="none" />
        <circle cx="120" cy="208" r="2.2" fill="var(--skin-secondary)" stroke="none" />
      </g>
      <g class="orbital-pulse" fill="none" stroke="var(--mascot-aura-color, var(--skin-accent))">
        <circle cx="120" cy="120" r="72" stroke-width="1.3" stroke-opacity="0.44" />
      </g>
      <g class="orbital-aura" fill="none" stroke="var(--mascot-aura-color, var(--skin-accent))">
        <circle cx="120" cy="120" r="97" stroke-width="2.2" stroke-opacity="0.65" stroke-dasharray="6 10" />
      </g>
      <g class="orbital-think-waves" fill="none" stroke-linecap="round">
        <path class="think-wave-1" d="M 96 52 A 34 34 0 0 1 144 52" stroke="var(--skin-accent)" stroke-width="1.8" />
        <path class="think-wave-2" d="M 82 38 A 50 50 0 0 1 158 38" stroke="var(--skin-secondary)" stroke-width="1.8" stroke-dasharray="6 6" />
        <path class="think-wave-3" d="M 68 24 A 66 66 0 0 1 172 24" stroke="var(--skin-accent)" stroke-width="1.4" />
      </g>
    `;

    const frontSvg = document.createElementNS(svgNS, "svg");
    frontSvg.setAttribute("class", "orbital-layer orbital-layer-front");
    frontSvg.setAttribute("viewBox", "0 0 240 240");
    frontSvg.setAttribute("aria-hidden", "true");
    frontSvg.innerHTML = `
      <g class="orbital-scanline">
        <line x1="42" y1="120" x2="198" y2="120" stroke="var(--skin-accent)" stroke-width="2.2" stroke-opacity="0.92" />
      </g>
      <g class="orbital-code-sparks" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path class="code-chevron-left" d="M 38 106 L 22 120 L 38 134" stroke="var(--skin-accent)" stroke-width="2.6" />
        <path class="code-chevron-right" d="M 202 106 L 218 120 L 202 134" stroke="var(--skin-secondary)" stroke-width="2.6" />
        <circle cx="30" cy="92" r="2.2" fill="var(--skin-secondary)" stroke="none" />
        <circle cx="210" cy="148" r="2.2" fill="var(--skin-accent)" stroke="none" />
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
      <g class="orbital-success-stars" stroke="none">
        <path class="success-star-1" d="M 44 48 L 47 56 L 55 59 L 47 62 L 44 70 L 41 62 L 33 59 L 41 56 Z" fill="#10b981" />
        <path class="success-star-2" d="M 194 44 L 196.5 51 L 203.5 53.5 L 196.5 56 L 194 63 L 191.5 56 L 184.5 53.5 L 191.5 51 Z" fill="var(--skin-accent)" />
        <path class="success-star-3" d="M 192 174 L 194 179 L 199 181 L 194 183 L 192 188 L 190 183 L 185 181 L 190 179 Z" fill="#10b981" />
        <path class="success-star-4" d="M 48 176 L 50 181 L 55 183 L 50 185 L 48 190 L 46 185 L 41 183 L 46 181 Z" fill="var(--skin-accent)" />
      </g>
    `;

    this.triggerEl = document.createElement("button");
    this.triggerEl.type = "button";
    this.triggerEl.className = "mascot-trigger";
    this.triggerEl.title = "Mascote Brainiact — clique para interagir";
    this.triggerEl.addEventListener("click", () => {
      this.triggerEl.dataset.boop = "true";
      if (this.latestSnapshot) {
        this.syncVisualStage(this.latestSnapshot);
      } else {
        this.applyPoseIndex(SYNAPTIC_POSE_INDEX.boop);
      }
      if (this.boopTimer !== null) {
        clearTimeout(this.boopTimer);
      }
      this.boopTimer = setTimeout(() => {
        delete this.triggerEl.dataset.boop;
        this.boopTimer = null;
        if (this.latestSnapshot) {
          this.syncVisualStage(this.latestSnapshot);
        }
      }, 640);
      if (this.latestSnapshot) {
        callbacks.onMascotClick?.(this.latestSnapshot);
      }
    });

    this.spriteEl = document.createElement("img");
    this.spriteEl.className = "mascot-sprite";
    this.spriteEl.width = 108;
    this.spriteEl.height = 108;
    this.spriteEl.alt = "Mascote Brainiact";

    this.poseAtlasEl = document.createElement("span");
    this.poseAtlasEl.className = "mascot-pose-atlas";
    this.poseAtlasEl.setAttribute("aria-hidden", "true");
    this.poseAtlasEl.hidden = true;

    this.triggerEl.append(this.spriteEl, this.poseAtlasEl);
    arena.append(hexBg, corners, glow, backSvg, this.triggerEl, frontSvg);
    cockpitStage.append(this.leftWingEl, arena, this.rightWingEl);

    this.telemetryFooterEl = document.createElement("div");
    this.telemetryFooterEl.className = "cockpit-telemetry";

    this.bubbleEl = document.createElement("div");
    this.bubbleEl.className = "speech-bubble tactical-console";
    const consolePrefix = document.createElement("span");
    consolePrefix.className = "console-prefix";
    consolePrefix.textContent = "> LOG >";
    this.consoleTextEl = document.createElement("span");
    this.consoleTextEl.className = "console-text";
    const consoleCursor = document.createElement("span");
    consoleCursor.className = "console-cursor";
    consoleCursor.setAttribute("aria-hidden", "true");
    this.bubbleEl.append(consolePrefix, this.consoleTextEl, consoleCursor);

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

    this.root.append(
      topBar,
      cockpitStage,
      this.telemetryFooterEl,
      this.bubbleEl,
      this.bugBarEl,
    );
    container.append(this.root);
  }

  private applyPoseIndex(poseIndex: number, totalFrames = 8): void {
    const safeTotal = Math.max(1, totalFrames);
    const safeIdx = Math.max(0, Math.min(safeTotal - 1, poseIndex));
    this.poseAtlasEl.dataset.poseIndex = String(safeIdx);
    this.poseAtlasEl.style.backgroundSize = `${safeTotal * 100}% 100%`;
    const pct = safeTotal > 1 ? (safeIdx / (safeTotal - 1)) * 100 : 0;
    this.poseAtlasEl.style.backgroundPosition = `${pct.toFixed(4)}% 0%`;
  }

  private stopAnimLoop(): void {
    if (this.animTimer !== null) {
      clearInterval(this.animTimer);
      this.animTimer = null;
    }
    this.activeAnimKey = "";
  }

  private startOrSyncAnimLoop(
    skinId: string,
    clipName: string,
    clip: MascotClipStrip,
    fps: number,
  ): void {
    const frameCount = Math.max(1, Number(clip.frame_count) || 1);
    const safeFps = Math.max(2, Math.min(24, Number(fps) || 8));
    const animKey = `${skinId}::${clipName}::${frameCount}::${safeFps}`;

    this.poseAtlasEl.dataset.clipName = clipName;
    this.poseAtlasEl.style.backgroundImage = `url("${clip.atlas_uri}")`;

    if (isReducedMotionPreferred() || frameCount <= 1) {
      this.stopAnimLoop();
      this.activeFrameCount = frameCount;
      this.activeFrameIdx = 0;
      this.applyPoseIndex(0, frameCount);
      return;
    }

    if (this.activeAnimKey !== animKey) {
      this.stopAnimLoop();
      this.activeAnimKey = animKey;
      this.activeFrameCount = frameCount;
      this.activeFps = safeFps;
      this.activeFrameIdx = 0;
      this.applyPoseIndex(0, frameCount);
      const intervalMs = Math.max(40, Math.round(1000 / this.activeFps));
      this.animTimer = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) {
          return;
        }
        this.activeFrameIdx = (this.activeFrameIdx + 1) % this.activeFrameCount;
        this.applyPoseIndex(this.activeFrameIdx, this.activeFrameCount);
      }, intervalMs);
    }
  }

  private ensureSkinAtlasLoaded(skinId: string): void {
    if (
      !this.callbacks.loadSkinAtlas ||
      this.skinBundles.has(skinId) ||
      this.skinFetchPending.has(skinId)
    ) {
      return;
    }
    this.skinFetchPending.add(skinId);
    void this.callbacks
      .loadSkinAtlas(skinId)
      .then((bundle) => {
        this.skinFetchPending.delete(skinId);
        if (bundle && bundle.ok && bundle.clips && Object.keys(bundle.clips).length > 0) {
          this.skinBundles.set(skinId, bundle);
          if (this.latestSnapshot) {
            this.syncVisualStage(this.latestSnapshot);
          }
        }
      })
      .catch(() => {
        this.skinFetchPending.delete(skinId);
      });
  }

  private syncVisualStage(snapshot: PollSnapshot): void {
    const skinMeta = getSkinAsset(snapshot.skin || snapshot.prefs?.skin);
    const syn = snapshot.synaptic;
    const state = syn?.state || "idle";
    const isErrorLock = state === "bug_lock" || Boolean(syn?.error_lock);
    const isBoop = this.triggerEl.dataset.boop === "true";

    this.ensureSkinAtlasLoaded(skinMeta.id);

    const bundle = this.skinBundles.get(skinMeta.id);
    const targetState = isBoop ? "boop" : isErrorLock ? "bug_lock" : state;
    const clipName = SYNAPTIC_CLIP_NAME[targetState] || "idle";
    const animClip = bundle?.clips?.[clipName];

    // If boop is active on a skin that has an 8-pose static atlas (cyber-crab), prefer Pose 7 (boop)
    const preferStaticPoseBoop = isBoop && Boolean(skinMeta.poseAtlasSrc);

    if (animClip && animClip.atlas_uri && !preferStaticPoseBoop) {
      this.root.dataset.poseMode = "anim-strip";
      this.spriteEl.hidden = true;
      this.poseAtlasEl.hidden = false;
      this.startOrSyncAnimLoop(skinMeta.id, clipName, animClip, bundle?.fps || 8);
      return;
    }

    this.stopAnimLoop();
    delete this.poseAtlasEl.dataset.clipName;

    const hasAtlas = Boolean(skinMeta.poseAtlasSrc);
    this.root.dataset.poseMode = hasAtlas ? "atlas" : "single";
    this.spriteEl.hidden = hasAtlas;
    this.poseAtlasEl.hidden = !hasAtlas;
    if (hasAtlas && skinMeta.poseAtlasSrc) {
      this.poseAtlasEl.style.backgroundImage = `url("${skinMeta.poseAtlasSrc}")`;
      const poseIdx = isBoop
        ? SYNAPTIC_POSE_INDEX.boop
        : isErrorLock
          ? SYNAPTIC_POSE_INDEX.bug_lock
          : (SYNAPTIC_POSE_INDEX[state] ?? 0);
      this.applyPoseIndex(poseIdx, 8);
    }
  }

  destroy(): void {
    this.stopAnimLoop();
    if (this.boopTimer !== null) {
      clearTimeout(this.boopTimer);
      this.boopTimer = null;
    }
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

    this.syncVisualStage(snapshot);

    this.root.dataset.skin = skinMeta.id;
    this.root.dataset.hudMode = skinMeta.id === "cyber-crab" ? "hex-matrix" : "command-deck";
    this.root.dataset.synaptic = state;
    this.root.dataset.errorLock = isErrorLock ? "true" : "false";
    this.kickerEl.textContent =
      skinMeta.id === "cyber-crab" ? "HEX RETICLE LOCK" : "ORBITAL COMMAND DECK";
    this.lockTagEl.textContent =
      skinMeta.id === "cyber-crab" ? "LOCK_ON" : "UNIT::PRIME";
    this.matrixBadgeEl.textContent = MATRIX_STATE_BADGES[state] || "ONLINE";

    const synLabel = syn?.label || "STANDBY CÓSMICO";
    this.pillLabelEl.textContent = synLabel;
    this.triggerEl.title = `${skinMeta.name} · ${synLabel} — clique para pulsar o mascote`;
    this.triggerEl.setAttribute("aria-label", `${skinMeta.name} · ${synLabel}`);

    const bubble = resolveBubbleDisplay(snapshot);
    this.bubbleEl.hidden = !bubble.visible;
    if (bubble.visible) {
      this.consoleTextEl.textContent = bubble.text;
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
