import type { TabId } from "../components/TabsShell.ts";

const cyberCrabSrc = new URL("./skins/cyber-crab.webp", import.meta.url).href;
const aeroGlassSrc = new URL("./skins/aero-glass.webp", import.meta.url).href;
const brainiactNeonSrc = new URL("./skins/brainiact-neon.webp", import.meta.url).href;
const industrialSrc = new URL("./skins/industrial.webp", import.meta.url).href;
const milspecRadarSrc = new URL("./skins/milspec-radar.webp", import.meta.url).href;
const obsidianGoldSrc = new URL("./skins/obsidian-gold.webp", import.meta.url).href;

export const SKIN_IDS = [
  "brainiact-neon",
  "aero-glass",
  "milspec-radar",
  "obsidian-gold",
  "industrial",
  "cyber-crab",
] as const;

export type SkinId = (typeof SKIN_IDS)[number];

export interface SkinMeta {
  id: SkinId;
  name: string;
  tagline: string;
  accent: string;
  lightAccent: string;
  secondary: string;
  tabColors: Record<TabId, string>;
  tabLightColors: Record<TabId, string>;
  src: string;
}

export const SKIN_META: readonly SkinMeta[] = [
  {
    id: "brainiact-neon",
    name: "Brainiact Neon",
    tagline: "Cúpula cristal · cérebro ciano & magenta",
    accent: "#00f0ff",
    lightAccent: "#0e6b84",
    secondary: "#ff007f",
    tabColors: {
      acoes: "#F59E0B",
      prompts: "#00F0FF",
      cola: "#A855F7",
      timer: "#FB7185",
      agenda: "#10B981",
      skins: "#FF007F",
      memoria: "#3B82F6",
      ajustes: "#14B8A6",
    },
    tabLightColors: {
      acoes: "#92400E",
      prompts: "#0E6B84",
      cola: "#6D28D9",
      timer: "#BE123C",
      agenda: "#047857",
      skins: "#BE185D",
      memoria: "#1D4ED8",
      ajustes: "#0F766E",
    },
    src: brainiactNeonSrc,
  },
  {
    id: "aero-glass",
    name: "Aero Glass",
    tagline: "Cúpula azul-gelo · titânio polido",
    accent: "#38bdf8",
    lightAccent: "#0369a1",
    secondary: "#e0f2fe",
    tabColors: {
      acoes: "#FBBF24",
      prompts: "#38BDF8",
      cola: "#8B5CF6",
      timer: "#F97316",
      agenda: "#22C55E",
      skins: "#F472B6",
      memoria: "#60A5FA",
      ajustes: "#2DD4BF",
    },
    tabLightColors: {
      acoes: "#9A5804",
      prompts: "#0369A1",
      cola: "#5B21B6",
      timer: "#B8320A",
      agenda: "#15803D",
      skins: "#9D174D",
      memoria: "#1E40AF",
      ajustes: "#115E59",
    },
    src: aeroGlassSrc,
  },
  {
    id: "milspec-radar",
    name: "Milspec Radar",
    tagline: "Cúpula fumê · fósforo tático",
    accent: "#4ade80",
    lightAccent: "#157338",
    secondary: "#f59e0b",
    tabColors: {
      acoes: "#EAB308",
      prompts: "#22D3EE",
      cola: "#9333EA",
      timer: "#FB923C",
      agenda: "#4ADE80",
      skins: "#EC4899",
      memoria: "#2563EB",
      ajustes: "#0D9488",
    },
    tabLightColors: {
      acoes: "#854D0E",
      prompts: "#0E7490",
      cola: "#7E22CE",
      timer: "#C2410C",
      agenda: "#157338",
      skins: "#A21CAF",
      memoria: "#1E3A8A",
      ajustes: "#0D665F",
    },
    src: milspecRadarSrc,
  },
  {
    id: "obsidian-gold",
    name: "Obsidian Gold",
    tagline: "Cúpula obsidiana · ametista & ouro",
    accent: "#facc15",
    lightAccent: "#8a4f0a",
    secondary: "#a855f7",
    tabColors: {
      acoes: "#FACC15",
      prompts: "#06B6D4",
      cola: "#C084FC",
      timer: "#F43F5E",
      agenda: "#34D399",
      skins: "#E879F9",
      memoria: "#6366F1",
      ajustes: "#2DD4BF",
    },
    tabLightColors: {
      acoes: "#8A4F0A",
      prompts: "#025E8A",
      cola: "#6B21A8",
      timer: "#B91C1C",
      agenda: "#066E51",
      skins: "#B0164E",
      memoria: "#3730A3",
      ajustes: "#134E4A",
    },
    src: obsidianGoldSrc,
  },
  {
    id: "industrial",
    name: "Industrial",
    tagline: "Cúpula rebitada · âmbar & cobre",
    accent: "#facc15",
    lightAccent: "#9a3412",
    secondary: "#f97316",
    tabColors: {
      acoes: "#F59E0B",
      prompts: "#0EA5E9",
      cola: "#8B5CF6",
      timer: "#EF4444",
      agenda: "#10B981",
      skins: "#F43F5E",
      memoria: "#3B82F6",
      ajustes: "#14B8A6",
    },
    tabLightColors: {
      acoes: "#9A3412",
      prompts: "#0B647E",
      cola: "#5E23A8",
      timer: "#B42818",
      agenda: "#057A55",
      skins: "#B41B5B",
      memoria: "#1D4ED8",
      ajustes: "#0E6962",
    },
    src: industrialSrc,
  },
  {
    id: "cyber-crab",
    name: "Cyber Crab",
    tagline: "Carapaça blindada · âmbar & ciano",
    accent: "#00f0ff",
    lightAccent: "#0e6b84",
    secondary: "#fe9d00",
    tabColors: {
      acoes: "#F59E0B",
      prompts: "#00F0FF",
      cola: "#A855F7",
      timer: "#FB7185",
      agenda: "#10B981",
      skins: "#FE9D00",
      memoria: "#3B82F6",
      ajustes: "#14B8A6",
    },
    tabLightColors: {
      acoes: "#92400E",
      prompts: "#0E6B84",
      cola: "#6D28D9",
      timer: "#BE123C",
      agenda: "#047857",
      skins: "#B45309",
      memoria: "#1D4ED8",
      ajustes: "#0F766E",
    },
    src: cyberCrabSrc,
  },
];

const SKIN_BY_ID: ReadonlyMap<string, SkinMeta> = new Map(
  SKIN_META.map((item) => [item.id, item]),
);

export function getSkinAsset(id?: string | null): SkinMeta {
  if (id) {
    const found = SKIN_BY_ID.get(id);
    if (found) {
      return found;
    }
  }
  return SKIN_META[0];
}
