import aeroGlassSrc from "./skins/aero-glass.webp";
import brainiactNeonSrc from "./skins/brainiact-neon.webp";
import industrialSrc from "./skins/industrial.webp";
import milspecRadarSrc from "./skins/milspec-radar.webp";
import obsidianGoldSrc from "./skins/obsidian-gold.webp";

export const SKIN_IDS = [
  "brainiact-neon",
  "aero-glass",
  "milspec-radar",
  "obsidian-gold",
  "industrial",
] as const;

export type SkinId = (typeof SKIN_IDS)[number];

export interface SkinMeta {
  id: SkinId;
  name: string;
  tagline: string;
  accent: string;
  lightAccent: string;
  secondary: string;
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
    src: brainiactNeonSrc,
  },
  {
    id: "aero-glass",
    name: "Aero Glass",
    tagline: "Cúpula azul-gelo · titânio polido",
    accent: "#38bdf8",
    lightAccent: "#0369a1",
    secondary: "#e0f2fe",
    src: aeroGlassSrc,
  },
  {
    id: "milspec-radar",
    name: "Milspec Radar",
    tagline: "Cúpula fumê · fósforo tático",
    accent: "#4ade80",
    lightAccent: "#157338",
    secondary: "#f59e0b",
    src: milspecRadarSrc,
  },
  {
    id: "obsidian-gold",
    name: "Obsidian Gold",
    tagline: "Cúpula obsidiana · ametista & ouro",
    accent: "#facc15",
    lightAccent: "#8a4f0a",
    secondary: "#a855f7",
    src: obsidianGoldSrc,
  },
  {
    id: "industrial",
    name: "Industrial",
    tagline: "Cúpula rebitada · âmbar & cobre",
    accent: "#facc15",
    lightAccent: "#9a3412",
    secondary: "#f97316",
    src: industrialSrc,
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
