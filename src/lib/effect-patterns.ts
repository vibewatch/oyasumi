import { escapeXml, randomFromSeed } from "./random";

export const effectPatterns = [
  ["ichimatsu", "市松棋盘"],
  ["diamond", "菱形方格"],
  ["grid", "格子"],
  ["hishi", "菱纹"],
  ["ring", "空心水玉"],
  ["star", "星纹"],
  ["cross", "十字"],
  ["hex", "龟甲"],
  ["kagome", "笼目"],
  ["asanoha", "麻叶纹"],
  ["seigaiha", "青海波"],
  ["shippo", "七宝纹"],
  ["uroko", "鳞纹"],
  ["yagasuri", "矢絣"],
  ["raimon", "雷纹"],
  ["brick", "砖纹"],
  ["flower", "散花"],
  ["heart", "爱心"],
  ["wave", "波线"],
] as const;

const points = (values: number[][]) => values.map((p) => p.join(",")).join(" ");

function motif(type: string, size: number, weight: number, color: string) {
  const half = size / 2,
    ink = escapeXml(color),
    stroke = Math.max(0.25, weight);
  const line = (d: string) =>
    `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>`;
  switch (type) {
    case "ichimatsu":
      return `<path d="M0 0H${half}V${half}H0ZM${half} ${half}H${size}V${size}H${half}Z" fill="${ink}"/>`;
    case "diamond":
      return `<polygon points="${points([
        [half, 0],
        [size, half],
        [half, size],
        [0, half],
      ])}" fill="${ink}"/>`;
    case "hishi":
      return line(
        `M${half} 0L${size} ${half}L${half} ${size}L0 ${half}Z M0 0L${size} ${size}M0 ${size}L${size} 0`,
      );
    case "line":
      return line(`M0 ${half}H${size}`);
    case "grid":
      return line(`M0 ${half}H${size}M${half} 0V${size}`);
    case "ring":
      return `<circle cx="${half}" cy="${half}" r="${size * 0.3}" fill="none" stroke="${ink}" stroke-width="${stroke}"/>`;
    case "cross":
      return line(
        `M${half} ${size * 0.2}V${size * 0.8}M${size * 0.2} ${half}H${size * 0.8}`,
      );
    case "star":
      return `<polygon points="${points(
        Array.from({ length: 10 }, (_, i) => {
          const r = size * (i % 2 ? 0.17 : 0.43),
            a = (i * Math.PI) / 5 - Math.PI / 2;
          return [half + Math.cos(a) * r, half + Math.sin(a) * r];
        }),
      )}" fill="${ink}"/>`;
    case "hex": {
      const r = size / 3,
        h = Math.sqrt(3) * r;
      return [
        [0, 0],
        [size, 0],
        [0, h],
        [size, h],
        [half, h / 2],
      ]
        .map(([x, y]) =>
          line(
            `M${Array.from({ length: 6 }, (_, i) => `${x + Math.cos((i * Math.PI) / 3) * r},${y + Math.sin((i * Math.PI) / 3) * r}`).join("L")}Z`,
          ),
        )
        .join("");
    }
    case "kagome": {
      const a = half,
        h = Math.sqrt(3) * a;
      let path = "";
      for (let j = -1; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const x = i * size + j * a,
            y = j * h;
          path += `M${x},${y}h${a}L${x + a / 2},${y + h / 2}Z M${x},${y}h${-a}M${x},${y}l${-a / 2},${-h / 2}M${x + a},${y}l${a / 2},${-h / 2}`;
        }
      return line(path);
    }
    case "asanoha": {
      const h = (size * Math.sqrt(3)) / 2;
      let path = "";
      for (let j = -1; j <= 2; j++)
        for (let i = -1; i <= 1; i++) {
          const x = i * size + (j % 2) * half,
            y = j * h;
          const triangles = [
            [
              [x, y],
              [x + size, y],
              [x + half, y + h],
            ],
            [
              [x + size, y],
              [x + size * 1.5, y + h],
              [x + half, y + h],
            ],
          ];
          triangles.forEach((triangle) => {
            const cx = triangle.reduce((sum, p) => sum + p[0], 0) / 3,
              cy = triangle.reduce((sum, p) => sum + p[1], 0) / 3;
            path += `M${triangle.map((p) => p.join(",")).join("L")}Z`;
            triangle.forEach((p, index) => {
              const q = triangle[(index + 1) % 3];
              path += `M${p}L${cx},${cy}L${(p[0] + q[0]) / 2},${(p[1] + q[1]) / 2}`;
            });
          });
        }
      return line(path);
    }
    case "shippo":
      return [0, size]
        .flatMap((x) =>
          [0, size].map(
            (y) =>
              `<circle cx="${x}" cy="${y}" r="${size * Math.SQRT1_2}" fill="none" stroke="${ink}" stroke-width="${stroke}"/>`,
          ),
        )
        .join("");
    case "seigaiha":
      return [0.25, 0.5, 0.75, 1]
        .map((r) =>
          line(
            `M${half - half * r} ${size}a${half * r} ${half * r} 0 0 1 ${size * r} 0 M${-half * r} ${half}a${half * r} ${half * r} 0 0 1 ${size * r} 0 M${size - half * r} ${half}a${half * r} ${half * r} 0 0 1 ${size * r} 0`,
          ),
        )
        .join("");
    case "uroko":
      return `<path d="M0 ${size}L${half} 0L${size} ${size}Z" fill="${ink}"/>`;
    case "yagasuri":
      return `<path d="M0 0L${half} ${size * 0.25}V${half}L0 ${size * 0.25}ZM${half} ${half}L${size} ${size * 0.25}V${half}L${half} ${size * 0.75}ZM0 ${half}L${half} ${size * 0.75}V${size}L0 ${size * 0.75}Z" fill="${ink}"/>`;
    case "raimon":
      return line(
        `M0 ${size}V0H${size}V${size}H${size * 0.25}V${size * 0.25}H${size * 0.75}V${size * 0.75}H${half}V${half}`,
      );
    case "brick":
      return line(
        `M0 0H${size}M0 ${half}H${size}M0 ${size}H${size}M0 0V${half}M${size} 0V${half}M${half} ${half}V${size}`,
      );
    case "heart":
      return `<path d="M${half} ${size * 0.85}C${-size * 0.3} ${half} ${size * 0.1} ${-size * 0.2} ${half} ${size * 0.3}C${size * 0.9} ${-size * 0.2} ${size * 1.3} ${half} ${half} ${size * 0.85}Z" fill="${ink}"/>`;
    case "flower":
      return Array.from(
        { length: 5 },
        (_, i) =>
          `<ellipse cx="${half}" cy="${size * 0.31}" rx="${size * 0.13}" ry="${size * 0.24}" transform="rotate(${i * 72} ${half} ${half})" fill="${ink}"/>`,
      ).join("");
    default:
      return line(
        `M${-half} ${half}Q0 0 ${half} ${half}T${size * 1.5} ${half}`,
      );
  }
}

function toneShape(size: number, density: number, shape: string) {
  if (shape === "square") {
    const r = (Math.sqrt(density) * size) / 2;
    return [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ];
  }
  const exponent = shape === "diamond" ? 1 : 2 - Math.min(1, density * 2);
  const unit = Array.from({ length: 64 }, (_, i) => {
    const a = (i * Math.PI) / 32,
      x = Math.cos(a),
      y = Math.sin(a);
    return [
      Math.sign(x) * Math.pow(Math.abs(x), 2 / exponent),
      Math.sign(y) * Math.pow(Math.abs(y), 2 / exponent),
    ];
  });
  const area =
    Math.abs(
      unit.reduce((sum, p, i) => {
        const q = unit[(i + 1) % unit.length];
        return sum + p[0] * q[1] - q[0] * p[1];
      }, 0),
    ) / 2;
  const scale = size * Math.sqrt(density / area);
  return unit.map(([x, y]) => [x * scale, y * scale]);
}

export function toneTile(
  size: number,
  density: number,
  shape = "euclidean",
  color = "#000000",
  offsetX = 0,
  offsetY = 0,
) {
  const d = Math.max(0, Math.min(1, density)),
    ink = escapeXml(color);
  if (!d) return "";
  if (d === 1) return `<path d="M0 0H${size}V${size}H0Z" fill="${ink}"/>`;
  const inverse = d > 0.5;
  const contour = toneShape(size, inverse ? 1 - d : d, shape);
  const at = (x: number, y: number) =>
    `M${contour.map(([px, py]) => `${px + x + offsetX},${py + y + offsetY}`).join("L")}Z`;
  const path = inverse
    ? `M0 0H${size}V${size}H0Z${[0, size].flatMap((x) => [0, size].map((y) => at(x, y))).join("")}`
    : offsetX || offsetY
      ? [-size / 2, size / 2, size * 1.5]
          .flatMap((x) =>
            [-size / 2, size / 2, size * 1.5].map((y) => at(x, y)),
          )
          .join("")
      : at(size / 2, size / 2);
  return `<path d="${path}" fill="${ink}" fill-rule="evenodd"/>`;
}

export function patternMarkup(
  id: string,
  type: string,
  spacing: number,
  weight: number,
  color: string,
  width: number,
  height: number,
  angle: number,
  density?: number,
  shape?: string,
  seed = "",
  jitter = 0,
) {
  const size = Math.max(2, spacing),
    safeId = `effect-pattern-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  let body =
    density === undefined
      ? motif(type, size, weight, color)
      : toneTile(size, density, shape, color);
  let tileWidth = size,
    tileHeight =
      type === "hex"
        ? size / Math.sqrt(3)
        : ["kagome", "asanoha"].includes(type)
          ? size * Math.sqrt(3)
          : size;
  if (type === "flower" && density === undefined) {
    const random = randomFromSeed(seed);
    tileWidth = tileHeight = size * 4;
    body = Array.from(
      { length: 16 },
      (_, i) =>
        `<g transform="translate(${((i % 4) + 0.5 + (random() - 0.5) * 0.2) * size} ${(Math.floor(i / 4) + 0.5 + (random() - 0.5) * 0.2) * size}) rotate(${random() * 360}) scale(${0.5 + random() * 0.35}) translate(${-size / 2} ${-size / 2})">${motif(type, size, weight, color)}</g>`,
    ).join("");
  }
  if (density !== undefined && jitter > 0) {
    const random = randomFromSeed(seed);
    tileWidth = tileHeight = size * 4;
    body = Array.from({ length: 16 }, (_, i) => {
      const x = (i % 4) * size,
        y = Math.floor(i / 4) * size,
        clip = `${safeId}-cell-${i}`;
      const d =
        density +
        (random() - 0.5) * jitter * Math.min(density, 1 - density) * 0.8;
      return `<defs><clipPath id="${clip}"><rect x="${x}" y="${y}" width="${size}" height="${size}"/></clipPath></defs><g clip-path="url(#${clip})"><g transform="translate(${x} ${y})">${toneTile(size, d, shape, color, (random() - 0.5) * size * jitter * 0.4, (random() - 0.5) * size * jitter * 0.4)}</g></g>`;
    }).join("");
  }
  return `<defs><pattern id="${safeId}" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})">${body}</pattern></defs><rect width="${width}" height="${height}" fill="url(#${safeId})"/>`;
}
