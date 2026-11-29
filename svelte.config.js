import { swiftuiPreprocess } from "swiftui-svelte/preprocess";

export default {
  preprocess: [swiftuiPreprocess()],
  compilerOptions: {
    experimental: { customRenderer: "swiftui-svelte/renderer" },
  },
};
