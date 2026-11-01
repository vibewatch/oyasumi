import {
  effectMarkup,
  effectTypes,
  svgDocument,
  type EffectLayer,
} from "./graphics";
import { effectPatterns } from "./effect-patterns";
import { randomFromSeed } from "./random";

export const defaultEffectLayer: EffectLayer = {
  id: "first",
  type: "Focus",
  count: 120,
  weight: 3,
  radius: 110,
  color: "#22242b",
  opacity: 100,
  seed: "OY-IMPACT",
  detailVersion: 1,
};
export const effectFormats = [
  { value: "Landscape", label: "横向 800 × 600" },
  { value: "Portrait", label: "竖向 600 × 800" },
  { value: "Square", label: "方形 800 × 800" },
  { value: "HD", label: "全高清 1920 × 1080" },
  { value: "Vertical HD", label: "竖屏 1080 × 1920" },
  { value: "Social 4:5", label: "社交媒体 1200 × 1500" },
  { value: "B5 350dpi", label: "B5 350 dpi · 2508 × 3541" },
  { value: "Custom", label: "自定义尺寸" },
];
export interface EffectSettings {
  layers: EffectLayer[];
  cx: number;
  cy: number;
  format: string;
  customWidth: number;
  customHeight: number;
  background: boolean;
  backgroundColor: string;
  finePreview?: boolean;
}
export const initialEffectSettings: EffectSettings = {
  layers: [defaultEffectLayer],
  cx: 400,
  cy: 300,
  format: "Landscape",
  customWidth: 800,
  customHeight: 600,
  background: false,
  backgroundColor: "#ffffff",
  finePreview: true,
};
export function effectDimensions(settings: EffectSettings): [number, number] {
  const sizes: Record<string, [number, number]> = {
    Landscape: [800, 600],
    Portrait: [600, 800],
    Square: [800, 800],
    HD: [1920, 1080],
    "Vertical HD": [1080, 1920],
    "Social 4:5": [1200, 1500],
    "B5 350dpi": [2508, 3541],
    Custom: [settings.customWidth, settings.customHeight],
  };
  return sizes[settings.format] ?? sizes.Landscape;
}
export function effectSvg(settings: EffectSettings) {
  const [w, h] = effectDimensions(settings);
  return svgDocument(
    `${settings.background ? `<rect width="${w}" height="${h}" fill="${settings.backgroundColor}"/>` : ""}${settings.layers.map((entry) => effectMarkup(entry, settings.cx, settings.cy, w, h)).join("")}`,
    w,
    h,
  );
}
export function validEffectSettings(value: unknown): value is EffectSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as EffectSettings;
  const number = (v: unknown, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  const color = (v: unknown) =>
    typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
  if (
    !number(s.cx, -32768, 32768) ||
    !number(s.cy, -32768, 32768) ||
    !number(s.customWidth, 16, 8192) ||
    !number(s.customHeight, 16, 8192) ||
    !Number.isInteger(s.customWidth) ||
    !Number.isInteger(s.customHeight) ||
    !effectFormats.some((f) => f.value === s.format) ||
    typeof s.background !== "boolean" ||
    (s.finePreview !== undefined && typeof s.finePreview !== "boolean") ||
    !color(s.backgroundColor) ||
    !Array.isArray(s.layers) ||
    !s.layers.length ||
    s.layers.length > 8
  )
    return false;
  if (new Set(s.layers.map((l) => l?.id)).size !== s.layers.length)
    return false;
  return s.layers.every((l) => {
    if (
      !l ||
      typeof l.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(l.id) ||
      !effectTypes.includes(l.type) ||
      typeof l.seed !== "string" ||
      l.seed.length > 256 ||
      !color(l.color) ||
      !number(l.count, 10, 240) ||
      !Number.isInteger(l.count) ||
      !number(l.weight, 0.25, 80) ||
      !number(l.radius, 0, 16384) ||
      !number(l.opacity, 0, 100)
    )
      return false;
    const ranges: [keyof EffectLayer, number, number][] = [
      ["angle", -180, 180],
      ["aspect", 0.2, 3],
      ["jitter", 0, 1],
      ["clustering", 0, 1],
      ["spacing", 2, 400],
      ["density", 0, 1],
      ["passes", 1, 4],
      ["flow", 0, 2],
      ["fadeStart", 0, 1],
      ["fadeMid", 0, 1],
      ["fadeEnd", 0, 1],
      ["fadeStrength", 0, 1],
      ["lineLength", 0.05, 2],
      ["curvature", -1, 1],
      ["taper", 0, 1],
      ["size", 0.1, 300],
      ["sizeJitter", 0, 1],
      ["petals", 3, 12],
      ["quantity", 1, 20000],
      ["lengthJitter", 0, 1],
      ["weightJitter", 0, 1],
      ["angleJitter", 0, 1],
      ["radiusJitter", 0, 1],
      ["radialBend", -1, 1],
      ["rings", 1, 3],
      ["spikeLength", 0, 16384],
      ["spikeBase", 0.1, 1],
      ["innerLines", 0, 1],
      ["outerRadius", 1, 32768],
      ["outerSpikes", 0, 1],
      ["curveSpan", 2, 180],
      ["bandWidth", 0.05, 1],
      ["bandPosition", 0, 1],
      ["spread", 0, 1],
      ["wobble", 0, 1],
      ["broken", 0, 1],
      ["rotationJitter", 0, 1],
      ["scatterFade", 0, 1],
      ["gradientDirection", -180, 180],
      ["highlights", 0, 1],
      ["sparkleThin", 0, 1],
      ["sparkleDots", 0, 1],
      ["grainRoughness", 0, 1],
      ["lineWave", 0, 1],
      ["toneJitter", 0, 1],
      ["startDensity", 0, 1],
      ["endDensity", 0, 1],
      ["bundleSize", 16, 240],
      ["bundleLength", 0.05, 1],
      ["lineCount", 1, 12],
      ["lineGap", 2, 24],
      ["hatchAngle", -180, 180],
      ["crossingAngle", 0, 180],
      ["flowScale", 8, 2000],
      ["segmentLength", 10, 300],
      ["coverage", 0, 1],
      ["clearance", 0, 24],
      ["mura", 0, 1],
      ["solidWidth", 0, 16384],
      ["transitionWidth", 1, 16384],
      ["innerGap", 0, 16384],
      ["centerX", -32768, 32768],
      ["centerY", -32768, 32768],
    ];
    if (
      ranges.some(
        ([key, min, max]) => l[key] !== undefined && !number(l[key], min, max),
      )
    )
      return false;
    if (
      [
        "visible",
        "white",
        "curve",
        "solidEnd",
        "outline",
        "gradientAlongFlow",
      ].some(
        (key) =>
          l[key as keyof EffectLayer] !== undefined &&
          typeof l[key as keyof EffectLayer] !== "boolean",
      )
    )
      return false;
    return (
      (l.detailVersion === undefined ||
        l.detailVersion === 0 ||
        l.detailVersion === 1) &&
      (l.passes === undefined || Number.isInteger(l.passes)) &&
      (l.petals === undefined || Number.isInteger(l.petals)) &&
      (l.rings === undefined || Number.isInteger(l.rings)) &&
      (l.quantity === undefined || Number.isInteger(l.quantity)) &&
      (l.lineCount === undefined || Number.isInteger(l.lineCount)) &&
      (l.flowField === undefined ||
        ["directional", "radial", "ring"].includes(l.flowField)) &&
      (l.edgeSide === undefined ||
        ["inside", "outside"].includes(l.edgeSide)) &&
      (l.tip === undefined || ["in", "out", "both", "none"].includes(l.tip)) &&
      (l.outerField === undefined ||
        ["all", "circle"].includes(l.outerField)) &&
      (l.fallDirection === undefined ||
        ["top", "bottom", "left", "right"].includes(l.fallDirection)) &&
      (l.snowShape === undefined ||
        ["circle", "crystal"].includes(l.snowShape)) &&
      (l.dotShape === undefined ||
        ["euclidean", "square", "diamond"].includes(l.dotShape)) &&
      (l.edgeShape === undefined || ["line", "circle"].includes(l.edgeShape)) &&
      (l.pattern === undefined ||
        effectPatterns.some(([id]) => id === l.pattern))
    );
  });
}
const families = [
  ["Focus", "Flash", "Solid burst", "Urchin"],
  ["Speed", "Curved speed", "Wind", "Vertical", "Rain"],
  [
    "Crosshatch",
    "Hatch gradient",
    "Hatch edge",
    "Woven",
    "Woven gradient",
    "Radial weave",
  ],
  ["Halftone", "Line tone", "Gradient", "Checker", "Stipple", "Grain"],
  ["Sparkles", "Flowers", "Hearts", "Petals", "Bubbles", "Snow"],
];
export function mutateEffect(
  base: EffectLayer,
  seed: string,
  amount: number,
  mix: boolean,
  preserveSeed = false,
): EffectLayer {
  if (amount <= 0) return { ...base };
  const random = randomFromSeed(seed),
    strength = Math.min(1, amount / 100);
  const shift = (value: number, range: number, min: number, max: number) =>
    Math.max(
      min,
      Math.min(max, value + (random() - 0.5) * 2 * range * strength),
    );
  const family = families.find((f) => f.includes(base.type)) ?? [base.type];
  return {
    ...base,
    seed: preserveSeed ? base.seed : seed,
    detailVersion: 1,
    type:
      mix && random() < strength
        ? family[Math.floor(random() * family.length)]
        : base.type,
    count: Math.round(shift(base.count, 120, 10, 240)),
    weight: shift(base.weight, 6, 0.25, 12),
    radius: shift(base.radius, 150, 1, 2000),
    angle: shift(base.angle ?? 0, 90, -180, 180),
    density: shift(base.density ?? 0.5, 0.5, 0, 1),
    spacing: shift(
      base.spacing ?? Math.max(5, 65 - base.count / 4),
      35,
      2,
      160,
    ),
    jitter: shift(base.jitter ?? 0.35, 0.6, 0, 1),
    flow: shift(base.flow ?? 0.4, 1, 0, 2),
    lineLength: shift(base.lineLength ?? 0.6, 0.6, 0.05, 2),
    curvature: shift(base.curvature ?? base.radius / 300, 0.7, -1, 1),
    taper: shift(base.taper ?? 0.7, 0.5, 0, 1),
    size: shift(
      base.size ??
        (["Grain", "Stipple"].includes(base.type)
          ? base.weight / 2
          : base.weight * 4),
      16,
      0.1,
      160,
    ),
    sizeJitter: shift(base.sizeJitter ?? 0.65, 0.5, 0, 1),
    pattern:
      mix && base.type === "Checker" && random() < strength
        ? effectPatterns[Math.floor(random() * effectPatterns.length)][0]
        : base.pattern,
  };
}
