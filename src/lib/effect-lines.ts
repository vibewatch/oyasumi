import { escapeXml, randomFromSeed } from "./random";
import type { EffectLayer } from "./graphics";

type Point = [number, number];
const path = (points: Point[]) =>
  `M${points.map((p) => p.join(",")).join("L")}Z`;

function ribbon(points: Point[], width: number, tip: string, taper: number) {
  const left: Point[] = [],
    right: Point[] = [];
  points.forEach((point, i) => {
    const t = i / (points.length - 1),
      a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const envelope =
      tip === "both"
        ? Math.sin(Math.PI * t)
        : tip === "in"
          ? t
          : tip === "out"
            ? 1 - t
            : 1;
    const half = (width / 2) * (1 - taper + taper * envelope);
    left.push([
      point[0] - Math.sin(angle) * half,
      point[1] + Math.cos(angle) * half,
    ]);
    right.push([
      point[0] + Math.sin(angle) * half,
      point[1] - Math.cos(angle) * half,
    ]);
  });
  return path([...left, ...right.reverse()]);
}

export function radialEffect(
  layer: EffectLayer,
  cx: number,
  cy: number,
  width: number,
  height: number,
) {
  const random = randomFromSeed(layer.seed),
    ink = escapeXml(layer.color),
    n = layer.quantity ?? layer.count;
  const aspect = layer.aspect ?? 1,
    phase = random() * Math.PI * 2,
    delta = (Math.PI * 2) / n;
  const far =
    Math.max(
      ...[
        [0, 0],
        [width, 0],
        [0, height],
        [width, height],
      ].map(([x, y]) => Math.hypot(x - cx, y - cy)),
    ) +
    Math.hypot(width, height) * 0.1;
  const radiusJitter = layer.radiusJitter ?? layer.jitter ?? 0.35;
  const a = (i: number) =>
    i * delta +
    ((layer.angle ?? 0) * Math.PI) / 180 +
    (random() - 0.5) * (layer.angleJitter ?? layer.jitter ?? 0.35) * delta +
    (layer.clustering ?? 0) * 0.2 * Math.sin(i * delta * 3 + phase);
  const point = (angle: number, r: number): Point => [
    cx + Math.cos(angle) * r * aspect,
    cy + (Math.sin(angle) * r) / aspect,
  ];
  if (layer.type === "Solid burst") {
    const hole: Point[] = [],
      strokes: string[] = [];
    for (let i = 0; i < n; i++) {
      const angle = a(i),
        r = layer.radius * (1 + (random() - 0.5) * radiusJitter);
      const reach =
        r +
        (layer.spikeLength ?? layer.radius * 0.7) *
          (1 - (layer.lengthJitter ?? 0.6) * random());
      const spread = delta * (layer.spikeBase ?? 1) * 0.48;
      hole.push(
        point(angle - spread, r),
        point(angle, reach),
        point(angle + spread, r),
      );
      if ((layer.innerLines ?? 0.35) > 0) {
        const inner = point(
          angle + delta / 2,
          r * (1 - (layer.innerLines ?? 0.35) * random()),
        );
        const outer = point(angle + delta / 2, r * 1.15);
        strokes.push(
          `<path d="${ribbon([inner, outer], layer.weight, "in", 1)}" fill="${ink}"/>`,
        );
      }
    }
    const id = `burst-${layer.id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
      h = path(hole);
    const field =
      layer.outerField === "circle"
        ? path(
            Array.from({ length: n * 2 }, (_, i) =>
              point(
                (i * Math.PI) / n,
                (layer.outerRadius ?? layer.radius * 3) *
                  (1 + (i % 2) * (layer.outerSpikes ?? 0.3) * random()),
              ),
            ),
          )
        : `M0 0H${width}V${height}H0Z`;
    return `<defs><clipPath id="${id}-hole"><path clip-rule="evenodd" d="M-100000 -100000H100000V100000H-100000Z${h}"/></clipPath><clipPath id="${id}-field"><path d="${field}"/></clipPath></defs>${layer.white ? `<path d="${h}" fill="white" clip-path="url(#${id}-field)"/>` : ""}<path d="${field}" fill="${ink}" clip-path="url(#${id}-hole)"/><g clip-path="url(#${id}-field)">${strokes.join("")}</g>`;
  }
  const rings = layer.type === "Urchin" ? (layer.rings ?? 1) : 1;
  const result = Array.from({ length: rings }, (_, ring) =>
    Array.from({ length: n }, (_, i) => {
      const angle = a(i),
        inner = layer.radius * (1 + (random() - 0.5) * radiusJitter);
      const jitter = 1 - (layer.lengthJitter ?? 0.6) * random();
      const length =
        layer.type === "Focus"
          ? far * Math.max(aspect, 1 / aspect)
          : layer.type === "Urchin"
            ? Math.min(width, height) *
              0.5 *
              (layer.lineLength ?? 0.55) *
              jitter
            : (far - inner) * Math.min(1, layer.lineLength ?? 0.6) * jitter;
      const start = inner + ring * length * 0.65,
        end = layer.type === "Focus" ? length : start + length;
      const line = Array.from({ length: 17 }, (_, step) => {
        const t = step / 16,
          p = point(angle, start + (end - start) * t);
        const bend =
          (layer.radialBend ?? 0) *
          (end - start) *
          Math.sin(t * Math.PI) *
          0.35;
        return [
          p[0] - Math.sin(angle) * bend,
          p[1] + Math.cos(angle) * bend,
        ] as Point;
      });
      const stroke =
        layer.weight *
        (1 - (layer.weightJitter ?? layer.jitter ?? 0.35) * random());
      const tip =
        layer.tip ??
        (layer.type === "Urchin"
          ? "both"
          : layer.type === "Flash"
            ? "out"
            : "in");
      return `<path d="${ribbon(line, stroke, tip, layer.taper ?? 1)}" fill="${ink}"/>`;
    }).join(""),
  ).join("");
  return (
    (layer.white
      ? `<ellipse cx="${cx}" cy="${cy}" rx="${layer.radius * aspect}" ry="${layer.radius / aspect}" fill="white"/>`
      : "") + result
  );
}

export function flowingEffect(
  layer: EffectLayer,
  cx: number,
  cy: number,
  width: number,
  height: number,
) {
  const random = randomFromSeed(layer.seed),
    n = layer.quantity ?? layer.count,
    ink = escapeXml(layer.color);
  const curved = ["Curved speed", "Wind"].includes(layer.type),
    span = Math.hypot(width, height);
  const direction =
    layer.type === "Vertical"
      ? ({ top: 90, bottom: -90, left: 0, right: 180 }[
          layer.fallDirection ?? "top"
        ] ?? 90)
      : layer.type === "Rain"
        ? 105
        : 0;
  const angle = (((layer.angle ?? 0) + direction) * Math.PI) / 180;
  const axis: Point = [Math.cos(angle), Math.sin(angle)],
    normal: Point = [-axis[1], axis[0]];
  const corners: Point[] = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];
  const u = corners.map((p) => p[0] * axis[0] + p[1] * axis[1]),
    v = corners.map((p) => p[0] * normal[0] + p[1] * normal[1]);
  const minU = Math.min(...u),
    maxU = Math.max(...u),
    minV = Math.min(...v),
    maxV = Math.max(...v);
  return Array.from({ length: n }, (_, i) => {
    const lengthVariation = 1 - (layer.lengthJitter ?? 0.6) * random();
    const stroke = layer.weight * (1 - (layer.weightJitter ?? 0.5) * random());
    const tip = layer.tip ?? (layer.type === "Rain" ? "none" : "both");
    const line: Point[] = Array.from({ length: 25 }, () => [0, 0] as Point);
    if (curved) {
      const closest = Math.hypot(
        Math.max(0, -cx, cx - width),
        Math.max(0, -cy, cy - height),
      );
      const farthest = Math.max(
        ...corners.map(([x, y]) => Math.hypot(x - cx, y - cy)),
      );
      const radius = Math.max(
        layer.radius,
        closest +
          (farthest - closest) * Math.pow(random(), 2 - (layer.spread ?? 1)),
      );
      const start = random() * Math.PI * 2 + angle,
        curvature = layer.curvature ?? 1;
      const arc = (((layer.curveSpan ?? 55) * Math.PI) / 180) * lengthVariation;
      for (let step = 0; step < line.length; step++) {
        const t = step / (line.length - 1),
          theta = start + arc * curvature * t;
        const dx =
          Math.abs(curvature) < 1e-6
            ? -Math.sin(start) * radius * arc * t
            : (radius / curvature) * (Math.cos(theta) - Math.cos(start));
        const dy =
          Math.abs(curvature) < 1e-6
            ? Math.cos(start) * radius * arc * t
            : (radius / curvature) * (Math.sin(theta) - Math.sin(start));
        line[step] = [
          cx + Math.cos(start) * radius + dx,
          cy + Math.sin(start) * radius + dy,
        ];
      }
    } else {
      const band = layer.bandWidth ?? 1,
        position = layer.bandPosition ?? 0.5;
      const cross =
        minV +
        (maxV - minV) *
          (position +
            ((i + random() * (layer.jitter ?? 0.6)) / n - 0.5) * band);
      const scatter = layer.type === "Vertical" ? 0 : (layer.spread ?? 1);
      const start = minU + random() * (maxU - minU) * scatter;
      const length =
        (maxU - minU) *
        (layer.lineLength ?? (layer.type === "Rain" ? 0.08 : 0.6)) *
        lengthVariation;
      for (let step = 0; step < line.length; step++) {
        const t = step / (line.length - 1),
          along = start + length * t;
        const wobble =
          Math.sin(t * Math.PI * 2 + i) * (layer.wobble ?? 0) * span * 0.025;
        line[step] = [
          axis[0] * along + normal[0] * (cross + wobble),
          axis[1] * along + normal[1] * (cross + wobble),
        ];
      }
    }
    if (layer.type === "Vertical" && (layer.broken ?? 0) > 0) {
      return line
        .slice(1)
        .map((point, index) => {
          if (index / (line.length - 1) > 1 - (layer.broken ?? 0) && index % 2)
            return "";
          return `<path d="${ribbon([line[index], point], stroke, "none", 0)}" fill="${ink}"/>`;
        })
        .join("");
    }
    return `<path d="${ribbon(line, stroke, tip, layer.taper ?? 0.7)}" fill="${ink}"/>`;
  }).join("");
}
