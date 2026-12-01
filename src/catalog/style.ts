import { env } from "@sveltenative/swiftui/env";

export const displayFont = "WixMadeforDisplay-SemiBold";

export const coverRadius = 12;
export const playerSurface = "#191919";

export const darkColors = {
  page: "#0b0b0e",
  card: "#212125",
  muted: "#1c1f23",
  foreground: "#f7f8f9",
  caption: "#a6a9ae",
  border: "#ffffff20",
  accent: "#60e5b7",
} as const;

export function catalogColors() {
  return env.colorScheme === "dark" ? darkColors : {
    page: "#ffffff",
    card: "#f5f6f7",
    muted: "#eaedf0",
    foreground: "#121417",
    caption: "#555b62",
    border: "#00000020",
    accent: "#00664d",
  } as const;
}
