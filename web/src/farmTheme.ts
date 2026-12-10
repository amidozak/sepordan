import type { FarmType } from "./api";

export const FARM_TYPE_LABELS: Record<FarmType, string> = {
  orchard: "باغ",
  rice: "شالی",
  wheat: "گندم",
  vegetable: "صیفی",
  greenhouse: "گلخانه",
  mixed: "مختلط",
};

export const FARM_TYPE_THEME: Record<
  FarmType,
  { accent: string; accentSoft: string; ink: string }
> = {
  orchard: { accent: "#2f5d3a", accentSoft: "#e4efe6", ink: "#1c3322" },
  rice: { accent: "#2a6f6b", accentSoft: "#e2f1ef", ink: "#163d3a" },
  wheat: { accent: "#a67c2d", accentSoft: "#f5eedc", ink: "#4a3814" },
  vegetable: { accent: "#3f7d2e", accentSoft: "#eaf3e4", ink: "#243f1a" },
  greenhouse: { accent: "#3a6d7a", accentSoft: "#e4eef1", ink: "#1d3840" },
  mixed: { accent: "#6b5a3e", accentSoft: "#f0ebe3", ink: "#3a3124" },
};

export function applyFarmTheme(type: FarmType | null) {
  const root = document.documentElement;
  if (!type) {
    root.style.removeProperty("--farm-accent");
    root.style.removeProperty("--farm-accent-soft");
    root.style.removeProperty("--farm-ink");
    return;
  }
  const theme = FARM_TYPE_THEME[type] || FARM_TYPE_THEME.mixed;
  root.style.setProperty("--farm-accent", theme.accent);
  root.style.setProperty("--farm-accent-soft", theme.accentSoft);
  root.style.setProperty("--farm-ink", theme.ink);
}
