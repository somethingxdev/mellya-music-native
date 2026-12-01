import { svelte } from "@sveltejs/vite-plugin-svelte";
import { svelteNative } from "@sveltenative/swiftui/vite";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: [{ find: /^\.\/youtube-transport\.ts$/, replacement: fileURLToPath(new URL("./src/lib/swiftytube-transport.ts", import.meta.url)) }] },
  define: { "import.meta.env.VITE_MELLYA_CATALOG_URL": "undefined" },
  plugins: [
    svelte(),
    svelteNative({
      entry: "src/main.ts",
      outFile: "ios/MellyaMusic/JavaScript/app.js",
      swift: "ios/MellyaMusic",
    }),
  ],
});
