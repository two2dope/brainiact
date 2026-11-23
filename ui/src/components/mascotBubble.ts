import type { PollSnapshot } from "../bridge/mcpClient.ts";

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
  const criticalMsg = `Contexto crítico em ${Math.round(pct)}% — considere /compact`;

  if (mode === "pausa" || mode === "silencio") {
    if (isCriticalError) {
      return {
        visible: true,
        text: snapshot.last_error || fallbackText,
      };
    }
    if (pct >= critical) {
      return { visible: true, text: criticalMsg };
    }
    return { visible: false, text: "" };
  }

  if (mode === "foco") {
    if (isCriticalError) {
      return {
        visible: true,
        text: state === "bug_lock" && snapshot.last_error ? snapshot.last_error : fallbackText,
      };
    }
    if (pct >= critical) {
      return { visible: true, text: criticalMsg };
    }
    if (state === "think" || state === "harmonic_success") {
      return { visible: true, text: fallbackText };
    }
    if (pct >= warn) {
      return {
        visible: true,
        text: `Contexto em ${Math.round(pct)}% (${snapshot.model_name || "sessão"})`,
      };
    }
    return { visible: false, text: "" };
  }

  // normal
  if (isCriticalError) {
    return {
      visible: true,
      text: state === "bug_lock" && snapshot.last_error ? snapshot.last_error : fallbackText,
    };
  }
  if (pct >= critical) {
    return { visible: true, text: criticalMsg };
  }
  if (pct >= warn && (state === "idle" || state === "harmonic_success")) {
    return {
      visible: true,
      text: `Contexto em ${Math.round(pct)}% — considere /compact em breve`,
    };
  }
  return { visible: true, text: fallbackText };
}
