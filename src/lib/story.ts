import { escapeXml, randomFromSeed } from "./random";
import {
  generatePanels,
  panelSvg,
  effectMarkup,
  type Panel,
  type BubbleOptions,
  type EffectLayer,
} from "./graphics";
import { bubbleGeometry, bubbleTails } from "./bubble-detail";
import { placedBubbleMarkup, type PlacedBubble } from "./bubble-workshop";
import { bubbleTextPath, bubbleTextWidth } from "./bubble-font";
import { effectDimensions, type EffectSettings } from "./effect-project";
import { scopedSvgMarkup } from "./svg-markup";
import {
  storyLetteringPlacement,
  type StoryLettering,
} from "./story-lettering";

export interface StoryPanel {
  text: string;
  direction: string;
}
export interface StoryPage {
  title: string;
  panels: StoryPanel[];
}
export const sampleScript = `# 小小天文台

1P
1：小星：今晚的天空好像不一样。［远景］
2：小雨：也许是我们终于抬起头了。［中景］
3：小星：等等，那颗星刚才动了吗？［特写］
4：小雨：那可不是星星！［惊讶］

2P
1：一艘小小的纸飞船降落在窗台上。［远景］
2：小星：有人给我们寄了一封信。［特写］
3：小雨：那，你要打开看看吗？［中景］
4：小星：让我们一起揭晓吧。［决心］`;

export function parseScript(script: string): StoryPage[] {
  const pages: StoryPage[] = [];
  let current: StoryPage = { title: "第 1 页", panels: [] };
  for (const raw of script.split(/\r?\n/)) {
    const line = raw.trim();
    if (
      !line ||
      line.startsWith("#") ||
      /^(タイトル|登場人物|読む向き|title|characters|标题|角色|阅读方向|人物)[:：]/i.test(
        line,
      )
    )
      continue;
    if (/^(?:\d+\s*[pPＰ]|page\s+\d+|第\s*\d+\s*页|---+)\s*.*$/i.test(line)) {
      if (current.panels.length) pages.push(current);
      current = {
        title: /^---/.test(line)
          ? `第 ${pages.length + 1} 页`
          : line.replace(/[［[].*$/, "").trim(),
        panels: [],
      };
      continue;
    }
    const direction = line.match(/[［[]([^］\]]+)[］\]]/)?.[1] ?? "";
    const text = line
      .replace(/^\d+\s*[:：.]\s*/, "")
      .replace(/[［[][^］\]]*[］\]]/g, "")
      .trim();
    if (text) current.panels.push({ text, direction });
    if (current.panels.length === 12) {
      pages.push(current);
      current = { title: `第 ${pages.length + 1} 页`, panels: [] };
    }
    if (pages.length >= 50) break;
  }
  if (current.panels.length && pages.length < 50) pages.push(current);
  return pages;
}

export interface ShotOverride {
  shot: string;
  locked: boolean;
  seed: string;
  text?: string;
  balloons?: StoryBalloon[];
  effects?: StoryEffect[];
  lettering?: StoryLettering[];
}
export interface StoryBalloon {
  id: string;
  options: BubbleOptions;
  speaker: number;
  x?: number;
  y?: number;
  scale?: number;
}
export interface StoryEffect {
  id: string;
  settings: EffectSettings;
  center: "preserve" | "panel" | number;
}
export interface StorySettings {
  script: string;
  seed: string;
  tone: string;
  cast: number;
  overrides: Record<string, ShotOverride>;
  variant?: number;
}
export function storyLayout(page: StoryPage, seed: string, tone: string) {
  return generatePanels({
    count: page.panels.length || 1,
    rows: Math.ceil((page.panels.length || 1) / 2),
    gap: 12,
    slant: tone === "Conflict" ? 65 : 10,
    seed,
    width: 600,
    height: 800,
  });
}
export function storyActors(
  panel: Panel,
  index: number,
  content: StoryPanel,
  cast: number,
  seed: string,
  shot: string,
) {
  const random = randomFromSeed(`${seed}:${index}`);
  const actualShot =
    shot === "Auto"
      ? /close|クローズ|特写/.test(content.direction)
        ? "Close-up"
        : /wide|ロング|远景|全景/.test(content.direction)
          ? "Wide"
          : /medium|ミドル|中景/.test(content.direction)
            ? "Medium"
            : ["Wide", "Medium", "Close-up"][Math.floor(random() * 3)]
      : shot;
  const scale =
      ((actualShot === "Close-up"
        ? 2.2
        : actualShot === "Medium"
          ? 1.15
          : 0.7) *
        panel.h) /
      240,
    y = panel.y + panel.h * (actualShot === "Close-up" ? 1.45 : 0.65);
  return Array.from({ length: cast }, (_, i) => ({
    x: panel.x + (panel.w * (i + 1)) / (cast + 1),
    y,
    scale,
    faceY: y - 85 * scale,
  }));
}
export function storyBalloonPlacement(
  panel: Panel,
  actors: ReturnType<typeof storyActors>,
  balloon: StoryBalloon,
  index: number,
  outlineText = false,
): PlacedBubble & { centerX: number; centerY: number } {
  const options: BubbleOptions = {
    ...balloon.options,
    autoFit: true,
    bodyWidth: undefined,
    bodyHeight: undefined,
    transparent: true,
    ...(outlineText ? { outlineText: true } : {}),
  };
  const body = bubbleGeometry({ ...options, tails: [] }).content,
    fit = Math.min(
      1,
      (panel.w * 0.84) / body.width,
      (panel.h * 0.42) / body.height,
    ),
    scale = fit * (balloon.scale ?? 1),
    x =
      balloon.x === undefined
        ? panel.x + panel.w - 10 - (body.width * fit) / 2
        : panel.x + panel.w * balloon.x,
    y =
      balloon.y === undefined
        ? panel.y + 9 + (body.height * fit) / 2 + index * panel.h * 0.08
        : panel.y + panel.h * balloon.y,
    offsetX = x - (body.left + body.width / 2) * scale,
    offsetY = y - (body.top + body.height / 2) * scale,
    actor = actors[Math.min(balloon.speaker, actors.length - 1)];
  options.tails = actor
    ? bubbleTails(options).map((tail) => ({
        ...tail,
        followTip: true,
        x: (actor.x - offsetX) / scale,
        y: (actor.faceY - 25 * actor.scale - 3 - offsetY) / scale,
      }))
    : [];
  const bounds = bubbleGeometry(options).content;
  return {
    id: balloon.id,
    options,
    scale,
    x: offsetX + bounds.left * scale,
    y: offsetY + bounds.top * scale,
    centerX: x,
    centerY: y,
  };
}
export function storyEffectMarkup(
  panel: Panel,
  actors: ReturnType<typeof storyActors>,
  effect: StoryEffect,
  key: string,
) {
  const [width, height] = effectDimensions(effect.settings),
    scale = Math.sqrt((panel.w * panel.h) / (width * height)),
    actor =
      typeof effect.center === "number"
        ? actors[Math.min(effect.center, actors.length - 1)]
        : undefined;
  const center = actor
    ? [actor.x - panel.x, actor.faceY - panel.y]
    : effect.center === "panel"
      ? [panel.w / 2, panel.h / 2]
      : undefined;
  const pixels: (keyof EffectLayer)[] = [
    "weight",
    "radius",
    "spacing",
    "size",
    "spikeLength",
    "outerRadius",
    "bundleSize",
    "lineGap",
    "flowScale",
    "segmentLength",
    "clearance",
    "solidWidth",
    "transitionWidth",
    "innerGap",
  ];
  const markup = effect.settings.layers
    .filter((layer) => layer.visible !== false)
    .map((layer) => {
      const fitted = { ...layer };
      for (const name of pixels)
        if (typeof layer[name] === "number")
          Object.assign(fitted, { [name]: layer[name] * scale });
      fitted.centerX =
        center?.[0] ??
        ((layer.centerX ?? effect.settings.cx) / width) * panel.w;
      fitted.centerY =
        center?.[1] ??
        ((layer.centerY ?? effect.settings.cy) / height) * panel.h;
      return effectMarkup(
        fitted,
        fitted.centerX,
        fitted.centerY,
        panel.w,
        panel.h,
      );
    })
    .join("");
  return `<g data-story-effect="${effect.id}" transform="translate(${panel.x} ${panel.y})">${scopedSvgMarkup(markup, key)}</g>`;
}
export function figureSvg(
  x: number,
  y: number,
  scale: number,
  tone: string,
  seed: string,
  color: string,
) {
  const random = randomFromSeed(seed);
  const gesture =
    tone === "Joy" || tone === "Surprise"
      ? -65
      : tone === "Sadness"
        ? 30
        : (random() - 0.5) * 70;
  return `<g transform="translate(${x} ${y}) scale(${scale})" stroke="#333640" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><ellipse cy="-85" rx="20" ry="25" fill="white"/><path d="M-21 -48Q0 -58 21 -48L16 13H-16Z" fill="${color}"/><path d="M-20 -44L-41 ${-14 + gesture} -22 ${5 + gesture}M20 -44L41 ${-20 - gesture} 22 ${-gesture}M-12 15L-17 63 -21 105M12 15L17 63 22 105" fill="none" stroke-width="5"/><path d="M-7 -89h2M6 -89h2M-4 -74q4 ${tone === "Sadness" ? -4 : 5} 8 0" fill="none"/><path d="M-16 -96Q0 -118 18 -96" fill="#333640"/></g>`;
}
export function storyContent(
  panel: Panel,
  index: number,
  content: StoryPanel,
  tone: string,
  cast: number,
  seed: string,
  shot: string,
  override?: ShotOverride,
  key = "story",
  outlineText = false,
) {
  const actors = storyActors(panel, index, content, cast, seed, shot);
  const lines: string[] = [];
  const maxChars = Math.max(5, Math.floor((panel.w - 48) / 12));
  const text = content.text.slice(0, 360);
  for (let i = 0; i < text.length; i += maxChars)
    lines.push(text.slice(i, i + maxChars));
  const bubbleWidth = Math.min(
    panel.w - 24,
    Math.max(90, Math.min(maxChars, Array.from(text).length) * 12 + 25),
  );
  const bubbleHeight = Math.min(panel.h * 0.65, lines.length * 17 + 20);
  const bx = panel.x + panel.w - bubbleWidth - 10,
    by = panel.y + 9;
  const colors = ["#d9d2e8", "#d0e3da", "#eadbc6"];
  const balloonMarkup =
    override?.balloons !== undefined
      ? override.balloons
          .map(
            (balloon, i) =>
              `<g data-story-balloon="${balloon.id}"><title>${escapeXml(balloon.options.text)}</title>${placedBubbleMarkup({ ...storyBalloonPlacement(panel, actors, balloon, i, outlineText), id: `${key}-balloon-${balloon.id}` })}</g>`,
          )
          .join("")
      : `<path d="M${bx + 20} ${by + bubbleHeight - 3}l-9 13 25 -15" fill="white" stroke="#333" stroke-width="1.5"/><rect x="${bx}" y="${by}" width="${bubbleWidth}" height="${bubbleHeight}" rx="16" fill="white" stroke="#333" stroke-width="1.5"/>${lines.map((line, i) => `<g aria-label="${escapeXml(line)}"><title>${escapeXml(line)}</title>${bubbleTextPath(line, 12, bx + 12 + bubbleTextWidth(line, 12) / 2, by + 15 + i * 17, "#222") ?? `<text x="${bx + 12}" y="${by + 19 + i * 17}" font-family="sans-serif" font-size="12" fill="#222">${escapeXml(line)}</text>`}</g>`).join("")}`;
  return `<rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" fill="white"/><path d="M${panel.x} ${panel.y + panel.h * 0.65}H${panel.x + panel.w}M${panel.x + panel.w * 0.15} ${panel.y}V${panel.y + panel.h * 0.65}M${panel.x + panel.w * 0.75} ${panel.y}V${panel.y + panel.h * 0.65}" stroke="#c4c6cb" fill="none"/>${(override?.effects ?? []).map((effect) => storyEffectMarkup(panel, actors, effect, `${key}-effect-${effect.id}`)).join("")}${actors.map((actor, i) => figureSvg(actor.x, actor.y, actor.scale, tone, `${seed}-${i}`, colors[i % 3])).join("")}${
    tone === "Surprise" || /surprise|集中線|集中线|惊讶/.test(content.direction)
      ? Array.from({ length: 14 }, (_, i) => {
          const a = (i / 14) * Math.PI * 2;
          const cx = panel.x + panel.w / 2,
            cy = panel.y + panel.h / 2;
          return `<path d="M${cx + Math.cos(a) * panel.w * 0.3} ${cy + Math.sin(a) * panel.h * 0.3}L${cx + Math.cos(a) * panel.w} ${cy + Math.sin(a) * panel.h}" stroke="#444" stroke-width="1"/>`;
        }).join("")
      : ""
  }${(override?.lettering ?? [])
    .map((layer) => {
      const placement = storyLetteringPlacement(panel, layer);
      return placement
        ? `<g data-story-lettering="${escapeXml(layer.id)}"><title>${escapeXml(layer.options.text || "拟声字快照")}</title><image href="${escapeXml(layer.image)}" x="${placement.x}" y="${placement.y}" width="${placement.width}" height="${placement.height}" preserveAspectRatio="xMidYMid meet"/></g>`
        : "";
    })
    .join("")}${balloonMarkup}`;
}

export function renderStoryPage(
  page: StoryPage,
  seed: string,
  tone: string,
  cast: number,
  overrides: Record<string, ShotOverride>,
  pageIndex: number,
  onlyPanel?: number,
  outlineText = false,
) {
  const panels = storyLayout(page, seed, tone);
  return panelSvg(
    onlyPanel === undefined ? panels : [panels[onlyPanel]],
    600,
    800,
    3,
    false,
    (panel, index) => {
      const i = onlyPanel ?? index;
      const override = overrides[`${pageIndex}-${i}`];
      return storyContent(
        panel,
        i,
        {
          ...page.panels[i],
          text: override?.text ?? page.panels[i]?.text ?? "",
        },
        tone,
        cast,
        override?.locked ? override.seed : `${seed}-${override?.seed ?? ""}`,
        override?.shot ?? "Auto",
        override,
        `story-${pageIndex}-${i}`,
        outlineText,
      );
    },
    onlyPanel === undefined,
  );
}
