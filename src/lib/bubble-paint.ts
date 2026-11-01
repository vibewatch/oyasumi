import type { BubbleOptions } from "./graphics";
import type { BubbleDot } from "./bubble-artwork";
import { randomFromSeed } from "./random";

type Geometry = {
  left: number;
  top: number;
  width: number;
  height: number;
  path: string;
  strokePath: string;
  inkPath: string;
  dots: BubbleDot[];
  lineTails: string[];
};
export function bubbleTextColor(options: BubbleOptions) {
  if (options.autoTextColor === false)
    return options.textColor ?? options.color;
  if (options.type === "Urchin" && (options.innerWhite ?? 62) < 25)
    return "#ffffff";
  if (options.fill === "none" || options.toneFill) return options.color;
  const luminance = (color: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const channel = parseInt(color.slice(i, i + 2), 16) / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const paper = luminance(options.fill),
    ink = luminance(options.color);
  return (Math.max(paper, ink) + 0.05) / (Math.min(paper, ink) + 0.05) >= 3
    ? options.color
    : paper < 0.18
      ? "#ffffff"
      : "#22242b";
}
export function paintBubbleSvg(
  options: BubbleOptions,
  geometry: Geometry,
  text: string,
) {
  const { left, top, width, height } = geometry,
    random = randomFromSeed(JSON.stringify(options)),
    id = `bubble-${Math.floor(random() * 2 ** 32).toString(36)}-${Math.floor(random() * 2 ** 32).toString(36)}`;
  const pattern =
    options.toneFill && options.fill !== "none"
      ? `<pattern id="${id}-tone" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${options.fill}"/><circle cx="4" cy="4" r="${Math.sqrt((options.toneDensity ?? 20) / 100 / Math.PI) * 8}" fill="${options.color}"/></pattern>`
      : "";
  const filter =
    options.shadow && (options.shadowBlur ?? 4) > 0
      ? `<filter id="${id}-shadow" x="${left}" y="${top}" width="${width}" height="${height}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="${options.shadowBlur ?? 4}"/></filter>`
      : "";
  const fill = pattern ? `url(#${id}-tone)` : options.fill,
    outlineStroke =
      geometry.strokePath ||
      ["Brush", "Aura", "Murmur", "Flash", "Urchin", "Sparkle"].includes(
        options.type,
      )
        ? 0
        : options.stroke,
    dash =
      options.lineStyle === "dashed"
        ? `stroke-dasharray="${options.stroke * 4} ${options.stroke * 3}"`
        : options.lineStyle === "dotted"
          ? `stroke-dasharray="0 ${Math.max(1, options.stroke * 3)}" stroke-linecap="round"`
          : "";
  const dotsMarkup = (color?: string) =>
    geometry.dots
      .map(
        (dot) =>
          `<circle data-bubble-art="${dot.outline ? "bubble" : "grain"}" cx="${dot.x}" cy="${dot.y}" r="${dot.radius}" fill="${dot.outline && dot.opacity === 1 ? (options.fill === "none" ? "none" : (color ?? options.fill)) : (color ?? options.color)}" opacity="${dot.opacity}" ${dot.outline ? `stroke="${color ?? options.color}" stroke-width="${Math.max(0.5, options.stroke * 0.6)}"` : ""}/>`,
      )
      .join("");
  const shadowColor = options.shadowColor ?? "#000000",
    shadow = options.shadow
      ? `<g data-bubble-shadow="true" transform="translate(${options.shadowX ?? 6} ${options.shadowY ?? 6})" opacity="${(options.shadowOpacity ?? 35) / 100}" ${filter ? `filter="url(#${id}-shadow)"` : ""}><path d="${geometry.path}" fill="${options.fill === "none" ? "none" : shadowColor}" stroke="${shadowColor}" stroke-width="${outlineStroke}" ${dash}/>${[
          geometry.inkPath,
          geometry.strokePath,
        ]
          .filter(Boolean)
          .map(
            (d) => `<path d="${d}" fill="${shadowColor}" fill-rule="evenodd"/>`,
          )
          .join(
            "",
          )}${geometry.strokePath ? "" : geometry.lineTails.map((d) => `<path d="${d}" fill="none" stroke="${shadowColor}" stroke-width="${options.stroke}" ${dash}/>`).join("")}${dotsMarkup(shadowColor)}</g>`
      : "";
  const outline = `<path d="${geometry.path}" fill="${fill}" fill-rule="evenodd" stroke="${options.color}" stroke-width="${outlineStroke}" stroke-linejoin="round" ${dash}/>`;
  const ink = geometry.inkPath
    ? `<path data-bubble-art="ink" d="${geometry.inkPath}" fill="${options.color}" fill-rule="evenodd" ${options.outerStroke ? `stroke="white" stroke-width="${options.outerStroke * 2}" paint-order="stroke fill" stroke-linejoin="round"` : ""}/>`
    : "";
  const stroke = geometry.strokePath
    ? `<path data-bubble-art="stroke" d="${geometry.strokePath}" fill="${options.color}" fill-rule="evenodd" ${options.outerStroke ? `stroke="white" stroke-width="${options.outerStroke * 2}" paint-order="stroke fill" stroke-linejoin="round"` : ""}/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}">${pattern || filter ? `<defs>${pattern}${filter}</defs>` : ""}${options.transparent ? "" : `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="white"/>`}${shadow}${options.outerStroke ? `<path d="${geometry.path}" fill="none" stroke="white" stroke-width="${options.stroke + options.outerStroke * 2}" stroke-linejoin="round"/>` : ""}${outline}${stroke}${ink}${dotsMarkup()}${geometry.strokePath ? "" : geometry.lineTails.map((d) => `<path d="${d}" fill="none" stroke="${options.color}" stroke-width="${options.stroke}" ${dash}/>`).join("")}${text}</svg>`;
}
