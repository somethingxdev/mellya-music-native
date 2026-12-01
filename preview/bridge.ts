import { PreviewPlayback } from "./playback";

export type MirrorNode = {
  id: number;
  kind: "fragment" | "element" | "text";
  name: string;
  text: string;
  attributes: Map<string, unknown>;
  children: MirrorNode[];
  parent: MirrorNode | null;
};

export interface PreviewEnvConfig {
  colorScheme: "light" | "dark";
  viewportWidth: number;
  viewportHeight: number;
  safeAreaInsets: { top: number; leading: number; bottom: number; trailing: number };
  fontScale: number;
}

const OPCODE_ROOT = 0;
const OPCODE_INSERT = 1;
const OPCODE_MOVE = 2;
const OPCODE_REMOVE = 3;
const OPCODE_ATTR = 4;
const OPCODE_UNATTR = 5;
const OPCODE_TEXT = 6;
const OPCODE_NAME = 7;
const PROTOCOL_VERSION = 4;

interface NodeRecord {
  id: number;
  kind: "element" | "text";
  name: string;
  text: string;
  attributes: [string, unknown][];
  children: NodeRecord[];
}

const DEMO_USER_KEY = "mellya_preview_demo_user";
const SECURE_PREFIX = "mellya_preview_secure:";

export function isDemoUserEnabled(): boolean {
  return window.localStorage.getItem(DEMO_USER_KEY) === "1";
}

export function setDemoUserEnabled(enabled: boolean) {
  if (enabled) {
    window.localStorage.setItem(DEMO_USER_KEY, "1");
  } else {
    window.localStorage.removeItem(DEMO_USER_KEY);
  }
}

export function serializeTree(node: MirrorNode | null, depth = 0): string {
  if (!node) return "(empty)";
  const indent = "  ".repeat(depth);
  let line = "";
  if (node.kind === "element") {
    const attrs = [...node.attributes.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${JSON.stringify(node.name === "securefield" && k === "value" ? "••••" : v)}`)
      .join(" ");
    line = `${indent}<${node.name}${attrs ? " " + attrs : ""}>`;
  } else if (node.kind === "fragment") {
    line = `${indent}#fragment`;
  } else {
    line = `${indent}${JSON.stringify(node.text)}`;
  }
  const lines = [line];
  for (const child of node.children) {
    lines.push(serializeTree(child, depth + 1));
  }
  return lines.join("\n");
}

export interface BridgeHost {
  getRoot: () => MirrorNode | null;
  updateEnv: (next: PreviewEnvConfig) => void;
  subscribeRender: (listener: (duration?: number) => void) => () => void;
}

export function installPreviewBridge(initialEnv: PreviewEnvConfig): BridgeHost {
  const nodes = new Map<number, MirrorNode>();
  const names: string[] = [];
  const roots = new Map<number, MirrorNode>();
  const renderListeners = new Set<(duration?: number) => void>();
  let animationDuration: number | undefined;
  let currentEnv: PreviewEnvConfig = { ...initialEnv };
  let renderScheduled = false;

  const scheduleRender = () => {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(() => {
      renderScheduled = false;
      const duration = animationDuration;
      animationDuration = undefined;
      for (const listener of renderListeners) listener(duration);
    });
  };

  const buildNode = (record: NodeRecord): MirrorNode => {
    const node: MirrorNode = {
      id: record.id,
      kind: record.kind,
      name: record.name,
      text: record.text,
      attributes: new Map(record.attributes.filter(([, value]) => value !== null)),
      children: [],
      parent: null,
    };
    nodes.set(node.id, node);
    for (const child of record.children) {
      const built = buildNode(child);
      built.parent = node;
      node.children.push(built);
    }
    return node;
  };

  const forgetNode = (node: MirrorNode) => {
    nodes.delete(node.id);
    for (const child of node.children) {
      forgetNode(child);
    }
  };

  const detachNode = (node: MirrorNode) => {
    if (!node.parent) return;
    const idx = node.parent.children.indexOf(node);
    if (idx !== -1) node.parent.children.splice(idx, 1);
    node.parent = null;
  };

  const placeNode = (parent: MirrorNode, node: MirrorNode, before: number) => {
    detachNode(node);
    const index =
      before === 0
        ? parent.children.length
        : parent.children.findIndex((child) => child.id === before);
    if (index === -1) {
      parent.children.push(node);
    } else {
      parent.children.splice(index, 0, node);
    }
    node.parent = parent;
  };

  const parseAndApplyCommit = (json: string) => {
    const tokens = JSON.parse(json) as unknown[];
    let cursor = 0;
    const readInt = () => Number(tokens[cursor++]);
    const readStr = () => String(tokens[cursor++]);
    const readVal = () => tokens[cursor++];
    const readName = () => names[readInt()] ?? "";
    const readRecord = (): NodeRecord => {
      const id = readInt();
      if (id < 0) {
        return {
          id: -id,
          kind: "text",
          name: "",
          text: readStr(),
          attributes: [],
          children: [],
        };
      }
      const name = readName();
      const attrCount = readInt();
      const attributes: [string, unknown][] = [];
      for (let i = 0; i < attrCount; i++) {
        attributes.push([readName(), readVal()]);
      }
      const childCount = readInt();
      const children: NodeRecord[] = [];
      for (let i = 0; i < childCount; i++) {
        children.push(readRecord());
      }
      return { id, kind: "element", name, text: "", attributes, children };
    };

    while (cursor < tokens.length) {
      const opcode = readInt();
      switch (opcode) {
        case OPCODE_ROOT: {
          const id = readInt();
          const protocol = readInt();
          const mount = readInt();
          if (protocol !== PROTOCOL_VERSION) {
            console.warn(`Svelte Native protocol mismatch: expected ${PROTOCOL_VERSION}, got ${protocol}`);
          }
          const root: MirrorNode = {
            id,
            kind: "fragment",
            name: "",
            text: "",
            attributes: new Map(),
            children: [],
            parent: null,
          };
          nodes.set(id, root);
          roots.set(mount, root);
          break;
        }
        case OPCODE_INSERT: {
          const parent = nodes.get(readInt());
          const before = readInt();
          const record = readRecord();
          if (parent) placeNode(parent, buildNode(record), before);
          break;
        }
        case OPCODE_MOVE: {
          const parent = nodes.get(readInt());
          const before = readInt();
          const node = nodes.get(readInt());
          if (parent && node) placeNode(parent, node, before);
          break;
        }
        case OPCODE_REMOVE: {
          const node = nodes.get(readInt());
          if (node) {
            detachNode(node);
            forgetNode(node);
            for (const [mount, root] of roots) {
              if (root === node) roots.delete(mount);
            }
          }
          break;
        }
        case OPCODE_ATTR: {
          const node = nodes.get(readInt());
          const name = readName();
          const value = readVal();
          if (node) node.attributes.set(name, value);
          break;
        }
        case OPCODE_UNATTR: {
          const node = nodes.get(readInt());
          const name = readName();
          if (node) node.attributes.delete(name);
          break;
        }
        case OPCODE_TEXT: {
          const node = nodes.get(readInt());
          const text = readStr();
          if (node) node.text = text;
          break;
        }
        case OPCODE_NAME: {
          names.push(readStr());
          break;
        }
      }
    }
    scheduleRender();
  };

  const emitNativeEvent = (moduleName: string, event: string, payload: unknown) => {
    const fn = (globalThis as Record<string, unknown>).__svelteNativeEvent as
      | ((module: string, event: string, json: string, buffers: unknown[]) => void)
      | undefined;
    fn?.(moduleName, event, JSON.stringify(payload), []);
  };

  const playback = new PreviewPlayback((event, payload) => {
    emitNativeEvent("playback", event, payload);
  });

  let appearance: "light" | "dark" | "system" = "system";
  const envPayload = (cfg: PreviewEnvConfig) => ({
    colorScheme: appearance === "system" ? cfg.colorScheme : appearance,
    systemColorScheme: cfg.colorScheme,
    liquidGlass: true,
    reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    reduceTransparency: false,
    increaseContrast: false,
    voiceOver: false,
    switchControl: false,
    differentiateWithoutColor: false,
    invertColors: false,
    boldText: false,
    buttonShapes: false,
    dynamicTypeSize: "large",
    locale: navigator.language || "en-US",
    languages: [...navigator.languages],
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    layoutDirection: "leftToRight",
    horizontalSizeClass: "compact",
    verticalSizeClass: "regular",
    scenePhase: "active",
    safeAreaInsets: cfg.safeAreaInsets,
    keyboardHeight: 0,
    viewportWidth: cfg.viewportWidth,
    viewportHeight: cfg.viewportHeight,
    pixelRatio: window.devicePixelRatio || 2,
    fontScale: cfg.fontScale,
    platform: "ios",
    idiom: "phone",
    onLine: navigator.onLine,
    userAgent: "MellyaMusicPreview/1.0 (iPhone; iOS 18.0)",
  });

  const originalFetch = window.fetch.bind(window);
  function applyEnvironment() {
    const payload = envPayload(currentEnv);
    const frame = document.getElementById("iphone-frame");
    frame?.classList.toggle("theme-dark", payload.colorScheme === "dark");
    frame?.classList.toggle("theme-light", payload.colorScheme === "light");
    const update = (globalThis as Record<string, unknown>).__svelteEnvironment as ((json: string) => void) | undefined;
    update?.(JSON.stringify(payload));
    scheduleRender();
  }
  const demoUser = () => ({
    id: "00000000-0000-0000-0000-000000000001", email: "demo@mellya.preview",
    aud: "authenticated", role: "authenticated",
    user_metadata: JSON.parse(localStorage.getItem("mellya.preview.demo.metadata") ?? "{}"),
  });
  const sample = { track_id: "kJQP7kiw5Fk", title: "Despacito", artist: "Luis Fonsi", duration: 282, thumbnail: null };
  const demoLikes = new Map([[sample.track_id, sample]]);
  const demoHistory = [{ ...sample, id: 1, played_at: new Date().toISOString() }];
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

    if (isDemoUserEnabled() && url.startsWith(`${import.meta.env.VITE_SUPABASE_URL}/`)) {
      if (url.includes("/auth/v1/logout")) {
        setDemoUserEnabled(false);
        return new Response(null, { status: 204 });
      }
      if (url.includes("/auth/v1/user")) {
        if (init?.method === "PUT") {
          const { data } = JSON.parse(String(init.body));
          localStorage.setItem("mellya.preview.demo.metadata", JSON.stringify({ ...demoUser().user_metadata, ...data }));
        }
        return new Response(
          JSON.stringify(demoUser()),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/rest/v1/likes")) {
        const filter = new URL(url).searchParams.get("track_id");
        if (init?.method === "POST") {
          const row = JSON.parse(String(init.body)) as typeof sample;
          demoLikes.set(row.track_id, row);
        } else if (init?.method === "DELETE" && filter?.startsWith("eq.")) {
          demoLikes.delete(filter.slice(3));
        }
        return Response.json([...demoLikes.values()].filter((row) => !filter?.startsWith("eq.") || row.track_id === filter.slice(3)));
      }
      if (url.includes("/rest/v1/history")) {
        if (init?.method === "POST") {
          const row = JSON.parse(String(init.body)) as typeof sample;
          demoHistory.unshift({ ...row, id: demoHistory.length + 1, played_at: new Date().toISOString() });
        }
        return Response.json(demoHistory);
      }
    }

    if (url.startsWith("https://music.youtube.com/")) {
      const headers: Record<string, string> = {};
      if (init?.headers) {
        const h = new Headers(init.headers);
        h.forEach((value, key) => {
          headers[key] = value;
        });
      }
      const body = typeof init?.body === "string" ? init.body : undefined;
      return originalFetch("/__yt_proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          method: init?.method ?? "GET",
          headers,
          body,
        }),
        signal: init?.signal,
      });
    }

    return originalFetch(input, init);
  };

  Object.assign(globalThis, {
    __nativeEnvironment: () => JSON.stringify(envPayload(currentEnv)),
    __nativeNow: () => performance.now(),
    __nativeProtocols: [PROTOCOL_VERSION],
    __nativeCommit: (json: string, animation?: string) => {
      if (animation) animationDuration = JSON.parse(animation)?.duration;
      parseAndApplyCommit(json);
    },
    __nativeAction: () => {
      // No host actions needed for App root.
    },
    __nativeRequestFrame: () => {
      requestAnimationFrame((time) => {
        const frameFn = (globalThis as Record<string, unknown>).__svelteFrame as
          | ((t: number) => void)
          | undefined;
        frameFn?.(time);
      });
    },
    __nativeInvoke: (_id: number, method: string, json: string) => {
      if (method === "colorScheme") {
        appearance = JSON.parse(json).value;
        applyEnvironment();
      }
    },
    __nativeModules: () =>
      JSON.stringify({
        playback: {
          snapshot: "async",
          enqueue: "async",
          play: "async",
          setQueue: "async",
          playYouTube: "async",
          resolveSource: "async",
          failSource: "async",
          toggle: "async",
          toggleRepeat: "async",
          next: "async",
          previous: "async",
          seek: "async",
          clear: "async",
          reset: "async",
        },
        lyrics: { lookup: "async" },
        secureStorage: { get: "async", set: "async", delete: "async" },
        haptics: { impact: "async", notification: "async", selection: "async" },
        clipboard: { readText: "async", writeText: "async", hasText: "async" },
        share: { share: "async" },
        links: { open: "async", canOpen: "async" },
      }),
    __nativeCall: (id: number, moduleName: string, method: string, json: string) => {
      const replyFn = (globalThis as Record<string, unknown>).__svelteNativeReply as
        | ((callId: number, error: string | null, resultJson: string | null, buffers: unknown[]) => void)
        | undefined;
      queueMicrotask(() => {
        try {
          const args = JSON.parse(json) as unknown[];
          let result: unknown = null;
          if (moduleName === "playback") {
            result = playback.call(method, args);
          } else if (moduleName === "lyrics") {
            result = { plain: "Live lyrics are available in the iPhone app.", lines: [], instrumental: false };
          } else if (moduleName === "secureStorage") {
            const key = String(args[0] ?? "");
            if (method === "get") {
              if (isDemoUserEnabled() && key.includes("-auth-token")) {
                result = JSON.stringify({
                  access_token: "demo-access-token",
                  refresh_token: "demo-refresh-token",
                  token_type: "bearer",
                  expires_in: 3600,
                  expires_at: Math.floor(Date.now() / 1000) + 3600,
                  user: demoUser(),
                });
              } else {
                result = window.localStorage.getItem(SECURE_PREFIX + key);
              }
            } else if (method === "set") {
              window.localStorage.setItem(SECURE_PREFIX + key, String(args[1] ?? ""));
            } else if (method === "delete") {
              window.localStorage.removeItem(SECURE_PREFIX + key);
            }
          } else if (moduleName === "links") {
            if (method === "open") {
              window.open(String(args[0] ?? ""), "_blank", "noopener");
              result = true;
            } else if (method === "canOpen") {
              result = true;
            }
          } else if (moduleName === "clipboard") {
            if (method === "hasText") result = false;
            else if (method === "readText") result = "";
          } else if (moduleName === "share") {
            result = false;
          }
          replyFn?.(id, null, result === undefined ? "null" : JSON.stringify(result), []);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Native call failed";
          replyFn?.(id, JSON.stringify({ message, code: "preview" }), null, []);
        }
      });
    },
    __nativeCancel: () => {},
    __nativePull: () => {},
    __nativeRelease: () => {},
  });

  return {
    getRoot: () => {
      const first = roots.values().next().value;
      return first ?? null;
    },
    updateEnv: (next: PreviewEnvConfig) => {
      currentEnv = { ...next };
      applyEnvironment();
    },
    subscribeRender: (listener: () => void) => {
      renderListeners.add(listener);
      return () => renderListeners.delete(listener);
    },
  };
}
