import { randomFromSeed, escapeXml } from "./random";
import { effectFade, toneEffect } from "./effect-tones";
export { effectFade } from "./effect-tones";
import type { EffectLayer } from "./graphics";
import { radialEffect, flowingEffect } from "./effect-lines";
import { grainEffect } from "./effect-grain";

type Point = [number, number];
interface Bundle {
  center: Point;
  angle: number;
  width: number;
  height: number;
  polygon: Point[];
  polygons: Point[][];
  vertices: Point[];
  gap: number;
  fade: number;
  pass: number;
}

export function segmentInside(
  a: Point,
  b: Point,
  polygon: Point[],
): [number, number] | null {
  let low = 0,
    high = 1;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i],
      q = polygon[(i + 1) % polygon.length];
    const ex = q[0] - p[0],
      ey = q[1] - p[1];
    const initial = ex * (a[1] - p[1]) - ey * (a[0] - p[0]);
    const slope = ex * (b[1] - a[1]) - ey * (b[0] - a[0]);
    if (Math.abs(slope) < 1e-10) {
      if (initial < 0) return null;
      continue;
    }
    const t = -initial / slope;
    if (slope > 0) low = Math.max(low, t);
    else high = Math.min(high, t);
    if (low >= high) return null;
  }
  return [low, high];
}

function subtract(a: Point, b: Point, obstacles: Point[][]) {
  let intervals: [number, number][] = [[0, 1]];
  for (const obstacle of obstacles) {
    const covered = segmentInside(a, b, obstacle);
    if (!covered) continue;
    intervals = intervals.flatMap(([low, high]) => {
      if (covered[1] <= low || covered[0] >= high) return [[low, high]];
      const visible: [number, number][] = [];
      if (covered[0] > low) visible.push([low, covered[0]]);
      if (covered[1] < high) visible.push([covered[1], high]);
      return visible;
    });
    if (!intervals.length) break;
  }
  return intervals
    .map(([low, high]) => {
      const at = (t: number) =>
        `${a[0] + (b[0] - a[0]) * t},${a[1] + (b[1] - a[1]) * t}`;
      return `M${at(low)}L${at(high)}`;
    })
    .join("");
}

export function clipQuadratic(
  a: Point,
  control: Point,
  b: Point,
  obstacles: Point[][],
) {
  const at = (t: number): Point => [
    (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * control[0] + t ** 2 * b[0],
    (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * control[1] + t ** 2 * b[1],
  ];
  let visible: [number, number][] = [[0, 1]];
  const minX = Math.min(a[0], control[0], b[0]),
    maxX = Math.max(a[0], control[0], b[0]);
  const minY = Math.min(a[1], control[1], b[1]),
    maxY = Math.max(a[1], control[1], b[1]);
  for (const polygon of obstacles) {
    if (
      polygon.every(([x]) => x < minX) ||
      polygon.every(([x]) => x > maxX) ||
      polygon.every(([, y]) => y < minY) ||
      polygon.every(([, y]) => y > maxY)
    )
      continue;
    const roots = [0, 1];
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i],
        next = polygon[(i + 1) % polygon.length];
      const cross = (point: Point) =>
        (next[0] - p[0]) * (point[1] - p[1]) -
        (next[1] - p[1]) * (point[0] - p[0]);
      const c = cross(a),
        middle = cross(control),
        end = cross(b);
      const quadratic = c - 2 * middle + end,
        linear = 2 * (middle - c);
      if (Math.abs(quadratic) < 1e-9) {
        if (Math.abs(linear) > 1e-9) roots.push(-c / linear);
      } else {
        const discriminant = linear * linear - 4 * quadratic * c;
        if (discriminant >= 0)
          roots.push(
            (-linear - Math.sqrt(discriminant)) / (2 * quadratic),
            (-linear + Math.sqrt(discriminant)) / (2 * quadratic),
          );
      }
    }
    const times = [...new Set(roots.filter((t) => t >= 0 && t <= 1))].sort(
      (a, b) => a - b,
    );
    for (let i = 1; i < times.length; i++) {
      const low = times[i - 1],
        high = times[i],
        point = at((low + high) / 2);
      if (
        high - low < 1e-9 ||
        !polygon.every((p, index) => {
          const next = polygon[(index + 1) % polygon.length];
          return (
            (next[0] - p[0]) * (point[1] - p[1]) -
              (next[1] - p[1]) * (point[0] - p[0]) >=
            -1e-8
          );
        })
      )
        continue;
      visible = visible.flatMap(([start, end]) => {
        if (high <= start || low >= end) return [[start, end]];
        const parts: [number, number][] = [];
        if (low > start) parts.push([start, low]);
        if (high < end) parts.push([high, end]);
        return parts;
      });
    }
    if (!visible.length) break;
  }
  return visible
    .map(([low, high]) => {
      const start = at(low),
        end = at(high);
      const tangent: Point = [
        (1 - low) * (control[0] - a[0]) + low * (b[0] - control[0]),
        (1 - low) * (control[1] - a[1]) + low * (b[1] - control[1]),
      ];
      const middle: Point = [
        start[0] + tangent[0] * (high - low),
        start[1] + tangent[1] * (high - low),
      ];
      return `M${start}Q${middle} ${end}`;
    })
    .join("");
}

function hatching(
  layer: EffectLayer,
  cx: number,
  cy: number,
  width: number,
  height: number,
) {
  const random = randomFromSeed(layer.seed),
    ink = escapeXml(layer.color);
  const woven = layer.type.startsWith("Woven") || layer.type === "Radial weave";
  const gradient =
    layer.type.includes("gradient") || layer.type === "Hatch edge";
  const passes = Math.max(
    1,
    Math.min(4, Math.round(layer.passes ?? (gradient ? 4 : 2))),
  );
  const span = Math.hypot(width, height) * 1.5;
  const cell = layer.bundleSize ?? span / Math.max(3, Math.sqrt(layer.count));
  const bundles: Bundle[] = [];
  const lineCount = layer.lineCount ?? 7;
  const gap = layer.lineGap ?? Math.max(2, Math.min(24, cell * 0.075));
  const field =
    layer.flowField ??
    (layer.type === "Radial weave" ? "radial" : "directional");
  const scale = layer.flowScale ?? Math.max(8, Math.min(2000, cell * 2.5));
  const innerGap =
    layer.innerGap ?? (field === "directional" ? 0 : layer.radius);
  const phase = random() * Math.PI * 2;
  const fieldAngle = (x: number, y: number, pass: number) => {
    const direction =
      field === "directional"
        ? 0
        : Math.atan2(y - cy, x - cx) + (field === "ring" ? Math.PI / 2 : 0);
    return (
      direction +
      (((layer.hatchAngle ?? 0) +
        pass * (layer.crossingAngle ?? 180 / passes)) *
        Math.PI) /
        180 +
      (layer.flow ?? 0.4) * Math.sin(x / scale + Math.cos(y / scale) + phase)
    );
  };
  const edgeDistance = (x: number, y: number) => {
    const direction = ((layer.gradientDirection ?? 90) * Math.PI) / 180;
    const extent =
      Math.abs(Math.cos(direction)) * width +
      Math.abs(Math.sin(direction)) * height;
    const distance =
      layer.edgeShape === "circle"
        ? Math.hypot((x - cx) / (layer.aspect ?? 1), y - cy) - layer.radius
        : (x - width / 2) * Math.cos(direction) +
          (y - height / 2) * Math.sin(direction) +
          extent / 2 -
          (layer.solidWidth ?? height * 0.15);
    return layer.edgeSide === "outside" ? -distance : distance;
  };
  for (let pass = 0; pass < passes; pass++)
    for (let y = height / 2 - span / 2; y <= height / 2 + span / 2; y += cell)
      for (let x = width / 2 - span / 2; x <= width / 2 + span / 2; x += cell) {
        const px = x + (random() - 0.5) * cell * 0.7,
          py = y + (random() - 0.5) * cell * 0.7;
        const direction = layer.gradientAlongFlow
          ? fieldAngle(px, py, pass)
          : ((layer.gradientDirection ?? 90) * Math.PI) / 180;
        const extent =
          Math.abs(Math.cos(direction)) * width +
          Math.abs(Math.sin(direction)) * height;
        const progress =
          layer.type === "Hatch edge"
            ? edgeDistance(px, py) / (layer.transitionWidth ?? height * 0.5)
            : layer.edgeShape === "circle"
              ? Math.hypot((px - cx) / (layer.aspect ?? 1), py - cy) /
                Math.max(1, layer.radius * 3)
              : 0.5 +
                ((px - width / 2) * Math.cos(direction) +
                  (py - height / 2) * Math.sin(direction)) /
                  Math.max(1, extent);
        const fade = gradient ? effectFade(progress, layer) : 1;
        if (fade <= 0.001 || (gradient && pass >= Math.ceil(fade * passes)))
          continue;
        if (
          random() >
          (layer.coverage ?? 1) *
            (1 -
              (layer.mura ?? 0) *
                (0.5 +
                  Math.sin((px / scale) * 2 + Math.cos((py / scale) * 2)) *
                    0.5) *
                0.9)
        )
          continue;
        const angleOffset =
          ((random() - 0.5) * (layer.angleJitter ?? 0) * Math.PI) / 2;
        const angle = fieldAngle(px, py, pass) + angleOffset;
        if (
          woven &&
          Math.hypot((px - cx) / (layer.aspect ?? 1), py - cy) < innerGap
        )
          continue;
        const bundle: Bundle = {
          center: [px, py],
          angle,
          width:
            (layer.bundleLength === undefined
              ? cell * (woven ? 1.7 : 0.9)
              : span * layer.bundleLength) *
            (1 - (layer.lengthJitter ?? 0) * random()),
          height: (lineCount - 1) * gap + layer.weight,
          polygon: [],
          polygons: [],
          vertices: [],
          gap,
          fade,
          pass,
        };
        const steps = Math.max(
          1,
          Math.min(
            96,
            Math.ceil(
              bundle.width /
                (layer.segmentLength ??
                  Math.max(10, Math.min(300, cell * 0.4))) /
                2,
            ),
          ),
        );
        const step = bundle.width / (steps * 2);
        const trace = (sign: number) => {
          let point: Point = [px, py];
          return Array.from({ length: steps }, () => {
            const a = woven ? fieldAngle(...point, pass) + angleOffset : angle;
            const mid: Point = [
              point[0] + (Math.cos(a) * step * sign) / 2,
              point[1] + (Math.sin(a) * step * sign) / 2,
            ];
            const b = woven ? fieldAngle(...mid, pass) + angleOffset : angle;
            point = [
              point[0] + Math.cos(b) * step * sign,
              point[1] + Math.sin(b) * step * sign,
            ];
            return point;
          });
        };
        bundle.vertices = [...trace(-1).reverse(), [px, py], ...trace(1)];
        const padding =
          bundle.height / 2 +
          (layer.clearance ?? 0) +
          (layer.lineWave ?? (woven ? 0.15 : 0)) * cell * 0.3;
        bundle.polygons = bundle.vertices.slice(1).map((b, i) => {
          const a = bundle.vertices[i],
            theta = Math.atan2(b[1] - a[1], b[0] - a[0]);
          const u: Point = [Math.cos(theta), Math.sin(theta)],
            v: Point = [-u[1], u[0]];
          return [
            [
              a[0] - v[0] * padding - u[0] * layer.weight,
              a[1] - v[1] * padding - u[1] * layer.weight,
            ],
            [
              b[0] - v[0] * padding + u[0] * layer.weight,
              b[1] - v[1] * padding + u[1] * layer.weight,
            ],
            [
              b[0] + v[0] * padding + u[0] * layer.weight,
              b[1] + v[1] * padding + u[1] * layer.weight,
            ],
            [
              a[0] + v[0] * padding - u[0] * layer.weight,
              a[1] + v[1] * padding - u[1] * layer.weight,
            ],
          ];
        });
        const xs = bundle.polygons.flat().map((p) => p[0]),
          ys = bundle.polygons.flat().map((p) => p[1]);
        bundle.polygon = [
          [Math.min(...xs), Math.min(...ys)],
          [Math.max(...xs), Math.min(...ys)],
          [Math.max(...xs), Math.max(...ys)],
          [Math.min(...xs), Math.max(...ys)],
        ];
        bundles.push(bundle);
      }
  const grid = new Map<string, number[]>();
  const buckets = (polygon: Point[]) => {
    const xs = polygon.map((p) => p[0]),
      ys = polygon.map((p) => p[1]),
      keys: string[] = [];
    for (
      let y = Math.floor(Math.min(...ys) / cell);
      y <= Math.floor(Math.max(...ys) / cell);
      y++
    )
      for (
        let x = Math.floor(Math.min(...xs) / cell);
        x <= Math.floor(Math.max(...xs) / cell);
        x++
      )
        keys.push(`${x}:${y}`);
    return keys;
  };
  bundles.forEach((bundle, i) =>
    buckets(bundle.polygon).forEach((key) =>
      grid.set(key, [...(grid.get(key) ?? []), i]),
    ),
  );
  const clipPrefix = `weave-${layer.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  let result = "";
  if ((layer.solidEnd ?? layer.type === "Hatch edge") && gradient) {
    const outside = layer.type === "Hatch edge" && layer.edgeSide === "outside";
    let boundary: string;
    if (layer.edgeShape === "circle") {
      const r =
        layer.radius *
        (layer.type === "Hatch edge" ? 1 : 3 * (layer.fadeStart ?? 0.1));
      const rx = r * (layer.aspect ?? 1);
      boundary =
        (outside
          ? `M${-span * 2},${-span * 2}h${span * 5}v${span * 5}h${-span * 5}Z`
          : "") +
        (r > 0
          ? `M${cx - rx},${cy}a${rx},${r} 0 1 0 ${rx * 2},0a${rx},${r} 0 1 0 ${-rx * 2},0Z`
          : "");
    } else {
      const direction = ((layer.gradientDirection ?? 90) * Math.PI) / 180;
      const nx = Math.cos(direction),
        ny = Math.sin(direction),
        extent = Math.abs(nx) * width + Math.abs(ny) * height;
      const distance =
        (layer.type === "Hatch edge"
          ? (layer.solidWidth ?? height * 0.15)
          : extent * (layer.fadeStart ?? 0.1)) -
        extent / 2;
      const sign = outside ? 1 : -1;
      const x = width / 2 + nx * distance,
        y = height / 2 + ny * distance;
      boundary = `M${x - ny * span},${y + nx * span}L${x + ny * span},${y - nx * span}l${nx * span * sign},${ny * span * sign}l${-ny * span * 2},${nx * span * 2}Z`;
    }
    result += `<defs><clipPath id="${clipPrefix}-solid"><path d="${boundary}" clip-rule="evenodd"/></clipPath></defs><rect x="${width / 2 - span / 2}" y="${height / 2 - span / 2}" width="${span}" height="${span}" fill="${ink}" clip-path="url(#${clipPrefix}-solid)"/>`;
  }
  for (const [index, bundle] of bundles.entries()) {
    const candidates = new Set(
      buckets(bundle.polygon).flatMap((key) => grid.get(key) ?? []),
    );
    const later = woven ? [...candidates].filter((i) => i > index) : [];
    const obstacles = later.flatMap((i) => bundles[i].polygons);
    const paths = Array.from({ length: lineCount }, (_, line) => {
      const v = (line - (lineCount - 1) / 2) * bundle.gap;
      const vertices = bundle.vertices.map((point, step) => {
        const before = bundle.vertices[Math.max(0, step - 1)],
          after =
            bundle.vertices[Math.min(bundle.vertices.length - 1, step + 1)];
        const theta = Math.atan2(after[1] - before[1], after[0] - before[0]);
        const wave =
          Math.sin(
            (step / (bundle.vertices.length - 1)) * Math.PI * 2 +
              bundle.center[0] / cell,
          ) *
          (layer.lineWave ?? (woven ? 0.15 : 0)) *
          cell *
          0.3;
        return [
          point[0] - Math.sin(theta) * (v + wave),
          point[1] + Math.cos(theta) * (v + wave),
        ] as Point;
      });
      if (layer.curve && woven) {
        let start = vertices[0];
        const curves = vertices
          .slice(1, -1)
          .map((point, i) => {
            const end: Point = [
              (point[0] + vertices[i + 2][0]) / 2,
              (point[1] + vertices[i + 2][1]) / 2,
            ];
            const path = clipQuadratic(start, point, end, obstacles);
            start = end;
            return path;
          })
          .join("");
        return curves + subtract(start, vertices.at(-1)!, obstacles);
      }
      return vertices
        .slice(1)
        .map((p, i) => subtract(vertices[i], p, obstacles))
        .join("");
    })
      .map(
        (path) =>
          `<path d="${path}" fill="none" stroke="${ink}" stroke-width="${Math.max(0.01, layer.weight * (1 - (layer.weightJitter ?? 0) * random()) * (gradient ? bundle.fade : 1))}" stroke-linecap="round" stroke-linejoin="round"/>`,
      )
      .join("");
    result += paths;
  }
  if (woven && innerGap > 0) {
    const rx = innerGap * (layer.aspect ?? 1),
      r = innerGap;
    const hole = `M${cx - rx},${cy}a${rx},${r} 0 1 0 ${rx * 2},0a${rx},${r} 0 1 0 ${-rx * 2},0Z`;
    result = `<defs><clipPath id="${clipPrefix}-hole"><path clip-rule="evenodd" d="M${-span * 2},${-span * 2}h${span * 5}v${span * 5}h${-span * 5}Z${hole}"/></clipPath></defs><g clip-path="url(#${clipPrefix}-hole)">${result}</g>`;
  }
  return `<g transform="rotate(${layer.angle ?? 0} ${width / 2} ${height / 2})">${result}</g>`;
}

export function detailedEffect(
  layer: EffectLayer,
  cx: number,
  cy: number,
  width: number,
  height: number,
): string | null {
  if (layer.detailVersion !== 1) return null;
  const ink = escapeXml(layer.color),
    angle = layer.angle ?? 0;
  if (layer.type === "Grain" && layer.density !== undefined)
    return grainEffect(layer, width, height);
  if (["Focus", "Flash", "Solid burst", "Urchin"].includes(layer.type))
    return radialEffect(layer, cx, cy, width, height);
  if (
    ["Speed", "Curved speed", "Wind", "Vertical", "Rain"].includes(layer.type)
  )
    return flowingEffect(layer, cx, cy, width, height);
  if (
    [
      "Stipple",
      "Grain",
      "Sparkles",
      "Flowers",
      "Hearts",
      "Petals",
      "Bubbles",
      "Snow",
    ].includes(layer.type)
  ) {
    const random = randomFromSeed(layer.seed),
      noise = ["Stipple", "Grain"].includes(layer.type);
    const clusters = Array.from({ length: 8 }, () => [
      random() * width,
      random() * height,
    ]);
    return Array.from(
      { length: layer.quantity ?? (noise ? layer.count * 15 : layer.count) },
      () => {
        let x = random() * width,
          y = random() * height;
        if (random() < (layer.clustering ?? 0)) {
          const center = clusters[Math.floor(random() * clusters.length)];
          const distance =
            Math.sqrt(-2 * Math.log(Math.max(1e-8, random()))) * 0.07;
          const theta = random() * Math.PI * 2;
          x =
            (((center[0] + Math.cos(theta) * width * distance) % width) +
              width) %
            width;
          y =
            (((center[1] + Math.sin(theta) * height * distance) % height) +
              height) %
            height;
        }
        const direction = ((layer.gradientDirection ?? 90) * Math.PI) / 180;
        const extent =
          Math.abs(Math.cos(direction)) * width +
          Math.abs(Math.sin(direction)) * height;
        const progress =
          0.5 +
          ((x - width / 2) * Math.cos(direction) +
            (y - height / 2) * Math.sin(direction)) /
            Math.max(1, extent);
        if (random() < (layer.scatterFade ?? 0) * progress) return "";
        const size =
          (layer.size ?? (noise ? layer.weight / 2 : layer.weight * 4)) *
          (1 - (layer.sizeJitter ?? 0.65) * random());
        const rotation =
            angle + (random() - 0.5) * 360 * (layer.rotationJitter ?? 1),
          outline = layer.outline ?? layer.type === "Bubbles";
        const fill = outline ? (layer.white ? "white" : "none") : ink;
        const paint = `fill="${fill}" stroke="${outline ? ink : "none"}" stroke-width="${layer.weight}" stroke-linejoin="round"`;
        let body: string;
        const petals = Math.max(
          3,
          Math.min(
            12,
            Math.round(
              layer.petals ??
                (layer.type === "Snow" ? 6 : layer.type === "Sparkles" ? 4 : 5),
            ),
          ),
        );
        if (layer.type === "Hearts") {
          body = `<path d="M0 ${size}C${-size * 2} 0 ${-size} ${-size * 2} 0 ${-size / 2}C${size} ${-size * 2} ${size * 2} 0 0 ${size}Z" ${paint}/>`;
        } else if (layer.type === "Flowers") {
          const points = Array.from({ length: petals * 24 }, (_, i) => {
            const a = (i / (petals * 24)) * Math.PI * 2,
              r = size * (0.65 + 0.35 * Math.cos(a * petals));
            return `${Math.cos(a) * r},${Math.sin(a) * r}`;
          }).join("L");
          body = `<path d="M${points}Z" ${paint}/>`;
        } else if (layer.type === "Sparkles") {
          const at = (a: number, r: number) =>
            `${Math.cos(a) * r},${Math.sin(a) * r}`;
          body = `<path d="M${at(0, size)}${Array.from({ length: petals }, (_, i) => `Q${at(((i + 0.5) / petals) * Math.PI * 2, size * (1 - (layer.sparkleThin ?? 0.55)) * 0.45)} ${at(((i + 1) / petals) * Math.PI * 2, size)}`).join("")}Z" ${paint}/>`;
          body += Array.from(
            { length: Math.round((layer.sparkleDots ?? 0.4) * 6) },
            () => {
              const theta = random() * Math.PI * 2,
                r = size * (1.2 + random() * 0.8);
              return `<circle cx="${Math.cos(theta) * r}" cy="${Math.sin(theta) * r}" r="${size * (0.025 + random() * 0.04)}" fill="${ink}"/>`;
            },
          ).join("");
        } else if (layer.type === "Snow" && layer.snowShape === "crystal") {
          body = Array.from(
            { length: petals },
            (_, i) =>
              `<path transform="rotate(${(i * 360) / petals})" d="M0 0V${-size}M0 ${-size * 0.55}l${-size * 0.25} ${-size * 0.25}M0 ${-size * 0.55}l${size * 0.25} ${-size * 0.25}" fill="none" stroke="${ink}" stroke-width="${layer.weight / 2}" stroke-linecap="round"/>`,
          ).join("");
        } else if (layer.type === "Petals") {
          body = `<path d="M0 ${-size}C${size} ${-size / 2} ${size / 2} ${size} 0 ${size}C${-size / 2} ${size} ${-size} ${-size / 2} 0 ${-size}Z" ${paint}/>`;
        } else if (layer.type === "Grain") {
          body = `<polygon points="${Array.from({ length: 7 }, (_, i) => {
            const a = (i / 7) * Math.PI * 2,
              r =
                size *
                (1 - (layer.grainRoughness ?? 1) * (0.6 - random() * 0.6));
            return `${Math.cos(a) * r},${Math.sin(a) * r}`;
          }).join(" ")}" ${paint}/>`;
        } else body = `<circle r="${size}" ${paint}/>`;
        if (layer.type === "Bubbles" && (layer.highlights ?? 0.6) > 0) {
          body += `<path d="M${-size * 0.35},${-size * 0.65}C${-size * 0.8},${-size * 0.55} ${-size * 0.85},${size * 0.05} ${-size * 0.55},${size * 0.4}" fill="none" stroke="${ink}" stroke-width="${Math.max(0.1, layer.weight * (layer.highlights ?? 0.6) * 1.5)}" stroke-linecap="round"/>`;
        }
        return `<g transform="translate(${x} ${y}) rotate(${rotation})">${body}</g>`;
      },
    ).join("");
  }
  if (
    [
      "Crosshatch",
      "Hatch gradient",
      "Hatch edge",
      "Woven",
      "Woven gradient",
      "Radial weave",
    ].includes(layer.type)
  )
    return (
      (layer.white
        ? `<rect width="${width}" height="${height}" fill="white"/>`
        : "") + hatching(layer, cx, cy, width, height)
    );
  if (["Halftone", "Checker", "Line tone", "Gradient"].includes(layer.type)) {
    return toneEffect(layer, width, height);
  }
  return null;
}
