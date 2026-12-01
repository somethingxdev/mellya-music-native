import {
  installPreviewBridge,
  isDemoUserEnabled,
  serializeTree,
  setDemoUserEnabled,
  type PreviewEnvConfig,
} from "./bridge";
import { PreviewRenderer } from "./renderer";

type DeviceId = "iphone-16-pro" | "iphone-16-pro-max" | "iphone-se";

const DEVICES: Record<
  DeviceId,
  { width: number; height: number; top: number; bottom: number }
> = {
  "iphone-16-pro": { width: 393, height: 852, top: 54, bottom: 28 },
  "iphone-16-pro-max": { width: 440, height: 956, top: 54, bottom: 28 },
  "iphone-se": { width: 375, height: 667, top: 28, bottom: 10 },
};

const envConfig: PreviewEnvConfig = {
  colorScheme: "light",
  viewportWidth: DEVICES["iphone-16-pro"].width,
  viewportHeight: DEVICES["iphone-16-pro"].height,
  safeAreaInsets: { top: 54, leading: 0, bottom: 28, trailing: 0 },
  fontScale: 1,
};

const bridge = installPreviewBridge(envConfig);

async function boot() {
  // Import the real app entry after installing the native bridge globals.
  await import("../src/main.ts");

  const screenEl = document.getElementById("iphone-screen")!;
  const frameEl = document.getElementById("iphone-frame")!;
  const deviceSelect = document.getElementById("device-select") as HTMLSelectElement;
  const themeSelect = document.getElementById("theme-select") as HTMLSelectElement;
  const fontSelect = document.getElementById("font-select") as HTMLSelectElement;
  const demoToggle = document.getElementById("demo-toggle") as HTMLButtonElement;
  const treeToggle = document.getElementById("tree-toggle") as HTMLButtonElement;
  const treeRefresh = document.getElementById("tree-refresh") as HTMLButtonElement;
  const inspector = document.getElementById("inspector")!;
  const treeOutput = document.getElementById("tree-output")!;

  const renderer = new PreviewRenderer(screenEl);

  const syncInspector = () => {
    if (!inspector.classList.contains("hidden")) {
      treeOutput.textContent = serializeTree(bridge.getRoot());
    }
  };

  bridge.subscribeRender((duration) => {
    renderer.render(bridge.getRoot(), envConfig.fontScale, duration);
    syncInspector();
  });

  const mountAppFn = (globalThis as Record<string, unknown>).__svelteMount as
    | ((id: number, name: string, json: string) => void)
    | undefined;
  mountAppFn?.(1, "default", JSON.stringify({ props: {}, actions: [] }));

  const syncDemoLabel = () => {
    const enabled = isDemoUserEnabled();
    demoToggle.textContent = `Demo User: ${enabled ? "On" : "Off"}`;
    demoToggle.classList.toggle("active", enabled);
  };
  syncDemoLabel();

  demoToggle.addEventListener("click", () => {
    setDemoUserEnabled(!isDemoUserEnabled());
    window.location.reload();
  });

  deviceSelect.addEventListener("change", () => {
    const id = deviceSelect.value as DeviceId;
    const spec = DEVICES[id];
    frameEl.dataset.device = id;
    envConfig.viewportWidth = spec.width;
    envConfig.viewportHeight = spec.height;
    envConfig.safeAreaInsets = {
      top: spec.top,
      leading: 0,
      bottom: spec.bottom,
      trailing: 0,
    };
    bridge.updateEnv(envConfig);
  });

  themeSelect.addEventListener("change", () => {
    const scheme = themeSelect.value === "dark" ? "dark" : "light";
    envConfig.colorScheme = scheme;
    frameEl.classList.toggle("theme-dark", scheme === "dark");
    frameEl.classList.toggle("theme-light", scheme === "light");
    bridge.updateEnv(envConfig);
  });

  fontSelect.addEventListener("change", () => {
    envConfig.fontScale = Number(fontSelect.value) || 1;
    bridge.updateEnv(envConfig);
  });

  treeToggle.addEventListener("click", () => {
    inspector.classList.toggle("hidden");
    treeToggle.classList.toggle("active", !inspector.classList.contains("hidden"));
    syncInspector();
  });

  treeRefresh.addEventListener("click", syncInspector);
}

void boot();
