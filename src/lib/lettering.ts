import type { LetterOptions } from "./graphics";
import { bubbleTextWidth, outlinedTextRun } from "./bubble-font";
import { escapeXml, randomFromSeed } from "./random";

export function letteringCharacters(text: string) {
  return [
    ...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text),
  ]
    .slice(0, 32)
    .map(({ segment }) => segment);
}

export function letteringOutlines(options: LetterOptions) {
  let width = options.outlineWidth;
  return (options.outerOutlines ?? [])
    .filter((outline) => outline.width > 0)
    .map((outline) => ({
      color: outline.color,
      width: (width += outline.width * 2),
    }))
    .reverse();
}

export function letteringToneMarkup(
  options: LetterOptions,
  baseSvg: string,
  maskSvg: string,
  only?: number,
) {
  const step = options.toneSpacing ?? (options.fillMode === "lines" ? 10 : 12);
  const density =
    (options.toneDensity ?? (options.fillMode === "lines" ? 40 : 35)) / 100;
  const id = `letter-tone-${Math.floor(randomFromSeed(maskSvg + JSON.stringify(options))() * 0xffffffff)}`;
  const mask = maskSvg.replace(/\sdata-letter-(index|form)="[^"]*"/g, "");
  if (options.fillMode === "dotGradient") {
    const gradient = letteringGradientDots(options, only);
    if (!gradient) return baseSvg;
    return `${baseSvg}<defs><mask id="${id}-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="900" height="500" mask-type="alpha">${mask}</mask></defs><g data-letter-tone="dotGradient" data-gradient-spacing="${gradient.step}" data-gradient-bounds="${[gradient.bounds.minX, gradient.bounds.minY, gradient.bounds.maxX, gradient.bounds.maxY].join(" ")}" fill="${escapeXml(options.fill)}" mask="url(#${id}-mask)">${gradient.dots.map((dot) => `<circle cx="${dot.x}" cy="${dot.y}" r="${dot.r}"/>`).join("")}</g>`;
  }
  const shape =
    options.fillMode === "lines"
      ? `<rect width="${step}" height="${density * step}" fill="${escapeXml(options.fill)}"/>`
      : `<circle cx="${step / 2}" cy="${step / 2}" r="${step * Math.sqrt(density / Math.PI)}" fill="${escapeXml(options.fill)}"/>`;
  return `${baseSvg}<defs><pattern id="${id}" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(${options.toneAngle ?? 45})">${shape}</pattern><mask id="${id}-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="900" height="500" mask-type="alpha">${mask}</mask></defs><rect data-letter-tone="${options.fillMode}" width="900" height="500" fill="url(#${id})" mask="url(#${id}-mask)"/>`;
}

export function letteringGradientDots(options: LetterOptions, only?: number) {
  const bounds = letteringBounds(options, only);
  if (!bounds) return null;
  const clipped = {
    minX: Math.max(0, bounds.minX),
    minY: Math.max(0, bounds.minY),
    maxX: Math.min(900, bounds.maxX),
    maxY: Math.min(500, bounds.maxY),
  };
  if (clipped.minX >= clipped.maxX || clipped.minY >= clipped.maxY) return null;
  const grid = ((options.toneAngle ?? 45) * Math.PI) / 180;
  const axis = ((options.toneGradientAngle ?? 90) * Math.PI) / 180;
  const c = Math.cos(grid),
    s = Math.sin(grid),
    ax = Math.cos(axis),
    ay = Math.sin(axis);
  const corners = (box: typeof bounds) => [
    [box.minX, box.minY],
    [box.minX, box.maxY],
    [box.maxX, box.minY],
    [box.maxX, box.maxY],
  ];
  const projected = corners(bounds).map(([x, y]) => x * ax + y * ay);
  const low = Math.min(...projected),
    range = Math.max(...projected) - low;
  const u = corners(clipped).map(([x, y]) => x * c + y * s);
  const v = corners(clipped).map(([x, y]) => -x * s + y * c);
  const minU = Math.min(...u),
    maxU = Math.max(...u),
    minV = Math.min(...v),
    maxV = Math.max(...v);
  const requested = options.toneSpacing ?? 12;
  let step =
    Number.isFinite(requested) && requested >= 2 ? Math.min(40, requested) : 12;
  while (
    (Math.ceil((maxU - minU) / step) + 4) *
      (Math.ceil((maxV - minV) / step) + 4) >
    4096
  )
    step *= 1.1;
  const start = (options.toneGradientStart ?? 0) / 100;
  const end = (options.toneGradientEnd ?? 85) / 100;
  const dots: { x: number; y: number; r: number; density: number }[] = [];
  const radius = (density: number) => {
    if (density <= Math.PI / 4) return Math.sqrt(density / Math.PI);
    // Calibrate the circle's area inside its tile once neighboring dots overlap.
    let low = 0.5,
      high = Math.SQRT1_2;
    for (let i = 0; i < 24; i++) {
      const r = (low + high) / 2;
      const area =
        Math.PI * r * r -
        4 * (r * r * Math.acos(0.5 / r) - 0.5 * Math.sqrt(r * r - 0.25));
      if (area < density) low = r;
      else high = r;
    }
    return (low + high) / 2;
  };
  for (
    let iu = Math.floor(minU / step) - 1;
    iu <= Math.ceil(maxU / step) + 1;
    iu++
  )
    for (
      let iv = Math.floor(minV / step) - 1;
      iv <= Math.ceil(maxV / step) + 1;
      iv++
    ) {
      const gu = (iu + 0.5) * step,
        gv = (iv + 0.5) * step;
      const x = gu * c - gv * s,
        y = gu * s + gv * c;
      const t = Math.max(
        0,
        Math.min(1, range > 0 ? (x * ax + y * ay - low) / range : 0),
      );
      const density = Math.max(0, Math.min(1, start + (end - start) * t));
      if (density > 0) dots.push({ x, y, r: step * radius(density), density });
    }
  return { bounds, step, dots };
}

export const initialLettering: LetterOptions = {
  text: "咚！！",
  size: 130,
  rotation: -10,
  spacing: 0,
  bend: 0,
  fill: "#24242b",
  outline: "#ffffff",
  outlineWidth: 12,
  family: "Noto Sans SC",
  offsets: [],
  outlineGlyphs: true,
  direction: "horizontal",
  bold: true,
  italic: true,
};

export function validLetterSettings(value: unknown): value is LetterOptions {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const settings = value as Record<string, unknown>;
  const fields = [
    "text",
    "size",
    "rotation",
    "spacing",
    "bend",
    "fill",
    "outline",
    "outlineWidth",
    "family",
    "offsets",
    "outlineGlyphs",
    "direction",
    "bold",
    "italic",
    "outerOutlines",
    "fillMode",
    "grayShade",
    "negativePadding",
    "toneDensity",
    "toneSpacing",
    "toneAngle",
    "toneGradientStart",
    "toneGradientEnd",
    "toneGradientAngle",
    "shadow",
    "afterimage",
    "shake",
  ];
  const number = (value: unknown, min: number, max: number) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max;
  return (
    Object.keys(settings).every((key) => fields.includes(key)) &&
    typeof settings.text === "string" &&
    settings.text.length <= 256 &&
    [
      ...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(
        settings.text,
      ),
    ].length <= 32 &&
    number(settings.size, 30, 200) &&
    number(settings.rotation, -35, 35) &&
    number(settings.spacing, -30, 35) &&
    number(settings.bend, -10, 10) &&
    number(settings.outlineWidth, 0, 25) &&
    (settings.fillMode === undefined ||
      [
        "solid",
        "white",
        "gray",
        "lineOnly",
        "dots",
        "lines",
        "dotGradient",
        "negative",
      ].includes(settings.fillMode as string)) &&
    (settings.grayShade === undefined || number(settings.grayShade, 5, 95)) &&
    (settings.negativePadding === undefined ||
      number(settings.negativePadding, 0, 30)) &&
    (settings.toneDensity === undefined ||
      number(settings.toneDensity, 5, 80)) &&
    (settings.toneSpacing === undefined ||
      number(settings.toneSpacing, 2, 40)) &&
    (settings.toneAngle === undefined || number(settings.toneAngle, 0, 359)) &&
    ["toneGradientStart", "toneGradientEnd"].every(
      (key) => settings[key] === undefined || number(settings[key], 0, 100),
    ) &&
    (settings.toneGradientAngle === undefined ||
      number(settings.toneGradientAngle, 0, 359)) &&
    (settings.shadow === undefined ||
      (() => {
        if (
          !settings.shadow ||
          typeof settings.shadow !== "object" ||
          Array.isArray(settings.shadow)
        )
          return false;
        const shadow = settings.shadow as Record<string, unknown>;
        return (
          Object.keys(shadow).every((key) =>
            ["type", "angle", "distance", "color"].includes(key),
          ) &&
          ["drop", "extrude"].includes(shadow.type as string) &&
          number(shadow.angle, 0, 359) &&
          number(shadow.distance, 0, 30) &&
          typeof shadow.color === "string" &&
          /^#[0-9a-f]{6}$/i.test(shadow.color)
        );
      })()) &&
    (settings.afterimage === undefined ||
      (() => {
        if (
          !settings.afterimage ||
          typeof settings.afterimage !== "object" ||
          Array.isArray(settings.afterimage)
        )
          return false;
        const effect = settings.afterimage as Record<string, unknown>;
        return (
          Object.keys(effect).every((key) =>
            ["spacing", "count"].includes(key),
          ) &&
          number(effect.spacing, 2, 30) &&
          number(effect.count, 1, 4) &&
          Number.isInteger(effect.count)
        );
      })()) &&
    (settings.shake === undefined ||
      (() => {
        if (
          !settings.shake ||
          typeof settings.shake !== "object" ||
          Array.isArray(settings.shake)
        )
          return false;
        const effect = settings.shake as Record<string, unknown>;
        return (
          Object.keys(effect).every((key) =>
            ["amplitude", "count", "angle"].includes(key),
          ) &&
          number(effect.amplitude, 0, 15) &&
          number(effect.count, 1, 4) &&
          Number.isInteger(effect.count) &&
          number(effect.angle, 0, 179)
        );
      })()) &&
    (settings.outerOutlines === undefined ||
      (Array.isArray(settings.outerOutlines) &&
        settings.outerOutlines.length <= 3 &&
        settings.outerOutlines.every((outline: unknown) => {
          if (!outline || typeof outline !== "object" || Array.isArray(outline))
            return false;
          const stroke = outline as Record<string, unknown>;
          return (
            Object.keys(stroke).every((key) =>
              ["color", "width"].includes(key),
            ) &&
            typeof stroke.color === "string" &&
            /^#[0-9a-f]{6}$/i.test(stroke.color) &&
            number(stroke.width, 0, 25)
          );
        }))) &&
    [settings.fill, settings.outline].every(
      (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color),
    ) &&
    typeof settings.family === "string" &&
    [
      "Noto Sans SC",
      "用户拟声字体",
      "Impact, sans-serif",
      "Arial Black, sans-serif",
      "serif",
      "monospace",
      "cursive",
    ].includes(settings.family) &&
    Array.isArray(settings.offsets) &&
    settings.offsets.length <= 32 &&
    settings.offsets.every((offset: unknown) => {
      if (!offset || typeof offset !== "object" || Array.isArray(offset))
        return false;
      const point = offset as Record<string, unknown>;
      return (
        Object.keys(point).every((key) =>
          ["x", "y", "rotation"].includes(key),
        ) &&
        number(point.x, -150, 150) &&
        number(point.y, -150, 150) &&
        number(point.rotation, -70, 70)
      );
    }) &&
    ["outlineGlyphs", "bold", "italic"].every(
      (key) =>
        settings[key] === undefined || typeof settings[key] === "boolean",
    ) &&
    (settings.direction === undefined ||
      ["horizontal", "vertical", "rtl"].includes(settings.direction as string))
  );
}

function letteringLayout(options: LetterOptions) {
  const chars = letteringCharacters(options.text);
  const text = chars.join("");
  const vertical = options.direction === "vertical";
  const rtl = options.direction === "rtl";
  const outlines = letteringOutlines(options);
  const run = options.outlineGlyphs
    ? outlinedTextRun(
        text,
        options.size,
        options.family,
        options.bold ?? true,
        rtl ? "rtl" : "ltr",
        vertical,
      )
    : null;
  const order = [...chars.keys()];
  if (rtl) order.reverse();
  const widths = chars.map((char) => {
    try {
      return bubbleTextWidth(
        char,
        options.size,
        options.family,
        0,
        options.bold ?? true,
      );
    } catch {
      return bubbleTextWidth(char, options.size, "unregistered");
    }
  });
  const groups = new Map<
    number,
    {
      start: number;
      advance: number;
      glyphs: NonNullable<typeof run>["glyphs"];
    }
  >();
  if (run) {
    widths.fill(0);
    for (const glyph of run.glyphs) {
      const group = groups.get(glyph.index);
      if (group) {
        group.advance += glyph.advance;
        group.glyphs.push(glyph);
      } else {
        groups.set(glyph.index, {
          start: glyph.start,
          advance: glyph.advance,
          glyphs: [glyph],
        });
      }
    }
    for (const [index, group] of groups)
      widths[index] = group.advance * run.scale;
  }
  const visibleOrder = run ? order.filter((index) => groups.has(index)) : order;
  const span = visibleOrder.reduce(
    (sum, index) => sum + (vertical ? options.size : widths[index]),
    Math.max(0, visibleOrder.length - 1) * options.spacing,
  );
  let cursor = -span / 2;
  const placements = visibleOrder.map((index, visualIndex) => {
    const advance = vertical ? options.size : widths[index];
    const center = cursor + advance / 2;
    cursor += advance + options.spacing;
    const t = visualIndex - (visibleOrder.length - 1) / 2;
    const offset = options.offsets[index];
    const bend = (t * t * options.bend) / 10;
    return {
      index,
      x: 450 + (vertical ? bend : center) + (offset?.x ?? 0),
      y: 270 + (vertical ? center : bend) + (offset?.y ?? 0),
      rotation:
        (vertical ? -1 : 1) * t * options.bend + (offset?.rotation ?? 0),
      group: groups.get(index),
    };
  });
  return { chars, run, widths, outlines, rtl, placements };
}

export function letteringAfterimageDirections(options: LetterOptions) {
  const placements =
    options.outlineGlyphs === undefined && options.direction === undefined
      ? Array.from(options.text)
          .slice(0, 32)
          .map((_, index, chars) => ({
            index,
            rotation:
              (index - (chars.length - 1) / 2) * options.bend +
              (options.offsets[index]?.rotation ?? 0),
          }))
      : letteringLayout(options).placements;
  return placements.map((placement) => {
    const angle = ((options.rotation + placement.rotation) * Math.PI) / 180;
    const sign = options.direction === "rtl" ? 1 : -1;
    return {
      index: placement.index,
      dx:
        options.direction === "vertical"
          ? Math.sin(angle)
          : sign * Math.cos(angle),
      dy:
        options.direction === "vertical"
          ? -Math.cos(angle)
          : sign * Math.sin(angle),
    };
  });
}

export function letteringBounds(options: LetterOptions, only?: number) {
  const points: [number, number][] = [];
  const rotate = (x: number, y: number, degrees: number): [number, number] => {
    const a = (degrees * Math.PI) / 180;
    return [
      x * Math.cos(a) - y * Math.sin(a),
      x * Math.sin(a) + y * Math.cos(a),
    ];
  };
  const add = (
    x: number,
    y: number,
    cx: number,
    cy: number,
    angle: number,
    italic: boolean,
  ) => {
    const [px, py] = rotate(
      x + (italic ? Math.tan((-12 * Math.PI) / 180) * y : 0),
      y,
      angle,
    );
    const [gx, gy] = rotate(px + cx - 450, py + cy - 250, options.rotation);
    points.push([gx + 450, gy + 250]);
  };
  if (options.outlineGlyphs === undefined && options.direction === undefined) {
    const chars = Array.from(options.text).slice(0, 32);
    chars.forEach((_, index) => {
      if (only !== undefined && index !== only) return;
      const t = index - (chars.length - 1) / 2;
      const offset = options.offsets[index];
      for (const x of [-options.size / 2, options.size / 2])
        for (const y of [-options.size / 2, options.size / 2])
          add(
            x,
            y,
            450 +
              t * (options.size * 0.72 + options.spacing) +
              (offset?.x ?? 0),
            270 + (t * t * options.bend) / 10 + (offset?.y ?? 0),
            t * options.bend + (offset?.rotation ?? 0),
            true,
          );
    });
  } else {
    const layout = letteringLayout(options);
    for (const placement of layout.placements) {
      if (only !== undefined && placement.index !== only) continue;
      const { run } = layout;
      if (run && placement.group) {
        const pad = run.syntheticBold / run.scale / 2;
        for (const glyph of placement.group.glyphs) {
          if (!glyph.bounds) continue;
          for (const bx of [glyph.bounds.minX - pad, glyph.bounds.maxX + pad])
            for (const by of [glyph.bounds.minY - pad, glyph.bounds.maxY + pad])
              add(
                (bx + glyph.x - placement.group.start) * run.scale -
                  layout.widths[placement.index] / 2,
                run.baseline - (by + glyph.y) * run.scale,
                placement.x,
                placement.y,
                placement.rotation,
                options.italic !== false,
              );
        }
      } else {
        for (const x of [
          -layout.widths[placement.index] / 2,
          layout.widths[placement.index] / 2,
        ])
          for (const y of [-options.size / 2, options.size / 2])
            add(
              x,
              y,
              placement.x,
              placement.y,
              placement.rotation,
              options.italic !== false,
            );
      }
    }
  }
  if (!points.length) return null;
  return {
    minX: Math.min(...points.map(([x]) => x)),
    minY: Math.min(...points.map(([, y]) => y)),
    maxX: Math.max(...points.map(([x]) => x)),
    maxY: Math.max(...points.map(([, y]) => y)),
  };
}

export function letteringMarkup(options: LetterOptions, only?: number) {
  const { chars, run, widths, outlines, rtl, placements } =
    letteringLayout(options);
  if (!run && rtl) {
    const text = (fill: string, stroke: string, width: number) => {
      const body = chars
        .map((char, index) => {
          const offset = options.offsets[index];
          const previous = options.offsets[index - 1];
          const visible = only === undefined || only === index;
          return `<tspan data-letter-index="${index}" dx="${(offset?.x ?? 0) - (previous?.x ?? 0)}" dy="${(offset?.y ?? 0) - (previous?.y ?? 0)}" rotate="${offset?.rotation ?? 0}" fill="${visible ? escapeXml(fill) : "none"}" stroke="${visible ? escapeXml(stroke) : "none"}">${escapeXml(char)}</tspan>`;
        })
        .join("");
      return `<text x="450" y="270" text-anchor="middle" dominant-baseline="central" direction="rtl" unicode-bidi="bidi-override" font-family="${escapeXml(options.family)}" font-weight="${options.bold === false ? 400 : 700}" font-style="${options.italic === false ? "normal" : "italic"}" font-size="${options.size}" letter-spacing="${options.spacing}" stroke-width="${width}" paint-order="stroke fill" stroke-linejoin="round">${body}</text>`;
    };
    return `<g transform="rotate(${options.rotation} 450 250)">${outlines.map((stroke) => text("none", stroke.color, stroke.width)).join("")}${text(options.fill, options.outline, options.outlineWidth)}</g>`;
  }
  const body = placements
    .map(({ index, x, y, rotation, group }) => {
      if (only !== undefined && index !== only) return "";
      const content =
        run && group
          ? `<g transform="translate(${-widths[index] / 2} ${run.baseline}) scale(${run.scale} ${-run.scale})">${group.glyphs
              .map((glyph) => {
                const path = (fill: string, stroke: string, width: number) =>
                  `<path d="${glyph.path}" transform="translate(${glyph.x - group.start} ${glyph.y})" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${width / run.scale}" paint-order="stroke fill" stroke-linejoin="round"/>`;
                return (
                  outlines
                    .map((stroke) =>
                      path(
                        "none",
                        stroke.color,
                        stroke.width + run.syntheticBold,
                      ),
                    )
                    .join("") +
                  (!run.syntheticBold || options.outlineWidth > 0
                    ? path(
                        options.fill,
                        options.outline,
                        options.outlineWidth + run.syntheticBold,
                      )
                    : "") +
                  (run.syntheticBold
                    ? path(options.fill, options.fill, run.syntheticBold)
                    : "")
                );
              })
              .join("")}</g>`
          : [
              ...outlines.map((stroke) => ({
                fill: "none",
                color: stroke.color,
                width: stroke.width,
              })),
              {
                fill: options.fill,
                color: options.outline,
                width: options.outlineWidth,
              },
            ]
              .map(
                (stroke) =>
                  `<text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(options.family)}" font-weight="${options.bold === false ? 400 : 700}" font-size="${options.size}" fill="${escapeXml(stroke.fill)}" stroke="${escapeXml(stroke.color)}" stroke-width="${stroke.width}" paint-order="stroke fill" stroke-linejoin="round">${escapeXml(chars[index])}</text>`,
              )
              .join("");
      return `<g data-letter-index="${index}" data-letter-form="${run ? "path" : "text"}" transform="translate(${x} ${y}) rotate(${rotation})"><title>${escapeXml(chars[index])}</title><g${options.italic === false ? "" : ' transform="skewX(-12)"'}>${content}</g></g>`;
    })
    .join("");
  return `<g transform="rotate(${options.rotation} 450 250)">${body}</g>`;
}
