import { patternMarkup } from "./effect-patterns";
import { escapeXml, randomFromSeed } from "./random";
import type { EffectLayer } from "./graphics";

export function effectFade(value: number, layer: EffectLayer) {
  const start = Math.min(layer.fadeStart ?? 0, layer.fadeEnd ?? 1);
  const end = Math.max(start + 0.001, layer.fadeStart ?? 0, layer.fadeEnd ?? 1);
  const middle = Math.max(
    0.01,
    Math.min(0.99, ((layer.fadeMid ?? 0.5) - start) / (end - start)),
  );
  const gamma = Math.log(0.5) / Math.log(middle);
  return (
    1 -
    Math.pow(Math.max(0, Math.min(1, (value - start) / (end - start))), gamma) *
      (layer.fadeStrength ?? 1)
  );
}

export function toneEffect(layer: EffectLayer, width: number, height: number) {
  const spacing = layer.spacing ?? Math.max(5, 65 - layer.count / 4),
    angle = layer.angle ?? 0;
  const id = `tone-${layer.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const white = layer.white
    ? `<rect width="${width}" height="${height}" fill="white"/>`
    : "";
  if (layer.type === "Line tone") {
    const random = randomFromSeed(layer.seed),
      ink = escapeXml(layer.color);
    const w = spacing * 8,
      rows = (layer.weightJitter ?? 0) > 0 ? 8 : 1;
    const a = (layer.lineWave ?? 0) * spacing * 0.4;
    const weights = Array.from(
      { length: rows },
      () =>
        (layer.density === undefined ? layer.weight : spacing * layer.density) *
        (1 - (layer.weightJitter ?? 0) * random()),
    );
    const body = Array.from({ length: rows + 2 }, (_, index) => {
      const i = index - 1,
        y = spacing * (i + 0.5),
        weight = weights[(i + rows) % rows];
      const d =
        `M${-w} ${y}` +
        [-1, 0, 1]
          .map((period) => {
            const x = period * w;
            return `C${x + w / 6} ${y + a} ${x + w / 3} ${y + a} ${x + w / 2} ${y}C${x + (w * 2) / 3} ${y - a} ${x + (w * 5) / 6} ${y - a} ${x + w} ${y}`;
          })
          .join("");
      return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${weight}"/>`;
    }).join("");
    return (
      white +
      `<defs><pattern id="${id}" width="${w}" height="${spacing * rows}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})">${body}</pattern></defs><rect width="${width}" height="${height}" fill="url(#${id})"/>`
    );
  }
  if (layer.type === "Gradient") {
    const direction = ((layer.gradientDirection ?? 90) * Math.PI) / 180;
    const ux = Math.cos(direction),
      uy = Math.sin(direction),
      vx = -uy,
      vy = ux;
    const projections = [0, width * ux, height * uy, width * ux + height * uy];
    const start = Math.min(...projections),
      end = Math.max(...projections),
      span = Math.hypot(width, height) * 2;
    const count = 256,
      step = (end - start) / count,
      overlap = 0.5;
    const point = (u: number, v: number) =>
      `${ux * u + vx * v},${uy * u + vy * v}`;
    return (
      white +
      Array.from({ length: count }, (_, i) => {
        const a = start + i * step - overlap,
          b = a + step + overlap * 2;
        const clip = `${id}-strip-${i}`;
        const initial = layer.startDensity ?? layer.density ?? 0.5,
          final = layer.endDensity ?? 0;
        const density =
          final + (initial - final) * effectFade((i + 0.5) / count, layer);
        return `<defs><clipPath id="${clip}"><path d="M${point(a, -span)}L${point(b, -span)}L${point(b, span)}L${point(a, span)}Z"/></clipPath></defs><g clip-path="url(#${clip})">${patternMarkup(`${id}-${i}`, "", spacing, layer.weight, layer.color, width, height, angle, density, layer.dotShape)}</g>`;
      }).join("")
    );
  }
  return (
    white +
    patternMarkup(
      layer.id,
      layer.pattern ?? "ichimatsu",
      spacing,
      layer.weight,
      layer.color,
      width,
      height,
      angle,
      layer.type === "Halftone" ? (layer.density ?? 0.5) : undefined,
      layer.dotShape,
      layer.seed,
      layer.toneJitter,
    )
  );
}
