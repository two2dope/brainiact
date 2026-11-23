import type { DeliveryResult, PollSnapshot } from "../../bridge/mcpClient.ts";
import type { TacticalTabPanel } from "../TabsShell.ts";

export interface ColaSkill {
  name: string;
  plugin?: string;
  status?: string;
  descricao: string;
  exemplo?: string;
}

export interface ColaCommand {
  nome: string;
  descricao: string;
  exemplo?: string;
}

export interface ColaGroup {
  plugin: string;
  titulo: string;
  versao?: string;
  lead?: string;
  descricao?: string;
  comandos?: ColaCommand[];
  skills: ColaSkill[];
}

export interface ColaResponse {
  available: boolean;
  path?: string | null;
  platform: string;
  query: string;
  groups: ColaGroup[];
  scripts: ColaCommand[];
  total_skills: number;
}

export function buildSkillPrompt(skill: Pick<ColaSkill, "name" | "descricao">): string {
  return `Use a skill ${skill.name}: ${skill.descricao}`;
}

export function formatColaGroupHeader(
  group: Pick<ColaGroup, "plugin" | "titulo" | "versao"> & { skills: ReadonlyArray<unknown> },
  expanded: boolean,
): string {
  const arrow = expanded ? "▾" : "▸";
  const title = (group.titulo || group.plugin || "").trim();
  const rawVer = (group.versao || "").trim();
  const version = rawVer ? (rawVer.startsWith("v") ? rawVer : `v${rawVer}`) : "v—";
  return `${arrow} ${title} · ${version} · ${group.skills.length}`;
}

export function resolveGroupExpanded(
  plugin: string,
  query: string,
  expandedSet: ReadonlySet<string>,
): boolean {
  if (query.trim().length > 0) {
    return true;
  }
  return expandedSet.has(plugin);
}

export function resolveCommandCopyText(cmd: Pick<ColaCommand, "nome" | "exemplo">): string {
  const ex = (cmd.exemplo || "").trim();
  return ex || cmd.nome;
}

export interface ColaTabClient {
  callTool<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<T>;
  deliverPromptOrContext(text: string, preferContextPill?: boolean): Promise<DeliveryResult>;
  copyText(text: string): Promise<boolean>;
  notifyToast(message: string): void;
}

export class ColaTab implements TacticalTabPanel {
  private readonly client: ColaTabClient;
  private searchInput!: HTMLInputElement;
  private countEl!: HTMLElement;
  private balloonEl!: HTMLElement;
  private balloonTitleEl!: HTMLElement;
  private balloonDescEl!: HTMLElement;
  private balloonExampleEl!: HTMLElement;
  private listEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private readonly expandedGroups = new Set<string>();
  private scriptsExpanded = false;
  private currentQuery = "";
  private debounceId: ReturnType<typeof setTimeout> | null = null;
  private lastData: ColaResponse | null = null;
  private loadedOnce = false;
  private requestSeq = 0;

  constructor(client: ColaTabClient) {
    this.client = client;
  }

  mount(container: HTMLElement): void {
    const stack = document.createElement("div");
    stack.className = "tab-stack";

    // Search bar
    const searchCard = document.createElement("div");
    searchCard.className = "panel-card";

    const searchRow = document.createElement("div");
    searchRow.className = "toolbar-row";

    this.searchInput = document.createElement("input");
    this.searchInput.type = "search";
    this.searchInput.className = "text-input";
    this.searchInput.placeholder = "Buscar skill, comando ou script...";
    this.searchInput.setAttribute("aria-label", "Buscar na Cola");
    this.searchInput.addEventListener("input", () => {
      this.scheduleSearch(this.searchInput.value);
    });

    const reloadBtn = document.createElement("button");
    reloadBtn.type = "button";
    reloadBtn.className = "btn";
    reloadBtn.textContent = "↻";
    reloadBtn.title = "Recarregar Cola";
    reloadBtn.setAttribute("aria-label", "Recarregar catálogo");
    reloadBtn.addEventListener("click", () => {
      void this.fetchCola(this.searchInput.value);
    });

    searchRow.append(this.searchInput, reloadBtn);

    const metaRow = document.createElement("div");
    metaRow.className = "section-header";
    const titleEl = document.createElement("span");
    titleEl.className = "section-subtitle";
    titleEl.textContent = "Catálogo Antigravity (1A)";
    this.countEl = document.createElement("span");
    this.countEl.className = "muted-text tabular";
    this.countEl.textContent = "0 skills";
    metaRow.append(titleEl, this.countEl);

    searchCard.append(searchRow, metaRow);

    // Local speech/info balloon for selected skill
    this.balloonEl = document.createElement("div");
    this.balloonEl.className = "cola-balloon";
    this.balloonEl.hidden = true;

    this.balloonTitleEl = document.createElement("div");
    this.balloonTitleEl.className = "cola-balloon-title";

    this.balloonDescEl = document.createElement("div");
    this.balloonDescEl.className = "cola-balloon-desc";

    this.balloonExampleEl = document.createElement("code");
    this.balloonExampleEl.className = "cola-balloon-example";

    this.balloonEl.append(this.balloonTitleEl, this.balloonDescEl, this.balloonExampleEl);

    // Groups & scripts list
    this.statusEl = document.createElement("div");
    this.statusEl.className = "muted-text";
    this.statusEl.hidden = true;

    this.listEl = document.createElement("div");
    this.listEl.className = "cola-groups";

    stack.append(searchCard, this.balloonEl, this.statusEl, this.listEl);
    container.append(stack);
  }

  onActivate(): void {
    if (!this.loadedOnce) {
      void this.fetchCola(this.currentQuery);
    }
  }

  update(_snapshot: PollSnapshot): void {
    // Cola is loaded on-demand (Decision 1A) when opening the tab or typing in search.
  }

  private scheduleSearch(query: string): void {
    this.currentQuery = query;
    if (this.debounceId !== null) {
      clearTimeout(this.debounceId);
    }
    this.debounceId = setTimeout(() => {
      this.debounceId = null;
      void this.fetchCola(this.currentQuery);
    }, 200);
  }

  private async fetchCola(query: string): Promise<void> {
    const seq = ++this.requestSeq;
    this.statusEl.hidden = false;
    this.statusEl.textContent = "Carregando catálogo...";
    try {
      const res = await this.client.callTool<ColaResponse>("app_read_cola", { query });
      if (seq !== this.requestSeq) {
        return;
      }
      this.loadedOnce = true;
      this.lastData = res;
      this.renderCola(res);
    } catch (err) {
      if (seq !== this.requestSeq) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Erro ao carregar Cola.";
      this.statusEl.hidden = false;
      this.statusEl.textContent = msg;
    }
  }

  private renderCola(data: ColaResponse): void {
    this.countEl.textContent = `${data.total_skills ?? 0} skills`;
    this.listEl.textContent = "";

    const groups = Array.isArray(data.groups) ? data.groups : [];
    const scripts = Array.isArray(data.scripts) ? data.scripts : [];

    if (!data.available && groups.length === 0 && scripts.length === 0) {
      this.statusEl.hidden = false;
      this.statusEl.textContent =
        "catalogo.json não encontrado. Configure <data_dir>/cola.json ou ~/Projetos/01_dev-systems/oficina-skills/catalogo.json.";
      return;
    }

    if (groups.length === 0 && scripts.length === 0) {
      this.statusEl.hidden = false;
      this.statusEl.textContent = "Nenhuma skill ou comando encontrado para a busca.";
      return;
    }

    this.statusEl.hidden = true;
    const query = data.query ?? this.currentQuery;

    for (const group of groups) {
      const expanded = resolveGroupExpanded(group.plugin, query, this.expandedGroups);
      const card = document.createElement("div");
      card.className = "cola-group";

      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "cola-group-header";
      headerBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      headerBtn.textContent = formatColaGroupHeader(group, expanded);
      headerBtn.addEventListener("click", () => {
        if (query.trim().length > 0) {
          return;
        }
        if (this.expandedGroups.has(group.plugin)) {
          this.expandedGroups.delete(group.plugin);
        } else {
          this.expandedGroups.add(group.plugin);
        }
        if (this.lastData) {
          this.renderCola(this.lastData);
        }
      });

      card.append(headerBtn);

      if (expanded) {
        const body = document.createElement("div");
        body.className = "cola-group-body";

        if (group.lead || group.descricao) {
          const lead = document.createElement("div");
          lead.className = "cola-group-lead";
          lead.textContent = group.lead || group.descricao || "";
          body.append(lead);
        }

        const cmds = Array.isArray(group.comandos) ? group.comandos : [];
        for (const cmd of cmds) {
          body.append(this.buildCommandRow(cmd));
        }

        for (const skill of group.skills) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cola-skill-btn";
          btn.addEventListener("click", () => {
            this.showSkillBalloon(skill);
            void this.client.deliverPromptOrContext(buildSkillPrompt(skill), true);
          });

          const top = document.createElement("div");
          top.className = "cola-skill-top";
          const nameEl = document.createElement("span");
          nameEl.className = "cola-skill-name";
          nameEl.textContent = skill.name;
          top.append(nameEl);

          if (skill.status) {
            const st = document.createElement("span");
            st.className = "badge";
            st.textContent = skill.status;
            top.append(st);
          }

          const descEl = document.createElement("div");
          descEl.className = "cola-skill-desc";
          descEl.textContent = skill.descricao;

          btn.append(top, descEl);
          body.append(btn);
        }

        card.append(body);
      }

      this.listEl.append(card);
    }

    if (scripts.length > 0) {
      const expanded = query.trim().length > 0 || this.scriptsExpanded;
      const card = document.createElement("div");
      card.className = "cola-group";

      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "cola-group-header";
      headerBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      headerBtn.textContent = `${expanded ? "▾" : "▸"} Scripts (oficina.py) · ${scripts.length}`;
      headerBtn.addEventListener("click", () => {
        if (query.trim().length > 0) {
          return;
        }
        this.scriptsExpanded = !this.scriptsExpanded;
        if (this.lastData) {
          this.renderCola(this.lastData);
        }
      });
      card.append(headerBtn);

      if (expanded) {
        const body = document.createElement("div");
        body.className = "cola-group-body";
        for (const script of scripts) {
          body.append(this.buildCommandRow(script));
        }
        card.append(body);
      }

      this.listEl.append(card);
    }
  }

  private buildCommandRow(cmd: ColaCommand): HTMLElement {
    const copyValue = resolveCommandCopyText(cmd);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cola-cmd-btn";
    btn.title = `Copiar: ${copyValue}`;
    btn.addEventListener("click", () => {
      void this.client.copyText(copyValue);
    });

    const top = document.createElement("div");
    top.className = "cola-skill-top";
    const nameEl = document.createElement("span");
    nameEl.className = "cola-cmd-name";
    nameEl.textContent = `⌘ ${cmd.nome}`;
    const tag = document.createElement("span");
    tag.className = "badge";
    tag.textContent = "copiar";
    top.append(nameEl, tag);

    const descEl = document.createElement("div");
    descEl.className = "cola-skill-desc";
    descEl.textContent = cmd.exemplo ? `${cmd.descricao} — ${cmd.exemplo}` : cmd.descricao;

    btn.append(top, descEl);
    return btn;
  }

  private showSkillBalloon(skill: ColaSkill): void {
    this.balloonEl.hidden = false;
    this.balloonTitleEl.textContent = `Skill: ${skill.name}`;
    this.balloonDescEl.textContent = skill.descricao;
    if (skill.exemplo && skill.exemplo.trim()) {
      this.balloonExampleEl.hidden = false;
      this.balloonExampleEl.textContent = `Exemplo: ${skill.exemplo}`;
    } else {
      this.balloonExampleEl.hidden = true;
    }
  }
}
