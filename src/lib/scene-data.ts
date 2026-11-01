import { randomFromSeed } from "./random";
import { zh } from "./locale";

export type GeometryKind =
  "box" | "sphere" | "cylinder" | "cone" | "terrain" | "footprint";
export interface SceneObject {
  id: string;
  name: string;
  kind: GeometryKind;
  position: [number, number, number];
  rotation: [number, number, number];
  size: [number, number, number];
  color: string;
  points?: [number, number][];
  terrainSeed?: string;
  terrainHeight?: number;
}
export const roomTypes = [
  "Classroom",
  "Bedroom",
  "Living room",
  "Library",
  "Office",
  "Dungeon",
];
export const worldTypes = [
  "Riverside town",
  "Coastal hillside",
  "City blocks",
  "Skyscrapers",
  "Suburbs",
  "Rural village",
  "Hot spring valley",
  "Castle town",
  "Canal city",
];
export const poseActions = [
  "Stand",
  "Walk",
  "Skip",
  "Run",
  "Jump",
  "Turn",
  "Sit",
  "Punch",
  "Kick",
  "Throw",
  "Fall",
  "Phone",
  "Call",
  "Eat",
  "Drink",
  "Write",
  "Read",
  "Stretch",
  "Lie down",
  "Cry",
  "Angry",
  "Shy",
  "Head in hands",
];

function object(
  id: string,
  name: string,
  kind: GeometryKind,
  position: SceneObject["position"],
  size: SceneObject["size"],
  color: string,
  rotation: SceneObject["rotation"] = [0, 0, 0],
): SceneObject {
  return { id, name: zh(name), kind, position, size, color, rotation };
}
export function makeRoom(
  type: string,
  seed: string,
  width: number,
  depth: number,
  density: number,
): SceneObject[] {
  const random = randomFromSeed(`${seed}:${type}`);
  const result: SceneObject[] = [];
  const add = (
    name: string,
    position: SceneObject["position"],
    size: SceneObject["size"],
    color: string,
  ) =>
    result.push(
      object(`room-${result.length}`, name, "box", position, size, color),
    );
  add("Floor", [0, -0.12, 0], [width, 0.24, depth], "#dbd4c4");
  add("Back wall", [0, 1.6, -depth / 2], [width, 3.2, 0.15], "#ede8de");
  add("Side wall", [-width / 2, 1.6, 0], [0.15, 3.2, depth], "#ede8de");
  for (let z = -depth / 2 + 1.4; z < depth / 2; z += 2) {
    add("Window", [-width / 2 + 0.09, 1.9, z], [0.05, 1.2, 1.3], "#a6c5d5");
    add(
      "Window mullion",
      [-width / 2 + 0.13, 1.9, z],
      [0.05, 1.22, 0.04],
      "#f4f0e5",
    );
  }
  const desk = (x: number, z: number, sx = 1.1, sz = 0.65) => {
    add("Desk top", [x, 0.85, z], [sx, 0.09, sz], "#c3a47a");
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        add(
          "Desk leg",
          [x + dx * (sx / 2 - 0.07), 0.4, z + dz * (sz / 2 - 0.07)],
          [0.05, 0.8, 0.05],
          "#797e86",
        );
  };
  const chair = (x: number, z: number) => {
    add("Chair seat", [x, 0.46, z], [0.46, 0.06, 0.46], "#b98c65");
    add("Chair back", [x, 0.79, z + 0.2], [0.46, 0.6, 0.05], "#b98c65");
    for (const dx of [-0.18, 0.18])
      for (const dz of [-0.18, 0.18])
        add(
          "Chair leg",
          [x + dx, 0.22, z + dz],
          [0.035, 0.44, 0.035],
          "#757b83",
        );
  };
  const shelf = (x: number, z: number) => {
    add("Bookshelf", [x, 1, z], [1.4, 2, 0.45], "#ae9579");
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 7; col++)
        add(
          "Book",
          [x - 0.56 + col * 0.18, 0.25 + row * 0.45, z + 0.25],
          [0.12, 0.28 + random() * 0.1, 0.2],
          ["#8b9b91", "#a48f9d", "#a89578", "#8195a5"][
            Math.floor(random() * 4)
          ],
        );
  };
  if (type === "Classroom") {
    add(
      "Blackboard",
      [0, 1.8, -depth / 2 + 0.13],
      [width * 0.65, 1.2, 0.08],
      "#49645a",
    );
    desk(0, -depth / 2 + 1, 1.6, 0.75);
    const cols = Math.max(1, Math.floor((width - 1) / 1.6));
    const rows = Math.max(1, Math.floor((depth - 2) / 1.8));
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++)
        if (random() <= density / 100) {
          const x = (col - (cols - 1) / 2) * 1.6,
            z = -depth / 2 + 2.5 + row * 1.8;
          desk(x, z);
          chair(x + (random() - 0.5) * 0.1, z + 0.65);
        }
  } else if (type === "Bedroom") {
    add("Bed frame", [-width / 2 + 1.2, 0.25, 0], [1.7, 0.5, 2.5], "#b49a7b");
    add("Mattress", [-width / 2 + 1.2, 0.58, 0], [1.6, 0.22, 2.4], "#eee9de");
    add(
      "Blanket",
      [-width / 2 + 1.2, 0.72, 0.35],
      [1.63, 0.1, 1.65],
      "#a0b6b0",
    );
    add("Pillow", [-width / 2 + 1.2, 0.77, -0.8], [1, 0.18, 0.45], "#f8f2e7");
    desk(width / 2 - 1.1, -depth / 2 + 0.7, 1.7);
    chair(width / 2 - 1.1, -depth / 2 + 1.5);
    shelf(width / 2 - 1.1, depth / 2 - 0.4);
  } else if (type === "Living room") {
    add("Rug", [0, 0.025, 0], [width * 0.6, 0.025, depth * 0.6], "#c4b8cb");
    add("Sofa", [-width / 2 + 0.9, 0.4, 0], [1.2, 0.8, 2.8], "#94a9a0");
    add("Sofa back", [-width / 2 + 0.4, 0.85, 0], [0.25, 0.9, 2.8], "#94a9a0");
    desk(0.5, 0, 1.4, 1);
    add("TV stand", [width / 2 - 0.5, 0.4, 0], [0.7, 0.8, 2], "#b6a18a");
    add("Television", [width / 2 - 0.6, 1.35, 0], [0.1, 1.1, 1.8], "#333944");
  } else if (type === "Library") {
    for (let x = -width / 2 + 1.2; x < width / 2; x += 2.1)
      for (let z = -depth / 2 + 0.8; z < depth / 2 - 1.5; z += 2.1)
        if (random() < density / 100) shelf(x, z);
    desk(0, depth / 2 - 1, 2.4);
    chair(-0.6, depth / 2 - 0.3);
    chair(0.6, depth / 2 - 0.3);
  } else if (type === "Office") {
    for (let x = -width / 2 + 1.3; x < width / 2 - 0.6; x += 2)
      for (let z = -depth / 2 + 1; z < depth / 2 - 1; z += 2)
        if (random() < density / 100) {
          desk(x, z, 1.5);
          chair(x, z + 0.7);
          add("Monitor", [x, 1.2, z - 0.12], [0.75, 0.5, 0.08], "#353c47");
        }
  } else {
    result[0].color = "#777b7e";
    result[1].color = "#a0a09b";
    result[2].color = "#a0a09b";
    for (const x of [-width / 2 + 0.5, width / 2 - 0.5])
      for (const z of [-depth / 2 + 1, depth / 2 - 1])
        add("Stone pillar", [x, 1.6, z], [0.6, 3.2, 0.6], "#888d8c");
    add("Treasure chest", [0, 0.4, -depth / 2 + 1], [1.5, 0.8, 0.8], "#ad8d48");
    add(
      "Chest band",
      [0, 0.42, -depth / 2 + 0.58],
      [0.16, 0.6, 0.05],
      "#d5bc71",
    );
    for (let i = 0; i < density / 8; i++)
      add(
        "Crate",
        [(random() - 0.5) * (width - 2), 0.35, (random() - 0.5) * (depth - 2)],
        [0.7, 0.7, 0.7],
        "#88735b",
      );
  }
  return result;
}

export function terrainElevation(
  x: number,
  z: number,
  height: number,
  seed: string,
) {
  const random = randomFromSeed(seed);
  const phase = random() * Math.PI * 2;
  return (
    height *
    (Math.sin(x * 0.11 + phase) * Math.cos(z * 0.09) * 0.6 +
      Math.sin(x * 0.23 - z * 0.13) * 0.2)
  );
}
export function makeWorld(
  type: string,
  seed: string,
  density: number,
  hill: number,
): SceneObject[] {
  const random = randomFromSeed(`${seed}:${type}`);
  const result: SceneObject[] = [];
  const water = [
    "Riverside town",
    "Coastal hillside",
    "Hot spring valley",
    "Castle town",
    "Canal city",
  ].includes(type);
  const height = ["City blocks", "Skyscrapers", "Canal city"].includes(type)
    ? 0
    : hill;
  result.push({
    ...object(
      "terrain",
      "Landscape",
      "terrain",
      [0, -0.15, 0],
      [70, 1, 70],
      "#a8b99a",
    ),
    terrainSeed: seed,
    terrainHeight: height,
  });
  if (water)
    result.push(
      object(
        "water",
        "River / sea",
        "box",
        type === "Coastal hillside" ? [0, -0.3, 25] : [0, -0.3, 0],
        type === "Coastal hillside" ? [70, 0.2, 24] : [8, 0.2, 70],
        "#8fb6c9",
      ),
    );
  const step = type === "Rural village" ? 9 : 6;
  for (let x = -27; x <= 27; x += step)
    for (let z = -27; z <= 27; z += step) {
      if (
        (water && Math.abs(x) < 6 && type !== "Coastal hillside") ||
        (type === "Coastal hillside" && z > 12)
      )
        continue;
      if (random() > density / 100) continue;
      const tall =
        type === "Skyscrapers"
          ? 5 + random() * 19
          : type === "City blocks"
            ? 3 + random() * 8
            : 1.6 + random() * 3.5;
      const color = ["#d9d0bd", "#b8c2c2", "#c5b6b0", "#d0c8b7"][
        Math.floor(random() * 4)
      ];
      const y = terrainElevation(x, z, height, seed);
      result.push(
        object(
          `building-${result.length}`,
          "Building",
          "box",
          [x + (random() - 0.5) * 0.7, y + tall / 2, z],
          [2 + random() * 1.4, tall, 2 + random() * 1.6],
          color,
        ),
      );
      if (!["Skyscrapers", "City blocks"].includes(type))
        result.push(
          object(
            `roof-${result.length}`,
            "Roof",
            "cone",
            [x, y + tall + 0.6, z],
            [2.4, 1.5, 2.4],
            type === "Canal city" ? "#b97760" : "#7f8e93",
            [0, Math.PI / 4, 0],
          ),
        );
      else {
        for (let floor = 1; floor < tall; floor += 1.3) {
          result.push(
            object(
              `window-${result.length}`,
              "Window band",
              "box",
              [x, y + floor, z + 1.82],
              [1.7, 0.45, 0.025],
              "#859eab",
            ),
          );
        }
      }
    }
  for (let x = -30; x <= 30; x += step) {
    result.push(
      object(
        `road-${x}`,
        "Street",
        "box",
        [x - step / 2, -0.03, 0],
        [1.5, 0.05, 65],
        "#c8c6bc",
      ),
    );
    result.push(
      object(
        `crossroad-${x}`,
        "Cross street",
        "box",
        [0, -0.02, x - step / 2],
        [65, 0.05, 1.5],
        "#c8c6bc",
      ),
    );
  }
  for (let i = 0; i < 32; i++) {
    const x = (random() - 0.5) * 65,
      z = (random() - 0.5) * 65;
    if (water && Math.abs(x) < 6) continue;
    const y = terrainElevation(x, z, height, seed);
    result.push(
      object(
        `tree-${i}`,
        "Tree crown",
        "sphere",
        [x, y + 2, z],
        [1.3, 1.8, 1.3],
        "#6e987d",
      ),
    );
    result.push(
      object(
        `trunk-${i}`,
        "Tree trunk",
        "cylinder",
        [x, y + 0.7, z],
        [0.15, 1.4, 0.15],
        "#89715c",
      ),
    );
  }
  if (type === "Castle town")
    for (let level = 0; level < 4; level++) {
      result.push(
        object(
          `castle-${level}`,
          "Castle keep",
          "box",
          [14, 2 + level * 2, 0],
          [8 - level * 1.6, 2, 8 - level * 1.6],
          "#eeede4",
        ),
      );
      result.push(
        object(
          `castle-roof-${level}`,
          "Castle roof",
          "cone",
          [14, 3.2 + level * 2, 0],
          [6.8 - level, 1.8, 6.8 - level],
          "#586f77",
          [0, Math.PI / 4, 0],
        ),
      );
    }
  return result;
}

type Joint = [number, number, number];
export function makePose(
  action: string,
  phase: number,
  energy: number,
  lean: number,
  seed: string,
): SceneObject[] {
  const random = randomFromSeed(seed);
  const t = (phase / 100) * Math.PI * 2;
  const e = energy / 100;
  const swing = Math.sin(t) * e;
  const baseY =
    action === "Jump"
      ? 0.4 + Math.abs(Math.sin(t)) * 0.8
      : action === "Sit"
        ? -0.55
        : action === "Lie down" || action === "Fall"
          ? -0.85
          : 0;
  const leanX = (lean / 100) * 0.7;
  const hip: Joint = [leanX, 1.05 + baseY, 0];
  const neck: Joint = [leanX * 1.5, 1.93 + baseY, 0];
  const head: Joint = [leanX * 1.7, 2.2 + baseY, 0];
  const ls: Joint = [neck[0] - 0.27, neck[1] - 0.12, 0],
    rs: Joint = [neck[0] + 0.27, neck[1] - 0.12, 0];
  let le: Joint = [ls[0] - 0.15, 1.45 + baseY, 0.08],
    re: Joint = [rs[0] + 0.15, 1.45 + baseY, -0.08];
  let lh: Joint = [ls[0] - 0.08, 1.1 + baseY, 0.1],
    rh: Joint = [rs[0] + 0.08, 1.1 + baseY, -0.1];
  let lk: Joint = [hip[0] - 0.17, 0.55 + baseY, 0],
    rk: Joint = [hip[0] + 0.17, 0.55 + baseY, 0];
  let lf: Joint = [hip[0] - 0.22, 0.07, 0.08],
    rf: Joint = [hip[0] + 0.22, 0.07, 0.08];
  if (["Walk", "Run", "Skip"].includes(action)) {
    const amplitude = action === "Run" ? 0.75 : 0.45;
    lk = [
      hip[0] - 0.18,
      0.6 + baseY + Math.max(0, swing) * 0.35,
      swing * amplitude,
    ];
    rk = [
      hip[0] + 0.18,
      0.6 + baseY + Math.max(0, -swing) * 0.35,
      -swing * amplitude,
    ];
    lf = [
      hip[0] - 0.2,
      0.08 + Math.max(0, swing) * 0.4,
      swing * amplitude * 1.3,
    ];
    rf = [
      hip[0] + 0.2,
      0.08 + Math.max(0, -swing) * 0.4,
      -swing * amplitude * 1.3,
    ];
    le = [ls[0] - 0.1, 1.5 + baseY, -swing * 0.5];
    re = [rs[0] + 0.1, 1.5 + baseY, swing * 0.5];
    lh = [ls[0], 1.5 + baseY, -swing * 0.9];
    rh = [rs[0], 1.5 + baseY, swing * 0.9];
  } else if (action === "Sit") {
    lk = [-0.2, 0.55, 0.55];
    rk = [0.2, 0.55, 0.55];
    lf = [-0.2, 0.06, 0.6];
    rf = [0.2, 0.06, 0.6];
    lh = [-0.2, 0.7, 0.4];
    rh = [0.2, 0.7, 0.4];
  } else if (action === "Kick") {
    rk = [0.2, 1.1, 0.55];
    rf = [0.2, 1.1 + e * 0.4, 1.1];
    rh = [0.5, 1.9, -0.2];
  } else if (["Jump", "Stretch", "Throw"].includes(action)) {
    le = [-0.55, 2.05 + baseY, -0.1];
    re = [0.55, 2.05 + baseY, -0.1];
    lh = [-0.5, 2.55 + baseY, 0.1];
    rh = [0.5, 2.55 + baseY, 0.1];
    if (action === "Throw") {
      lh = [-0.7, 1.7, 0.4];
      rh = [0.4, 2.2, -0.6 + swing];
    }
    if (action === "Jump") {
      lf[1] += baseY;
      rf[1] += baseY;
    }
  } else if (action === "Punch") {
    re = [0.3, 1.7, 0.45];
    rh = [0.3, 1.7, 0.95 + e * 0.2];
    le = [-0.4, 1.4, 0.2];
    lh = [-0.15, 1.8, 0.3];
  } else if (
    ["Phone", "Call", "Eat", "Drink", "Write", "Read"].includes(action)
  ) {
    le = [-0.4, 1.4, 0.25];
    re = [0.4, 1.4, 0.25];
    lh = [-0.13, 1.75, 0.45];
    rh = [0.13, 1.75, 0.45];
    if (action === "Call") rh = [0.23, 2.15, 0.12];
    if (action === "Drink" || action === "Eat") rh = [0.05, 2.05, 0.25];
    if (action === "Write") {
      rh = [0.25, 1.35, 0.65];
      lh = [-0.25, 1.3, 0.65];
    }
  } else if (action === "Cry" || action === "Head in hands") {
    le = [-0.55, 1.7, 0.3];
    re = [0.55, 1.7, 0.3];
    lh = [-0.17, 2.12, 0.2];
    rh = [0.17, 2.12, 0.2];
    head[1] -= 0.1;
    head[2] += 0.15;
  } else if (action === "Angry") {
    le = [-0.6, 1.4, 0];
    re = [0.6, 1.4, 0];
    lh = [-0.2, 1.2, 0];
    rh = [0.2, 1.2, 0];
  } else if (action === "Shy") {
    lh = [-0.07, 1.25, 0.3];
    rh = [0.07, 1.25, 0.3];
    head[2] += 0.12;
  } else if (action === "Turn") {
    head[0] += 0.2;
    head[2] -= 0.15;
    rh[2] -= 0.3;
  } else if (action === "Lie down" || action === "Fall") {
    neck[0] += 0.8;
    neck[1] = 0.35;
    head[0] += 1.1;
    head[1] = 0.4;
    ls[0] += 0.8;
    rs[0] += 0.8;
    ls[1] = rs[1] = 0.35;
    le = [0.7, 0.2, -0.4];
    re = [1.1, 0.2, 0.4];
    lh = [0.3, 0.15, -0.5];
    rh = [0.8, 0.15, 0.6];
    lk = [-0.4, 0.18, 0];
    rk = [-0.4, 0.2, 0.3];
    lf = [-0.95, 0.15, 0];
    rf = [-0.9, 0.15, 0.35];
  }
  const objects: SceneObject[] = [];
  const sphere = (name: string, p: Joint, r: number) =>
    objects.push(
      object(
        `pose-${objects.length}`,
        name,
        "sphere",
        p,
        [r, r, r],
        name === "Head" ? "#e5d4bd" : "#b2bec5",
      ),
    );
  const limb = (name: string, a: Joint, b: Joint, radius: number) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    objects.push(
      object(
        `pose-${objects.length}`,
        name,
        "cylinder",
        [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
        [radius, Math.hypot(dx, dy, dz), radius],
        "#d9c8b2",
        [Math.atan2(dz, Math.hypot(dx, dy)), 0, Math.atan2(-dx, dy)],
      ),
    );
  };
  sphere("Head", head, 0.2);
  limb("Neck", neck, head, 0.07);
  limb("Torso", hip, neck, 0.22);
  const leftHip: Joint = [hip[0] - 0.15, hip[1], hip[2]],
    rightHip: Joint = [hip[0] + 0.15, hip[1], hip[2]];
  for (const [name, a, b, r] of [
    ["Left upper arm", ls, le, 0.07],
    ["Left forearm", le, lh, 0.06],
    ["Right upper arm", rs, re, 0.07],
    ["Right forearm", re, rh, 0.06],
    ["Left thigh", leftHip, lk, 0.1],
    ["Left calf", lk, lf, 0.075],
    ["Right thigh", rightHip, rk, 0.1],
    ["Right calf", rk, rf, 0.075],
  ] as [string, Joint, Joint, number][])
    limb(name, a, b, r);
  for (const [name, point] of [
    ["Shoulder L", ls],
    ["Shoulder R", rs],
    ["Elbow L", le],
    ["Elbow R", re],
    ["Hand L", lh],
    ["Hand R", rh],
    ["Knee L", lk],
    ["Knee R", rk],
    ["Hip L", leftHip],
    ["Hip R", rightHip],
  ] as [string, Joint][])
    sphere(name, point, 0.085 + random() * 0.008);
  if (action === "Phone" || action === "Call")
    objects.push(
      object(
        "prop-phone",
        "Phone",
        "box",
        [rh[0], rh[1], rh[2] + 0.07],
        [0.13, 0.22, 0.025],
        "#374350",
      ),
    );
  if (action === "Read")
    objects.push(
      object(
        "prop-book",
        "Book",
        "box",
        [0, 1.75, 0.5],
        [0.45, 0.06, 0.32],
        "#8fa89b",
      ),
    );
  if (action === "Drink")
    objects.push(
      object(
        "prop-cup",
        "Cup",
        "cylinder",
        [rh[0], rh[1], rh[2] + 0.07],
        [0.08, 0.18, 0.08],
        "#b5d1d6",
      ),
    );
  return objects;
}

export interface OsmElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}
export function osmBuildings(
  elements: OsmElement[],
  latitude: number,
  longitude: number,
): SceneObject[] {
  const metersLat = 111320,
    metersLon = metersLat * Math.cos((latitude * Math.PI) / 180);
  const buildings: SceneObject[] = [];
  for (const element of elements) {
    if (
      !element.geometry ||
      element.geometry.length < 3 ||
      !element.tags?.building
    )
      continue;
    const points: [number, number][] = element.geometry.map((point) => [
      (point.lon - longitude) * metersLon,
      -(point.lat - latitude) * metersLat,
    ]);
    if (
      points.some(
        ([x, z]) =>
          !Number.isFinite(x) ||
          !Number.isFinite(z) ||
          Math.abs(x) > 2000 ||
          Math.abs(z) > 2000,
      )
    )
      continue;
    const center = points.reduce(
      ([x, z], [px, pz]) => [x + px / points.length, z + pz / points.length],
      [0, 0],
    );
    const heightTag = Number.parseFloat(element.tags.height ?? "");
    const levels = Number.parseFloat(element.tags["building:levels"] ?? "3");
    const h = Math.max(
      2,
      Math.min(
        300,
        Number.isFinite(heightTag)
          ? heightTag
          : Number.isFinite(levels)
            ? levels * 3
            : 9,
      ),
    );
    buildings.push({
      ...object(
        `osm-${element.id}`,
        element.tags.name ?? "OSM building",
        "footprint",
        [center[0], 0, center[1]],
        [1, h, 1],
        "#c7c4b9",
      ),
      points: points.map(([x, z]) => [x - center[0], z - center[1]]),
    });
    if (buildings.length >= 500) break;
  }
  return buildings;
}
