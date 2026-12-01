import svelte from "eslint-plugin-svelte";
import { svelteNative } from "@sveltenative/swiftui/eslint";
import ts from "typescript-eslint";
import svelteConfig from "./svelte.config.js";

export default ts.config(
  { ignores: ["ios/", ".sveltenative/"] },
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    files: ["**/*.svelte", "**/*.svelte.ts"],
    languageOptions: {
      parserOptions: {
        parser: ts.parser,
        extraFileExtensions: [".svelte"],
        svelteConfig,
      },
    },
  },
  ...svelteNative.map((config) => ({ ...config, files: ["src/**/*"] })),
);
