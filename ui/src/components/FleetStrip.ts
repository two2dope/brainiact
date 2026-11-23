import type { FleetAgent, PollSnapshot } from "../bridge/mcpClient.ts";

const MAX_VISIBLE_AGENTS = 6;

interface NormalizedAgent {
  id: string;
  type: string;
  description: string;
  model: string;
  status: string;
  tools: number;
  error: string | null;
}

function normalizeAgent(raw: FleetAgent): NormalizedAgent {
  const status = String(raw.status ?? raw.state ?? "running").toLowerCase();
  const type = String(raw.agent_type ?? raw.type ?? "agente").trim() || "agente";
  const id = String(raw.agent_id ?? raw.id ?? "").trim();
  const description = String(
    raw.description || raw.last_tool || id || "Executando tarefa",
  ).trim();
  const model = String(raw.model || "").trim();
  const tools = Number(raw.tools || 0);
  const error = raw.error ? String(raw.error).trim() : null;
  return { id, type, description, model, status, tools, error };
}

function shortModel(model: string): string {
  if (!model) {
    return "";
  }
  const clean = model.replace(/^claude-|^gemini-/, "");
  return clean.length > 14 ? clean.slice(0, 14) : clean;
}

export class FleetStrip {
  private readonly root: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly moreEl: HTMLElement;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement("section");
    this.root.className = "fleet-strip";
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Frota de Subagentes");

    const header = document.createElement("div");
    header.className = "fleet-header";
    const title = document.createElement("span");
    title.textContent = "Frota de Subagentes";
    this.countEl = document.createElement("span");
    this.countEl.className = "tabular";
    header.append(title, this.countEl);

    this.listEl = document.createElement("div");
    this.listEl.className = "fleet-list";

    this.moreEl = document.createElement("div");
    this.moreEl.className = "fleet-more tabular";
    this.moreEl.hidden = true;

    this.root.append(header, this.listEl, this.moreEl);
    container.append(this.root);
  }

  update(snapshot: PollSnapshot): void {
    const normalized = (snapshot.fleet || []).map(normalizeAgent);
    const failed = normalized.filter((a) => a.status === "failed");
    const active = normalized.filter(
      (a) => a.status === "running" || a.status === "waiting",
    );

    const silenceMode = (snapshot.prefs?.silence_mode || "normal").toLowerCase();
    const isSilent = silenceMode === "pausa" || silenceMode === "silencio";

    const visibleActive = isSilent ? [] : active;
    const visiblePool = [...failed, ...visibleActive];
    if (visiblePool.length === 0) {
      this.root.hidden = true;
      this.listEl.textContent = "";
      this.moreEl.hidden = true;
      return;
    }

    this.root.hidden = false;
    const summaryParts: string[] = [];
    if (visibleActive.length > 0) {
      summaryParts.push(
        `${visibleActive.length} ativo${visibleActive.length === 1 ? "" : "s"}`,
      );
    }
    if (failed.length > 0) {
      summaryParts.push(`${failed.length} falha${failed.length === 1 ? "" : "s"}`);
    }
    this.countEl.textContent = summaryParts.join(" · ");

    const slice = visiblePool.slice(0, MAX_VISIBLE_AGENTS);
    this.listEl.textContent = "";

    for (const agent of slice) {
      const row = document.createElement("div");
      row.className = "fleet-row";
      row.dataset.status = agent.status;

      const dot = document.createElement("span");
      dot.className = "fleet-status-dot";

      const typeEl = document.createElement("span");
      typeEl.className = "fleet-type";
      typeEl.textContent = agent.type;

      const descEl = document.createElement("span");
      descEl.className = "fleet-desc";
      const text = agent.error ? `${agent.description} — ${agent.error}` : agent.description;
      descEl.textContent = text;
      descEl.title = text;

      const metaEl = document.createElement("span");
      metaEl.className = "fleet-meta tabular";
      const modelTag = shortModel(agent.model);
      metaEl.textContent = modelTag ? `${modelTag} · ${agent.tools}t` : `${agent.tools}t`;

      row.append(dot, typeEl, descEl, metaEl);
      this.listEl.append(row);
    }

    const overflow = visiblePool.length - slice.length;
    if (overflow > 0) {
      this.moreEl.hidden = false;
      this.moreEl.textContent = `+${overflow} agente${overflow === 1 ? "" : "s"}`;
    } else {
      this.moreEl.hidden = true;
    }
  }

  private prefersReducedMotion(): boolean {
    try {
      return (
        typeof matchMedia === "function" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch {
      return false;
    }
  }

  public highlight(): void {
    if (this.root.hidden) {
      return;
    }
    this.root.scrollIntoView?.({
      behavior: this.prefersReducedMotion() ? "auto" : "smooth",
      block: "nearest",
    });
    this.root.classList?.remove("is-highlighted");
    this.root.classList?.add("is-highlighted");
    if (this.highlightTimer !== null) {
      clearTimeout(this.highlightTimer);
    }
    this.highlightTimer = setTimeout(() => {
      this.root.classList?.remove("is-highlighted");
      this.highlightTimer = null;
    }, 1400);
  }

  public destroy(): void {
    if (this.highlightTimer !== null) {
      clearTimeout(this.highlightTimer);
      this.highlightTimer = null;
    }
  }
}
