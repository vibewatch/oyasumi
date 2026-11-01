import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerBubbleFont } from "../src/lib/bubble-font";
import UPNG from "upng-js";
import { initialLettering } from "../src/lib/lettering";
import {
  letteringImageSize,
  storyLetteringPlacement,
} from "../src/lib/story-lettering";
import { initialBubble } from "../src/lib/bubble-project";
import { bubbleGeometry, bubbleTails } from "../src/lib/bubble-detail";
import {
  initialEffectSettings,
  defaultEffectLayer,
} from "../src/lib/effect-project";
import {
  storyPanelTarget,
  transferStoryPanel,
  validStoryProject,
} from "../src/lib/story-project";
import {
  renderStoryPage,
  storyBalloonPlacement,
  storyEffectMarkup,
  type StorySettings,
} from "../src/lib/story";

const project: StorySettings = {
  script:
    "1P\n甲：第一句［中景］\n乙：第二句［远景］\n2P\n丙：目标对白［特写］",
  seed: "transfer-scene",
  tone: "Everyday",
  cast: 2,
  variant: 3,
  overrides: {},
};
test("lettering snapshots preserve dialogue and actors, replace stable slots, fit without distortion and reject unsafe images", () => {
  const pixels = new Uint8Array(20 * 10 * 4);
  pixels.set([0, 255, 0, 255]);
  const png = new Uint8Array(UPNG.encode([pixels.buffer], 20, 10, 0));
  const image = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  const source = { ...initialLettering, text: "咚<&", family: "用户拟声字体" };
  const original = JSON.stringify(project);
  const next = transferStoryPanel(
    project,
    1,
    0,
    -1,
    { kind: "lettering", value: source, image, sendText: true },
    "sound-a",
  );
  assert.equal(JSON.stringify(project), original);
  assert.equal(next.variant, project.variant);
  assert.equal(next.overrides["1-0"].text, undefined);
  assert.deepEqual(
    storyPanelTarget(next, 1, 0)!.actors,
    storyPanelTarget(project, 1, 0)!.actors,
  );
  assert.equal(next.overrides["1-0"].lettering![0].options.text, source.text);
  const layer = {
    ...next.overrides["1-0"].lettering![0],
    x: 0.3,
    y: 0.4,
    scale: 1.5,
  };
  const target = storyPanelTarget(next, 1, 0)!;
  const placed = storyLetteringPlacement(target.frame, layer)!;
  assert.equal(placed.width / placed.height, 2);
  assert.ok(
    Math.abs(
      placed.x + placed.width / 2 - target.frame.x - target.frame.w * 0.3,
    ) < 1e-8,
  );
  assert.ok(
    Math.abs(
      placed.y + placed.height / 2 - target.frame.y - target.frame.h * 0.4,
    ) < 1e-8,
  );
  next.overrides["1-0"].lettering![0] = layer;
  const replaced = transferStoryPanel(
    next,
    1,
    0,
    0,
    { kind: "lettering", value: source, image, sendText: false },
    "replacement",
  );
  assert.equal(replaced.overrides["1-0"].lettering![0].id, "sound-a");
  assert.equal(replaced.overrides["1-0"].lettering![0].x, 0.3);
  assert.equal(replaced.overrides["1-0"].lettering![0].options.text, "");
  assert.equal(replaced.overrides["1-0"].lettering![0].image, image);
  const svg = renderStoryPage(
    target.page,
    `${project.seed}-3`,
    next.tone,
    next.cast,
    next.overrides,
    1,
  );
  assert.ok(svg.includes(`href="${image}"`));
  assert.ok(svg.includes("咚&lt;&amp;"));
  assert.ok(validStoryProject(JSON.parse(JSON.stringify(next))));
  assert.deepEqual(letteringImageSize(image), { width: 20, height: 10 });
  const badSize = png.slice();
  new DataView(badSize.buffer).setUint32(16, 2000);
  for (const badImage of [
    "javascript:alert(1)",
    "https://example.com/image.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    image.slice(0, -16),
    `data:image/png;base64,${Buffer.from(badSize).toString("base64")}`,
  ]) {
    assert.equal(letteringImageSize(badImage), null);
    assert.throws(
      () =>
        transferStoryPanel(
          project,
          1,
          0,
          -1,
          { kind: "lettering", value: source, image: badImage, sendText: true },
          "bad",
        ),
      /无效/,
    );
  }
  const invalid = structuredClone(next);
  invalid.overrides["1-0"].lettering![0].x = -1;
  assert.equal(validStoryProject(invalid), false);
  let full = next;
  for (let i = 1; i < 8; i++)
    full = transferStoryPanel(
      full,
      1,
      0,
      -1,
      { kind: "lettering", value: source, image, sendText: true },
      `sound-${i}`,
    );
  assert.throws(
    () =>
      transferStoryPanel(
        full,
        1,
        0,
        -1,
        { kind: "lettering", value: source, image, sendText: true },
        "too-many",
      ),
    /最多/,
  );
});

test("panel transfer preserves selected variants, untouched scenes and dialogue unless requested, and produces portable or editable text", async () => {
  await registerBubbleFont(
    new Uint8Array(await readFile("public/fonts/NotoSansSC.ttf")),
    "Noto Sans SC",
  );
  const original = JSON.stringify(project),
    source = { ...initialBubble, text: "新对白", outlineText: false },
    target = storyPanelTarget(project, 1, 0)!,
    before = renderStoryPage(
      target.page,
      `${project.seed}-3`,
      project.tone,
      project.cast,
      project.overrides,
      1,
    ),
    style = transferStoryPanel(
      project,
      1,
      0,
      0,
      { kind: "bubble", value: source, speaker: 1, sendText: false },
      "imported",
    ),
    changed = transferStoryPanel(
      style,
      1,
      0,
      0,
      { kind: "bubble", value: source, speaker: 1, sendText: true },
      "replacement",
    ),
    after = renderStoryPage(
      target.page,
      `${project.seed}-3`,
      changed.tone,
      changed.cast,
      changed.overrides,
      1,
    );
  assert.equal(JSON.stringify(project), original);
  assert.equal(style.overrides["1-0"].balloons![0].options.text, target.text);
  assert.equal(changed.overrides["1-0"].text, "新对白");
  assert.equal(
    changed.overrides["1-0"].balloons![0].id,
    style.overrides["1-0"].balloons![0].id,
  );
  const actors = (svg: string) =>
    svg.match(
      /<g transform="translate\([^"]+\) scale\([^"]+\)" stroke="#333640"[\s\S]*?<\/g>/g,
    );
  assert.deepEqual(actors(after), actors(before));
  assert.deepEqual(storyPanelTarget(changed, 1, 0)!.actors, target.actors);
  assert.ok(after.includes("<text") && after.includes("新对白"));
  assert.ok(
    !renderStoryPage(
      target.page,
      `${project.seed}-3`,
      changed.tone,
      changed.cast,
      changed.overrides,
      1,
      undefined,
      true,
    ).includes("<text"),
  );
  assert.deepEqual(Object.keys(changed.overrides), ["1-0"]);
  assert.ok(validStoryProject(JSON.parse(JSON.stringify(changed))));
});
test("resized and repositioned bubbles keep their tail tips above the actual speaker face in every shot", () => {
  for (const shot of ["Wide", "Medium", "Close-up"]) {
    const modified = {
        ...project,
        overrides: { "1-0": { shot, seed: "locked-pose", locked: true } },
      },
      target = storyPanelTarget(modified, 1, 0)!,
      balloon = {
        id: "bubble",
        options: {
          ...initialBubble,
          text: "人物脸部对齐",
          shapeRotation: 37,
          flipShape: true,
        },
        speaker: 1,
        x: 0.3,
        y: 0.3,
      };
    for (const scale of [0.5, 1.5]) {
      const placed = storyBalloonPlacement(
          target.frame,
          target.actors,
          { ...balloon, scale },
          0,
          true,
        ),
        bounds = bubbleGeometry(placed.options).content,
        tip = bubbleTails(placed.options)[0],
        face = target.actors[1];
      assert.ok(
        Math.abs(placed.x + (tip.x - bounds.left) * placed.scale - face.x) <
          0.001,
      );
      assert.ok(
        Math.abs(
          placed.y +
            (tip.y - bounds.top) * placed.scale -
            face.faceY +
            face.scale * 25 +
            3,
        ) < 0.001,
      );
      assert.ok(
        Math.abs(placed.centerX - target.frame.x - target.frame.w * 0.3) <
          0.001,
      );
      assert.ok(
        Math.abs(placed.centerY - target.frame.y - target.frame.h * 0.3) <
          0.001,
      );
    }
    const first = storyBalloonPlacement(
        target.frame,
        target.actors,
        balloon,
        0,
      ),
      larger = storyBalloonPlacement(
        target.frame,
        target.actors,
        { ...balloon, scale: 2 },
        0,
      );
    assert.equal(first.centerX, larger.centerX);
    assert.equal(first.centerY, larger.centerY);
  }
});
test("visible effect stacks retain order, scale to panels and scope repeated definitions while ignoring tool backgrounds", () => {
  const source = {
    ...initialEffectSettings,
    background: true,
    backgroundColor: "#ff0000",
    layers: [
      {
        ...defaultEffectLayer,
        id: "tone",
        type: "Halftone",
        density: 0.4,
        color: "#008855",
      },
      { ...defaultEffectLayer, id: "hidden", visible: false, color: "#ff00ff" },
    ],
  };
  const first = transferStoryPanel(
      project,
      1,
      0,
      -1,
      { kind: "effect", value: source, center: 1 },
      "effect-a",
    ),
    second = transferStoryPanel(
      first,
      1,
      0,
      -1,
      { kind: "effect", value: source, center: "preserve" },
      "effect-b",
    ),
    target = storyPanelTarget(second, 1, 0)!,
    svg = renderStoryPage(
      target.page,
      `${project.seed}-3`,
      project.tone,
      project.cast,
      second.overrides,
      1,
    );
  assert.equal(second.overrides["1-0"].effects![0].settings.background, false);
  assert.equal(second.overrides["1-0"].effects![0].settings.layers.length, 1);
  assert.equal(source.layers.length, 2);
  assert.ok(!svg.includes("#ff00ff") && !svg.includes("#ff0000"));
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, reference] of svg.matchAll(/url\(#([^)]+)\)/g))
    assert.ok(ids.includes(reference));
  const focus = {
      id: "focus",
      settings: { ...initialEffectSettings, cx: 100, cy: 80 },
      center: 1 as const,
    },
    aligned = storyEffectMarkup(target.frame, target.actors, focus, "same"),
    middle = storyEffectMarkup(
      target.frame,
      target.actors,
      { ...focus, center: "panel" },
      "same",
    ),
    original = storyEffectMarkup(
      target.frame,
      target.actors,
      { ...focus, center: "preserve" },
      "same",
    );
  assert.notEqual(aligned, middle);
  assert.notEqual(middle, original);
});
test("invalid imports, empty visible stacks, stale panels and exhausted slots fail without altering projects", () => {
  assert.equal(validStoryProject({ ...project, variant: 12 }), false);
  assert.throws(
    () =>
      transferStoryPanel(
        project,
        5,
        0,
        0,
        { kind: "bubble", value: initialBubble, speaker: 0, sendText: true },
        "missing",
      ),
    /不存在/,
  );
  assert.throws(
    () =>
      transferStoryPanel(
        project,
        0,
        0,
        0,
        {
          kind: "effect",
          value: {
            ...initialEffectSettings,
            layers: [{ ...defaultEffectLayer, visible: false }],
          },
          center: "panel",
        },
        "hidden",
      ),
    /可见/,
  );
  let full = project;
  for (let i = 0; i < 8; i++)
    full = transferStoryPanel(
      full,
      0,
      0,
      i,
      { kind: "bubble", value: initialBubble, speaker: 0, sendText: true },
      `bubble-${i}`,
    );
  const before = JSON.stringify(full);
  assert.throws(
    () =>
      transferStoryPanel(
        full,
        0,
        0,
        -1,
        { kind: "bubble", value: initialBubble, speaker: 0, sendText: true },
        "ninth",
      ),
    /最多/,
  );
  assert.equal(JSON.stringify(full), before);
  const balloon = full.overrides["0-0"].balloons![0];
  assert.equal(
    validStoryProject({
      ...project,
      overrides: {
        "0-0": {
          shot: "Auto",
          locked: false,
          seed: "",
          balloons: [{ ...balloon, x: Infinity }],
        },
      },
    }),
    false,
  );
  assert.equal(
    validStoryProject({
      ...project,
      overrides: {
        "0-0": {
          shot: "Auto",
          locked: false,
          seed: "",
          balloons: [balloon, balloon],
        },
      },
    }),
    false,
  );
});
