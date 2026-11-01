export const motionPatterns = [
  "Sway",
  "Flutter",
  "Jelly",
  "Breathe",
  "Heartbeat",
  "Bounce",
  "Float",
  "Shake",
  "Tremble",
  "Ripple",
  "Wave",
  "Flame",
  "Underwater",
  "Pendulum",
  "Twist",
  "Rotate",
  "Look around",
  "Tail",
  "Spring",
  "Still",
  "Spin",
];
export interface MotionLayer {
  name?: string;
  muted?: boolean;
  pattern: string;
  amplitude: number;
  speed: number;
  reverse?: boolean;
  direction: number;
  phase?: number;
  pivot?: [number, number];
  root?: number;
  blur?: number;
  outward?: boolean;
  parent?: number;
  physics?: number;
  stiffness?: number;
  damping?: number;
  gaze?: number;
}
export interface WiggleProject {
  version: 1;
  image: string;
  masks: string[];
  layers: MotionLayer[];
  fixedMask?: string;
  fixedBlur?: number;
  global?: MotionSettings;
}

const presetRecipes: [string, string, number, number, number?][] = [
  ["轻颤", "Tremble", 2, 3],
  ["发抖", "Shake", 4, 3.5],
  ["剧烈抖动", "Shake", 9, 5],
  ["微微波动", "Ripple", 3, 0.8],
  ["轻轻摇摆", "Sway", 8, 1],
  ["悬浮", "Float", 8, 0.8],
  ["绕圈", "Rotate", 10, 1],
  ["弹簧回弹", "Spring", 12, 2],
  ["软弹", "Bounce", 10, 1.2],
  ["软糖", "Jelly", 10, 2],
  ["蹦跳", "Bounce", 22, 2],
  ["呼吸", "Breathe", 4, 0.8],
  ["心跳", "Heartbeat", 5, 1.2],
  ["心怦怦跳", "Heartbeat", 12, 2.5],
  ["东张西望", "Look around", 7, 0.7],
  ["抽动", "Tremble", 12, 1.5],
  ["随风飘动", "Wave", 9, 1.2],
  ["微风", "Flutter", 4, 0.7],
  ["旗帜飘扬", "Flutter", 14, 2.2],
  ["轻柔漂浮", "Float", 4, 0.4],
  ["钟摆", "Pendulum", 16, 1.2],
  ["尾巴", "Tail", 13, 1.5],
  ["呆毛", "Sway", 12, 2.5],
  ["柔软扭动", "Twist", 6, 1.1],
  ["热浪", "Wave", 4, 2, 90],
  ["水下", "Underwater", 8, 0.8],
  ["火焰", "Flame", 12, 2.2],
  ["水波纹", "Ripple", 8, 1.3],
  ["漩涡", "Twist", 15, 1.5],
  ["旋转", "Spin", 0, 0.6],
  ["静止", "Still", 0, 1],
];

export const motionPresets = presetRecipes.map(
  ([label, pattern, amplitude, speed, direction = 0]) => ({
    label,
    settings: {
      pattern,
      amplitude,
      speed,
      direction,
      blur: amplitude * 2,
      outward: amplitude > 0,
      physics: pattern === "Spring" ? 1 : pattern === "Jelly" ? 0.6 : 0,
      gaze: pattern === "Look around" ? 20 : 0,
    } satisfies MotionLayer,
  }),
);

export interface MotionSettings {
  strength: number;
  timeScale: number;
  loopSync: boolean;
  loopLength: number;
  inertia?: number;
  maxOffset?: number;
  overlay?: number;
  overlayMode?: "raw" | "effective";
  dimOthers?: boolean;
  bg?: "checker" | "solid" | "transparent";
  bgColor?: string;
  pixelArt?: boolean;
  lookMode?: "mouse" | "auto" | "off";
  lookCenter?: [number, number];
  lookRange?: number;
}

export const defaultMotionSettings: MotionSettings = {
  strength: 1,
  timeScale: 1,
  loopSync: false,
  loopLength: 2,
  inertia: 1,
};

export function validMotionSettings(input: unknown): input is MotionSettings {
  if (!input || typeof input !== "object") return false;
  const settings = input as MotionSettings;
  return (
    Number.isFinite(settings.strength) &&
    settings.strength >= 0 &&
    settings.strength <= 3 &&
    Number.isFinite(settings.timeScale) &&
    settings.timeScale >= 0 &&
    settings.timeScale <= 4 &&
    typeof settings.loopSync === "boolean" &&
    Number.isFinite(settings.loopLength) &&
    settings.loopLength >= 0.5 &&
    settings.loopLength <= 30 &&
    Number.isInteger(settings.loopLength * 2) &&
    (settings.maxOffset === undefined ||
      (Number.isFinite(settings.maxOffset) &&
        settings.maxOffset >= 0 &&
        settings.maxOffset <= 2048)) &&
    (settings.overlay === undefined ||
      (Number.isFinite(settings.overlay) &&
        settings.overlay >= 0 &&
        settings.overlay <= 1)) &&
    (settings.overlayMode === undefined ||
      ["raw", "effective"].includes(settings.overlayMode)) &&
    (settings.dimOthers === undefined ||
      typeof settings.dimOthers === "boolean") &&
    (settings.bg === undefined ||
      ["checker", "solid", "transparent"].includes(settings.bg)) &&
    (settings.bgColor === undefined ||
      (typeof settings.bgColor === "string" &&
        /^#[0-9a-f]{6}$/i.test(settings.bgColor))) &&
    (settings.pixelArt === undefined ||
      typeof settings.pixelArt === "boolean") &&
    (settings.lookMode === undefined ||
      ["mouse", "auto", "off"].includes(settings.lookMode)) &&
    (settings.lookCenter === undefined ||
      (Array.isArray(settings.lookCenter) &&
        settings.lookCenter.length === 2 &&
        settings.lookCenter.every(
          (value) => Number.isFinite(value) && value >= 0 && value <= 1,
        ))) &&
    (settings.lookRange === undefined ||
      (Number.isFinite(settings.lookRange) &&
        settings.lookRange >= 1 &&
        settings.lookRange <= 2048)) &&
    (settings.inertia === undefined ||
      (Number.isFinite(settings.inertia) &&
        settings.inertia >= 0 &&
        settings.inertia <= 2))
  );
}

export interface MotionDynamics {
  offsets?: [number, number][];
  gaze?: [number, number];
}

export function validMotionLayer(input: unknown): input is MotionLayer {
  if (!input || typeof input !== "object") return false;
  const layer = input as MotionLayer;
  const inRange = (n: unknown, min: number, max: number) =>
    typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
  return (
    (layer.name === undefined ||
      (typeof layer.name === "string" && layer.name.length <= 80)) &&
    (layer.muted === undefined || typeof layer.muted === "boolean") &&
    motionPatterns.includes(layer.pattern) &&
    inRange(layer.amplitude, 0, 200) &&
    inRange(layer.speed, 0.2, 6) &&
    (layer.reverse === undefined || typeof layer.reverse === "boolean") &&
    inRange(layer.direction, -180, 180) &&
    (layer.phase === undefined || inRange(layer.phase, 0, 1)) &&
    (layer.root === undefined || inRange(layer.root, 0, 2048)) &&
    (layer.blur === undefined || inRange(layer.blur, 0, 128)) &&
    (layer.outward === undefined || typeof layer.outward === "boolean") &&
    (layer.parent === undefined ||
      (Number.isInteger(layer.parent) && inRange(layer.parent, -1, 8))) &&
    (layer.physics === undefined || inRange(layer.physics, 0, 2)) &&
    (layer.stiffness === undefined || inRange(layer.stiffness, 1, 400)) &&
    (layer.damping === undefined || inRange(layer.damping, 0.1, 40)) &&
    (layer.gaze === undefined || inRange(layer.gaze, -100, 100)) &&
    (layer.pivot === undefined ||
      (Array.isArray(layer.pivot) &&
        layer.pivot.length === 2 &&
        layer.pivot.every((n) => inRange(n, 0, 1))))
  );
}

export function validParents(layers: MotionLayer[]) {
  return layers.every((_, index) => {
    const seen = new Set<number>([index]);
    let parent = layers[index].parent ?? -1;
    while (parent !== -1) {
      if (
        !Number.isInteger(parent) ||
        parent < 0 ||
        parent >= layers.length ||
        seen.has(parent)
      )
        return false;
      seen.add(parent);
      parent = layers[parent].parent ?? -1;
    }
    return true;
  });
}

export interface SpringState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
export function limitSpring(state: SpringState, maximum?: number) {
  if (maximum === undefined) return;
  if (maximum === 0) {
    state.x = state.y = state.vx = state.vy = 0;
    return;
  }
  const length = Math.hypot(state.x, state.y);
  if (length <= maximum) return;
  const nx = state.x / length,
    ny = state.y / length;
  state.x = nx * maximum;
  state.y = ny * maximum;
  const outward = Math.max(0, state.vx * nx + state.vy * ny);
  state.vx -= outward * nx;
  state.vy -= outward * ny;
}

export function stepSpring(
  state: SpringState,
  layer: MotionLayer,
  delta: number,
  acceleration: [number, number] = [0, 0],
  maximum?: number,
) {
  if (!(layer.physics ?? 0)) {
    state.x = state.y = state.vx = state.vy = 0;
    return;
  }
  const duration = Math.max(0, Math.min(0.1, delta));
  limitSpring(state, maximum);
  const count = Math.max(1, Math.ceil(duration * 120)),
    dt = duration / count;
  for (let i = 0; i < count; i++) {
    state.vx +=
      (-state.x * (layer.stiffness ?? 80) -
        state.vx * (layer.damping ?? 8) -
        acceleration[0] * (layer.physics ?? 0)) *
      dt;
    state.vy +=
      (-state.y * (layer.stiffness ?? 80) -
        state.vy * (layer.damping ?? 8) -
        acceleration[1] * (layer.physics ?? 0)) *
      dt;
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    limitSpring(state, maximum);
  }
}

export function motionOffset(
  pattern: string,
  time: number,
  x: number,
  y: number,
  loopAngle = 0,
  phase = 0,
): [number, number] {
  const angle = (frequency = 1) =>
    loopAngle > 0
      ? (time *
          Math.max(1, Math.round((frequency * loopAngle) / (Math.PI * 2))) *
          Math.PI *
          2) /
          loopAngle +
        phase * frequency
      : (time + phase) * frequency;
  const t = angle(),
    s = Math.sin(t),
    c = Math.cos(t);
  switch (pattern) {
    case "Flutter":
      return [Math.sin(angle(2) - y * 8) * y, Math.cos(t - x * 6) * 0.15];
    case "Jelly":
      return [s * x * 0.6, -s * y * 0.5];
    case "Breathe":
      return [s * x * 0.25, s * y * 0.3];
    case "Heartbeat": {
      const beat = Math.pow(Math.max(0, Math.sin(angle(2))), 8);
      return [x * beat * 0.6, y * beat * 0.6];
    }
    case "Bounce":
      return [0, -Math.abs(s)];
    case "Float":
      return [s * 0.3, c * 0.5];
    case "Shake":
      return [Math.sin(angle(16)), Math.cos(angle(13)) * 0.25];
    case "Tremble":
      return [Math.sin(angle(29)) * 0.3, Math.sin(angle(31)) * 0.3];
    case "Ripple": {
      const distance = Math.hypot(x, y);
      return [
        Math.sin(distance * 16 - angle(3)) * x * 0.3,
        Math.sin(distance * 16 - angle(3)) * y * 0.3,
      ];
    }
    case "Wave":
      return [Math.sin(t - y * 8) * 0.5, Math.cos(t - x * 7) * 0.25];
    case "Flame":
      return [
        Math.sin(angle(3) + y * 10) * (0.8 - y * 0.5),
        Math.sin(angle(4) + x * 8) * 0.3,
      ];
    case "Underwater":
      return [Math.sin(t + y * 5) * 0.5, Math.cos(angle(0.7) + x * 4) * 0.3];
    case "Pendulum":
      return [s * (y + 1) * 0.5, (1 - c) * 0.1];
    case "Twist":
      return [-y * s * 0.6, x * s * 0.6];
    case "Rotate":
      return [(x * c - y * s - x) * 0.6, (x * s + y * c - y) * 0.6];
    case "Spin":
      return [x - (x * c + y * s), y - (-x * s + y * c)];
    case "Look around":
      return [Math.sin(angle(0.6)) * 0.5, Math.sin(angle(0.9)) * 0.2];
    case "Tail":
      return [Math.sin(t - y * 4) * (y + 1) * 0.6, 0];
    case "Spring": {
      const spring =
        Math.sin(t * 3) *
        Math.exp(-(((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) * 0.4);
      return [spring * 0.6, spring * 0.3];
    }
    case "Still":
      return [0, 0];
    default:
      return [s * (y + 1) * 0.5, 0];
  }
}

export function mouseGazeTarget(
  point: [number, number],
  width: number,
  height: number,
  settings: MotionSettings,
): [number, number] {
  if (settings.lookMode === "off" || settings.lookMode === "auto")
    return [0, 0];
  if (!settings.lookCenter && settings.lookRange === undefined)
    return [
      Math.max(-1, Math.min(1, (point[0] / width) * 2 - 1)),
      Math.max(-1, Math.min(1, (point[1] / height) * 2 - 1)),
    ];
  const center = settings.lookCenter ?? [0.5, 0.5];
  const dx = point[0] - center[0] * width,
    dy = point[1] - center[1] * height;
  const distance = Math.max(
    settings.lookRange ?? Math.min(width, height) / 2,
    Math.hypot(dx, dy),
  );
  return [dx / distance, dy / distance];
}

export function automaticGaze(
  time: number,
  settings: MotionSettings,
): [number, number] {
  if (settings.lookMode !== "auto") return [0, 0];
  const period = settings.loopSync
    ? settings.loopLength * settings.timeScale
    : 0;
  const scaledTime = time * settings.timeScale;
  const clock =
    period > 0 ? ((scaledTime % period) + period) % period : scaledTime;
  return motionOffset("Look around", clock, 0, 0, period);
}

export function renderMotion(
  source: Uint8ClampedArray,
  masks: Uint8ClampedArray[],
  layers: MotionLayer[],
  width: number,
  height: number,
  time: number,
  output: Uint8ClampedArray,
  dynamics: MotionDynamics = {},
  settings: MotionSettings = defaultMotionSettings,
) {
  if (!settings.strength) {
    output.set(source);
    return;
  }
  const period = settings.loopSync
    ? settings.loopLength * settings.timeScale
    : 0;
  const scaledTime = time * settings.timeScale;
  const clock =
    period > 0 ? ((scaledTime % period) + period) % period : scaledTime;
  const times = layers.map(
    (layer) => clock * layer.speed * (layer.reverse ? -1 : 1),
  );
  const periods = layers.map((layer) => period * layer.speed);
  const phases = layers.map((layer) => (layer.phase ?? 0) * Math.PI * 2);
  const rotations = layers.map((layer) => [
    Math.cos((layer.direction * Math.PI) / 180),
    Math.sin((layer.direction * Math.PI) / 180),
  ]);
  const pivots = layers.map((layer) => layer.pivot ?? [0.5, 0.5]);
  const spinScale = Math.min(width, height) / 2;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      let dx = 0,
        dy = 0;
      let spinCovered = false;
      for (let i = 0; i < layers.length; i++) {
        const weight = (masks[i]?.[index] ?? 0) / 255;
        if (!weight) continue;
        const layer = layers[i],
          pivot = pivots[i],
          spin = layer.pattern === "Spin";
        spinCovered ||= spin;
        const [mx, my] = motionOffset(
          layers[i].pattern,
          times[i],
          (x - pivot[0] * width) / (spin ? spinScale : width / 2),
          (y - pivot[1] * height) / (spin ? spinScale : height / 2),
          periods[i],
          phases[i],
        );
        const distance = Math.hypot(
          x - pivot[0] * width,
          y - pivot[1] * height,
        );
        const t = layer.root ? Math.min(1, distance / layer.root) : 1;
        const strength = weight * t * t * (3 - 2 * t) * settings.strength;
        dx +=
          ((spin
            ? mx * spinScale
            : (mx * rotations[i][0] - my * rotations[i][1]) * layer.amplitude) +
            (dynamics.offsets?.[i]?.[0] ?? 0) +
            (dynamics.gaze?.[0] ?? 0) * (layer.gaze ?? 0)) *
          strength;
        dy +=
          ((spin
            ? my * spinScale
            : (mx * rotations[i][1] + my * rotations[i][0]) * layer.amplitude) +
            (dynamics.offsets?.[i]?.[1] ?? 0) +
            (dynamics.gaze?.[1] ?? 0) * (layer.gaze ?? 0)) *
          strength;
      }
      const sampleX = Math.round(x - dx),
        sampleY = Math.round(y - dy);
      const target = index * 4;
      if (
        spinCovered &&
        (sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height)
      ) {
        output.fill(0, target, target + 4);
        continue;
      }
      const sx = Math.max(0, Math.min(width - 1, sampleX));
      const sy = Math.max(0, Math.min(height - 1, sampleY));
      const from = (sy * width + sx) * 4;
      output[target] = source[from];
      output[target + 1] = source[from + 1];
      output[target + 2] = source[from + 2];
      output[target + 3] = source[from + 3];
    }
}
