import { env } from "swiftui-svelte/env";

export const displayFont = "WixMadeforDisplay-SemiBold";
export const textFont = "WixMadeforText-Regular";
export const mediumFont = "WixMadeforText-Medium";

export function catalogColors() {
  return env.colorScheme === "dark"
    ? { page: "#101010", card: "#1a1a1a", muted: "#202020", caption: "#a5a5a5", pressed: "#292929" } as const
    : { page: "#fdfdfd", card: "#ffffff", muted: "#f0f0f0", caption: "#636363", pressed: "#ececec" } as const;
}
