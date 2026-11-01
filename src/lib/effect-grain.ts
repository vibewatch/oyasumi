import type { EffectLayer } from "./graphics";
import { escapeXml, randomFromSeed } from "./random";

export function grainArea(layer: EffectLayer) {
  const size = layer.size ?? layer.weight / 2;
  const jitter = layer.sizeJitter ?? 0.65;
  const roughness = layer.grainRoughness ?? 1;
  return (
    3.5 *
    Math.sin((Math.PI * 2) / 7) *
    size ** 2 *
    (1 - jitter + jitter ** 2 / 3) *
    (1 - roughness * 0.3) ** 2
  );
}

export function grainCoverage(
  layer: EffectLayer,
  width: number,
  height: number,
) {
  return (
    layer.density ??
    1 -
      Math.exp(
        (-(layer.quantity ?? layer.count * 15) * grainArea(layer)) /
          (width * height),
      )
  );
}

export function grainEffect(layer: EffectLayer, width: number, height: number) {
  const density = layer.density ?? 0;
  const ink = escapeXml(layer.color);
  if (density <= 0) return "";
  if (density >= 1)
    return `<rect width="${width}" height="${height}" fill="${ink}"/>`;
  const random = randomFromSeed(layer.seed);
  const size = layer.size ?? layer.weight / 2,
    tile = Math.max(8, size * 32);
  const count = Math.ceil(
    (-Math.log1p(-density) * tile * tile) / Math.max(0.00001, grainArea(layer)),
  );
  const body = Array.from({ length: count }, () => {
    const x = random() * tile,
      y = random() * tile;
    const radius = size * (1 - (layer.sizeJitter ?? 0.65) * random());
    const rotation =
      (((layer.angle ?? 0) +
        (random() - 0.5) * 360 * (layer.rotationJitter ?? 1)) *
        Math.PI) /
      180;
    const points = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2 + rotation,
        r = radius * (1 - (layer.grainRoughness ?? 1) * (0.6 - random() * 0.6));
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const xs = [x],
      ys = [y];
    if (x < size) xs.push(x + tile);
    if (x > tile - size) xs.push(x - tile);
    if (y < size) ys.push(y + tile);
    if (y > tile - size) ys.push(y - tile);
    return xs
      .flatMap((px) =>
        ys.map(
          (py) =>
            `<path d="M${points.map(([u, v]) => `${px + u},${py + v}`).join("L")}Z"/>`,
        ),
      )
      .join("");
  }).join("");
  const id = `grain-${layer.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return `<defs><pattern id="${id}" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse"><g fill="${ink}">${body}</g></pattern></defs><rect width="${width}" height="${height}" fill="url(#${id})"/>`;
}
