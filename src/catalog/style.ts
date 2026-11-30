import { env } from "swiftui-svelte/env";

export const displayFont = "WixMadeforDisplay-SemiBold";
export const textFont = "WixMadeforText-Regular";
export const mediumFont = "WixMadeforText-Medium";

export const cossRadius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 14,
  card: 16,
} as const;

export function catalogColors() {
  return env.colorScheme === "dark"
    ? ({
        page: "#0a0a0a",
        card: "#141414",
        muted: "#1c1c1c",
        foreground: "#f5f5f5",
        caption: "#a3a3a3",
        border: "#ffffff14",
        pressed: "#242424",
        primary: "#f5f5f5",
        primaryForeground: "#171717",
        destructive: "#ef4444",
      } as const)
    : ({
        page: "#ffffff",
        card: "#ffffff",
        muted: "#f5f5f5",
        foreground: "#262626",
        caption: "#737373",
        border: "#00000014",
        pressed: "#efefef",
        primary: "#262626",
        primaryForeground: "#fafafa",
        destructive: "#ef4444",
      } as const);
}
