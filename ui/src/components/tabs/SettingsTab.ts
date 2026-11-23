import { playPomodoroChime, unlockAudio } from "../../audio/synth.ts";
import type { PollSnapshot } from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

interface ChoiceOption {
  value: string;
  label: string;
}

const PROFILE_OPTIONS: readonly ChoiceOption[] = [
  { value: "padrao", label: "Padrão" },
  { value: "adhd", label: "ADHD" },
  { value: "pts", label: "PTS-STE" },
];

const SILENCE_OPTIONS: readonly ChoiceOption[] = [
  { value: "normal", label: "Normal" },
  { value: "foco", label: "Foco" },
  { value: "pausa", label: "Pausa" },
  { value: "silencio", label: "Silêncio" },
];

const CONTEXT_PRESET_OPTIONS: readonly ChoiceOption[] = [
  { value: "50/70/85", label: "50/70/85" },
  { value: "60/80/90", label: "60/80/90" },
  { value: "70/85/95", label: "70/85/95" },
  { value: "off", label: "Off" },
];

export interface SettingsTabClient {
  setPrefs(patch: Record<string, unknown>): Promise<void>;
  notifyToast(message: string): void;
}

export class SettingsTab implements TacticalTabPanel {
  private readonly client: SettingsTabClient;
  private readonly profileBtns = new Map<string, HTMLButtonElement>();
  private readonly silenceBtns = new Map<string, HTMLButtonElement>();
  private readonly presetBtns = new Map<string, HTMLButtonElement>();
  private soundOnBtn!: HTMLButtonElement;
  private soundOffBtn!: HTMLButtonElement;

  constructor(client: SettingsTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    const card = document.createElement("div");
    card.className = "panel-card";

    card.append(
      this.buildOptionGroup("Perfil Cognitivo", PROFILE_OPTIONS, this.profileBtns, (val) => {
        void this.savePatch({ cognitive_profile: val }, `Perfil: ${val}`);
      }),
      this.buildOptionGroup("Modo de Silêncio", SILENCE_OPTIONS, this.silenceBtns, (val) => {
        void this.savePatch({ silence_mode: val }, `Silêncio: ${val}`);
      }),
      this.buildOptionGroup("Limiar de Contexto", CONTEXT_PRESET_OPTIONS, this.presetBtns, (val) => {
        void this.savePatch({ context_preset: val }, `Limiar: ${val}`);
      }),
      this.buildSoundGroup(),
    );

    stack.append(card);
    container.append(stack);
  }

  update(snapshot: PollSnapshot): void {
    const prefs = snapshot.prefs;
    const profile = (prefs?.cognitive_profile || "padrao").toLowerCase();
    const silence = (prefs?.silence_mode || "normal").toLowerCase();
    const preset = prefs?.context_preset || "50/70/85";
    const soundEnabled = prefs?.sound_enabled !== false;

    for (const [val, btn] of this.profileBtns) {
      btn.setAttribute("aria-pressed", val === profile ? "true" : "false");
    }
    for (const [val, btn] of this.silenceBtns) {
      btn.setAttribute("aria-pressed", val === silence ? "true" : "false");
    }
    for (const [val, btn] of this.presetBtns) {
      btn.setAttribute("aria-pressed", val === preset ? "true" : "false");
    }

    this.soundOnBtn.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
    this.soundOffBtn.setAttribute("aria-pressed", !soundEnabled ? "true" : "false");
  }

  private buildOptionGroup(
    title: string,
    options: readonly ChoiceOption[],
    registry: Map<string, HTMLButtonElement>,
    onSelect: (value: string) => void,
  ): HTMLElement {
    const group = document.createElement("div");
    group.className = "settings-group";

    const lbl = document.createElement("div");
    lbl.className = "section-subtitle";
    lbl.textContent = title;

    const row = document.createElement("div");
    row.className = "segmented-group";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", title);

    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = opt.label;
      btn.setAttribute("aria-pressed", "false");
      btn.addEventListener("click", () => {
        onSelect(opt.value);
      });
      registry.set(opt.value, btn);
      row.append(btn);
    }

    group.append(lbl, row);
    return group;
  }

  private buildSoundGroup(): HTMLElement {
    const group = document.createElement("div");
    group.className = "settings-group";

    const lbl = document.createElement("div");
    lbl.className = "section-subtitle";
    lbl.textContent = "Som Web Audio (Pomodoro)";

    const row = document.createElement("div");
    row.className = "toolbar-row";

    const seg = document.createElement("div");
    seg.className = "segmented-group";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "Som");

    this.soundOnBtn = document.createElement("button");
    this.soundOnBtn.type = "button";
    this.soundOnBtn.className = "seg-btn";
    this.soundOnBtn.textContent = "On";
    this.soundOnBtn.setAttribute("aria-pressed", "true");
    this.soundOnBtn.addEventListener("click", () => {
      unlockAudio();
      void this.savePatch({ sound_enabled: true }, "Som ativado");
    });

    this.soundOffBtn = document.createElement("button");
    this.soundOffBtn.type = "button";
    this.soundOffBtn.className = "seg-btn";
    this.soundOffBtn.textContent = "Off";
    this.soundOffBtn.setAttribute("aria-pressed", "false");
    this.soundOffBtn.addEventListener("click", () => {
      void this.savePatch({ sound_enabled: false }, "Som silenciado");
    });

    seg.append(this.soundOnBtn, this.soundOffBtn);

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn";
    testBtn.textContent = "Testar bipe";
    testBtn.addEventListener("click", () => {
      unlockAudio();
      const played = playPomodoroChime(true);
      this.client.notifyToast(
        played ? "Bipe Web Audio (880/440 Hz)" : "Web Audio indisponível neste host.",
      );
    });

    row.append(seg, testBtn);
    group.append(lbl, row);
    return group;
  }

  private async savePatch(
    patch: Record<string, unknown>,
    toastMsg: string,
  ): Promise<void> {
    try {
      await this.client.setPrefs(patch);
      this.client.notifyToast(toastMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao salvar preferência.";
      this.client.notifyToast(msg);
    }
  }
}
