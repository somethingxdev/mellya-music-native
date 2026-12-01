import { svelte } from "@sveltejs/vite-plugin-svelte";
import { svelteNative } from "@sveltenative/swiftui/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    svelte(),
    svelteNative({
      entry: "src/main.ts",
      outFile: "ios/MellyaMusic/JavaScript/app.js",
      swift: "ios/MellyaMusic",
    }),
  ],
});
