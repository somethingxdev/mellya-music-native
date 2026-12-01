import type { MirrorNode } from "./bridge";

type DispatchFn = (id: number, type: string, payload?: unknown) => void;

function dispatch(id: number, type: string, payload: unknown = null) {
  const fn = (globalThis as Record<string, unknown>).__svelteDispatch as DispatchFn | undefined;
  fn?.(id, type, payload);
}

function isTruthyAttr(value: unknown): boolean {
  return value !== undefined && value !== false && value !== null;
}

function resolveColor(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  switch (value) {
    case "primary":
      return "var(--ios-label)";
    case "secondary":
      return "var(--ios-secondary)";
    case "accent":
      return "var(--ios-tint)";
    case "red":
      return "#ff3b30";
    case "orange":
      return "#ff9500";
    case "yellow":
      return "#ffcc00";
    case "green":
      return "#34c759";
    case "blue":
      return "#007aff";
    case "clear":
    case "transparent":
      return "transparent";
    default:
      return value;
  }
}

function resolveWeight(weight: unknown): string | undefined {
  if (typeof weight !== "string") return undefined;
  const map: Record<string, string> = {
    ultraLight: "100",
    thin: "200",
    light: "300",
    regular: "400",
    medium: "500",
    semibold: "600",
    bold: "700",
    heavy: "800",
    black: "900",
  };
  return map[weight];
}

const FONT_SIZE_MAP: Record<string, { size: number; weight: string }> = {
  largeTitle: { size: 34, weight: "700" },
  title: { size: 28, weight: "600" },
  title2: { size: 22, weight: "600" },
  title3: { size: 20, weight: "600" },
  headline: { size: 17, weight: "600" },
  body: { size: 17, weight: "400" },
  callout: { size: 16, weight: "400" },
  subheadline: { size: 15, weight: "400" },
  footnote: { size: 13, weight: "400" },
  caption: { size: 12, weight: "400" },
  caption2: { size: 11, weight: "400" },
};

function parentDirection(node: MirrorNode): "horizontal" | "vertical" {
  let cur = node.parent;
  while (cur && cur.kind === "fragment") {
    cur = cur.parent;
  }
  if (!cur) return "vertical";
  return cur.name === "hstack" || cur.name === "lazyhstack" || cur.name === "sectionview"
    ? "horizontal"
    : "vertical";
}

function applyFrameAndStyle(el: HTMLElement, node: MirrorNode, fontScale: number) {
  const attrs = node.attributes;
  const motion = attrs.get("keyframes") as { x?: { value: number; duration: number; curve: string }[] } | undefined;
  if (motion?.x?.length === 1 && motion.x[0].curve === "linear") {
    el.style.setProperty("--sw-drift-x", `${motion.x[0].value}px`);
    el.style.animation = `sw-drift ${motion.x[0].duration}ms linear infinite`;
  }
  const parentDir = parentDirection(node);

  const padding = attrs.get("padding");
  if (typeof padding === "number") {
    el.style.padding = `${padding}px`;
  } else if (padding && typeof padding === "object") {
    const p = padding as Record<string, number | undefined>;
    const top = p.top ?? p.vertical ?? 0;
    const bottom = p.bottom ?? p.vertical ?? 0;
    const left = p.leading ?? p.horizontal ?? 0;
    const right = p.trailing ?? p.horizontal ?? 0;
    el.style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
  }

  const width = attrs.get("width");
  if (typeof width === "number") {
    el.style.width = `${width}px`;
    el.style.flexShrink = "0";
  }
  const height = attrs.get("height");
  if (typeof height === "number") {
    el.style.height = `${height}px`;
    el.style.flexShrink = "0";
  }
  const minHeight = attrs.get("minheight");
  if (typeof minHeight === "number") {
    el.style.minHeight = `${minHeight}px`;
  }
  const maxWidth = attrs.get("maxwidth");
  if (maxWidth === "infinity") {
    el.style.width = "100%";
    el.style.maxWidth = "100%";
    if (parentDir === "horizontal") {
      el.style.flex = "1 1 0%";
      el.style.minWidth = "0";
    } else {
      el.style.alignSelf = "stretch";
    }
  } else if (typeof maxWidth === "number") {
    el.style.maxWidth = `${maxWidth}px`;
  }
  const maxHeight = attrs.get("maxheight");
  if (maxHeight === "infinity") {
    if (typeof minHeight !== "number") el.style.minHeight = "0";
    if (parentDir === "vertical") {
      el.style.flex = "1 1 0%";
    }
    el.style.height = "100%";
  } else if (typeof maxHeight === "number") {
    el.style.maxHeight = `${maxHeight}px`;
    el.dataset.heightFrame = String(node.id);
  }

  if (attrs.get("colorscheme") === "dark") {
    el.classList.add("sw-colorscheme-dark");
  }

  const tint = resolveColor(attrs.get("tint"));
  if (tint) el.style.setProperty("--ios-tint", tint);

  const border = attrs.get("border");
  if (border && typeof border === "object") {
    const b = border as { color?: unknown; width?: unknown };
    const bColor = resolveColor(b.color) ?? "var(--ios-separator)";
    const bWidth = typeof b.width === "number" ? b.width : 1;
    el.style.border = `${bWidth}px solid ${bColor}`;
  }

  const bg = resolveColor(attrs.get("background"));
  if (bg) el.style.backgroundColor = bg;

  const radius = attrs.get("radius");
  if (typeof radius === "number") el.style.borderRadius = `${radius}px`;
  const clip = attrs.get("clipshape");
  if (clip && typeof clip === "object" && "bottomLeading" in clip) {
    const corners = clip as Record<string, number>;
    el.style.borderRadius = ["topLeading", "topTrailing", "bottomTrailing", "bottomLeading"]
      .map(key => `${corners[key] ?? 0}px`).join(" ");
    el.style.overflow = "hidden";
  }
  if (attrs.get("hittestable") === false) el.inert = true;

  if (isTruthyAttr(attrs.get("clipped"))) el.style.overflow = "hidden";

  const opacity = attrs.get("opacity");
  if (typeof opacity === "number") el.style.opacity = String(opacity);

  const blend = attrs.get("blendmode");
  if (typeof blend === "string" && blend) {
    el.style.mixBlendMode = blend;
  }

  const scale = attrs.get("scale");
  const rotation = attrs.get("rotation");
  if (typeof scale === "number" || typeof rotation === "number") {
    const s = typeof scale === "number" ? `scale(${scale})` : "";
    const r = typeof rotation === "number" ? `rotate(${rotation}deg)` : "";
    el.style.transform = [s, r].filter(Boolean).join(" ");
    el.style.transition = el.style.transition || "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)";
  }

  const phases = attrs.get("phases");
  if (Array.isArray(phases) && phases.length >= 2 && typeof el.animate === "function") {
    const steps = phases as Array<{
      scale?: number;
      x?: number;
      y?: number;
      rotation?: number;
      opacity?: number;
      animation?: { duration?: number };
    }>;
    const stepDurations = steps.map((step) => Math.max(500, step.animation?.duration ?? 5000));
    const totalDuration = stepDurations.reduce((sum, d) => sum + d, 0);
    const closedSteps = [...steps, steps[0]];
    let elapsed = 0;
    const keyframes: Keyframe[] = closedSteps.map((step, idx) => {
      const offset = idx === closedSteps.length - 1 ? 1 : elapsed / totalDuration;
      if (idx < stepDurations.length) elapsed += stepDurations[idx];
      const tx = step.x ?? 0;
      const ty = step.y ?? 0;
      const sc = step.scale ?? (typeof scale === "number" ? scale : 1);
      const rot = step.rotation ?? (typeof rotation === "number" ? rotation : 0);
      return {
        offset,
        transform: `translate(${tx}px, ${ty}px) scale(${sc}) rotate(${rot}deg)`,
        opacity: step.opacity ?? (typeof opacity === "number" ? opacity : 1),
      };
    });
    const anim = el.animate(keyframes, {
      duration: totalDuration,
      iterations: Infinity,
      easing: "ease-in-out",
    });
    const now = Number(document.timeline?.currentTime ?? performance.now());
    anim.currentTime = now % totalDuration;
  }

  const blur = attrs.get("blur");
  const saturation = attrs.get("saturation");
  const filters: string[] = [];
  if (typeof blur === "number" && blur > 0) filters.push(`blur(${blur}px)`);
  if (typeof saturation === "number" && saturation !== 1) filters.push(`saturate(${saturation})`);
  if (filters.length) el.style.filter = filters.join(" ");

  const shadow = attrs.get("shadow");
  if (shadow && typeof shadow === "object") {
    const s = shadow as Record<string, unknown>;
    const x = Number(s.x ?? 0);
    const y = Number(s.y ?? 2);
    const r = Number(s.radius ?? 6);
    const color = resolveColor(s.color) ?? "rgba(0,0,0,0.18)";
    el.style.boxShadow = `${x}px ${y}px ${r}px ${color}`;
  }

  const pressed = attrs.get("pressed");
  if (pressed && typeof pressed === "object") {
    const pr = pressed as Record<string, unknown>;
    el.classList.add("sw-btn-pressed");
    if (typeof pr.opacity === "number") {
      el.style.setProperty("--pressed-opacity", String(pr.opacity));
    }
    if (typeof pr.scale === "number") {
      el.style.setProperty("--pressed-scale", String(pr.scale));
    }
    const prBg = resolveColor(pr.background);
    if (prBg) {
      el.style.setProperty("--pressed-bg", prBg);
    }
  }

  const frameAlign = attrs.get("framealignment");
  if (typeof frameAlign === "string") {
    if (frameAlign === "center" && el.classList.contains("sw-stack")) el.style.justifyContent = "center";
    if (frameAlign.includes("Leading") || frameAlign === "leading") {
      if (el.classList.contains("sw-hstack")) el.style.justifyContent = "flex-start";
      if (el.classList.contains("sw-vstack")) el.style.alignItems = "flex-start";
      el.style.textAlign = "left";
    }
    if (frameAlign.includes("top")) {
      if (el.classList.contains("sw-vstack")) el.style.justifyContent = "flex-start";
    }
    if (frameAlign.toLowerCase().includes("trailing") && el.classList.contains("sw-hstack")) {
      el.style.justifyContent = "flex-end";
    }
    if (frameAlign.startsWith("top") && el.classList.contains("sw-hstack")) {
      el.style.alignItems = "flex-start";
    }
  }

  if (node.name === "txt") {
    const font = attrs.get("font");
    const fontSpec = typeof font === "string" ? FONT_SIZE_MAP[font] : undefined;
    const rawSize = typeof attrs.get("size") === "number" ? Number(attrs.get("size")) : fontSpec?.size ?? 16;
    el.style.fontSize = `${Math.round(rawSize * fontScale * 10) / 10}px`;

    const fontName = attrs.get("fontname");
    if (typeof fontName === "string" && fontName) {
      el.style.fontFamily = `"${fontName}", -apple-system, sans-serif`;
    }

    if (attrs.get("design") === "monospaced") {
      el.style.fontVariantNumeric = "tabular-nums";
    }

    const weight = resolveWeight(attrs.get("weight")) ?? fontSpec?.weight;
    if (weight) el.style.fontWeight = weight;

    const tracking = attrs.get("tracking");
    if (typeof tracking === "number") el.style.letterSpacing = `${tracking}px`;

    const color = resolveColor(attrs.get("color"));
    if (color) el.style.color = color;

    const alignment = attrs.get("alignment");
    if (alignment === "center") el.style.textAlign = "center";
    if (frameAlign === "bottomLeading") {
      el.style.alignSelf = "end";
      el.style.height = "auto";
    }

    const lines = attrs.get("lines");
    if (typeof lines === "number" && lines > 0) {
      el.style.display = "-webkit-box";
      el.style.webkitBoxOrient = "vertical";
      el.style.webkitLineClamp = String(lines);
      el.style.overflow = "hidden";
    }
  }
}

function collectText(node: MirrorNode): string {
  if (node.kind === "text") return node.text;
  return node.children.map(collectText).join("");
}

let sfMaskSeq = 0;

function renderSFSymbol(name: string, sizePx: number, color?: string): SVGSVGElement {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(sizePx));
  svg.setAttribute("height", String(sizePx));
  svg.style.flexShrink = "0";
  if (color) svg.style.color = color;

  const path = (d: string, fill = "none", stroke = "currentColor", width = 1.9, target: Element = svg) => {
    const p = document.createElementNS(svgNS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", fill);
    if (stroke !== "none") {
      p.setAttribute("stroke", stroke);
      p.setAttribute("stroke-width", String(width));
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
    }
    target.appendChild(p);
  };

  const circle = (cx: number, cy: number, r: number, fill = "currentColor", target: Element = svg) => {
    const c = document.createElementNS(svgNS, "circle");
    c.setAttribute("cx", String(cx));
    c.setAttribute("cy", String(cy));
    c.setAttribute("r", String(r));
    c.setAttribute("fill", fill);
    target.appendChild(c);
  };

  const rect = (x: number, y: number, w: number, h: number, rx: number, fill = "currentColor", target: Element = svg) => {
    const r = document.createElementNS(svgNS, "rect");
    r.setAttribute("x", String(x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(w));
    r.setAttribute("height", String(h));
    r.setAttribute("rx", String(rx));
    r.setAttribute("fill", fill);
    target.appendChild(r);
  };

  const makeMaskedCircle = (drawCutout: (mask: SVGMaskElement) => void) => {
    const maskId = `sf-mask-${++sfMaskSeq}`;
    const defs = document.createElementNS(svgNS, "defs");
    const mask = document.createElementNS(svgNS, "mask");
    mask.setAttribute("id", maskId);
    rect(0, 0, 24, 24, 0, "#ffffff", mask);
    drawCutout(mask);
    defs.appendChild(mask);
    svg.appendChild(defs);
    const outer = document.createElementNS(svgNS, "circle");
    outer.setAttribute("cx", "12");
    outer.setAttribute("cy", "12");
    outer.setAttribute("r", "10.5");
    outer.setAttribute("fill", "currentColor");
    outer.setAttribute("mask", `url(#${maskId})`);
    svg.appendChild(outer);
  };

  switch (name) {
    case "heart":
    case "heart.fill":
      path("M12 20.5 4 12.8C-1 7.4 5.7 0.8 12 7c6.3-6.2 13 .4 8 5.8Z", name === "heart.fill" ? "currentColor" : "none");
      break;
    case "clock":
      path("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-15v6l4 2");
      break;
    case "safari":
      path("M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm4-14-2.5 5.5L8 16l2.5-5.5Z");
      break;
    case "house":
      path("M2.8 11.4 12 3.6l9.2 7.8M5.5 9.2v10.2h5v-5.6h3v5.6h5V9.2");
      break;
    case "moon.stars":
      path("M17.9 16.8A8.1 8.1 0 0 1 7.2 6.1 8.1 8.1 0 1 0 17.9 16.8ZM17 4v5m-2.5-2.5h5M21 11v3m-1.5-1.5h3");
      break;
    case "car.side":
      path("M2 16v-4l2-1 2-4h9l3 4h2l2 2v3h-3m-4 0H9m-4 0H2");
      path("M7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z");
      break;
    case "bolt":
      path("M13.5 2.8 5 14h6l-.5 7.2L19 10h-6l.5-7.2Z");
      break;
    case "sun.max":
      path("M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-15v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4");
      break;
    case "headphones":
      path("M3 13v-1a9 9 0 0 1 18 0v1M3 13h4v7H5a2 2 0 0 1-2-2v-5Zm18 0h-4v7h2a2 2 0 0 0 2-2v-5Z");
      break;
    case "gamecontroller":
      path("M7.5 7h9c2 0 3.5 1.3 4 3.2l1.3 5a2.7 2.7 0 0 1-4.5 2.6l-2.3-2.2H9l-2.3 2.2a2.7 2.7 0 0 1-4.5-2.6l1.3-5A4.1 4.1 0 0 1 7.5 7ZM7.5 9.5v5M5 12h5");
      circle(15.5, 12, 1);
      circle(18.5, 10.5, 1);
      break;
    case "safari":
      path("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z");
      path("m15.6 8.4-2.1 4.9-4.9 2.1 2.1-4.9 4.9-2.1Z", "currentColor", "none");
      break;
    case "music.note.list":
      path("M3.5 6.5h9.5M3.5 12h6.5M3.5 17.5h6.5", "none", "currentColor", 2);
      path("M14.5 17V6.2c0-.5.3-.9.8-1l4.4-1.1c.5-.1 1 .3 1 .8v9.8", "none", "currentColor", 1.9);
      circle(12.6, 17.2, 2);
      circle(18.7, 15.6, 2);
      break;
    case "play.circle":
      path("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z");
      path("M10.2 8.4 16.4 12l-6.2 3.6V8.4Z", "currentColor", "currentColor", 1.2);
      break;
    case "play.circle.fill":
      makeMaskedCircle((mask) => {
        path("M9.8 7.8 17.2 12l-7.4 4.2V7.8Z", "#000000", "#000000", 1.5, mask);
      });
      break;
    case "pause.circle.fill":
      makeMaskedCircle((mask) => {
        rect(8.4, 7.6, 2.7, 8.8, 1.35, "#000000", mask);
        rect(12.9, 7.6, 2.7, 8.8, 1.35, "#000000", mask);
      });
      break;
    case "play.fill":
      path("M6.5 4.8 18.8 12 6.5 19.2V4.8Z", "currentColor", "currentColor", 1.8);
      break;
    case "pause.fill":
      rect(6.2, 4.8, 4.2, 14.4, 1.6);
      rect(13.6, 4.8, 4.2, 14.4, 1.6);
      break;
    case "magnifyingglass":
      path("M10.8 18.6a7.8 7.8 0 1 0 0-15.6 7.8 7.8 0 0 0 0 15.6ZM20.8 20.8l-4.2-4.2", "none", "currentColor", 2);
      break;
    case "person.crop.circle":
      path("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z");
      path("M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6.5 18.5a6.5 6.5 0 0 1 11 0");
      break;
    case "waveform":
      rect(3.2, 9.5, 2.2, 5, 1.1);
      rect(7.1, 6.5, 2.2, 11, 1.1);
      rect(11, 3.5, 2.2, 17, 1.1);
      rect(14.9, 7, 2.2, 10, 1.1);
      rect(18.8, 9, 2.2, 6, 1.1);
      break;
    case "chevron.left":
      path("M15 18.2 8.8 12 15 5.8", "none", "currentColor", 2.2);
      break;
    case "chevron.down":
      path("M6.2 9.2 12 15l5.8-5.8", "none", "currentColor", 2.2);
      break;
    case "list.bullet":
      circle(4.3, 6.4, 1.35);
      circle(4.3, 12, 1.35);
      circle(4.3, 17.6, 1.35);
      path("M8.6 6.4h11.2M8.6 12h11.2M8.6 17.6h11.2", "none", "currentColor", 2.1);
      break;
    case "airplayaudio":
      path("M9 16a5 5 0 1 1 6 0M6.5 18.5a8.5 8.5 0 1 1 11 0");
      path("m12 13-4 7h8z", "currentColor");
      break;
    case "repeat":
    case "repeat.circle.fill":
      path("M4 10V8a2 2 0 0 1 2-2h13m-3-3 3 3-3 3M20 14v2a2 2 0 0 1-2 2H5m3 3-3-3 3-3");
      break;
    case "opticaldisc":
      path("M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-7a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z");
      break;
    case "plus.circle":
    case "checkmark.circle.fill":
      path("M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z");
      path(name === "plus.circle" ? "M7 12h10M12 7v10" : "m7 12 3 3 7-7");
      break;
    case "backward.fill":
      path("M11.6 12.6 19.6 17.1c.7.4 1.5-.1 1.5-.9V7.8c0-.8-.8-1.3-1.5-.9l-8 4.5c-.6.35-.6.85 0 1.2Z", "currentColor", "currentColor", 0.9);
      path("M2.8 12.6 10.8 17.1c.7.4 1.5-.1 1.5-.9V7.8c0-.8-.8-1.3-1.5-.9l-8 4.5c-.6.35-.6.85 0 1.2Z", "currentColor", "currentColor", 0.9);
      break;
    case "forward.fill":
      path("M12.4 11.4 4.4 6.9C3.7 6.5 2.9 7 2.9 7.8v8.4c0 .8.8 1.3 1.5.9l8-4.5c.6-.35.6-.85 0-1.2Z", "currentColor", "currentColor", 0.9);
      path("M21.2 11.4 13.2 6.9c-.7-.4-1.5.1-1.5.9v8.4c0 .8.8 1.3 1.5.9l8-4.5c.6-.35.6-.85 0-1.2Z", "currentColor", "currentColor", 0.9);
      break;
    case "backward.end.fill":
      path("M18.5 5.2 8.8 12l9.7 6.8Z", "currentColor", "currentColor", 1.6);
      rect(4.1, 4.5, 2.9, 15, 0.8);
      break;
    case "forward.end.fill":
      path("M5.5 5.2 15.2 12l-9.7 6.8Z", "currentColor", "currentColor", 1.6);
      rect(17, 4.5, 2.9, 15, 0.8);
      break;
    case "text.line.first.and.arrowtriangle.forward":
      path("M4.2 5.4 8.6 7.8 4.2 10.2V5.4Z", "currentColor", "currentColor", 1.1);
      path("M11.6 7.8h8.2M4.2 12.4h15.6M4.2 17h15.6", "none", "currentColor", 2);
      break;
    case "ellipsis.circle":
      path("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z");
      circle(8.2, 12, 1.2);
      circle(12, 12, 1.2);
      circle(15.8, 12, 1.2);
      break;
    default:
      path("M11.2 16.8V5.6c0-.6.4-1.1 1-1.2l6.1-1.2c.6-.1 1.2.4 1.2 1v2.6c0 .5-.4 1-.9 1.1l-4.6.9v8", "none", "currentColor", 2);
      circle(8.6, 17.3, 2.7);
      break;
  }
  return svg;
}

function findElements(node: MirrorNode, name: string): MirrorNode[] {
  const result: MirrorNode[] = [];
  for (const child of node.children) {
    if (child.kind === "element" && child.name === name) {
      result.push(child);
    } else if (child.kind === "fragment") {
      result.push(...findElements(child, name));
    }
  }
  return result;
}

function flattenChildren(node: MirrorNode): MirrorNode[] {
  const result: MirrorNode[] = [];
  for (const child of node.children) {
    if (child.kind === "fragment") {
      result.push(...flattenChildren(child));
    } else {
      result.push(child);
    }
  }
  return result;
}

export class PreviewRenderer {
  private compactTabs = false;
  private container: HTMLElement;
  private scrollPositions = new Map<number, { top: number; left: number }>();
  private appearedIds = new Set<number>();
  private observer: IntersectionObserver;
  private fontScale = 1;
  private draggingSlider = false;
  private afterDrag?: () => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idAttr = (entry.target as HTMLElement).dataset.appearId;
          if (!idAttr) continue;
          const id = Number(idAttr);
          if (!this.appearedIds.has(id)) {
            this.appearedIds.add(id);
            dispatch(id, "appear", null);
          }
          this.observer.unobserve(entry.target);
        }
      },
      { root: this.container, threshold: 0.01 },
    );
  }

  render(root: MirrorNode | null, fontScale: number, duration?: number) {
    // Replacing a range input during a drag loses the pointer and its final change.
    if (this.draggingSlider) {
      this.afterDrag = () => this.render(root, fontScale, duration);
      return;
    }
    this.fontScale = fontScale;

    // Preserve active input focus and cursor before replacing DOM.
    const active = document.activeElement as HTMLInputElement | null;
    const activeInputId = active?.dataset.inputId;
    const selStart = active?.selectionStart ?? null;
    const selEnd = active?.selectionEnd ?? null;

    const heightFrames = new Map<string, number>();
    if (duration && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const el of this.container.querySelectorAll<HTMLElement>("[data-height-frame]")) {
        heightFrames.set(el.dataset.heightFrame!, el.offsetHeight);
      }
    }
    this.saveScrollPositions();
    this.observer.disconnect();
    this.container.innerHTML = "";

    if (!root) return;
    for (const child of flattenChildren(root)) {
      const rendered = this.renderNode(child);
      if (rendered) this.container.appendChild(rendered);
    }

    this.restoreScrollPositions();
    for (const [id, from] of heightFrames) {
      const el = this.container.querySelector<HTMLElement>(`[data-height-frame="${id}"]`);
      if (!el || el.offsetHeight === from) continue;
      const frames = [from, el.offsetHeight].map(h => ({ minHeight: `${h}px`, maxHeight: `${h}px` }));
      el.animate(frames, { duration, easing: "ease-in-out" });
    }

    if (activeInputId) {
      const restored = this.container.querySelector<HTMLInputElement>(
        `[data-input-id="${activeInputId}"]`,
      );
      if (restored) {
        restored.focus();
        if (selStart != null && selEnd != null) {
          try {
            restored.setSelectionRange(selStart, selEnd);
          } catch {
            // Some input types do not support selection ranges.
          }
        }
      }
    }
  }

  private saveScrollPositions() {
    for (const el of this.container.querySelectorAll<HTMLElement>("[data-scroll-id]")) {
      const id = Number(el.dataset.scrollId);
      this.scrollPositions.set(id, { top: el.scrollTop, left: el.scrollLeft });
    }
  }

  private restoreScrollPositions() {
    for (const el of this.container.querySelectorAll<HTMLElement>("[data-scroll-id]")) {
      const id = Number(el.dataset.scrollId);
      const saved = this.scrollPositions.get(id);
      if (saved) {
        el.scrollTop = saved.top;
        el.scrollLeft = saved.left;
      }
    }
  }

  private attachAppearIfNeeded(el: HTMLElement, node: MirrorNode) {
    const listens = node.attributes.get("listens");
    if (Array.isArray(listens) && listens.includes("appear") && !this.appearedIds.has(node.id)) {
      el.dataset.appearId = String(node.id);
      this.observer.observe(el);
    }
  }

  private renderChildren(parentEl: HTMLElement, node: MirrorNode, skipNames?: Set<string>) {
    for (const child of flattenChildren(node)) {
      if (child.kind === "element" && skipNames?.has(child.name)) continue;
      const el = this.renderNode(child);
      if (el) parentEl.appendChild(el);
    }
  }

  private renderNode(node: MirrorNode): Node | null {
    if (node.kind === "text") {
      if (!node.text) return null;
      return document.createTextNode(node.text);
    }
    if (node.kind === "fragment") {
      const frag = document.createDocumentFragment();
      for (const child of node.children) {
        const el = this.renderNode(child);
        if (el) frag.appendChild(el);
      }
      return frag;
    }

    switch (node.name) {
      case "tabview":
        return this.renderTabView(node);
      case "tab":
        return this.renderGenericContainer(node, "sw-tab-content");
      case "navstack":
        return this.renderNavStack(node);
      case "screen":
        return this.renderScreen(node, false, 0);
      case "sheet":
        return this.renderSheet(node);
      case "list":
        return this.renderList(node);
      case "sectionview":
        return this.renderSection(node);
      case "scrollview":
        return this.renderScrollView(node);
      case "vstack":
      case "lazyvstack":
        return this.renderStack(node, "vertical");
      case "hstack":
      case "lazyhstack":
        return this.renderStack(node, "horizontal");
      case "zstack":
        return this.renderZStack(node);
      case "lazyvgrid":
        return this.renderLazyVGrid(node);
      case "lazyhgrid":
        return this.renderLazyHGrid(node);
      case "spacer": {
        const el = document.createElement("div");
        el.className = "sw-spacer";
        return el;
      }
      case "txt": {
        const el = document.createElement("span");
        el.className = "sw-txt";
        applyFrameAndStyle(el, node, this.fontScale);
        el.textContent = collectText(node);
        return el;
      }
      case "imageview": {
        if (node.attributes.get("name") === "ArtistWall") {
          const img = document.createElement("img");
          img.src = new URL("../ios/MellyaMusic/Assets.xcassets/ArtistWall.imageset/wall.jpg", import.meta.url).href;
          img.alt = "";
          applyFrameAndStyle(img, node, this.fontScale);
          return img;
        }
        const el = document.createElement("span");
        applyFrameAndStyle(el, node, this.fontScale);
        if (node.attributes.get("name") === "MellyaLogo") {
          const logo = new URL("../ios/MellyaMusic/Assets.xcassets/MellyaLogo.imageset/logo.svg", import.meta.url);
          el.style.mask = `url("${logo.href}") left center / contain no-repeat`;
          el.style.backgroundColor = "currentColor";
        }
        return el;
      }
      case "btn":
        return this.renderButton(node);
      case "textfield":
      case "securefield":
        return this.renderTextField(node, node.name === "securefield");
      case "slider":
        return this.renderSlider(node);
      case "menuview": {
        const select = document.createElement("select");
        select.setAttribute("aria-label", String(node.attributes.get("a11ylabel") ?? "Options"));
        select.disabled = isTruthyAttr(node.attributes.get("disabled"));
        select.add(new Option("···", ""));
        for (const action of findElements(node, "btn")) select.add(new Option(collectText(action), String(action.id)));
        select.onchange = () => {
          if (select.value) dispatch(Number(select.value), "click");
          select.selectedIndex = 0;
        };
        applyFrameAndStyle(select, node, this.fontScale);
        return select;
      }
      case "airplaypicker": {
        const el = this.renderGenericContainer(node, "sw-airplay");
        el.title = "AirPlay is available on iPhone";
        el.setAttribute("role", "img");
        el.setAttribute("aria-label", el.title);
        el.appendChild(renderSFSymbol("airplayaudio", 21, "white"));
        return el;
      }
      case "progressview":
        return this.renderProgress(node);
      case "rectangle":
        return this.renderRectangle(node);
      case "asyncimage":
      case "cachedcover":
        return this.renderAsyncImage(node);
      case "sfsymbol":
        return this.renderSymbolNode(node);
      case "toolbar":
      case "searchable":
      case "placeholder":
      case "failure":
        return null;
      default:
        return this.renderGenericContainer(node, "sw-generic");
    }
  }

  private renderGenericContainer(node: MirrorNode, className: string): HTMLElement {
    const el = document.createElement("div");
    el.className = className;
    applyFrameAndStyle(el, node, this.fontScale);
    this.attachAppearIfNeeded(el, node);
    this.renderChildren(el, node);
    return el;
  }

  private renderTabView(node: MirrorNode): HTMLElement {
    const root = document.createElement("div");
    root.className = "sw-tabview";
    applyFrameAndStyle(root, node, this.fontScale);

    const tabs = findElements(node, "tab");
    const selection = node.attributes.get("selection");
    const activeTab =
      tabs.find((t) => t.attributes.get("value") === selection) ?? tabs[0];

    const content = document.createElement("div");
    content.className = "sw-tab-content";
    if (activeTab) {
      this.renderChildren(content, activeTab);
    }
    root.appendChild(content);

    // Render any floating sheets attached outside tabs as siblings of tabview.
    const bar = document.createElement("div");
    bar.className = "sw-tabbar";
    const accessory = findElements(node, "bottomaccessory")[0];
    if (accessory) {
      bar.classList.add("with-accessory");
      bar.classList.toggle("compact", this.compactTabs);
      const pill = this.renderGenericContainer(accessory, "sw-accessory");
      bar.appendChild(pill);
      const changePlacement = (compact: boolean) => {
        if (compact === this.compactTabs) return;
        this.compactTabs = compact;
        bar.classList.toggle("compact", compact);
        dispatch(accessory.id, "placementchange", compact ? "inline" : "expanded");
      };
      content.addEventListener("scroll", (event) => {
        const el = event.target;
        if (!(el instanceof HTMLElement) || !el.matches(".axes-vertical,.sw-list")) return;
        const last = this.scrollPositions.get(Number(el.dataset.scrollId))?.top ?? 0;
        if (Math.abs(el.scrollTop - last) < 10 && el.scrollTop !== 0) return;
        this.scrollPositions.set(Number(el.dataset.scrollId), { top: el.scrollTop, left: el.scrollLeft });
        changePlacement(el.scrollTop > 36 && el.scrollTop > last);
      }, true);
    }
    const tint = resolveColor(node.attributes.get("tint"));
    if (tint) bar.style.setProperty("--tab-tint", tint);

    for (const tab of tabs) {
      const val = tab.attributes.get("value");
      const title = String(tab.attributes.get("title") ?? "");
      const symbol = String(tab.attributes.get("symbol") ?? "circle");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `sw-tab-item${tab === activeTab ? " active" : ""}`;
      if (tab.attributes.get("role") === "search") btn.classList.add("search");
      if (tab === tabs[0]) btn.classList.add("home");
      btn.setAttribute("aria-label", title);
      btn.appendChild(renderSFSymbol(symbol, 21));
      const label = document.createElement("span");
      label.textContent = title;
      btn.appendChild(label);
      btn.addEventListener("click", () => {
        if (accessory && this.compactTabs) {
          this.compactTabs = false;
          bar.classList.remove("compact");
          dispatch(accessory.id, "placementchange", "expanded");
        }
        dispatch(node.id, "selectionchange", val);
      });
      bar.appendChild(btn);
    }
    root.appendChild(bar);
    return root;
  }

  private renderNavStack(node: MirrorNode): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "sw-navstack";
    const screens = findElements(node, "screen");
    const topScreen = screens[screens.length - 1];
    if (topScreen) {
      wrap.appendChild(this.renderScreen(topScreen, screens.length > 1, node.id, screens.length - 2));
    }
    return wrap;
  }

  private renderScreen(
    node: MirrorNode,
    canPop: boolean,
    navstackId = 0,
    popDepth = 0,
  ): HTMLElement {
    const screen = document.createElement("div");
    screen.className = "sw-screen";

    const hidden = node.attributes.get("navbarvisibility") === "hidden";
    const title = String(node.attributes.get("title") ?? "");
    const inline = node.attributes.get("titledisplaymode") === "inline" || canPop;
    const toolbars = findElements(node, "toolbar");
    const searchables = findElements(node, "searchable");

    const listChild = findElements(node, "list")[0];
    const scrollChild = findElements(node, "scrollview")[0];
    const refreshNode = [listChild, scrollChild].find((n) => {
      const listens = n?.attributes.get("listens");
      return Array.isArray(listens) && listens.includes("refresh");
    });

    if (!hidden) {
      const navbar = document.createElement("div");
      navbar.className = "sw-navbar";
      const background = resolveColor(node.attributes.get("navbarbackground"));
      if (background) navbar.style.backgroundColor = background;

      const row = document.createElement("div");
      row.className = "sw-navbar-row";

      const left = document.createElement("div");
      left.className = "sw-navbar-left";
      if (canPop) {
        const back = document.createElement("button");
        back.type = "button";
        back.className = "sw-back-btn";
        back.appendChild(renderSFSymbol("chevron.left", 18));
        const backText = document.createElement("span");
        backText.textContent = "Back";
        back.appendChild(backText);
        back.addEventListener("click", () => dispatch(navstackId, "pop", popDepth));
        left.appendChild(back);
      }
      row.appendChild(left);

      const center = document.createElement("div");
      center.className = "sw-navbar-center";
      center.textContent = inline ? title : "";
      row.appendChild(center);

      const right = document.createElement("div");
      right.className = "sw-navbar-right";
      if (refreshNode) {
        const refreshBtn = document.createElement("button");
        refreshBtn.type = "button";
        refreshBtn.className = "sw-refresh-btn";
        refreshBtn.title = "Simulate pull-to-refresh";
        refreshBtn.textContent = "↻";
        refreshBtn.style.fontSize = "16px";
        refreshBtn.addEventListener("click", () => dispatch(refreshNode.id, "refresh", null));
        right.appendChild(refreshBtn);
      }
      for (const tb of toolbars) {
        for (const child of flattenChildren(tb)) {
          const el = this.renderNode(child);
          if (el) right.appendChild(el);
        }
      }
      row.appendChild(right);
      navbar.appendChild(row);

      if (!inline && title) {
        const large = document.createElement("div");
        large.className = "sw-navbar-large-title";
        large.textContent = title;
        navbar.appendChild(large);
      }

      for (const s of searchables) {
        navbar.appendChild(this.renderSearchable(s));
      }

      screen.appendChild(navbar);
    }

    const body = document.createElement("div");
    body.className = "sw-screen-body";
    this.renderChildren(body, node, new Set(["toolbar", "searchable"]));
    screen.appendChild(body);
    return screen;
  }

  private renderSearchable(node: MirrorNode): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "sw-searchbar-wrap";
    wrap.appendChild(renderSFSymbol("magnifyingglass", 15));

    const input = document.createElement("input");
    input.type = "search";
    input.className = "sw-searchbar-input";
    input.dataset.inputId = String(node.id);
    input.placeholder = String(node.attributes.get("prompt") ?? "Search");
    input.value = String(node.attributes.get("value") ?? "");
    input.addEventListener("input", () => {
      node.attributes.set("value", input.value);
      dispatch(node.id, "input", input.value);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        dispatch(node.id, "submit", input.value);
      }
    });
    wrap.appendChild(input);
    return wrap;
  }

  private renderSheet(node: MirrorNode): HTMLElement | null {
    // swiftuiPreprocess compiles `<sheet bind:presented={cond}>` into `{#if cond}<sheet ...>{/if}` without a `presented` attr.
    if (node.attributes.has("presented") && !isTruthyAttr(node.attributes.get("presented"))) {
      return null;
    }

    const backdrop = document.createElement("div");
    backdrop.className = "sw-sheet-backdrop";
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) {
        dispatch(node.id, "presentedchange", false);
      }
    });

    const sheet = document.createElement("div");
    sheet.className = "sw-sheet";
    const cornerRadius = node.attributes.get("cornerradius");
    if (typeof cornerRadius === "number") {
      sheet.style.borderRadius = `${cornerRadius}px ${cornerRadius}px 0 0`;
    }
    const handle = document.createElement("div");
    handle.className = "sw-sheet-handle";
    sheet.appendChild(handle);
    this.renderChildren(sheet, node);
    backdrop.appendChild(sheet);
    return backdrop;
  }

  private renderList(node: MirrorNode): HTMLElement {
    const list = document.createElement("div");
    list.className = "sw-list";
    list.dataset.scrollId = String(node.id);

    const children = flattenChildren(node);
    let looseCard: HTMLElement | null = null;
    const flushLoose = () => {
      if (looseCard) {
        list.appendChild(looseCard);
        looseCard = null;
      }
    };

    for (const child of children) {
      if (child.kind === "element" && child.name === "sectionview") {
        flushLoose();
        const sectionEl = this.renderNode(child);
        if (sectionEl) list.appendChild(sectionEl);
      } else {
        const rendered = this.renderNode(child);
        if (!rendered) continue;
        if (!looseCard) {
          looseCard = document.createElement("div");
          looseCard.className = "sw-section-card";
        }
        const row = document.createElement("div");
        row.className = "sw-section-row";
        row.appendChild(rendered);
        looseCard.appendChild(row);
      }
    }
    flushLoose();
    return list;
  }

  private renderSection(node: MirrorNode): HTMLElement {
    const section = document.createElement("div");
    section.className = "sw-section";
    const header = node.attributes.get("header");
    if (typeof header === "string" && header) {
      const h = document.createElement("div");
      h.className = "sw-section-header";
      h.textContent = header;
      section.appendChild(h);
    }

    const card = document.createElement("div");
    card.className = "sw-section-card";
    for (const child of flattenChildren(node)) {
      const rendered = this.renderNode(child);
      if (!rendered) continue;
      const row = document.createElement("div");
      row.className = "sw-section-row";
      row.appendChild(rendered);
      card.appendChild(row);
    }
    section.appendChild(card);
    return section;
  }

  private renderScrollView(node: MirrorNode): HTMLElement {
    const axes = node.attributes.get("axes") === "horizontal" ? "horizontal" : "vertical";
    const el = document.createElement("div");
    el.className = `sw-scrollview axes-${axes}`;
    if (node.attributes.get("indicators") === false) {
      el.classList.add("sw-scroll-hidden");
    }
    if (typeof node.attributes.get("width") !== "number") {
      el.style.width = "100%";
    }
    el.dataset.scrollId = String(node.id);
    applyFrameAndStyle(el, node, this.fontScale);
    this.renderChildren(el, node);
    return el;
  }

  private renderStack(node: MirrorNode, dir: "vertical" | "horizontal"): HTMLElement {
    const el = document.createElement("div");
    el.className = `sw-stack ${dir === "vertical" ? "sw-vstack" : "sw-hstack"}`;
    const spacing = node.attributes.get("spacing");
    el.style.gap = typeof spacing === "number" ? `${spacing}px` : dir === "vertical" ? "6px" : "8px";

    const alignment = node.attributes.get("alignment");
    if (dir === "vertical") {
      el.style.alignItems =
        alignment === "leading"
          ? "flex-start"
          : alignment === "trailing"
            ? "flex-end"
            : "center";
      if (parentDirection(node) === "vertical" && typeof node.attributes.get("width") !== "number") {
        el.style.width = "100%";
      }
    } else {
      el.style.alignItems =
        alignment === "top"
          ? "flex-start"
          : alignment === "bottom"
            ? "flex-end"
            : "center";
    }

    applyFrameAndStyle(el, node, this.fontScale);
    this.attachAppearIfNeeded(el, node);
    this.renderChildren(el, node);
    return el;
  }

  private renderZStack(node: MirrorNode): HTMLElement {
    const el = document.createElement("div");
    el.className = "sw-zstack";
    applyFrameAndStyle(el, node, this.fontScale);
    if (node.attributes.get("alignment") === "leading") el.style.justifyItems = "start";
    this.attachAppearIfNeeded(el, node);
    this.renderChildren(el, node);
    return el;
  }

  private renderLazyVGrid(node: MirrorNode): HTMLElement {
    const el = document.createElement("div");
    el.style.display = "grid";
    const cols = node.attributes.get("columns");
    const count = typeof cols === "number" ? cols : Array.isArray(cols) ? cols.length : 1;
    el.style.gridTemplateColumns = `repeat(${Math.max(1, count)}, minmax(0, 1fr))`;
    const spacing = node.attributes.get("spacing");
    if (typeof spacing === "number") el.style.gap = `${spacing}px`;
    el.style.width = "100%";
    applyFrameAndStyle(el, node, this.fontScale);
    this.renderChildren(el, node);
    return el;
  }

  private renderLazyHGrid(node: MirrorNode): HTMLElement {
    const el = document.createElement("div");
    el.style.display = "grid";
    el.style.gridAutoFlow = "column";
    const rows = node.attributes.get("rows");
    if (Array.isArray(rows) && rows.length > 0) {
      const template = rows
        .map((r) => (r && typeof r === "object" && "fixed" in r ? `${Number((r as { fixed: number }).fixed)}px` : "auto"))
        .join(" ");
      el.style.gridTemplateRows = template;
    }
    const spacing = node.attributes.get("spacing");
    if (typeof spacing === "number") el.style.gap = `${spacing}px`;
    applyFrameAndStyle(el, node, this.fontScale);
    this.renderChildren(el, node);
    return el;
  }

  private renderButton(node: MirrorNode): HTMLElement {
    const variant = String(node.attributes.get("variant") ?? "default");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `sw-btn variant-${variant} sw-btn-pressed`;
    btn.disabled = isTruthyAttr(node.attributes.get("disabled"));
    const label = node.attributes.get("a11ylabel");
    if (typeof label === "string" && label) btn.setAttribute("aria-label", label);
    const shape = node.attributes.get("bordershape");
    if (typeof shape === "number") {
      btn.style.borderRadius = `${shape}px`;
    }
    if (
      typeof node.attributes.get("width") !== "number" &&
      flattenChildren(node).some((child) => child.attributes.get("maxwidth") === "infinity")
    ) {
      btn.style.width = "100%";
    }
    const children = flattenChildren(node);
    if (children.length === 1 && children[0].kind === "element" && children[0].name === "sfsymbol") {
      btn.style.justifyContent = "center";
      btn.style.alignItems = "center";
    }
    applyFrameAndStyle(btn, node, this.fontScale);
    let dragged = false;
    if ((node.attributes.get("listens") as string[] | undefined)?.includes("drag")) {
      let start: { x: number; y: number } | undefined;
      btn.style.touchAction = "none";
      btn.addEventListener("pointerdown", (e) => {
        start = { x: e.clientX, y: e.clientY };
        dragged = false;
        btn.setPointerCapture(e.pointerId);
      });
      btn.addEventListener("pointercancel", () => { start = undefined; });
      btn.addEventListener("pointerup", (e) => {
        if (!start) return;
        const translation = { x: e.clientX - start.x, y: e.clientY - start.y };
        dragged = Math.hypot(translation.x, translation.y) >= 10;
        if (dragged) dispatch(node.id, "drag", { phase: "ended", translation });
        start = undefined;
      });
    }
    btn.addEventListener("click", (e) => {
      if (!btn.disabled && (!dragged || !e.detail)) dispatch(node.id, "click", null);
    });
    this.renderChildren(btn, node);
    return btn;
  }

  private renderTextField(node: MirrorNode, secure: boolean): HTMLElement {
    const input = document.createElement("input");
    input.type = secure ? "password" : node.attributes.get("keyboard") === "email" ? "email" : "text";
    input.className = "sw-input";
    input.dataset.inputId = String(node.id);
    input.placeholder = String(node.attributes.get("placeholder") ?? "");
    input.value = String(node.attributes.get("value") ?? "");
    applyFrameAndStyle(input, node, this.fontScale);
    input.addEventListener("input", () => {
      node.attributes.set("value", input.value);
      dispatch(node.id, "input", input.value);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        dispatch(node.id, "submit", input.value);
      }
    });
    return input;
  }

  private renderSlider(node: MirrorNode): HTMLElement {
    const input = document.createElement("input");
    input.type = "range";
    input.className = "sw-slider";
    input.dataset.inputId = String(node.id);
    input.addEventListener("pointerdown", (event) => {
      this.draggingSlider = true;
      input.setPointerCapture(event.pointerId);
    });
    input.addEventListener("lostpointercapture", () => {
      this.draggingSlider = false;
      const render = this.afterDrag;
      this.afterDrag = undefined;
      if (render) requestAnimationFrame(render);
    });
    input.min = String(node.attributes.get("min") ?? 0);
    input.max = String(node.attributes.get("max") ?? 100);
    input.step = "0.25";
    input.value = String(node.attributes.get("value") ?? 0);
    const label = node.attributes.get("a11ylabel");
    if (typeof label === "string" && label) input.setAttribute("aria-label", label);
    input.addEventListener("input", () => {
      const val = Number(input.value);
      node.attributes.set("value", val);
      dispatch(node.id, "input", val);
    });
    input.addEventListener("change", () => {
      const val = Number(input.value);
      node.attributes.set("value", val);
      dispatch(node.id, "change", val);
    });
    return input;
  }

  private renderProgress(node: MirrorNode): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "sw-progress";
    const spinner = document.createElement("div");
    spinner.className = `sw-spinner${node.attributes.get("controlsize") === "small" ? " small" : ""}`;
    wrap.appendChild(spinner);
    const label = collectText(node).trim();
    if (label) {
      const span = document.createElement("span");
      span.textContent = label;
      wrap.appendChild(span);
    }
    return wrap;
  }

  private renderRectangle(node: MirrorNode): HTMLElement {
    const rect = document.createElement("div");
    applyFrameAndStyle(rect, node, this.fontScale);
    if (
      node.attributes.get("maxwidth") === "infinity" &&
      node.attributes.get("maxheight") === "infinity"
    ) {
      rect.style.position = "absolute";
      rect.style.inset = "0";
      rect.style.zIndex = "0";
      rect.style.pointerEvents = "none";
    }
    const fill = node.attributes.get("fill");
    if (typeof fill === "string") {
      if (fill.endsWith("Material")) {
        rect.style.backgroundColor = "var(--ios-material-bg, rgba(249, 249, 249, 0.72))";
        rect.style.backdropFilter = "blur(24px)";
      } else {
        rect.style.backgroundColor = resolveColor(fill) ?? "transparent";
      }
    } else if (fill && typeof fill === "object" && "radial" in fill) {
      const radial = fill as { radial: unknown[]; center?: string };
      const c1 = resolveColor(radial.radial[0]) ?? "transparent";
      const c2 = resolveColor(radial.radial[1]) ?? "transparent";
      const pos = radial.center === "bottom" ? "50% 100%" : "50% 50%";
      rect.style.background = `radial-gradient(circle at ${pos}, ${c1} 0%, ${c2} 75%)`;
    } else if (fill && typeof fill === "object" && "linear" in fill) {
      const linear = fill as {
        linear: Array<unknown | { color: unknown; location: number }>;
        start?: string;
        end?: string;
      };
      const stops = linear.linear
        .map((stop, idx, arr) => {
          if (stop && typeof stop === "object" && "color" in stop) {
            const s = stop as { color: unknown; location: number };
            return `${resolveColor(s.color) ?? "transparent"} ${Math.round(s.location * 100)}%`;
          }
          const pct = arr.length > 1 ? Math.round((idx / (arr.length - 1)) * 100) : 0;
          return `${resolveColor(stop) ?? "transparent"} ${pct}%`;
        })
        .join(", ");
      const dir =
        linear.start === "leading" && linear.end === "trailing"
          ? "to right"
           : linear.start === "topTrailing"
             ? "to bottom left"
             : linear.start === "topLeading"
            ? "to bottom right"
            : "to bottom";
      rect.style.background = `linear-gradient(${dir}, ${stops})`;
    }
    return rect;
  }

  private renderAsyncImage(node: MirrorNode): HTMLElement {
    const src = String(node.attributes.get("src") ?? "");
    const widthAttr = node.attributes.get("width");
    const heightAttr = node.attributes.get("height");
    const maxWidthAttr = node.attributes.get("maxwidth");
    const maxHeightAttr = node.attributes.get("maxheight");
    const fit = node.attributes.get("fit") === "fit" ? "contain" : "cover";

    const holder = document.createElement("div");
    holder.className = "sw-asyncimage";
    holder.style.position = "relative";
    if (typeof widthAttr === "number") holder.style.width = `${widthAttr}px`;
    else if (maxWidthAttr === "infinity") holder.style.width = "100%";
    else holder.style.width = "48px";

    if (typeof heightAttr === "number") holder.style.height = `${heightAttr}px`;
    else if (maxHeightAttr === "infinity") holder.style.height = "100%";
    else holder.style.height = "48px";

    applyFrameAndStyle(holder, node, this.fontScale);
    if (maxWidthAttr === "infinity" && maxHeightAttr === "infinity") {
      holder.style.position = "absolute";
      holder.style.inset = "0";
      holder.style.zIndex = "0";
      holder.style.pointerEvents = "none";
    }
    if (isTruthyAttr(node.attributes.get("clipped"))) holder.style.overflow = "hidden";

    const placeholderNode = findElements(node, "placeholder")[0];
    const failureNode = findElements(node, "failure")[0];

    const showFallback = (target?: MirrorNode) => {
      holder.innerHTML = "";
      if (target) this.renderChildren(holder, target);
    };

    if (!src) {
      showFallback(failureNode ?? placeholderNode);
      return holder;
    }

    if (placeholderNode) showFallback(placeholderNode);

    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = fit;
    img.style.display = "block";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("load", () => {
      holder.innerHTML = "";
      holder.appendChild(img);
    });
    img.addEventListener("error", () => {
      showFallback(failureNode ?? placeholderNode);
    });
    return holder;
  }

  private renderSymbolNode(node: MirrorNode): HTMLElement {
    const name = String(node.attributes.get("name") ?? "music.note");
    const sizeAttr = node.attributes.get("size");
    const font = String(node.attributes.get("font") ?? "body");
    const fontSpec = FONT_SIZE_MAP[font];
    const baseSize = typeof sizeAttr === "number" ? sizeAttr : fontSpec?.size ?? 17;
    const size = Math.round(baseSize * this.fontScale);
    const color = resolveColor(node.attributes.get("color"));
    const wrap = document.createElement("span");
    wrap.style.display = "inline-flex";
    wrap.style.alignItems = "center";
    wrap.style.justifyContent = "center";
    wrap.style.lineHeight = "1";
    wrap.appendChild(renderSFSymbol(name, size, color));
    return wrap;
  }
}
