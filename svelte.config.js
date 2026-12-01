import { svelteNativePreprocess } from "@sveltenative/swiftui/preprocess";

export default {
  preprocess: [svelteNativePreprocess()],
  compilerOptions: {
    experimental: { customRenderer: "@sveltenative/swiftui/renderer" },
  },
};
