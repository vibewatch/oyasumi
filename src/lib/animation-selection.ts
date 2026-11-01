export type MaskTarget = "region" | "fixed" | "erase";
export type MaskPoint = [number, number];

export function padMotionImage(
  source: Uint8ClampedArray,
  masks: Uint8ClampedArray[],
  fixed: Uint8ClampedArray,
  width: number,
  height: number,
  padding: number,
) {
  const nextWidth = width + padding * 2,
    nextHeight = height + padding * 2;
  if (
    !Number.isInteger(padding) ||
    padding < 1 ||
    padding > 256 ||
    nextWidth > 2048 ||
    nextHeight > 2048
  )
    throw new Error("留白后最长边不能超过 2048 像素，请减少留白。");
  if (
    source.length !== width * height * 4 ||
    fixed.length !== width * height ||
    masks.some((mask) => mask.length !== width * height)
  )
    throw new Error("蒙版尺寸与图片不一致。");
  const pad = (bytes: Uint8ClampedArray, channels: number) => {
    const result = new Uint8ClampedArray(nextWidth * nextHeight * channels);
    for (let y = 0; y < height; y++)
      result.set(
        bytes.subarray(y * width * channels, (y + 1) * width * channels),
        ((y + padding) * nextWidth + padding) * channels,
      );
    return result;
  };
  return {
    width: nextWidth,
    height: nextHeight,
    source: pad(source, 4),
    masks: masks.map((mask) => pad(mask, 1)),
    fixed: pad(fixed, 1),
  };
}

export function polygonMotionSelection(
  width: number,
  height: number,
  points: MaskPoint[],
) {
  const selection = new Uint8ClampedArray(width * height);
  if (points.length < 3) return selection;
  for (let y = 0; y < height; y++) {
    const crossings: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      if (a[1] > y + 0.5 === b[1] > y + 0.5) continue;
      crossings.push(a[0] + ((y + 0.5 - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2)
      selection.fill(
        255,
        y * width + Math.max(0, Math.min(width, Math.ceil(crossings[i] - 0.5))),
        y * width +
          Math.max(0, Math.min(width, Math.ceil(crossings[i + 1] - 0.5))),
      );
  }
  return selection;
}

export function colorMotionSelection(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  point: MaskPoint,
  tolerance: number,
  contiguous: boolean,
) {
  if (source.length !== width * height * 4)
    throw new Error("颜色选区与图片尺寸不一致。");
  const selection = new Uint8ClampedArray(width * height);
  const x = Math.floor(point[0]),
    y = Math.floor(point[1]);
  if (x < 0 || y < 0 || x >= width || y >= height) return selection;
  const seed = y * width + x;
  const matches = (pixel: number) => {
    const alpha = source[pixel * 4 + 3],
      seedAlpha = source[seed * 4 + 3];
    if (Math.abs(alpha - seedAlpha) > tolerance) return false;
    for (let channel = 0; channel < 3; channel++)
      if (
        Math.abs(
          (source[pixel * 4 + channel] * alpha) / 255 -
            (source[seed * 4 + channel] * seedAlpha) / 255,
        ) > tolerance
      )
        return false;
    return true;
  };
  if (!contiguous) {
    for (let pixel = 0; pixel < selection.length; pixel++)
      if (matches(pixel)) selection[pixel] = 255;
    return selection;
  }
  const visited = new Uint8Array(selection.length);
  const queue = new Int32Array(selection.length);
  let head = 0,
    tail = 1;
  queue[0] = seed;
  visited[seed] = 1;
  while (head < tail) {
    const pixel = queue[head++];
    selection[pixel] = 255;
    const neighbors = [
      pixel % width > 0 ? pixel - 1 : -1,
      pixel % width < width - 1 ? pixel + 1 : -1,
      pixel >= width ? pixel - width : -1,
      pixel < width * (height - 1) ? pixel + width : -1,
    ];
    for (const neighbor of neighbors) {
      if (neighbor < 0 || visited[neighbor]) continue;
      visited[neighbor] = 1;
      if (matches(neighbor)) queue[tail++] = neighbor;
    }
  }
  return selection;
}

export function gradientMotionSelection(
  width: number,
  height: number,
  start: MaskPoint,
  end: MaskPoint,
) {
  const dx = end[0] - start[0],
    dy = end[1] - start[1];
  const length = dx * dx + dy * dy;
  if (length < 1) return null;
  return Uint8ClampedArray.from({ length: width * height }, (_, pixel) =>
    Math.max(
      0,
      Math.min(
        255,
        ((((pixel % width) + 0.5 - start[0]) * dx +
          (Math.floor(pixel / width) + 0.5 - start[1]) * dy) /
          length) *
          255,
      ),
    ),
  );
}

export function applyMotionSelection(
  masks: Uint8ClampedArray[],
  fixed: Uint8ClampedArray,
  selected: number,
  target: MaskTarget,
  selection: Uint8ClampedArray,
  gradient = false,
  overlap = false,
) {
  if (
    !masks[selected] ||
    selection.length !== fixed.length ||
    masks.some((mask) => mask.length !== selection.length)
  )
    throw new Error("选区与运动蒙版不一致。");
  for (let pixel = 0; pixel < selection.length; pixel++) {
    const strength = selection[pixel] / 255;
    if (gradient && target !== "erase") {
      const mask = target === "fixed" ? fixed : masks[selected];
      mask[pixel] *= strength;
    } else if (target === "fixed")
      fixed[pixel] = Math.max(fixed[pixel], selection[pixel]);
    else {
      if (target === "erase" || !overlap) fixed[pixel] *= 1 - strength;
      masks.forEach((mask, index) => {
        if (target === "region" && index === selected)
          mask[pixel] = Math.max(mask[pixel], selection[pixel]);
        else if (target === "erase" || !overlap) mask[pixel] *= 1 - strength;
      });
    }
  }
}
