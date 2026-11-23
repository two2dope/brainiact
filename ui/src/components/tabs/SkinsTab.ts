import { SKIN_META, type SkinMeta } from "../../assets/skins.ts";
import type { PollSnapshot } from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export interface SkinsTabClient {
  setPrefs(patch: Record<string, unknown>): Promise<void>;
  notifyToast(message: string): void;
  pinSession?(sessionId: string | null): Promise<void>;
  pinSessionLocally?(sessionId: string | null): void;
  isSessionPinned?(): boolean;
}

export class SkinsTab implements TacticalTabPanel {
  private readonly client: SkinsTabClient;
  private readonly cardButtons = new Map<string, HTMLButtonElement>();
  private inheritBtn!: HTMLButtonElement;
  private globalBtn!: HTMLButtonElement;
  private activeSkinId = "brainiact-neon";
  private globalSkinId = "brainiact-neon";
  private sessionSkin: string | null = null;
  private activeSessionId: string | null = null;
  private scopeHintEl!: HTMLElement;

  constructor(client: SkinsTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    const card = document.createElement("div");
    card.className = "panel-card";

    const header = document.createElement("div");
    header.className = "section-header";
    const title = document.createElement("div");
    title.className = "section-title";
    title.textContent = "Skins do Cérebro";
    this.scopeHintEl = document.createElement("span");
    this.scopeHintEl.className = "muted-text";
    this.scopeHintEl.textContent = "Sessão atual";
    header.append(title, this.scopeHintEl);

    const gallery = document.createElement("div");
    gallery.className = "skins-grid";

    for (const skin of SKIN_META) {
      const btn = this.createSkinCard(skin);
      this.cardButtons.set(skin.id, btn);
      gallery.append(btn);
    }

    const footer = document.createElement("div");
    footer.className = "skins-footer";

    this.inheritBtn = document.createElement("button");
    this.inheritBtn.type = "button";
    this.inheritBtn.className = "btn";
    this.inheritBtn.textContent = "Herdar global";
    this.inheritBtn.title = "Remove o override desta sessão e volta a usar a skin padrão global";
    this.inheritBtn.hidden = true;
    this.inheritBtn.addEventListener("click", () => {
      void this.clearSessionSkin();
    });

    this.globalBtn = document.createElement("button");
    this.globalBtn.type = "button";
    this.globalBtn.className = "btn";
    this.globalBtn.textContent = "Aplicar como padrão global";
    this.globalBtn.title = "Define esta skin como padrão para novas sessões sem override";
    this.globalBtn.addEventListener("click", () => {
      void this.applyGlobalSkin();
    });

    footer.append(this.inheritBtn, this.globalBtn);
    card.append(header, gallery, footer);
    stack.append(card);
    container.append(stack);
  }

  update(snapshot: PollSnapshot): void {
    this.activeSessionId = snapshot.session_id || null;
    this.globalSkinId = snapshot.prefs?.skin || "brainiact-neon";
    this.sessionSkin = snapshot.session_skin || null;
    this.activeSkinId = snapshot.skin || this.sessionSkin || this.globalSkinId;

    if (this.activeSessionId) {
      this.scopeHintEl.textContent = this.sessionSkin
        ? `Skin da sessão: ${this.activeSkinId} (override da sessão)`
        : `Skin da sessão: ${this.activeSkinId} (padrão global)`;
    } else {
      this.scopeHintEl.textContent = `Padrão global: ${this.globalSkinId}`;
    }

    this.inheritBtn.hidden = !(this.activeSessionId && this.sessionSkin);

    for (const [id, btn] of this.cardButtons) {
      btn.setAttribute("aria-pressed", id === this.activeSkinId ? "true" : "false");
    }
  }

  private createSkinCard(skin: SkinMeta): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "skin-card";
    btn.title = `${skin.name} — ${skin.tagline}`;
    btn.setAttribute("aria-pressed", skin.id === this.activeSkinId ? "true" : "false");
    btn.addEventListener("click", () => {
      void this.applySessionSkin(skin);
    });

    const thumb = document.createElement("img");
    thumb.className = "skin-thumb";
    thumb.src = skin.src;
    thumb.alt = skin.name;
    thumb.width = 56;
    thumb.height = 56;

    const info = document.createElement("div");
    info.className = "skin-info";

    const nameRow = document.createElement("div");
    nameRow.className = "skin-name-row";

    const nameEl = document.createElement("span");
    nameEl.className = "skin-name";
    nameEl.textContent = skin.name;

    const swatches = document.createElement("span");
    swatches.className = "skin-swatches";
    swatches.setAttribute("aria-hidden", "true");
    const dot1 = document.createElement("span");
    dot1.className = "skin-swatch";
    dot1.style.background = skin.accent;
    const dot2 = document.createElement("span");
    dot2.className = "skin-swatch";
    dot2.style.background = skin.secondary;
    swatches.append(dot1, dot2);

    nameRow.append(nameEl, swatches);

    const tagline = document.createElement("div");
    tagline.className = "skin-tagline";
    tagline.textContent = skin.tagline;

    info.append(nameRow, tagline);
    btn.append(thumb, info);
    return btn;
  }

  private async applySessionSkin(skin: SkinMeta): Promise<void> {
    const prevActiveSkinId = this.activeSkinId;
    const prevSessionSkin = this.sessionSkin;
    const targetSid = this.activeSessionId;

    this.activeSkinId = skin.id;
    if (targetSid) {
      this.sessionSkin = skin.id;
    }
    for (const [id, btn] of this.cardButtons) {
      btn.setAttribute("aria-pressed", id === skin.id ? "true" : "false");
    }
    try {
      const patch: Record<string, unknown> = { skin: skin.id };
      let pinnedLocally = false;
      if (targetSid) {
        patch.session_id = targetSid;
        if (!this.client.isSessionPinned?.() && typeof this.client.pinSessionLocally === "function") {
          this.client.pinSessionLocally(targetSid);
          pinnedLocally = true;
        }
      }
      await this.client.setPrefs(patch);
      if (targetSid && !pinnedLocally && !this.client.isSessionPinned?.()) {
        await this.client.pinSession?.(targetSid);
      }
      this.client.notifyToast(
        targetSid
          ? `Skin da sessão: ${skin.name}`
          : `Skin padrão: ${skin.name}`,
      );
    } catch (err) {
      this.activeSkinId = prevActiveSkinId;
      this.sessionSkin = prevSessionSkin;
      for (const [id, btn] of this.cardButtons) {
        btn.setAttribute("aria-pressed", id === prevActiveSkinId ? "true" : "false");
      }
      const msg = err instanceof Error ? err.message : "Erro ao aplicar skin.";
      this.client.notifyToast(msg);
    }
  }

  private async clearSessionSkin(): Promise<void> {
    if (!this.activeSessionId) {
      return;
    }
    try {
      await this.client.setPrefs({ session_id: this.activeSessionId, skin: null });
      this.client.notifyToast("Sessão voltou a herdar o padrão global.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao herdar skin global.";
      this.client.notifyToast(msg);
    }
  }

  private async applyGlobalSkin(): Promise<void> {
    try {
      await this.client.setPrefs({ skin: this.activeSkinId });
      if (this.activeSessionId && this.sessionSkin !== null) {
        await this.client.setPrefs({ session_id: this.activeSessionId, skin: null });
      }
      this.client.notifyToast(`Padrão global definido: ${this.activeSkinId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao salvar skin global.";
      this.client.notifyToast(msg);
    }
  }
}
