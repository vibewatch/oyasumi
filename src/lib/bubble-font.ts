import { loadChineseFont } from "./fonts";
import { escapeXml } from "./random";

interface Glyph {
  id: number;
  isMark: boolean;
  codePoints: number[];
  path: {
    toSVG(): string;
    bbox?: { minX: number; minY: number; maxX: number; maxY: number };
  };
}
interface Font {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  variationAxes?: Record<string, unknown>;
  getVariation?(values: Record<string, number>): Font;
  layout(
    text: string,
    features?: string[] | Record<string, boolean>,
    script?: string,
    language?: string,
    direction?: "ltr" | "rtl",
  ): {
    glyphs: Glyph[];
    positions: {
      xAdvance: number;
      yAdvance: number;
      xOffset: number;
      yOffset: number;
    }[];
  };
}
const fonts = new Map<string, Font>();
const boldFonts = new WeakMap<Font, Font>();
const face = (family: string, bold = false) => {
  const font =
    fonts.get(family) ??
    (family === "用户字体" ? fonts.get("Noto Sans SC") : undefined);
  if (!font || !bold || !font.variationAxes?.wght || !font.getVariation)
    return font;
  let result = boldFonts.get(font);
  if (!result) {
    result = font.getVariation({ wght: 700 });
    boldFonts.set(font, result);
  }
  return result;
};
let defaultFont: Promise<void> | undefined;
export async function registerBubbleFont(data: Uint8Array, family: string) {
  const fontkit = (await import("@pdf-lib/fontkit")).default;
  let font = fontkit.create(data) as unknown as Font;
  if (typeof font.layout !== "function")
    throw new Error(
      "此字体容器不受支持，请使用单个 TTF／OTF／WOFF／WOFF2 字体。",
    );
  if (font.variationAxes?.wght && font.getVariation)
    font = font.getVariation({ wght: 400 });
  if (!Number.isFinite(font.unitsPerEm) || font.unitsPerEm <= 0)
    throw new Error("字体文件无效。");
  font.layout("Aa");
  fonts.set(family, font);
}
export function loadDefaultBubbleFont() {
  defaultFont ??= loadChineseFont()
    .then((bytes) => registerBubbleFont(bytes, "Noto Sans SC"))
    .catch((error) => {
      defaultFont = undefined;
      throw error;
    });
  return defaultFont;
}
export function bubbleTextWidth(
  text: string,
  size: number,
  family = "Noto Sans SC",
  letterSpacing = 0,
  bold = false,
) {
  const font = face(family, bold),
    run = font?.layout(
      text,
      letterSpacing ? { liga: false, clig: false } : undefined,
    );
  const width =
    font && run
      ? (run.positions.reduce((sum, p) => sum + p.xAdvance, 0) /
          font.unitsPerEm) *
        size
      : [...text].reduce(
          (sum, char) => sum + (/[^\u0000-\u00ff]/u.test(char) ? 1 : 0.62),
          0,
        ) * size;
  return (
    width +
    Math.max(
      0,
      (run
        ? run.glyphs.filter((glyph, i) => !i || !glyph.isMark).length
        : [
            ...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(
              text,
            ),
          ].length) - 1,
    ) *
      letterSpacing
  );
}
export function canOutlineBubbleText(text: string, family = "Noto Sans SC") {
  const font = face(family);
  return (
    !!font &&
    font.layout(text.replace(/\s+/g, " ")).glyphs.every((g) => g.id !== 0)
  );
}
export function outlinedTextRun(
  text: string,
  size: number,
  family: string,
  bold = false,
  direction: "ltr" | "rtl" = "ltr",
  vertical = false,
) {
  let font: Font | undefined;
  let run: ReturnType<Font["layout"]>;
  let paths: string[];
  try {
    font = face(family, bold);
    if (!font) return null;
    run = font.layout(
      text,
      {
        liga: false,
        clig: false,
        ...(vertical ? { vert: true, vrt2: true } : {}),
      },
      undefined,
      undefined,
      direction,
    );
    paths = run.glyphs.map((glyph) => glyph.path?.toSVG?.() ?? "");
  } catch {
    return null;
  }
  if (
    run.glyphs.some(
      (glyph, index) =>
        glyph.id === 0 ||
        (!paths[index].trim() &&
          glyph.codePoints.some(
            (code) => !/[\s\p{Cf}\p{M}]/u.test(String.fromCodePoint(code)),
          )),
    )
  )
    return null;
  const source = [
    ...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text),
  ].flatMap(({ segment }, index) =>
    [...segment].map((char) => ({ code: char.codePointAt(0)!, index })),
  );
  let x = 0,
    y = 0;
  const glyphs = run.glyphs.map((glyph, i) => {
    let index: number | undefined;
    const indices: number[] = [];
    for (const code of glyph.codePoints) {
      const match =
        direction === "rtl"
          ? source.findLastIndex((entry) => entry.code === code)
          : source.findIndex((entry) => entry.code === code);
      if (match >= 0) {
        index ??= source[match].index;
        if (!indices.includes(source[match].index))
          indices.push(source[match].index);
        source.splice(match, 1);
      }
    }
    const position = run.positions[i];
    const box = paths[i].trim() ? glyph.path.bbox : undefined;
    const bounds =
      box &&
      [box.minX, box.minY, box.maxX, box.maxY].every(Number.isFinite) &&
      box.minX <= box.maxX &&
      box.minY <= box.maxY
        ? { minX: box.minX, minY: box.minY, maxX: box.maxX, maxY: box.maxY }
        : undefined;
    const result = {
      index: index ?? 0,
      indices,
      path: paths[i],
      x: x + position.xOffset,
      y: y + position.yOffset,
      start: x,
      advance: position.xAdvance,
      bounds,
    };
    x += position.xAdvance;
    y += position.yAdvance;
    return result;
  });
  return {
    glyphs,
    scale: size / font.unitsPerEm,
    baseline: ((font.ascent + font.descent) / font.unitsPerEm / 2) * size,
    syntheticBold: bold && !font.variationAxes?.wght ? size * 0.018 : 0,
  };
}
export function bubbleTextPath(
  text: string,
  size: number,
  x: number,
  y: number,
  color: string,
  family = "Noto Sans SC",
  rotation = 0,
  vertical = false,
  letterSpacing = 0,
  bold = false,
) {
  const font = face(family, bold);
  if (!font) return null;
  const run = font.layout(text, {
    ...(vertical ? { vert: true, vrt2: true } : {}),
    ...(letterSpacing ? { liga: false, clig: false } : {}),
  });
  if (run.glyphs.some((g) => g.id === 0)) return null;
  const scale = size / font.unitsPerEm,
    width =
      run.positions.reduce((sum, p) => sum + p.xAdvance, 0) * scale +
      Math.max(
        0,
        run.glyphs.filter((glyph, i) => !i || !glyph.isMark).length - 1,
      ) *
        letterSpacing,
    baseline = ((font.ascent + font.descent) / 2) * scale;
  let px = 0,
    py = 0;
  const paths = run.glyphs
    .map((glyph, i) => {
      const position = run.positions[i],
        path = `<path d="${glyph.path.toSVG()}" transform="translate(${px + position.xOffset} ${py + position.yOffset})" ${bold && !font.variationAxes?.wght ? `stroke="${color}" stroke-width="${font.unitsPerEm * 0.018}" paint-order="stroke fill"` : ""}/>`;
      px +=
        position.xAdvance +
        (i < run.glyphs.length - 1 && !run.glyphs[i + 1].isMark
          ? letterSpacing / scale
          : 0);
      py += position.yAdvance;
      return path;
    })
    .join("");
  return `<g data-bubble-text="path" fill="${color}" transform="rotate(${rotation} ${x} ${y})"><title>${escapeXml(text)}</title><g transform="translate(${x - width / 2} ${y + baseline}) scale(${scale} ${-scale})">${paths}</g></g>`;
}
