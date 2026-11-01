import { bubbleGeometry, bubbleNodes } from "./bubble-detail";
import { scopedSvgMarkup } from "./svg-markup";
import { bubbleSvg, bubbleTypes, type BubbleOptions } from "./graphics";
import { escapeXml, randomFromSeed } from "./random";

export interface PlacedBubble {
  id: string;
  options: BubbleOptions;
  x: number;
  y: number;
  scale: number;
}
export interface BubblePage {
  width: number;
  height: number;
  background?: string;
  backgroundX?: number;
  backgroundY?: number;
  backgroundScale?: number;
  backgroundOpacity?: number;
  items: PlacedBubble[];
}
export function scriptBubbles(
  script: string,
  base: BubbleOptions,
  {
    inferTypes = true,
    varyShapes = true,
    wrapLines = true,
  }: { inferTypes?: boolean; varyShapes?: boolean; wrapLines?: boolean } = {},
) {
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 120 || lines.some((line) => line.length > 4000))
    throw new Error("请将台本拆分为最多 120 句，每句最多 4000 字。");
  return lines.map((line, i) => {
    let type = base.type,
      text = line,
      explicit = false;
    for (const [pattern, inferred] of inferTypes
      ? ([
          [/^[（(]([\s\S]*)[）)]$/u, "Thought"],
          [/^[【[]([\s\S]*)[】\]]$/u, "Rounded"],
          [/^『([\s\S]*)』$/u, "Electronic"],
        ] as const)
      : []) {
      const match = line.match(pattern);
      if (match) {
        type = inferred;
        text = match[1];
        explicit = true;
        break;
      }
    }
    if (inferTypes && !explicit && /[!！?？]{2}/u.test(line)) type = "Spike";
    return {
      ...base,
      detailVersion: 1,
      text,
      type,
      seed: varyShapes ? `${base.seed.slice(0, 180)}-script-${i}` : base.seed,
      nodes: !varyShapes && type === base.type ? base.nodes : undefined,
      pointCount: type === base.type ? base.pointCount : undefined,
      charactersPerLine: wrapLines
        ? base.charactersPerLine || (base.vertical ? 10 : 14)
        : 0,
      bodyWidth: base.autoFit === false ? base.bodyWidth : undefined,
      bodyHeight: base.autoFit === false ? base.bodyHeight : undefined,
    };
  });
}
export function mutateBubble(
  base: BubbleOptions,
  seed: string,
  strength: number,
  mixed = false,
): BubbleOptions {
  if (strength === 0 && !mixed) return { ...base };
  const random = randomFromSeed(seed),
    amount = strength / 100;
  const type = mixed
    ? bubbleTypes[Math.floor(random() * bubbleTypes.length)]
    : base.type;
  return {
    ...base,
    seed,
    type,
    ...(type !== base.type
      ? {
          pointCount: undefined,
          shapeDepth: undefined,
          cornerRadius: undefined,
          bodyWidth: base.autoFit === false ? base.bodyWidth : undefined,
          bodyHeight: base.autoFit === false ? base.bodyHeight : undefined,
        }
      : {}),
    noiseSeed: base.noiseSeed ?? `${base.seed.slice(0, 194)}-noise`,
    nodes:
      mixed && type !== base.type
        ? undefined
        : bubbleNodes(base).map((node) => ({
            ...node,
            radius: Math.max(
              0.25,
              Math.min(
                2.2,
                node.radius * (1 + (random() - 0.5) * amount * 0.8),
              ),
            ),
          })),
    noise: Math.max(
      0,
      Math.min(100, base.noise + (random() - 0.5) * amount * 30),
    ),
  };
}
export function placeScript(
  options: BubbleOptions[],
  width: number,
  height: number,
  columns: number,
): PlacedBubble[] {
  const rows = Math.max(1, Math.ceil(options.length / columns)),
    cellWidth = width / columns,
    cellHeight = height / rows;
  return options.map((options, i) => {
    const bounds = bubbleGeometry(options).content,
      scale = Math.min(
        (cellWidth * 0.84) / bounds.width,
        (cellHeight * 0.84) / bounds.height,
      );
    return {
      id: `script-${i}`,
      options,
      scale,
      x:
        (columns - 1 - (i % columns)) * cellWidth +
        (cellWidth - bounds.width * scale) / 2,
      y:
        Math.floor(i / columns) * cellHeight +
        (cellHeight - bounds.height * scale) / 2,
    };
  });
}
export function placedBubbleMarkup(item: PlacedBubble) {
  const options = { ...item.options, transparent: true },
    bounds = bubbleGeometry(options).content;
  const body = scopedSvgMarkup(bubbleSvg(options), item.id);
  return `<g transform="translate(${item.x} ${item.y}) scale(${item.scale}) translate(${-bounds.left} ${-bounds.top})">${body}</g>`;
}
export function bubblePageSvg(page: BubblePage) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}" viewBox="0 0 ${page.width} ${page.height}"><rect width="${page.width}" height="${page.height}" fill="white"/>${page.background ? `<image href="${escapeXml(page.background)}" x="${page.backgroundX ?? 0}" y="${page.backgroundY ?? 0}" width="${page.width * (page.backgroundScale ?? 1)}" height="${page.height * (page.backgroundScale ?? 1)}" opacity="${page.backgroundOpacity ?? 1}" preserveAspectRatio="xMidYMid meet"/>` : ""}${page.items.map(placedBubbleMarkup).join("")}</svg>`;
}
export function sameBubblePage(a: BubblePage, b: BubblePage) {
  return (
    a === b ||
    (a.width === b.width &&
      a.height === b.height &&
      a.background === b.background &&
      (a.backgroundX ?? 0) === (b.backgroundX ?? 0) &&
      (a.backgroundY ?? 0) === (b.backgroundY ?? 0) &&
      (a.backgroundScale ?? 1) === (b.backgroundScale ?? 1) &&
      (a.backgroundOpacity ?? 1) === (b.backgroundOpacity ?? 1) &&
      a.items.length === b.items.length &&
      a.items.every((item, i) => {
        const other = b.items[i];
        return (
          item === other ||
          (item.id === other.id &&
            item.x === other.x &&
            item.y === other.y &&
            item.scale === other.scale &&
            (item.options === other.options ||
              JSON.stringify(item.options) === JSON.stringify(other.options)))
        );
      }))
  );
}
export function bubbleSheet(options: BubbleOptions[]) {
  const columns = 4,
    width = 1120,
    height = Math.max(1, Math.ceil(options.length / columns)) * 220;
  const items = options.map((options, i) => {
    const bounds = bubbleGeometry(options).content,
      scale = Math.min(250 / bounds.width, 190 / bounds.height);
    return {
      id: `sheet-${i}`,
      options,
      scale,
      x: (i % columns) * 280 + (280 - bounds.width * scale) / 2,
      y: Math.floor(i / columns) * 220 + (220 - bounds.height * scale) / 2,
    };
  });
  return { svg: bubblePageSvg({ width, height, items }), width, height };
}
