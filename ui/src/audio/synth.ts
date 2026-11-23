/**
 * Pure Web Audio API synthesizer for Pomodoro & tactical alerts (zero external audio files).
 */

type AudioContextCtor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedCtx && sharedCtx.state !== "closed") {
    return sharedCtx;
  }
  const Ctor = resolveAudioContextCtor();
  if (!Ctor) {
    return null;
  }
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) {
    return;
  }
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {
      // Ignore autoplay blocks outside user gesture
    });
  }
}

function scheduleSineTone(
  ctx: AudioContext,
  freqHz: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain = 0.14,
): void {
  const start = ctx.currentTime + startOffsetSec;
  const attackEnd = start + 0.02;
  const end = start + durationSec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freqHz, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, attackEnd);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  };

  osc.start(start);
  osc.stop(end + 0.01);
}

/**
 * Plays a gentle 880 Hz / 440 Hz sinusoidal chime when `soundEnabled` is true.
 */
export function playPomodoroChime(soundEnabled: boolean): boolean {
  if (!soundEnabled) {
    return false;
  }
  const ctx = getOrCreateAudioContext();
  if (!ctx) {
    return false;
  }

  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    scheduleSineTone(ctx, 880, 0.0, 0.22, 0.14);
    scheduleSineTone(ctx, 440, 0.2, 0.26, 0.13);
    scheduleSineTone(ctx, 880, 0.44, 0.34, 0.14);
    return true;
  } catch {
    return false;
  }
}
