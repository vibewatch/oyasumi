import { validParents, type MotionLayer } from "./animation";

function boxPass(
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
  vertical: boolean,
  maximum = false,
) {
  const output = new Float32Array(source.length);
  const length = vertical ? height : width,
    lanes = vertical ? width : height;
  const queue = new Int32Array(length);
  for (let lane = 0; lane < lanes; lane++) {
    const at = (index: number) =>
      vertical ? index * width + lane : lane * width + index;
    let sum = 0,
      head = 0,
      tail = 0;
    for (let right = -radius; right < length + radius; right++) {
      if (right >= 0 && right < length) {
        const value = source[at(right)];
        if (maximum) {
          while (tail > head && source[at(queue[tail - 1])] <= value) tail--;
          queue[tail++] = right;
        } else sum += value;
      }
      const expired = right - radius * 2 - 1;
      if (maximum) {
        while (head < tail && queue[head] <= expired) head++;
      } else if (expired >= 0 && expired < length) sum -= source[at(expired)];
      const center = right - radius;
      if (center >= 0 && center < length)
        output[at(center)] = maximum
          ? head < tail
            ? source[at(queue[head])]
            : 0
          : sum / (radius * 2 + 1);
    }
  }
  return output;
}

function soften(
  source: Float32Array,
  width: number,
  height: number,
  blur: number,
  outward: boolean,
) {
  const radius = Math.max(0, Math.round(blur / 2));
  if (!radius) return source;
  let result = source;
  if (outward)
    result = boxPass(
      boxPass(result, width, height, radius, false, true),
      width,
      height,
      radius,
      true,
      true,
    );
  for (let pass = 0; pass < 3; pass++)
    result = boxPass(
      boxPass(result, width, height, radius, false),
      width,
      height,
      radius,
      true,
    );
  return result;
}

export function bakeMotionMasks(
  raw: Uint8ClampedArray[],
  layers: MotionLayer[],
  width: number,
  height: number,
  fixed = new Uint8ClampedArray(width * height),
  fixedBlur = 0,
) {
  const size = width * height;
  if (!validParents(layers))
    throw new Error("父部件关系不能形成循环，也不能引用不存在的区域。");
  if (
    raw.length !== layers.length ||
    raw.some((mask) => mask.length !== size) ||
    fixed.length !== size ||
    !Number.isFinite(fixedBlur) ||
    fixedBlur < 0 ||
    fixedBlur > 128
  )
    throw new Error("蒙版尺寸与图片不一致。");
  const softenedFixed =
    fixedBlur > 0
      ? soften(Float32Array.from(fixed), width, height, fixedBlur, true)
      : fixed;
  return layers.map((layer, index) => {
    if (layer.muted) return new Uint8ClampedArray(size);
    const combined = new Float32Array(size);
    for (let child = 0; child < layers.length; child++) {
      let ancestor = child;
      while (ancestor !== index && ancestor !== -1)
        ancestor = layers[ancestor].parent ?? -1;
      if (ancestor === -1) continue;
      for (let pixel = 0; pixel < size; pixel++)
        combined[pixel] = Math.min(255, combined[pixel] + raw[child][pixel]);
    }
    if (!combined.some((weight) => weight > 0))
      return new Uint8ClampedArray(size);
    const blurred = soften(
      combined,
      width,
      height,
      layer.blur ?? 0,
      layer.outward ?? false,
    );
    return Uint8ClampedArray.from(
      blurred,
      (weight, i) => weight * (1 - Math.max(fixed[i], softenedFixed[i]) / 255),
    );
  });
}

export function packMotionMasks(masks: Uint8ClampedArray[]) {
  if (
    masks.length !== 9 ||
    masks.some((mask) => mask.length !== masks[0].length)
  )
    throw new Error("需要九张尺寸相同的蒙版。");
  return Array.from({ length: 3 }, (_, group) => {
    const bytes = new Uint8Array(masks[0].length * 4);
    for (let pixel = 0; pixel < masks[0].length; pixel++) {
      for (let channel = 0; channel < 3; channel++)
        bytes[pixel * 4 + channel] = masks[group * 3 + channel][pixel];
      bytes[pixel * 4 + 3] = 255;
    }
    return bytes;
  });
}
