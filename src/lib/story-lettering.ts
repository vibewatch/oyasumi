import { letteringSvg, type LetterOptions, type Panel } from "./graphics";
import { validLetterSettings } from "./lettering";
import { loadDefaultBubbleFont } from "./bubble-font";
import { svgToCanvas } from "./export";

export interface StoryLettering {
  id: string;
  options: LetterOptions;
  image: string;
  x?: number;
  y?: number;
  scale?: number;
}
export function letteringImageSize(image: unknown) {
  if (
    typeof image !== "string" ||
    image.length > 3_000_000 ||
    (image.length - 22) % 4 !== 0 ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  )
    return null;
  try {
    const tail = Uint8Array.from(atob(image.slice(-24)), (c) =>
      c.charCodeAt(0),
    );
    if (
      ![0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130].every(
        (value, i) => tail[tail.length - 12 + i] === value,
      )
    )
      return null;
    const bytes = Uint8Array.from(atob(image.slice(22, 66)), (c) =>
      c.charCodeAt(0),
    );
    if (
      bytes.length < 33 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every(
        (value, i) => bytes[i] === value,
      ) ||
      ![73, 72, 68, 82].every((value, i) => bytes[i + 12] === value)
    )
      return null;
    const view = new DataView(bytes.buffer);
    if (view.getUint32(8) !== 13) return null;
    const width = view.getUint32(16),
      height = view.getUint32(20);
    return width > 0 && width <= 1800 && height > 0 && height <= 1000
      ? { width, height }
      : null;
  } catch {
    return null;
  }
}
export function validStoryLettering(value: unknown): value is StoryLettering {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const layer = value as Record<string, unknown>;
  const number = (value: unknown, min: number, max: number) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max;
  return (
    Object.keys(layer).every((key) =>
      ["id", "options", "image", "x", "y", "scale"].includes(key),
    ) &&
    typeof layer.id === "string" &&
    /^[a-zA-Z0-9_-]{1,80}$/.test(layer.id) &&
    validLetterSettings(layer.options) &&
    !!letteringImageSize(layer.image) &&
    (layer.x === undefined || number(layer.x, 0, 1)) &&
    (layer.y === undefined || number(layer.y, 0, 1)) &&
    (layer.scale === undefined || number(layer.scale, 0.2, 2))
  );
}
export function storyLetteringPlacement(panel: Panel, layer: StoryLettering) {
  const size = letteringImageSize(layer.image);
  if (!size) return null;
  const fit =
    Math.min((panel.w * 0.8) / size.width, (panel.h * 0.45) / size.height) *
    (layer.scale ?? 1);
  const width = size.width * fit,
    height = size.height * fit;
  return {
    x: panel.x + panel.w * (layer.x ?? 0.5) - width / 2,
    y: panel.y + panel.h * (layer.y ?? 0.7) - height / 2,
    width,
    height,
  };
}
export async function letteringSnapshot(options: LetterOptions) {
  if (options.family === "Noto Sans SC") await loadDefaultBubbleFont();
  const imageOptions =
    options.outlineGlyphs !== undefined || options.direction !== undefined
      ? { ...options, outlineGlyphs: true }
      : options;
  const canvas = await svgToCanvas(letteringSvg(imageOptions), 1800, 1000);
  const pixels = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height).data;
  let left = canvas.width,
    top = canvas.height,
    right = -1,
    bottom = -1;
  for (let i = 0; i < pixels.length / 4; i++)
    if (pixels[i * 4 + 3]) {
      const x = i % canvas.width,
        y = Math.floor(i / canvas.width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  if (right < left) throw new Error("没有可发送的可见拟声字。");
  const cropped = document.createElement("canvas");
  cropped.width = right - left + 1;
  cropped.height = bottom - top + 1;
  cropped
    .getContext("2d")!
    .drawImage(
      canvas,
      left,
      top,
      cropped.width,
      cropped.height,
      0,
      0,
      cropped.width,
      cropped.height,
    );
  const image = cropped.toDataURL("image/png");
  if (!letteringImageSize(image))
    throw new Error("拟声快照过大，请减少文字或效果。");
  return image;
}
