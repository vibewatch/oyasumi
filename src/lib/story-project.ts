import { initialBubble, validBubbleSettings } from "./bubble-project";
import { validEffectSettings, type EffectSettings } from "./effect-project";
import type { BubbleOptions, LetterOptions } from "./graphics";
import { validStoryLettering } from "./story-lettering";
import {
  parseScript,
  storyActors,
  storyLayout,
  type StorySettings,
  type StoryBalloon,
} from "./story";

export type StoryTool = "namegacha" | "comicalizer";
export const storyStorageKeys: Record<StoryTool, string> = {
  namegacha: "oy-storyboard",
  comicalizer: "oy-comic",
};
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const number = (value: unknown, min: number, max: number) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max;
const id = (value: unknown) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
export function validStoryProject(value: unknown): value is StorySettings {
  if (
    !record(value) ||
    typeof value.script !== "string" ||
    value.script.length >= 100000 ||
    typeof value.seed !== "string" ||
    typeof value.tone !== "string" ||
    !number(value.cast, 1, 3) ||
    !Number.isInteger(value.cast) ||
    !record(value.overrides) ||
    (value.variant !== undefined &&
      (!number(value.variant, 0, 11) || !Number.isInteger(value.variant)))
  )
    return false;
  return Object.values(value.overrides).every((item) => {
    if (
      !record(item) ||
      typeof item.shot !== "string" ||
      typeof item.locked !== "boolean" ||
      typeof item.seed !== "string" ||
      (item.text !== undefined && typeof item.text !== "string")
    )
      return false;
    if (
      item.balloons !== undefined &&
      (!Array.isArray(item.balloons) ||
        item.balloons.length > 8 ||
        new Set(item.balloons.map((balloon) => balloon?.id)).size !==
          item.balloons.length ||
        !item.balloons.every(
          (balloon: unknown) =>
            record(balloon) &&
            id(balloon.id) &&
            validBubbleSettings(balloon.options) &&
            number(balloon.speaker, 0, 2) &&
            Number.isInteger(balloon.speaker) &&
            (balloon.x === undefined || number(balloon.x, 0, 1)) &&
            (balloon.y === undefined || number(balloon.y, 0, 1)) &&
            (balloon.scale === undefined || number(balloon.scale, 0.2, 2)),
        ))
    )
      return false;
    if (
      item.effects !== undefined &&
      (!Array.isArray(item.effects) ||
        item.effects.length > 8 ||
        new Set(item.effects.map((effect) => effect?.id)).size !==
          item.effects.length ||
        !item.effects.every(
          (effect: unknown) =>
            record(effect) &&
            id(effect.id) &&
            validEffectSettings(effect.settings) &&
            (["preserve", "panel"].includes(effect.center as string) ||
              (number(effect.center, 0, 2) && Number.isInteger(effect.center))),
        ))
    )
      return false;
    if (
      item.lettering !== undefined &&
      (!Array.isArray(item.lettering) ||
        item.lettering.length > 8 ||
        new Set(item.lettering.map((layer) => layer?.id)).size !==
          item.lettering.length ||
        !item.lettering.every(validStoryLettering))
    )
      return false;
    return true;
  });
}
export function storyPanelTarget(
  project: StorySettings,
  pageIndex: number,
  panelIndex: number,
  variant = project.variant ?? 0,
) {
  const page = parseScript(project.script)[pageIndex],
    content = page?.panels[panelIndex];
  if (!content || !page) return null;
  const seed = `${project.seed}-${variant}`,
    frame = storyLayout(page, seed, project.tone)[panelIndex],
    key = `${pageIndex}-${panelIndex}`,
    override = project.overrides[key] ?? {
      shot: "Auto",
      locked: false,
      seed: "",
    };
  const text = override.text ?? content.text;
  return {
    page,
    frame,
    key,
    override,
    text,
    actors: storyActors(
      frame,
      panelIndex,
      { ...content, text },
      project.cast,
      override.locked ? override.seed : `${seed}-${override.seed}`,
      override.shot,
    ),
  };
}
export type PanelPayload =
  | { kind: "bubble"; value: BubbleOptions; speaker: number; sendText: boolean }
  | {
      kind: "lettering";
      value: LetterOptions;
      image: string;
      sendText: boolean;
    }
  | {
      kind: "effect";
      value: EffectSettings;
      center: "preserve" | "panel" | number;
    };
export function transferStoryPanel(
  project: StorySettings,
  page: number,
  panel: number,
  slot: number,
  payload: PanelPayload,
  newId: string,
): StorySettings {
  const target = storyPanelTarget(project, page, panel);
  if (!target) throw new Error("画格已不存在，请重新选择目标。");
  if (!Number.isInteger(slot) || slot < -1 || slot >= 8)
    throw new Error("请选择有效的气泡／效果位置。");
  const override = { ...target.override };
  if (payload.kind === "bubble") {
    const native: StoryBalloon = {
      id: "native",
      options: {
        ...initialBubble,
        type: "Rounded",
        fontSize: 12,
        padding: 10,
        text: target.text,
      },
      speaker: 0,
    };
    const balloons = [...(override.balloons ?? [native])],
      index = slot === -1 ? balloons.length : slot;
    if (index > balloons.length || index >= 8)
      throw new Error("每格最多放置 8 个气泡。");
    const existing = balloons[index],
      text = payload.sendText
        ? payload.value.text
        : (existing?.options.text ?? target.text);
    if (text.length > 4000) throw new Error("气泡对白超过 4000 字，请先分句。");
    balloons[index] = {
      ...existing,
      id: existing?.id ?? newId,
      speaker: payload.speaker,
      options: { ...payload.value, text, showText: true },
    };
    override.balloons = balloons;
    if (index === 0 && payload.sendText) override.text = text;
  } else if (payload.kind === "lettering") {
    const layers = [...(override.lettering ?? [])],
      index = slot === -1 ? layers.length : slot;
    if (index > layers.length || index >= 8)
      throw new Error("每格最多放置 8 个拟声字。");
    layers[index] = {
      ...layers[index],
      id: layers[index]?.id ?? newId,
      options: payload.sendText
        ? { ...payload.value }
        : { ...payload.value, text: "", offsets: [] },
      image: payload.image,
    };
    override.lettering = layers;
  } else {
    const layers = payload.value.layers.filter(
      (layer) => layer.visible !== false,
    );
    if (!layers.length) throw new Error("没有可发送的可见效果图层。");
    const effects = [...(override.effects ?? [])],
      index = slot === -1 ? effects.length : slot;
    if (index > effects.length || index >= 8)
      throw new Error("每格最多放置 8 组效果。");
    effects[index] = {
      id: effects[index]?.id ?? newId,
      center: payload.center,
      settings: { ...payload.value, background: false, layers },
    };
    override.effects = effects;
  }
  const next = {
    ...project,
    overrides: { ...project.overrides, [target.key]: override },
  };
  if (!validStoryProject(next))
    throw new Error("气泡／效果／拟声字设置无效，未发送。");
  return next;
}
