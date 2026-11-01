import { bubbleTypes, type BubbleOptions } from "./graphics";
import { bubbleStyleControls } from "./bubble-artwork";
import { bubbleLineStyles } from "./bubble-stroke";
import {
  bubbleGeometry,
  bubbleNodes,
  bubbleContourPower,
  bubbleContourRadius,
  bubbleTails,
} from "./bubble-detail";

export const initialBubble: BubbleOptions = {
  detailVersion: 1,
  text: "要不要一起\n创作点什么？",
  type: "Cloud",
  seed: "OY-HELLO",
  fontSize: 28,
  stroke: 3,
  fill: "#ffffff",
  color: "#22242b",
  vertical: false,
  tailX: 255,
  tailY: 455,
  noise: 10,
  padding: 30,
  showText: true,
  transparent: true,
};
export const tailTypes = [
  { value: "Curved", label: "曲线" },
  { value: "Triangle", label: "三角" },
  { value: "Thought", label: "思考泡" },
  { value: "Lightning", label: "闪电" },
  { value: "Line", label: "仅线条" },
];
export const bubbleVoicePresets = [
  {
    value: "plain",
    label: "普通对白",
    type: "Ellipse",
    line: "solid",
    tail: "Curved",
    length: 70,
    width: 16,
    intensity: 50,
  },
  {
    value: "whisper",
    label: "轻声",
    type: "Ellipse",
    line: "dashed",
    tail: "Curved",
    length: 60,
    width: 10,
    intensity: 50,
  },
  {
    value: "weak",
    label: "虚弱",
    type: "Wave",
    line: "solid",
    tail: "Curved",
    length: 55,
    width: 12,
    intensity: 50,
  },
  {
    value: "shout",
    label: "大喊",
    type: "Spike",
    line: "solid",
    tail: "Triangle",
    length: 100,
    width: 24,
    intensity: 80,
  },
  {
    value: "broadcast",
    label: "广播",
    type: "Electronic",
    line: "double",
    tail: "Lightning",
    length: 85,
    width: 20,
    intensity: 50,
  },
  {
    value: "distant",
    label: "远处",
    type: "Ellipse",
    line: "solid",
    tail: "Curved",
    length: 250,
    width: 16,
    intensity: 50,
  },
  {
    value: "eerie",
    label: "诡异",
    type: "Ellipse",
    line: "double",
    tail: "Curved",
    length: 85,
    width: 18,
    intensity: 50,
  },
  {
    value: "thought",
    label: "心声",
    type: "Thought",
    line: "solid",
    tail: "Thought",
    length: 85,
    width: 22,
    intensity: 50,
  },
  {
    value: "caption",
    label: "旁白",
    type: "Rounded",
    line: "solid",
    tail: null,
    length: 0,
    width: 0,
    intensity: 50,
  },
] as const;

export function applyBubbleVoice(
  options: BubbleOptions,
  voice: NonNullable<BubbleOptions["voicePreset"]>,
  intensity?: number,
): BubbleOptions {
  const preset = bubbleVoicePresets.find((preset) => preset.value === voice)!,
    amount = Math.max(0, Math.min(100, intensity ?? preset.intensity)),
    strength = amount / 100,
    source = bubbleTails({
      ...options,
      tails: options.tails?.length ? options.tails : undefined,
    })[0];
  const next: BubbleOptions = {
    ...options,
    voicePreset: voice,
    voiceIntensity: amount,
    type: preset.type,
    lineStyle: preset.line,
    stroke:
      voice === "weak"
        ? 0.5 + strength
        : voice === "whisper"
          ? 1 + strength
          : 2 + strength * 2,
    noise:
      voice === "eerie"
        ? 40 + strength * 60
        : voice === "weak"
          ? strength * 10
          : 0,
    spikeLength: voice === "shout" ? 40 + strength * 50 : options.spikeLength,
    shapeDepth: voice === "weak" ? 5 + strength * 20 : undefined,
    cornerRadius: voice === "caption" ? 0 : undefined,
    nodes: undefined,
    pointCount: undefined,
    ...(options.autoFit === false
      ? {}
      : { bodyWidth: undefined, bodyHeight: undefined }),
    ...(voice === "eerie"
      ? { color: "#ffffff", fill: "#111111", autoTextColor: true }
      : {}),
    tails: preset.tail
      ? [
          {
            ...source,
            type: preset.tail,
            followTip: true,
            width: preset.width * (0.75 + strength * 0.5),
            bend: preset.tail === "Curved" ? 20 + strength * 20 : 0,
            bubbleCount: 3,
          },
        ]
      : [],
  };
  const direction =
    (Math.atan2(source.y - 245, source.x - 350) * 180) / Math.PI;
  return preset.tail
    ? aimBubbleTail(
        next,
        source.id,
        direction,
        preset.length * (0.75 + strength * 0.5),
      )
    : next;
}
export function flipBubble(options: BubbleOptions): BubbleOptions {
  return {
    ...options,
    flipShape: !options.flipShape,
    tails: bubbleTails(options).map((tail) => ({
      ...tail,
      x: Math.max(-10000, Math.min(10000, 700 - tail.x)),
      angle: (540 - tail.angle) % 360,
      bend: -tail.bend,
    })),
    tailX: Math.max(-10000, Math.min(10000, 700 - options.tailX)),
    textX: -(options.textX ?? 0),
    linkAngle: ((720 - (options.linkAngle ?? 90)) % 360) - 180,
    shadowX: -(options.shadowX ?? 6),
  };
}
const number = (value: unknown, min: number, max: number) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const styleRanges = new Map<string, [number, number]>();
for (const [key, , min, max] of Object.values(bubbleStyleControls).flat()) {
  const previous = styleRanges.get(key);
  styleRanges.set(
    key,
    previous
      ? [Math.min(min, previous[0]), Math.max(max, previous[1])]
      : [min, max],
  );
}
export function validBubbleSettings(value: unknown): value is BubbleOptions {
  if (
    !record(value) ||
    typeof value.text !== "string" ||
    value.text.length > 4000 ||
    typeof value.seed !== "string" ||
    value.seed.length > 200 ||
    !bubbleTypes.includes(value.type as string)
  )
    return false;
  for (const key of ["vertical", "showText", "transparent"])
    if (typeof value[key] !== "boolean") return false;
  for (const key of ["color", "fill"])
    if (
      typeof value[key] !== "string" ||
      (!(key === "fill" && value[key] === "none") &&
        !/^#[\da-f]{6}$/i.test(value[key]))
    )
      return false;
  const ranges: [string, number, number][] = [
    ["fontSize", 10, 120],
    ["stroke", 0, 20],
    ["tailX", -10000, 10000],
    ["tailY", -10000, 10000],
    ["noise", 0, 100],
    ["padding", 0, 200],
  ];
  if (ranges.some(([key, min, max]) => !number(value[key], min, max)))
    return false;
  const optional: [string, number, number][] = [
    ["detailVersion", 0, 1],
    ["noiseScale", 1, 16],
    ["pointCount", 3, 220],
    ["variation", 0, 100],
    ["spikeLength", 0, 100],
    ["innerRound", 0, 100],
    ["charactersPerLine", 0, 80],
    ["roundness", 0, 100],
    ["linkAngle", -180, 180],
    ["linkOverlap", 0, 80],
    ["linkWidth", 1, 100],
    ["textX", -1000, 1000],
    ["textY", -1000, 1000],
    ["outerStroke", 0, 30],
    ["bodyWidth", 20, 20000],
    ["bodyHeight", 20, 20000],
    ["lineSpacing", 0, 150],
    ["letterSpacing", -15, 60],
    ["toneDensity", 5, 60],
    ["shadowX", -30, 30],
    ["shadowY", -30, 30],
    ["shadowOpacity", 10, 100],
    ["shadowBlur", 0, 30],
    ["focusCount", 8, 240],
    ["focusLength", 10, 200],
    ["focusWidth", 1, 100],
    ["focusGap", 0, 100],
    ["shapeRotation", -90, 90],
    ["irregularity", 0, 100],
    ["spikeCurve", -40, 100],
    ["strokePressure", 0, 100],
    ["handDrawn", 0, 100],
    ["wobble", 0, 100],
    ["voiceIntensity", 0, 100],
  ];
  if (
    [...styleRanges].some(
      ([key, [min, max]]) =>
        value[key] !== undefined && !number(value[key], min, max),
    ) ||
    ["crackCount", "chipCount", "rayCount", "sparkleCount", "starCount"].some(
      (key) => value[key] !== undefined && !Number.isInteger(value[key]),
    ) ||
    optional.some(
      ([key, min, max]) =>
        value[key] !== undefined && !number(value[key], min, max),
    )
  )
    return false;
  if (
    ["noiseScale", "pointCount", "charactersPerLine", "detailVersion"].some(
      (key) => value[key] !== undefined && !Number.isInteger(value[key]),
    )
  )
    return false;
  if (
    [
      "linked",
      "fontBold",
      "autoTextColor",
      "toneFill",
      "shadow",
      "focusLines",
      "autoFit",
      "outlineText",
      "verticalCombine",
      "flipShape",
    ].some((key) => value[key] !== undefined && typeof value[key] !== "boolean")
  )
    return false;
  if (
    ["textColor", "shadowColor"].some(
      (key) =>
        value[key] !== undefined &&
        (typeof value[key] !== "string" || !/^#[\da-f]{6}$/i.test(value[key])),
    )
  )
    return false;
  if (
    value.autoFit === false &&
    !(number(value.bodyWidth, 20, 20000) && number(value.bodyHeight, 20, 20000))
  )
    return false;
  if (
    value.lineStyle !== undefined &&
    !bubbleLineStyles.some((style) => style.value === value.lineStyle)
  )
    return false;
  if (
    value.verticalAlign !== undefined &&
    !["top", "center"].includes(value.verticalAlign as string)
  )
    return false;
  if (
    value.voicePreset !== undefined &&
    !bubbleVoicePresets.some((preset) => preset.value === value.voicePreset)
  )
    return false;
  if (value.focusCount !== undefined && !Number.isInteger(value.focusCount))
    return false;
  if (
    value.fontFamily !== undefined &&
    (typeof value.fontFamily !== "string" || value.fontFamily.length > 150)
  )
    return false;
  if (
    ["noiseSeed", "strokeSeed"].some(
      (key) =>
        value[key] !== undefined &&
        (typeof value[key] !== "string" || value[key].length > 200),
    )
  )
    return false;
  if (value.nodes !== undefined) {
    if (
      !Array.isArray(value.nodes) ||
      value.nodes.length < 3 ||
      value.nodes.length > 320 ||
      value.nodes.some(
        (node) =>
          !record(node) ||
          typeof node.id !== "string" ||
          !node.id.length ||
          node.id.length > 80 ||
          !number(node.angle, 0, Math.PI * 2) ||
          !number(node.radius, 0.25, 2.2),
      )
    )
      return false;
    const nodes = value.nodes as { id: string; angle: number }[],
      angles = nodes.map((n) => n.angle).sort((a, b) => a - b);
    if (
      new Set(nodes.map((n) => n.id)).size !== nodes.length ||
      angles.some(
        (angle, i) =>
          (i ? angle - angles[i - 1] : angle + Math.PI * 2 - angles.at(-1)!) <
          0.002,
      )
    )
      return false;
  }
  if (
    value.tails !== undefined &&
    (!Array.isArray(value.tails) ||
      value.tails.length > 8 ||
      value.tails.some(
        (tail) =>
          !record(tail) ||
          typeof tail.id !== "string" ||
          !tail.id.length ||
          tail.id.length > 80 ||
          !tailTypes.some((type) => type.value === tail.type) ||
          !number(tail.angle, 0, 360) ||
          !number(tail.x, -10000, 10000) ||
          !number(tail.y, -10000, 10000) ||
          !number(tail.width, 1, 150) ||
          !number(tail.bend, -250, 250) ||
          (tail.rootSmoothness !== undefined &&
            !number(tail.rootSmoothness, 0, 100)) ||
          (tail.followTip !== undefined &&
            typeof tail.followTip !== "boolean") ||
          (tail.bubbleCount !== undefined &&
            (!number(tail.bubbleCount, 1, 6) ||
              !Number.isInteger(tail.bubbleCount))),
      ) ||
      new Set(value.tails.map((t) => t.id)).size !== value.tails.length)
  )
    return false;
  return true;
}
export function aimBubbleTail(
  options: BubbleOptions,
  id: string,
  direction: number,
  length: number,
): BubbleOptions {
  const dx = Math.cos((direction * Math.PI) / 180),
    dy = Math.sin((direction * Math.PI) / 180),
    tails = bubbleTails(options),
    geometry = bubbleGeometry({
      ...options,
      tails: tails.map((tail) =>
        tail.id === id && tail.followTip
          ? { ...tail, x: 350 + dx * 1000, y: 245 + dy * 1000 }
          : tail,
      ),
    }),
    root = geometry.tailHandles.find((handle) => handle.id === id);
  return root
    ? editBubblePoint(
        options,
        `tail:${id}`,
        root.x + dx * length,
        root.y + dy * length,
      )
    : options;
}

export function editBubblePoint(
  options: BubbleOptions,
  handle: string,
  x: number,
  y: number,
): BubbleOptions {
  const [kind, id] = handle.split(":");
  if (kind === "text")
    return {
      ...options,
      textX: Math.max(-1000, Math.min(1000, x - 350)),
      textY: Math.max(-1000, Math.min(1000, y - 245)),
    };
  if (kind === "tail") {
    const tails = bubbleTails(options).map((t) =>
      t.id === id
        ? {
            ...t,
            x: Math.max(-10000, Math.min(10000, x)),
            y: Math.max(-10000, Math.min(10000, y)),
          }
        : t,
    );
    return {
      ...options,
      tails,
      tailX: tails[0]?.x ?? options.tailX,
      tailY: tails[0]?.y ?? options.tailY,
    };
  }
  const box = bubbleGeometry(options).textBoxes[0],
    rotation =
      kind === "root" ? 0 : ((options.shapeRotation ?? 0) * Math.PI) / 180,
    screenX = (x - 350) * (kind !== "root" && options.flipShape ? -1 : 1),
    dx =
      (screenX * Math.cos(rotation) + (y - 245) * Math.sin(rotation)) / box.rx,
    dy =
      (-screenX * Math.sin(rotation) + (y - 245) * Math.cos(rotation)) / box.ry;
  const power = kind !== "root" ? bubbleContourPower(options) : 1;
  const nx = Math.sign(dx) * Math.abs(dx) ** (1 / power),
    ny = Math.sign(dy) * Math.abs(dy) ** (1 / power);
  const angle = (Math.atan2(ny, nx) + Math.PI * 2) % (Math.PI * 2);
  if (kind === "root")
    return {
      ...options,
      tails: bubbleTails(options).map((t) =>
        t.id === id
          ? { ...t, angle: (angle * 180) / Math.PI, followTip: false }
          : t,
      ),
    };
  const nodes = bubbleNodes(options);
  if (
    nodes.some(
      (n) =>
        n.id !== id &&
        Math.min(
          Math.abs(n.angle - angle),
          Math.PI * 2 - Math.abs(n.angle - angle),
        ) < 0.002,
    )
  )
    return options;
  const radius = Math.max(
    0.25,
    Math.min(
      2.2,
      Math.hypot(nx, ny) ** power / bubbleContourRadius(angle, 1, options),
    ),
  );
  return {
    ...options,
    bodyWidth: box.rx * 2,
    bodyHeight: box.ry * 2,
    nodes:
      kind === "add"
        ? [...nodes, { id, angle, radius }]
        : nodes.map((node) =>
            node.id === id ? { ...node, angle, radius } : node,
          ),
  };
}
