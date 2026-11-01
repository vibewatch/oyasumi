import clipping, { type Pair, type Polygon } from "polygon-clipping";
import type { BubbleOptions } from "./graphics";
import { escapeXml, randomFromSeed } from "./random";
import { bubbleTextPath, bubbleTextWidth } from "./bubble-font";
import { bubbleArtwork, bubblePolygonPath } from "./bubble-artwork";
import { bubbleTextColor, paintBubbleSvg } from "./bubble-paint";
import { bubbleStrokeGeometry } from "./bubble-stroke";

export interface BubbleNode {
  id: string;
  angle: number;
  radius: number;
}
export interface BubbleTail {
  id: string;
  type: "Curved" | "Triangle" | "Thought" | "Lightning" | "Line";
  angle: number;
  x: number;
  y: number;
  width: number;
  bend: number;
  bubbleCount?: number;
  rootSmoothness?: number;
  followTip?: boolean;
}
const tau = Math.PI * 2;
const point = (x: number, y: number): Pair => [x, y];
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const polar = (angle: number) => ((angle % tau) + tau) % tau;
const spikeTypes = ["Spike", "Explosion"];
export function bubbleContourPower(options: BubbleOptions) {
  if (["Ellipse", "Thought"].includes(options.type))
    return 1 - (options.squareness ?? 0) * 0.0075;
  return ["Rounded", "Brush"].includes(options.type)
    ? Math.min(
        1,
        0.12 +
          (options.cornerRadius ?? (options.type === "Brush" ? 8 : 35)) *
            0.010285714,
      )
    : 1;
}
export function bubbleContourRadius(
  angle: number,
  radius: number,
  options: BubbleOptions,
) {
  let factor = bubbleNoise(angle, options);
  if (options.handDrawn || options.wobble) {
    const random = randomFromSeed(
        options.strokeSeed ?? `${options.seed}-drawing`,
      ),
      phase = random() * tau,
      phase2 = random() * tau;
    factor *=
      1 +
      (options.wobble ?? 0) *
        0.00045 *
        (Math.sin(angle * 2 + phase) + Math.sin(angle * 3 + phase2) * 0.5) +
      (options.handDrawn ?? 0) *
        0.00025 *
        (Math.sin(angle * 17 + phase) + Math.sin(angle * 29 + phase2) * 0.5);
  }
  if (["Ellipse", "Thought"].includes(options.type))
    factor *= 1 + (options.eggShape ?? 0) * Math.sin(angle) * 0.0025;
  if (options.type === "Tremble")
    factor *= 1 + Math.sin(angle * 44) * (options.shapeDepth ?? 10) * 0.0025;
  if (options.type === "Brush") factor *= 1 + Math.sin(angle * 28) * 0.025;
  if (["Aura", "Murmur"].includes(options.type))
    factor *=
      1 +
      Math.sin(angle * 23) *
        (options.edgeRoughness ?? (options.type === "Aura" ? 15 : 55)) *
        0.0007;
  return radius * factor;
}
export function bubbleNoise(angle: number, options: BubbleOptions) {
  const random = randomFromSeed(options.noiseSeed ?? `${options.seed}-noise`);
  const frequency = options.noiseScale ?? 4;
  return (
    1 +
    (options.noise / 100) *
      0.09 *
      [0, 1, 2].reduce(
        (sum, i) =>
          sum +
          Math.sin(angle * (frequency + i * 2) + random() * tau) / (i + 1),
        0,
      )
  );
}
export function bubbleTextLines(text: string, limit: number) {
  if (limit === 0) return text.replace(/\r\n?/g, "\n").split("\n");
  const segmenter = new Intl.Segmenter("zh", { granularity: "grapheme" });
  const forbidden = /^[，。、！？；：）】》」』、。!?;:,.]/u;
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((paragraph) => {
      const characters = [...segmenter.segment(paragraph)].map(
          (entry) => entry.segment,
        ),
        lines: string[] = [];
      for (let i = 0; i < characters.length;) {
        let end = Math.min(characters.length, i + Math.max(2, limit));
        if (end > i + 1 && /^[（(「『【]$/u.test(characters[end - 1])) end--;
        while (end < characters.length && forbidden.test(characters[end]))
          end++;
        lines.push(characters.slice(i, end).join(""));
        i = end;
      }
      return lines.length ? lines : [""];
    });
}
export function bubbleVerticalGroups(text: string, combine = true) {
  const characters = [
      ...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text),
    ].map((entry) => entry.segment),
    groups: string[] = [];
  for (let i = 0; i < characters.length; i++) {
    let group = characters[i];
    if (
      combine &&
      /^[0-9!?！？]$/u.test(group) &&
      /^[0-9!?！？]$/u.test(characters[i + 1] ?? "")
    )
      group += characters[++i];
    groups.push(group);
  }
  return groups;
}
export function bubbleNodes(options: BubbleOptions): BubbleNode[] {
  if (options.nodes?.length && options.nodes.length >= 3)
    return options.nodes
      .slice(0, 320)
      .map((node) => ({
        ...node,
        angle: polar(node.angle),
        radius: clamp(node.radius, 0.25, 2.2),
      }))
      .sort((a, b) => a.angle - b.angle)
      .filter(
        (node, i, nodes) => !i || node.angle - nodes[i - 1].angle > 0.002,
      );
  const random = randomFromSeed(options.seed),
    spiky = spikeTypes.includes(options.type);
  const count =
    options.pointCount ??
    (options.type === "Urchin"
      ? 100
      : options.type === "Tremble"
        ? 64
        : options.type === "Explosion" || options.type === "Wave"
          ? 6
          : options.type === "Electronic"
            ? 7
            : options.type === "Cracked"
              ? 14
              : spiky
                ? 14
                : 12);
  return Array.from({ length: count }, (_, i) => ({
    id: `point-${i}`,
    angle: polar(
      ((i +
        (options.irregularity
          ? (random() - 0.5) * options.irregularity * 0.0065
          : 0)) /
        count) *
        tau,
    ),
    radius:
      1 +
      (((random() - 0.5) * (options.variation ?? 20)) / 100) * 0.4 +
      (options.type === "Explosion" && i % 2
        ? 0.18
        : options.type === "Electronic"
          ? (i % 2 ? 1 : -1) * (options.cornerReach ?? 28) * 0.0015
          : 0),
  })).sort((a, b) => a.angle - b.angle);
}
function polygon(points: Pair[]): Polygon {
  return [[...points, points[0]]];
}
function circle(x: number, y: number, radius: number) {
  return polygon(
    Array.from({ length: 32 }, (_, i) =>
      point(
        x + Math.cos((i / 32) * tau) * radius,
        y + Math.sin((i / 32) * tau) * radius,
      ),
    ),
  );
}
export function bubbleTails(
  options: BubbleOptions,
  box?: { rx: number; ry: number },
): BubbleTail[] {
  const tails: BubbleTail[] = options.tails ?? [
    {
      id: "tail-0",
      type: options.type === "Thought" ? "Thought" : "Triangle",
      angle: 105,
      x: options.tailX,
      y: options.tailY,
      width: 40,
      bend: 0,
    },
  ];
  return box
    ? tails.map((tail) =>
        tail.followTip
          ? {
              ...tail,
              angle:
                ((Math.atan2((tail.y - 245) / box.ry, (tail.x - 350) / box.rx) *
                  180) /
                  Math.PI +
                  360) %
                360,
            }
          : tail,
      )
    : tails;
}
function boundaryPoint(contour: Pair[], angle: number): Pair {
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  let distance = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i],
      b = contour[(i + 1) % contour.length],
      ex = b[0] - a[0],
      ey = b[1] - a[1],
      determinant = dx * ey - dy * ex;
    if (Math.abs(determinant) < 1e-12) continue;
    const t = (a[0] * ey - a[1] * ex) / determinant,
      u = (a[0] * dy - a[1] * dx) / determinant;
    if (t >= 0 && u >= -1e-8 && u <= 1 + 1e-8) distance = Math.min(distance, t);
  }
  return point(dx * distance, dy * distance);
}
function normalizedContour(options: BubbleOptions, nodes: BubbleNode[]) {
  const points: Pair[] = [],
    power = bubbleContourPower(options);
  for (const [i, node] of nodes.entries()) {
    const next = nodes[(i + 1) % nodes.length],
      end = i === nodes.length - 1 ? next.angle + tau : next.angle;
    for (let j = 0; j < 16; j++) {
      const t = j / 16,
        curved = spikeTypes.includes(options.type)
          ? t + ((options.spikeCurve ?? 0) / 100) * Math.sin(t * Math.PI) * 0.18
          : t,
        angle = node.angle + (end - node.angle) * curved;
      if (["Electronic", "Cracked"].includes(options.type)) {
        const a = bubbleContourRadius(node.angle, node.radius, options),
          b = bubbleContourRadius(next.angle, next.radius, options);
        points.push(
          point(
            Math.cos(node.angle) * a * (1 - t) + Math.cos(next.angle) * b * t,
            Math.sin(node.angle) * a * (1 - t) + Math.sin(next.angle) * b * t,
          ),
        );
        continue;
      }
      const depth = spikeTypes.includes(options.type)
        ? ((options.spikeLength ?? 60) / 100) * 0.65
        : options.type === "Cloud"
          ? (options.shapeDepth ?? 60) * 0.002
          : options.type === "Wave"
            ? (options.shapeDepth ?? 40) * 0.0015
            : 0;
      const valley =
        Math.sin(t * Math.PI) ** (1 + (options.innerRound ?? 20) / 40);
      const radius = bubbleContourRadius(
        angle,
        (node.radius +
          ((next.radius - node.radius) * (1 - Math.cos(t * Math.PI))) / 2) *
          (1 - depth * valley),
        options,
      );
      const x = Math.cos(angle),
        y = Math.sin(angle);
      points.push(
        point(
          Math.sign(x) * Math.abs(x) ** power * radius,
          Math.sign(y) * Math.abs(y) ** power * radius,
        ),
      );
    }
  }
  return points;
}
export function bubbleGeometry(options: BubbleOptions) {
  const texts = options.linked
    ? options.text.split(/\n\s*\n/).slice(0, 4)
    : [options.text];
  if (options.linked && options.text.split(/\n\s*\n/).length > 4)
    texts[3] = options.text
      .split(/\n\s*\n/)
      .slice(3)
      .join("\n\n");
  const nodes = bubbleNodes(options),
    shapes: Polygon[] = [],
    textBoxes = [];
  const normalized = normalizedContour(options, nodes),
    contours: Pair[][] = [];
  const handles: { id: string; x: number; y: number; angle: number }[] = [];
  const tailHandles: { id: string; x: number; y: number }[] = [];
  const lineTails: string[] = [];
  const tailRounds: { x: number; y: number; radius: number; reach: number }[] =
    [];
  let center: Pair = [350, 245];
  let previous:
    | { x: number; y: number; rx: number; ry: number; forward: number }
    | undefined;
  const linkAngle = ((options.linkAngle ?? 90) * Math.PI) / 180;
  const rotation = ((options.shapeRotation ?? 0) * Math.PI) / 180,
    cosine = Math.cos(rotation),
    sine = Math.sin(rotation);
  for (const [index, text] of texts.entries()) {
    const lines = bubbleTextLines(
      text,
      options.charactersPerLine ?? (options.vertical ? 10 : 14),
    );
    const count = Math.max(
      1,
      ...lines.map(
        (line) =>
          bubbleVerticalGroups(line, options.verticalCombine !== false).length,
      ),
    );
    const characterGap =
        (options.fontSize * (options.letterSpacing ?? 0)) / 100,
      lineHeight = options.fontSize * (1 + (options.lineSpacing ?? 35) / 100);
    const textWidth = options.vertical
      ? lines.length * lineHeight
      : Math.max(
          ...lines.map((line) =>
            bubbleTextWidth(
              line,
              options.fontSize,
              options.fontFamily,
              characterGap,
              options.fontBold,
            ),
          ),
          options.fontSize,
        );
    const textHeight = options.vertical
      ? count * options.fontSize + Math.max(0, count - 1) * characterGap
      : Math.max(1, lines.length) * lineHeight;
    let rx = Math.max(65, (textWidth / 2 + options.padding) * Math.SQRT2),
      ry = Math.max(55, (textHeight / 2 + options.padding) * Math.SQRT2);
    const round = (options.roundness ?? 0) / 100,
      big = Math.max(rx, ry);
    rx += (big - rx) * round;
    ry += (big - ry) * round;
    if (options.bodyWidth && options.bodyHeight) {
      rx = options.bodyWidth / 2;
      ry = options.bodyHeight / 2;
    }
    const rotated = normalized.map(([x, y]) =>
      point(
        (x * cosine - y * (ry / rx) * sine) * (options.flipShape ? -1 : 1),
        x * (rx / ry) * sine + y * cosine,
      ),
    );
    if (!options.bodyWidth || !options.bodyHeight) {
      const halfWidth = textWidth / 2 + options.padding,
        halfHeight = textHeight / 2 + options.padding;
      let fit = Math.max(65 / rx, 55 / ry);
      for (const [x, y] of rotated)
        fit = Math.max(
          fit,
          1 /
            Math.max(
              (Math.abs(x) * rx) / halfWidth,
              (Math.abs(y) * ry) / halfHeight,
            ),
        );
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          const x = (sx * halfWidth) / rx,
            y = (sy * halfHeight) / ry,
            boundary = boundaryPoint(rotated, Math.atan2(y, x));
          fit = Math.max(fit, Math.hypot(x, y) / Math.hypot(...boundary));
        }
      rx *= fit * 1.001;
      ry *= fit * 1.001;
      if (options.type === "Urchin" && (options.innerWhite ?? 62) >= 25) {
        rx *= 100 / (options.innerWhite ?? 62);
        ry *= 100 / (options.innerWhite ?? 62);
      }
    } else {
      rx = options.bodyWidth / 2;
      ry = options.bodyHeight / 2;
    }
    if (previous) {
      const distance =
        (previous.forward +
          Math.max(
            ...rotated.map(
              ([x, y]) =>
                -(x * rx * Math.cos(linkAngle) + y * ry * Math.sin(linkAngle)),
            ),
          )) *
        (1 - (options.linkOverlap ?? 15) / 100);
      center = point(
        previous.x + Math.cos(linkAngle) * distance,
        previous.y + Math.sin(linkAngle) * distance,
      );
      const half =
        (Math.min(rx, ry, previous.rx, previous.ry) *
          (options.linkWidth ?? 25)) /
        100;
      const nx = -Math.sin(linkAngle) * half,
        ny = Math.cos(linkAngle) * half;
      shapes.push(
        polygon([
          point(previous.x + nx, previous.y + ny),
          point(center[0] + nx, center[1] + ny),
          point(center[0] - nx, center[1] - ny),
          point(previous.x - nx, previous.y - ny),
        ]),
      );
    }
    const [cx, cy] = center;
    const radial = (angle: number, radius: number): Pair => {
      const power = bubbleContourPower(options);
      const x = Math.cos(angle),
        y = Math.sin(angle);
      const px = Math.sign(x) * Math.abs(x) ** power * rx * radius,
        py = Math.sign(y) * Math.abs(y) ** power * ry * radius;
      return point(
        cx + (px * cosine - py * sine) * (options.flipShape ? -1 : 1),
        cy + px * sine + py * cosine,
      );
    };
    const contour = rotated.map(([x, y]) => point(cx + x * rx, cy + y * ry));
    for (const node of nodes) {
      if (!index) {
        const [x, y] = radial(
          node.angle,
          bubbleContourRadius(node.angle, node.radius, options),
        );
        handles.push({ id: node.id, angle: node.angle, x, y });
      }
    }
    contours.push(contour);
    shapes.push(polygon(contour));
    textBoxes.push({
      x: cx + (options.textX ?? 0),
      y: cy + (options.textY ?? 0),
      rx,
      ry,
      lines,
      textWidth,
      textHeight,
    });
    previous = {
      x: cx,
      y: cy,
      rx,
      ry,
      forward: Math.max(
        ...contour.map(
          ([x, y]) =>
            (x - cx) * Math.cos(linkAngle) + (y - cy) * Math.sin(linkAngle),
        ),
      ),
    };
    if (!index)
      for (const tail of bubbleTails(options, { rx, ry }).slice(0, 8)) {
        const angle = (tail.angle * Math.PI) / 180,
          unit = boundaryPoint(rotated, angle),
          boundary = point(cx + unit[0] * rx, cy + unit[1] * ry),
          root = point(
            cx + (boundary[0] - cx) * 0.78,
            cy + (boundary[1] - cy) * 0.78,
          );
        tailHandles.push({ id: tail.id, x: root[0], y: root[1] });
        const tangent: Pair = [-Math.sin(angle) * rx, Math.cos(angle) * ry],
          length = Math.hypot(...tangent),
          width = Math.min(tail.width, Math.min(rx, ry) * 1.2);
        const left = point(
            root[0] + ((tangent[0] / length) * width) / 2,
            root[1] + ((tangent[1] / length) * width) / 2,
          ),
          right = point(
            root[0] - ((tangent[0] / length) * width) / 2,
            root[1] - ((tangent[1] / length) * width) / 2,
          ),
          tip: Pair = [tail.x, tail.y];
        if (
          tail.rootSmoothness &&
          ["Triangle", "Curved", "Lightning"].includes(tail.type)
        )
          tailRounds.push({
            x: boundary[0],
            y: boundary[1],
            radius: width * tail.rootSmoothness * 0.004,
            reach: width * 2,
          });
        if (tail.type === "Thought") {
          const count = tail.bubbleCount ?? 3;
          for (let i = 0; i < count; i++) {
            const fraction = count === 1 ? 1 : i / (count - 1),
              t = 0.5 + fraction * 0.5,
              r = 0.28 - fraction * 0.18;
            shapes.push(
              circle(
                root[0] + (tip[0] - root[0]) * t + 2 * t * (1 - t) * tail.bend,
                root[1] + (tip[1] - root[1]) * t,
                Math.max(2, tail.width * r),
              ),
            );
          }
        } else if (tail.type === "Line") {
          lineTails.push(
            `M${boundary.join(",")} Q${(root[0] + tip[0]) / 2 + tail.bend},${(root[1] + tip[1]) / 2} ${tip.join(",")}`,
          );
        } else if (tail.type === "Lightning") {
          const dx = tip[0] - root[0],
            dy = tip[1] - root[1],
            norm = Math.hypot(dx, dy) || 1,
            nx = (-dy / norm) * width * 0.4,
            ny = (dx / norm) * width * 0.4;
          shapes.push(
            polygon([
              left,
              point(
                root[0] + dx * 0.45 + nx + tail.bend * 0.5,
                root[1] + dy * 0.45 + ny,
              ),
              point(root[0] + dx * 0.4 + tail.bend * 0.5, root[1] + dy * 0.4),
              tip,
              point(
                root[0] + dx * 0.65 - nx + tail.bend * 0.5,
                root[1] + dy * 0.65 - ny,
              ),
              point(root[0] + dx * 0.5 + tail.bend * 0.5, root[1] + dy * 0.5),
              right,
            ]),
          );
        } else if (tail.type === "Curved") {
          const middle = point(
            (root[0] + tip[0]) / 2 + tail.bend,
            (root[1] + tip[1]) / 2,
          );
          const curve = (a: Pair, b: Pair) =>
            Array.from({ length: 17 }, (_, i) => {
              const t = i / 16;
              return point(
                (1 - t) ** 2 * a[0] +
                  2 * (1 - t) * t * middle[0] +
                  t * t * b[0],
                (1 - t) ** 2 * a[1] +
                  2 * (1 - t) * t * middle[1] +
                  t * t * b[1],
              );
            });
          shapes.push(polygon([...curve(left, tip), ...curve(tip, right)]));
        } else shapes.push(polygon([left, tip, right]));
      }
  }
  const artwork = bubbleArtwork(
      options,
      clipping.union(shapes[0], ...shapes.slice(1)),
      contours,
      textBoxes,
    ),
    union = artwork.body,
    path = bubblePolygonPath(union, tailRounds),
    stroke = bubbleStrokeGeometry(options, path, lineTails);
  const points = [
      ...union.flat(2),
      ...artwork.ink.flat(2),
      ...stroke.polygons.flat(2),
      ...artwork.dots.flatMap((dot) => [
        point(dot.x - dot.radius, dot.y - dot.radius),
        point(dot.x + dot.radius, dot.y + dot.radius),
      ]),
      ...textBoxes.flatMap((box) => [
        point(box.x - box.textWidth / 2, box.y - box.textHeight / 2),
        point(box.x + box.textWidth / 2, box.y + box.textHeight / 2),
      ]),
    ],
    tails = bubbleTails(options);
  const margin =
    Math.max(10, options.stroke + (options.outerStroke ?? 0)) +
    (options.shadow
      ? Math.max(
          Math.abs(options.shadowX ?? 6),
          Math.abs(options.shadowY ?? 6),
        ) +
        (options.shadowBlur ?? 4) * 3
      : 0);
  const left = Math.min(
      0,
      ...points.map((p) => p[0] - margin),
      ...tails.map((t) => t.x - Math.abs(t.bend) - margin),
    ),
    top = Math.min(
      0,
      ...points.map((p) => p[1] - margin),
      ...tails.map((t) => t.y - margin),
    ),
    right = Math.max(
      700,
      ...points.map((p) => p[0] + margin),
      ...tails.map((t) => t.x + Math.abs(t.bend) + margin),
    ),
    bottom = Math.max(
      520,
      ...points.map((p) => p[1] + margin),
      ...tails.map((t) => t.y + margin),
    );
  const contentLeft =
      Math.min(
        ...points.map((p) => p[0]),
        ...tails.map((t) => t.x - Math.abs(t.bend)),
      ) - margin,
    contentTop =
      Math.min(...points.map((p) => p[1]), ...tails.map((t) => t.y)) - margin,
    contentRight =
      Math.max(
        ...points.map((p) => p[0]),
        ...tails.map((t) => t.x + Math.abs(t.bend)),
      ) + margin,
    contentBottom =
      Math.max(...points.map((p) => p[1]), ...tails.map((t) => t.y)) + margin;
  return {
    union,
    path,
    strokePath: stroke.path,
    inkPath: bubblePolygonPath(artwork.ink),
    dots: artwork.dots,
    handles,
    tailHandles,
    textBoxes,
    lineTails,
    contours,
    content: {
      left: contentLeft,
      top: contentTop,
      width: contentRight - contentLeft,
      height: contentBottom - contentTop,
    },
    left,
    top,
    width: right - left,
    height: bottom - top,
  };
}
export function detailedBubbleSvg(options: BubbleOptions) {
  const geometry = bubbleGeometry(options),
    textColor = bubbleTextColor(options),
    characterGap = (options.fontSize * (options.letterSpacing ?? 0)) / 100,
    lineHeight = options.fontSize * (1 + (options.lineSpacing ?? 35) / 100);
  const text = options.showText
    ? geometry.textBoxes
        .map((box) => {
          const family = escapeXml(options.fontFamily ?? "Noto Sans SC");
          if (!options.vertical)
            return box.lines
              .map((line, i) => {
                const y = box.y + (i - (box.lines.length - 1) / 2) * lineHeight;
                return (
                  (options.outlineText === false
                    ? null
                    : bubbleTextPath(
                        line,
                        options.fontSize,
                        box.x,
                        y,
                        textColor,
                        options.fontFamily,
                        0,
                        false,
                        characterGap,
                        options.fontBold,
                      )) ??
                  `<text x="${box.x}" y="${y}" dominant-baseline="central" text-anchor="middle" font-family="${family}" font-size="${options.fontSize}" font-weight="${options.fontBold ? 700 : 400}" letter-spacing="${characterGap}" fill="${textColor}">${escapeXml(line)}</text>`
                );
              })
              .join("");
          return box.lines
            .map((line, column) => {
              const groups = bubbleVerticalGroups(
                  line,
                  options.verticalCombine !== false,
                ),
                columnHeight =
                  options.verticalAlign === "center"
                    ? groups.length * options.fontSize +
                      Math.max(0, groups.length - 1) * characterGap
                    : box.textHeight;
              return groups
                .map((char, row) => {
                  const x =
                      box.x +
                      ((box.lines.length - 1) / 2 - column) * lineHeight,
                    y =
                      box.y -
                      columnHeight / 2 +
                      (row + 0.5) * options.fontSize +
                      row * characterGap;
                  const rotate = /^[ー—―…（）()「」『』【】]$/u.test(char)
                    ? 90
                    : 0;
                  const small = /^[，。、]$/u.test(char),
                    dx = small ? options.fontSize * 0.3 : 0,
                    dy = small ? -options.fontSize * 0.3 : 0;
                  const combined = /^[0-9!?！？]{2}$/u.test(char),
                    size = combined
                      ? options.fontSize * 0.75
                      : options.fontSize;
                  return (
                    (options.outlineText === false
                      ? null
                      : bubbleTextPath(
                          char,
                          size,
                          x,
                          y,
                          textColor,
                          options.fontFamily,
                          0,
                          !combined,
                          0,
                          options.fontBold,
                        )) ??
                    `<text x="${x + dx}" y="${y + dy}" text-anchor="middle" dominant-baseline="central" font-family="${family}" font-size="${size}" font-weight="${options.fontBold ? 700 : 400}" fill="${textColor}" transform="rotate(${rotate} ${x + dx} ${y + dy})">${escapeXml(char)}</text>`
                  );
                })
                .join("");
            })
            .join("");
        })
        .join("")
    : "";
  return paintBubbleSvg(options, geometry, text);
}
