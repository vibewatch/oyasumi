import { escapeXml, randomFromSeed } from "./random";
import { scopedSvgMarkup } from "./svg-markup";
import { detailedEffect } from "./effect-detail";
import {
  letteringCharacters,
  letteringAfterimageDirections,
  letteringMarkup,
  letteringOutlines,
  letteringToneMarkup,
} from "./lettering";
import {
  detailedBubbleSvg,
  type BubbleNode,
  type BubbleTail,
} from "./bubble-detail";

export interface Panel {
  x: number;
  y: number;
  w: number;
  h: number;
  tilt: number;
  shape?: [number, number][];
}
export interface LayoutOptions {
  count: number;
  rows: number;
  gap: number;
  slant: number;
  seed: string;
  width: number;
  height: number;
}

export function generatePanels(options: LayoutOptions): Panel[] {
  const { count, gap, seed, width, height, slant } = options;
  const rows = Math.min(count, Math.max(1, options.rows));
  const random = randomFromSeed(seed);
  const counts = Array.from({ length: rows }, () => 1);
  for (let i = rows; i < count; i++) counts[Math.floor(random() * rows)]++;
  const weights = counts.map(() => 0.65 + random() * 0.7);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const margin = 30;
  let y = margin;
  const panels: Panel[] = [];
  counts.forEach((columns, row) => {
    const h = (weights[row] / total) * (height - margin * 2 - gap * (rows - 1));
    const widths = Array.from({ length: columns }, () => 0.65 + random() * 0.7);
    const sum = widths.reduce((a, b) => a + b, 0);
    let x = width - margin;
    widths.forEach((weight) => {
      const w = (weight / sum) * (width - margin * 2 - gap * (columns - 1));
      x -= w;
      const tilt =
        (Math.min(w * 0.12, h * 0.12) * (random() - 0.5) * slant) / 30;
      panels.push({ x, y, w, h, tilt });
      x -= gap;
    });
    y += h + gap;
  });
  return panels;
}

export function panelPoints(panel: Panel) {
  if (panel.shape) return panel.shape.map((point) => point.join(",")).join(" ");
  const { x, y, w, h, tilt } = panel;
  return `${x + Math.abs(tilt)},${y} ${x + w - Math.abs(tilt)},${y} ${x + w - Math.abs(tilt) + tilt},${y + h} ${x + Math.abs(tilt) + tilt},${y + h}`;
}

export function svgDocument(body: string, width: number, height: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

export function panelSvg(
  panels: Panel[],
  width: number,
  height: number,
  stroke: number,
  numbers: boolean,
  content?: (panel: Panel, index: number) => string,
  background = true,
) {
  let fingerprint = 2166136261;
  for (const char of JSON.stringify(panels)) {
    fingerprint = Math.imul(fingerprint ^ char.charCodeAt(0), 16777619);
  }
  const prefix = `panel-${fingerprint >>> 0}`;
  return svgDocument(
    `${background ? `<rect width="${width}" height="${height}" fill="white"/>` : ""}${panels.map((panel, i) => `${content ? `<defs><clipPath id="${prefix}-${i}"><polygon points="${panelPoints(panel)}"/></clipPath></defs><g clip-path="url(#${prefix}-${i})">${content(panel, i)}</g>` : ""}<polygon points="${panelPoints(panel)}" fill="none" stroke="#17191e" stroke-width="${stroke}"/>${numbers ? `<text x="${panel.x + panel.w - 14}" y="${panel.y + 26}" text-anchor="end" font-family="sans-serif" font-size="16" fill="#848990">${i + 1}</text>` : ""}`).join("")}`,
    width,
    height,
  );
}

export const bubbleTypes = [
  "Ellipse",
  "Rounded",
  "Cloud",
  "Thought",
  "Wave",
  "Electronic",
  "Murmur",
  "Aura",
  "Sparkle",
  "Spike",
  "Explosion",
  "Tremble",
  "Flash",
  "Urchin",
  "Brush",
  "Cracked",
];
export interface BubbleOptions {
  detailVersion?: number;
  nodes?: BubbleNode[];
  tails?: BubbleTail[];
  noiseSeed?: string;
  noiseScale?: number;
  pointCount?: number;
  variation?: number;
  spikeLength?: number;
  innerRound?: number;
  charactersPerLine?: number;
  roundness?: number;
  linked?: boolean;
  linkAngle?: number;
  linkOverlap?: number;
  linkWidth?: number;
  textX?: number;
  textY?: number;
  fontFamily?: string;
  outerStroke?: number;
  bodyWidth?: number;
  bodyHeight?: number;
  crackCount?: number;
  crackLength?: number;
  crackWidth?: number;
  branching?: number;
  chipCount?: number;
  brushWidth?: number;
  dryBrush?: number;
  splatter?: number;
  cornerRadius?: number;
  hazeSpread?: number;
  hazeDensity?: number;
  grainSize?: number;
  edgeRoughness?: number;
  rayCount?: number;
  rayLength?: number;
  rayVariation?: number;
  rayWidth?: number;
  innerGap?: number;
  innerWhite?: number;
  sparkleCount?: number;
  sparkleSize?: number;
  grayBubbles?: number;
  starCount?: number;
  shapeDepth?: number;
  fontBold?: boolean;
  outlineText?: boolean;
  verticalCombine?: boolean;
  verticalAlign?: "top" | "center";
  lineSpacing?: number;
  letterSpacing?: number;
  textColor?: string;
  autoTextColor?: boolean;
  lineStyle?:
    | "solid"
    | "dashed"
    | "dotted"
    | "double"
    | "tapered"
    | "handdrawn"
    | "brush";
  strokePressure?: number;
  strokeSeed?: string;
  handDrawn?: number;
  wobble?: number;
  eggShape?: number;
  voicePreset?:
    | "plain"
    | "whisper"
    | "weak"
    | "shout"
    | "broadcast"
    | "distant"
    | "eerie"
    | "thought"
    | "caption";
  voiceIntensity?: number;
  flipShape?: boolean;
  toneFill?: boolean;
  toneDensity?: number;
  shadow?: boolean;
  shadowX?: number;
  shadowY?: number;
  shadowOpacity?: number;
  shadowBlur?: number;
  shadowColor?: string;
  focusLines?: boolean;
  focusCount?: number;
  focusLength?: number;
  focusWidth?: number;
  focusGap?: number;
  shapeRotation?: number;
  irregularity?: number;
  spikeCurve?: number;
  squareness?: number;
  cornerReach?: number;
  autoFit?: boolean;
  text: string;
  type: string;
  seed: string;
  fontSize: number;
  stroke: number;
  fill: string;
  color: string;
  vertical: boolean;
  tailX: number;
  tailY: number;
  noise: number;
  padding: number;
  showText: boolean;
  transparent: boolean;
}

export function bubbleSvg(options: BubbleOptions) {
  if (options.detailVersion) return detailedBubbleSvg(options);
  const {
    text,
    type,
    seed,
    fontSize,
    stroke,
    fill,
    color,
    vertical,
    tailX,
    tailY,
    noise,
    padding,
    showText,
    transparent,
  } = options;
  const lines = text.split("\n");
  const longest = Math.max(1, ...lines.map((line) => Array.from(line).length));
  const rx = Math.min(
    290,
    Math.max(
      110,
      (vertical ? lines.length * fontSize * 1.3 : longest * fontSize * 0.65) /
        2 +
        padding +
        35,
    ),
  );
  const ry = Math.min(
    190,
    Math.max(
      75,
      (vertical ? longest * fontSize : lines.length * fontSize * 1.3) / 2 +
        padding +
        20,
    ),
  );
  const random = randomFromSeed(seed);
  const spiky = [
    "Spike",
    "Explosion",
    "Flash",
    "Urchin",
    "Electronic",
    "Sparkle",
    "Cracked",
  ].includes(type);
  const cloudy = ["Cloud", "Thought", "Murmur"].includes(type);
  const n = spiky ? (type === "Urchin" ? 96 : 40) : 180;
  const points = Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * Math.PI * 2;
    const fluctuation = spiky
      ? i % 2
        ? 0.82
        : 1 + random() * 0.22
      : cloudy
        ? 1 + 0.055 * Math.cos(angle * 12)
        : ["Wave", "Tremble", "Aura", "Brush"].includes(type)
          ? 1 + Math.sin(angle * 16) * 0.035
          : 1;
    const r =
      fluctuation + (noise / 800) * Math.sin(angle * 5 + random() * 0.15);
    return `${(350 + Math.cos(angle) * rx * r).toFixed(2)},${(245 + Math.sin(angle) * ry * r).toFixed(2)}`;
  }).join(" ");
  const body =
    type === "Rounded"
      ? `<rect x="${350 - rx}" y="${245 - ry}" width="${rx * 2}" height="${ry * 2}" rx="28" fill="${fill}" stroke="${color}" stroke-width="${stroke}"/>`
      : `<polygon points="${points}" fill="${fill}" stroke="${color}" stroke-width="${stroke}" stroke-linejoin="round" ${type === "Aura" ? 'stroke-dasharray="4 7"' : ""}/>`;
  const tail =
    type === "Thought"
      ? `<circle cx="${(tailX + 350) / 2}" cy="${(tailY + 245 + ry) / 2}" r="13" fill="${fill}" stroke="${color}" stroke-width="${stroke}"/><circle cx="${tailX}" cy="${tailY}" r="7" fill="${fill}" stroke="${color}" stroke-width="${stroke}"/>`
      : `<path d="M${350 - rx * 0.3},${245 + ry * 0.72} L${tailX},${tailY} L${350 + rx * 0.06},${245 + ry * 0.8}" fill="${fill}" stroke="${color}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
  const textMarkup = lines
    .map(
      (line, i) =>
        `<text x="${vertical ? 350 + (lines.length - 1) * fontSize * 0.65 - i * fontSize * 1.3 : 350}" y="${vertical ? 245 - (longest * fontSize) / 2 : 245 + (i - (lines.length - 1) / 2) * fontSize * 1.35}" text-anchor="${vertical ? "start" : "middle"}" dominant-baseline="${vertical ? "hanging" : "central"}" ${vertical ? 'writing-mode="vertical-rl"' : ""} font-family="serif" font-size="${fontSize}" fill="${color}">${escapeXml(line)}</text>`,
    )
    .join("");
  return svgDocument(
    `${transparent ? "" : '<rect width="700" height="520" fill="white"/>'}${tail}${body}${showText ? textMarkup : ""}`,
    700,
    520,
  );
}

export const effectTypes = [
  "Focus",
  "Flash",
  "Solid burst",
  "Urchin",
  "Speed",
  "Curved speed",
  "Wind",
  "Vertical",
  "Rain",
  "Crosshatch",
  "Hatch gradient",
  "Hatch edge",
  "Woven",
  "Woven gradient",
  "Radial weave",
  "Halftone",
  "Line tone",
  "Gradient",
  "Checker",
  "Stipple",
  "Grain",
  "Sparkles",
  "Flowers",
  "Hearts",
  "Petals",
  "Bubbles",
  "Snow",
];
export interface EffectLayer {
  id: string;
  type: string;
  count: number;
  weight: number;
  radius: number;
  color: string;
  opacity: number;
  seed: string;
  visible?: boolean;
  detailVersion?: number;
  white?: boolean;
  angle?: number;
  aspect?: number;
  jitter?: number;
  clustering?: number;
  spacing?: number;
  density?: number;
  dotShape?: string;
  passes?: number;
  flow?: number;
  curve?: boolean;
  fadeStart?: number;
  fadeMid?: number;
  fadeEnd?: number;
  fadeStrength?: number;
  solidEnd?: boolean;
  edgeShape?: string;
  pattern?: string;
  lineLength?: number;
  curvature?: number;
  taper?: number;
  size?: number;
  sizeJitter?: number;
  petals?: number;
  outline?: boolean;
  quantity?: number;
  tip?: string;
  lengthJitter?: number;
  weightJitter?: number;
  angleJitter?: number;
  radiusJitter?: number;
  radialBend?: number;
  rings?: number;
  spikeLength?: number;
  spikeBase?: number;
  innerLines?: number;
  outerField?: string;
  outerRadius?: number;
  outerSpikes?: number;
  curveSpan?: number;
  bandWidth?: number;
  bandPosition?: number;
  spread?: number;
  wobble?: number;
  fallDirection?: string;
  broken?: number;
  rotationJitter?: number;
  scatterFade?: number;
  gradientDirection?: number;
  highlights?: number;
  sparkleThin?: number;
  sparkleDots?: number;
  snowShape?: string;
  grainRoughness?: number;
  lineWave?: number;
  toneJitter?: number;
  startDensity?: number;
  endDensity?: number;
  bundleSize?: number;
  bundleLength?: number;
  lineCount?: number;
  lineGap?: number;
  hatchAngle?: number;
  crossingAngle?: number;
  flowField?: string;
  flowScale?: number;
  segmentLength?: number;
  coverage?: number;
  clearance?: number;
  mura?: number;
  solidWidth?: number;
  transitionWidth?: number;
  edgeSide?: string;
  gradientAlongFlow?: boolean;
  innerGap?: number;
  centerX?: number;
  centerY?: number;
}

export function effectMarkup(
  layer: EffectLayer,
  cx: number,
  cy: number,
  width: number,
  height: number,
) {
  if (layer.visible === false) return "";
  cx = layer.centerX ?? cx;
  cy = layer.centerY ?? cy;
  const detail = detailedEffect(layer, cx, cy, width, height);
  if (detail !== null)
    return `<g opacity="${layer.opacity / 100}">${detail.replace(/-?\d+\.\d{4,}/g, (value) => Number(value).toFixed(3))}</g>`;
  const random = randomFromSeed(layer.seed);
  const { type, count, weight, radius, color, opacity } = layer;
  const radial = [
    "Focus",
    "Flash",
    "Solid burst",
    "Urchin",
    "Radial weave",
  ].includes(type);
  let markup = "";
  if (radial) {
    const length = Math.hypot(width, height) + Math.hypot(cx, cy);
    markup = Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + random() * 0.02;
      const inner = radius * (0.7 + random() * 0.6);
      const x = cx + Math.cos(a) * inner,
        y = cy + Math.sin(a) * inner;
      const ex = cx + Math.cos(a) * length,
        ey = cy + Math.sin(a) * length;
      return type === "Solid burst" || type === "Urchin"
        ? `<path d="M${x} ${y}L${ex - Math.sin(a) * weight * 3} ${ey + Math.cos(a) * weight * 3}L${ex + Math.sin(a) * weight * 3} ${ey - Math.cos(a) * weight * 3}Z" fill="${color}"/>`
        : `<path d="M${x} ${y}L${ex} ${ey}" stroke="${color}" stroke-width="${weight * (0.3 + random())}"/>`;
    }).join("");
  } else if (["Halftone", "Gradient", "Checker", "Line tone"].includes(type)) {
    const spacing = Math.max(5, 65 - count / 4);
    const patternId = `pattern-${layer.id}`;
    const shape =
      type === "Checker"
        ? `<path d="M0 0H${spacing / 2}V${spacing / 2}H0ZM${spacing / 2} ${spacing / 2}H${spacing}V${spacing}H${spacing / 2}Z" fill="${color}"/>`
        : type === "Line tone"
          ? `<path d="M0 0V${spacing}" stroke="${color}" stroke-width="${weight}"/>`
          : `<circle cx="${spacing / 2}" cy="${spacing / 2}" r="${Math.min(spacing * 0.68, weight * 1.5)}" fill="${color}"/>`;
    markup = `<defs><pattern id="${patternId}" width="${spacing}" height="${spacing}" patternUnits="userSpaceOnUse" patternTransform="rotate(15)">${shape}</pattern>${type === "Gradient" ? `<linearGradient id="fade-${layer.id}" x2="0" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="black"/></linearGradient><mask id="mask-${layer.id}"><rect width="${width}" height="${height}" fill="url(#fade-${layer.id})"/></mask>` : ""}</defs><rect width="${width}" height="${height}" fill="url(#${patternId})" ${type === "Gradient" ? `mask="url(#mask-${layer.id})"` : ""}/>`;
  } else if (
    [
      "Crosshatch",
      "Hatch gradient",
      "Hatch edge",
      "Woven",
      "Woven gradient",
    ].includes(type)
  ) {
    markup = Array.from({ length: count * 6 }, () => {
      const x = random() * width,
        y = random() * height;
      const angle = (Math.floor(random() * 4) * Math.PI) / 4;
      const length = 15 + random() * 45;
      return Array.from(
        { length: 5 },
        (_, j) =>
          `<path d="M${x + j * 4} ${y}q${(Math.cos(angle) * length) / 2} ${(Math.sin(angle) * length) / 2 + (type.startsWith("Woven") ? 8 : 0)} ${Math.cos(angle) * length} ${Math.sin(angle) * length}" fill="none" stroke="${color}" stroke-width="${weight / 3}" opacity="${type.includes("gradient") || type.includes("edge") ? y / height : 1}"/>`,
      ).join("");
    }).join("");
  } else if (
    ["Speed", "Curved speed", "Wind", "Vertical", "Rain"].includes(type)
  ) {
    markup = Array.from({ length: count }, () => {
      const x = random() * width,
        y = random() * height,
        length = 30 + random() * width * 0.8;
      return `<path d="${type === "Vertical" ? `M${x} ${y}v${length}` : type === "Rain" ? `M${x} ${y}l${-length * 0.25} ${length}` : type === "Curved speed" || type === "Wind" ? `M${x - length} ${y}q${length / 2} ${-radius} ${length} 0` : `M${x - length} ${y}h${length}`}" fill="none" stroke="${color}" stroke-width="${weight * (0.2 + random() * 0.6)}"/>`;
    }).join("");
  } else {
    markup = Array.from(
      { length: type === "Grain" || type === "Stipple" ? count * 15 : count },
      () => {
        const x = random() * width,
          y = random() * height;
        const size =
          ((type === "Grain" || type === "Stipple" ? 1 : 5 + random() * 15) *
            weight) /
          3;
        const shape =
          type === "Hearts"
            ? `<path d="M0 ${size}C${-size * 2} 0 ${-size} ${-size * 2} 0 ${-size / 2}C${size} ${-size * 2} ${size * 2} 0 0 ${size}Z" fill="${color}"/>`
            : type === "Sparkles" || type === "Snow"
              ? `<path d="M0 ${-size}Q0 0 ${size} 0Q0 0 0 ${size}Q0 0 ${-size} 0Q0 0 0 ${-size}Z" fill="${color}"/>`
              : type === "Flowers"
                ? Array.from(
                    { length: 5 },
                    (_, i) =>
                      `<ellipse cy="${-size / 2}" rx="${size / 3}" ry="${size / 2}" transform="rotate(${i * 72})" fill="${color}"/>`,
                  ).join("")
                : type === "Petals"
                  ? `<ellipse rx="${size / 2}" ry="${size}" fill="${color}" transform="rotate(${random() * 180})"/>`
                  : `<circle r="${size}" fill="${type === "Bubbles" ? "none" : color}" stroke="${color}" stroke-width="${weight / 2}"/>`;
        return `<g transform="translate(${x} ${y})">${shape}</g>`;
      },
    ).join("");
  }
  const stableMarkup = markup.replace(/-?\d+\.\d{4,}/g, (value) =>
    Number(value).toFixed(3),
  );
  return `<g opacity="${opacity / 100}"${layer.detailVersion === 1 ? ` transform="rotate(${layer.angle ?? 0} ${width / 2} ${height / 2})"` : ""}>${layer.white ? `<rect width="${width}" height="${height}" fill="white"/>` : ""}${stableMarkup}</g>`;
}

export interface LetterOptions {
  text: string;
  size: number;
  rotation: number;
  spacing: number;
  bend: number;
  fill: string;
  outline: string;
  outlineWidth: number;
  family: string;
  offsets: { x: number; y: number; rotation: number }[];
  outlineGlyphs?: boolean;
  direction?: "horizontal" | "vertical" | "rtl";
  bold?: boolean;
  italic?: boolean;
  outerOutlines?: { color: string; width: number }[];
  fillMode?:
    | "solid"
    | "white"
    | "gray"
    | "lineOnly"
    | "dots"
    | "lines"
    | "dotGradient"
    | "negative";
  grayShade?: number;
  negativePadding?: number;
  toneDensity?: number;
  toneSpacing?: number;
  toneAngle?: number;
  toneGradientStart?: number;
  toneGradientEnd?: number;
  toneGradientAngle?: number;
  shadow?: {
    type: "drop" | "extrude";
    angle: number;
    distance: number;
    color: string;
  };
  afterimage?: { spacing: number; count: number };
  shake?: { amplitude: number; count: number; angle: number };
}
export function letteringShakeSvg(options: LetterOptions): string {
  const effect = options.shake;
  if (
    !effect ||
    !Number.isFinite(effect.amplitude) ||
    effect.amplitude <= 0 ||
    !Number.isFinite(effect.count) ||
    effect.count < 1
  )
    return svgDocument("", 900, 500);
  const amplitude = Math.min(15, effect.amplitude);
  const count = Math.min(4, Math.floor(effect.count));
  const angle =
    ((Number.isFinite(effect.angle) ? effect.angle : 0) * Math.PI) / 180;
  const glyphs = letteringAfterimageDirections(options).map(({ index }) => {
    const body = letteringSvg(
      {
        ...options,
        shake: undefined,
        shadow: undefined,
        afterimage: undefined,
        fillMode: undefined,
        fill: "none",
        outline: options.fill,
        outlineWidth: 4,
        outerOutlines: [],
      },
      index,
    )
      .replace(/^<svg\b[^>]*>|<\/svg>$/g, "")
      .replace(/ data-letter-(?:index|form)="[^"]*"/g, "")
      .replace(/<title>[\s\S]*?<\/title>/g, "");
    return {
      body,
      id: `letter-shake-${index}-${Math.floor(randomFromSeed(body)() * 0xffffffff).toString(16)}`,
    };
  });
  const copies = Array.from({ length: count }, (_, index) => {
    const opacity = Number(Math.max(0.25, 0.65 - index * 0.2).toFixed(2));
    return [-1, 1]
      .map((sign) => {
        const distance = sign * amplitude * (index + 1);
        return glyphs
          .map(
            (glyph) =>
              `<use href="#${glyph.id}" opacity="${opacity}" transform="translate(${Math.cos(angle) * distance} ${Math.sin(angle) * distance})"/>`,
          )
          .join("");
      })
      .join("");
  }).join("");
  return svgDocument(
    `<defs>${glyphs.map((glyph) => `<g id="${glyph.id}">${glyph.body}</g>`).join("")}</defs><g data-letter-shake="">${copies}</g>`,
    900,
    500,
  );
}
export function letteringNegativeAreaSvg(options: LetterOptions): string {
  const padding = Math.max(0, Math.min(30, options.negativePadding ?? 20));
  if (options.fillMode !== "negative" || !padding)
    return svgDocument("", 900, 500);
  const base = {
    ...options,
    fillMode: undefined,
    shadow: undefined,
    afterimage: undefined,
    shake: undefined,
  };
  const outline = letteringSvg({
    ...base,
    fill: options.outline,
    outline: options.outline,
    outlineWidth: padding * 2 + options.outlineWidth,
  });
  const ink = letteringSvg({
    ...base,
    outline: options.fill,
    outlineWidth: padding * 2,
    outerOutlines: [],
  });
  const body = [outline, ink]
    .map((svg) =>
      svg
        .replace(/^<svg\b[^>]*>|<\/svg>$/g, "")
        .replace(/ data-letter-(?:index|form)="[^"]*"/g, "")
        .replace(/<title>[\s\S]*?<\/title>/g, ""),
    )
    .join("");
  return svgDocument(`<g data-letter-negative="">${body}</g>`, 900, 500);
}
export function letteringAfterimageSvg(options: LetterOptions): string {
  const effect = options.afterimage;
  if (
    !effect ||
    !Number.isFinite(effect.count) ||
    effect.count < 1 ||
    !Number.isFinite(effect.spacing) ||
    effect.spacing <= 0
  )
    return svgDocument("", 900, 500);
  const count = Math.min(4, Math.floor(effect.count));
  const spacing = Math.min(30, Math.max(2, effect.spacing));
  const glyphs = letteringAfterimageDirections(options).map((direction) => {
    const body = letteringSvg(
      {
        ...options,
        shadow: undefined,
        afterimage: undefined,
        shake: undefined,
        fillMode: undefined,
        fill: "#666666",
        outline: "#666666",
        outlineWidth: 0,
        outerOutlines: [],
      },
      direction.index,
    )
      .replace(/^<svg\b[^>]*>|<\/svg>$/g, "")
      .replace(/ data-letter-(?:index|form)="[^"]*"/g, "")
      .replace(/<title>[\s\S]*?<\/title>/g, "");
    return {
      ...direction,
      body,
      id: `letter-after-${direction.index}-${Math.floor(randomFromSeed(body)() * 0xffffffff).toString(16)}`,
    };
  });
  const copies = Array.from({ length: count }, (_, index) => {
    const copy = count - index;
    const opacity = Number((0.5 * 0.62 ** (copy - 1)).toFixed(2));
    return glyphs
      .map(
        (glyph) =>
          `<use href="#${glyph.id}" opacity="${opacity}" transform="translate(${glyph.dx * spacing * copy} ${glyph.dy * spacing * copy})"/>`,
      )
      .join("");
  }).join("");
  return svgDocument(
    `<defs>${glyphs.map((glyph) => `<g id="${glyph.id}">${glyph.body}</g>`).join("")}</defs><g data-letter-afterimage="">${copies}</g>`,
    900,
    500,
  );
}
export function letteringShadowSvg(options: LetterOptions): string {
  const shadow = options.shadow;
  if (!shadow || !Number.isFinite(shadow.distance) || shadow.distance <= 0)
    return svgDocument("", 900, 500);
  const distance = Math.min(30, shadow.distance);
  const angle =
    ((Number.isFinite(shadow.angle) ? shadow.angle : 0) * Math.PI) / 180;
  const padding =
    options.fillMode === "negative"
      ? Math.max(0, Math.min(30, options.negativePadding ?? 20))
      : 0;
  const body = letteringSvg({
    ...options,
    shadow: undefined,
    afterimage: undefined,
    shake: undefined,
    fillMode: options.fillMode === "lineOnly" ? "lineOnly" : undefined,
    fill: shadow.color,
    ...(padding > 0
      ? {
          outline: shadow.color,
          outlineWidth: padding * 2,
          outerOutlines: [
            { color: options.outline, width: options.outlineWidth / 2 },
            ...(options.outerOutlines ?? []),
          ],
        }
      : {}),
  })
    .replace(/^<svg\b[^>]*>|<\/svg>$/g, "")
    .replace(/ data-letter-(?:index|form)="[^"]*"/g, "")
    .replace(/<title>[\s\S]*?<\/title>/g, "");
  const id = `letter-shadow-${Math.floor(randomFromSeed(body + JSON.stringify(shadow))() * 0xffffffff).toString(16)}`;
  const source = scopedSvgMarkup(body, id);
  const steps = shadow.type === "extrude" ? Math.ceil(distance * 2) : 1;
  const copies = Array.from({ length: steps }, (_, index) => {
    const offset = (distance * (steps - index)) / steps;
    return `<use href="#${id}" transform="translate(${Math.cos(angle) * offset} ${Math.sin(angle) * offset})"/>`;
  }).join("");
  return svgDocument(
    `<defs><g id="${id}">${source}</g></defs><g data-letter-shadow="${shadow.type}">${copies}</g>`,
    900,
    500,
  );
}
export function letteringSvg(
  options: LetterOptions,
  characterIndex?: number,
): string {
  if (options.shadow || options.afterimage || options.shake) {
    const foreground = letteringSvg(
      {
        ...options,
        shadow: undefined,
        afterimage: undefined,
        shake: undefined,
      },
      characterIndex,
    );
    if (characterIndex !== undefined) return foreground;
    const effects = [
      ...(options.afterimage ? [letteringAfterimageSvg(options)] : []),
      ...(options.shake ? [letteringShakeSvg(options)] : []),
      ...(options.shadow ? [letteringShadowSvg(options)] : []),
    ]
      .map((svg) => svg.replace(/^<svg\b[^>]*>|<\/svg>$/g, ""))
      .join("");
    if (!effects) return foreground;
    return svgDocument(
      effects + foreground.replace(/^<svg\b[^>]*>|<\/svg>$/g, ""),
      900,
      500,
    );
  }
  if (options.fillMode === "gray") {
    const shade = Math.max(5, Math.min(95, options.grayShade ?? 45)) / 100;
    const fill = `#${[1, 3, 5]
      .map((offset) => {
        const ink = parseInt(options.fill.slice(offset, offset + 2), 16);
        return Math.round(255 * (1 - shade) + ink * shade)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")}`;
    return letteringSvg(
      { ...options, fillMode: undefined, fill },
      characterIndex,
    );
  }
  if (options.fillMode === "lineOnly") {
    if (characterIndex === undefined)
      return svgDocument(
        letteringAfterimageDirections(options)
          .map(({ index }) =>
            letteringSvg(options, index).replace(/^<svg\b[^>]*>|<\/svg>$/g, ""),
          )
          .join(""),
        900,
        500,
      );
    const plain = { ...options, fillMode: undefined };
    const mask = letteringSvg({
      ...plain,
      fill: "#000000",
      outline: "#000000",
      outlineWidth: 0,
      outerOutlines: [],
    })
      .replace(/^<svg\b[^>]*>|<\/svg>$/g, "")
      .replace(/ data-letter-(?:index|form)="[^"]*"/g, "")
      .replace(/<title>[\s\S]*?<\/title>/g, "");
    const contour = letteringSvg(
      {
        ...plain,
        fill: "none",
        outline: options.fill,
        outlineWidth: 6,
        outerOutlines: [
          { color: options.outline, width: options.outlineWidth / 2 },
          ...(options.outerOutlines ?? []),
        ],
      },
      characterIndex,
    ).replace(/^<svg\b[^>]*>|<\/svg>$/g, "");
    const id = `letter-hollow-${characterIndex}-${Math.floor(randomFromSeed(mask + contour)() * 0xffffffff).toString(16)}`;
    return svgDocument(
      `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-200" y="-200" width="1300" height="900" mask-type="luminance"><rect x="-200" y="-200" width="1300" height="900" fill="#ffffff"/>${mask}</mask></defs><g data-letter-line-only="" mask="url(#${id})">${contour}</g>`,
      900,
      500,
    );
  }
  if (options.fillMode === "negative") {
    const padding = Math.max(0, Math.min(30, options.negativePadding ?? 20));
    const face = letteringSvg(
      {
        ...options,
        fillMode: "white",
        ...(padding > 0 ? { outlineWidth: 0, outerOutlines: [] } : {}),
      },
      characterIndex,
    );
    if (characterIndex !== undefined || !padding) return face;
    return svgDocument(
      letteringNegativeAreaSvg(options).replace(/^<svg\b[^>]*>|<\/svg>$/g, "") +
        face.replace(/^<svg\b[^>]*>|<\/svg>$/g, ""),
      900,
      500,
    );
  }
  if (options.fillMode === "white")
    return letteringSvg(
      { ...options, fillMode: undefined, fill: "#ffffff" },
      characterIndex,
    );
  if (
    options.fillMode === "dots" ||
    options.fillMode === "lines" ||
    options.fillMode === "dotGradient"
  ) {
    if (characterIndex === undefined) {
      const chars =
        options.outlineGlyphs !== undefined || options.direction !== undefined
          ? letteringCharacters(options.text)
          : Array.from(options.text).slice(0, 32);
      const indices = [...chars.keys()];
      if (options.direction === "rtl") indices.reverse();
      return svgDocument(
        indices.map((index) => letteringSvg(options, index)).join(""),
        900,
        500,
      );
    }
    const plain = { ...options, fillMode: undefined, fill: "#ffffff" };
    return svgDocument(
      letteringToneMarkup(
        options,
        letteringSvg(plain, characterIndex),
        letteringSvg(
          { ...plain, outlineWidth: 0, outerOutlines: [] },
          characterIndex,
        ),
        characterIndex,
      ),
      900,
      500,
    );
  }
  if (options.outlineGlyphs !== undefined || options.direction !== undefined)
    return svgDocument(letteringMarkup(options, characterIndex), 900, 500);
  const chars = Array.from(options.text).slice(0, 32);
  const {
    size,
    rotation,
    spacing,
    bend,
    fill,
    outline,
    outlineWidth,
    family,
    offsets,
  } = options;
  return svgDocument(
    `<g transform="rotate(${rotation} 450 250)">${chars
      .map((char, i) => {
        if (characterIndex !== undefined && i !== characterIndex) return "";
        const t = i - (chars.length - 1) / 2;
        const x = 450 + t * (size * 0.72 + spacing) + (offsets[i]?.x ?? 0);
        const y = 270 + (t * t * bend) / 10 + (offsets[i]?.y ?? 0);
        const text = (color: string, stroke: string, width: number) =>
          `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" transform="rotate(${t * bend + (offsets[i]?.rotation ?? 0)} ${x} ${y})" font-family="${escapeXml(family)}" font-weight="900" font-style="italic" font-size="${size}" fill="${color}" stroke="${stroke}" stroke-width="${width}" paint-order="stroke fill" stroke-linejoin="round">${escapeXml(char)}</text>`;
        return (
          letteringOutlines(options)
            .map((stroke) => text("none", stroke.color, stroke.width))
            .join("") + text(fill, outline, outlineWidth)
        );
      })
      .join("")}</g>`,
    900,
    500,
  );
}

export const thumbnailPalettes = [
  ["#f5cb5c", "#24262d", "#fffdf8"],
  ["#c4b5e5", "#27243b", "#fffdf8"],
  ["#cbe8dc", "#173e32", "#fffef8"],
  ["#ee7458", "#fff9ec", "#2a2730"],
  ["#9abbd1", "#182d45", "#fffdf7"],
  ["#f5e7d3", "#b54235", "#27272e"],
  ["#252832", "#eddfbe", "#ec7b60"],
  ["#e6a3bd", "#48273c", "#fffdf8"],
];
export function thumbnailSvg(
  title: string,
  subtitle: string,
  seed: string,
  variant: number,
  width: number,
  height: number,
  image?: string,
  part?: "background" | "decorations" | "title" | "subtitle",
) {
  const random = randomFromSeed(`${seed}:${variant}`);
  const [background, foreground, accent] =
    thumbnailPalettes[Math.floor(random() * thumbnailPalettes.length)];
  const size = Math.min(
    width * 0.09,
    (width / Math.max(5, ...title.split("\n").map((line) => line.length))) *
      1.4,
  );
  const align = variant % 3 === 0 ? "start" : "middle";
  const x = align === "start" ? width * 0.08 : width * 0.5;
  const parts = {
    background: `<rect width="${width}" height="${height}" fill="${background}"/>${image ? `<image href="${escapeXml(image)}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/><rect width="${width}" height="${height}" fill="${background}" opacity=".72"/>` : ""}`,
    decorations: `<circle cx="${width * 0.9}" cy="${height * 0.05}" r="${height * 0.7}" fill="${accent}" opacity=".35"/><path d="M0 ${height * 0.85}L${width} ${height * 0.6}V${height}H0Z" fill="${foreground}" opacity=".08"/><rect x="${width * 0.045}" y="${height * 0.07}" width="${width * 0.91}" height="${height * 0.86}" rx="6" stroke="${foreground}" stroke-width="${width * 0.002}" fill="none" opacity=".3"/>`,
    title: title
      .split("\n")
      .slice(0, 4)
      .map(
        (line, i, lines) =>
          `<text x="${x}" y="${height * 0.46 + (i - (lines.length - 1) / 2) * size * 1.15}" fill="${foreground}" font-family="sans-serif" font-weight="900" font-size="${size}" text-anchor="${align}" dominant-baseline="central" letter-spacing="${-size * 0.04}">${escapeXml(line)}</text>`,
      )
      .join(""),
    subtitle: `<text x="${x}" y="${height * 0.78}" fill="${foreground}" font-family="sans-serif" font-weight="600" font-size="${size * 0.26}" text-anchor="${align}" letter-spacing="${size * 0.04}">${escapeXml(subtitle)}</text>`,
  };
  return svgDocument(
    part ? parts[part] : Object.values(parts).join(""),
    width,
    height,
  );
}
