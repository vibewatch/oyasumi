import test from "node:test";
import assert from "node:assert/strict";
import {
  bubbleTextLines,
  bubbleVerticalGroups,
} from "../src/lib/bubble-detail";
import {
  registerBubbleFont,
  bubbleTextWidth,
  bubbleTextPath,
} from "../src/lib/bubble-font";
import { bubbleTextColor } from "../src/lib/bubble-paint";
import { readFile } from "node:fs/promises";
import { bubbleTypes, bubbleSvg } from "../src/lib/graphics";
import { bubbleGeometry, bubbleNodes } from "../src/lib/bubble-detail";
import {
  initialBubble,
  editBubblePoint,
  aimBubbleTail,
  applyBubbleVoice,
  flipBubble,
  validBubbleSettings,
  tailTypes,
} from "../src/lib/bubble-project";
import {
  scriptBubbles,
  mutateBubble,
  placeScript,
  bubblePageSvg,
  bubbleSheet,
  sameBubblePage,
} from "../src/lib/bubble-workshop";

function inside(x: number, y: number, points: number[][]) {
  let contained = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j];
    if (
      a[1] > y !== b[1] > y &&
      x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
    )
      contained = !contained;
  }
  return contained;
}
test("bubble typography spaces shaped clusters, preserves bold glyph paths and refits line and letter spacing in both directions", async () => {
  await registerBubbleFont(
    new Uint8Array(await readFile("public/fonts/NotoSansSC.ttf")),
    "Noto Sans SC",
  );
  assert.ok(
    Math.abs(
      bubbleTextWidth("e\u0301甲", 28, "Noto Sans SC", 6) -
        bubbleTextWidth("e\u0301甲", 28) -
        6,
    ) < 0.001,
  );
  assert.notEqual(
    bubbleTextPath("创作", 28, 350, 245, "#22242b"),
    bubbleTextPath(
      "创作",
      28,
      350,
      245,
      "#22242b",
      "Noto Sans SC",
      0,
      false,
      0,
      true,
    ),
  );
  assert.deepEqual(bubbleTextLines("甲乙丙丁\n戊己", 0), ["甲乙丙丁", "戊己"]);
  for (const vertical of [false, true]) {
    const base = {
        ...initialBubble,
        vertical,
        text: "甲乙丙\n丁戊己",
        fontBold: true,
        letterSpacing: 30,
        lineSpacing: 70,
      },
      regular = bubbleGeometry({ ...base, letterSpacing: 0, lineSpacing: 0 }),
      spaced = bubbleGeometry(base);
    assert.ok(spaced.textBoxes[0].textWidth > regular.textBoxes[0].textWidth);
    assert.ok(spaced.textBoxes[0].textHeight > regular.textBoxes[0].textHeight);
    assert.ok(
      spaced.textBoxes[0].rx > regular.textBoxes[0].rx &&
        spaced.textBoxes[0].ry > regular.textBoxes[0].ry,
    );
    assert.ok(validBubbleSettings(base));
    assert.ok(!bubbleSvg(base).includes("<text"));
  }
  assert.equal(
    bubbleTextColor({ ...initialBubble, fill: "#111111" }),
    "#ffffff",
  );
  assert.equal(
    bubbleTextColor({
      ...initialBubble,
      fill: "#111111",
      autoTextColor: false,
      textColor: "#ff0000",
    }),
    "#ff0000",
  );
});

test("editable SVG text retains escaped dialogue while vertical combining and column alignment change actual layout", () => {
  const options = {
    ...initialBubble,
    text: "甲乙12！？\n丙",
    vertical: true,
    charactersPerLine: 0,
    outlineText: false,
  };
  const combined = bubbleGeometry(options),
    separate = bubbleGeometry({ ...options, verticalCombine: false });
  assert.deepEqual(bubbleVerticalGroups("甲12！？", false), [
    "甲",
    "1",
    "2",
    "！",
    "？",
  ]);
  assert.ok(
    separate.textBoxes[0].textHeight > combined.textBoxes[0].textHeight,
  );
  const top = bubbleSvg(options),
    centered = bubbleSvg({ ...options, verticalAlign: "center" });
  const y = (svg: string) =>
    Number(svg.match(/<text[^>]* y="([^"]+)"[^>]*>丙<\/text>/)![1]);
  assert.ok(y(centered) > y(top));
  assert.equal(y(centered), 245);
  assert.ok(top.includes(">12</text>"));
  assert.ok(
    !bubbleSvg({ ...options, verticalCombine: false }).includes(">12</text>"),
  );
  assert.ok(
    bubbleSvg({ ...options, vertical: false, text: '<甲 & "乙">' }).includes(
      "&lt;甲 &amp; &quot;乙&quot;&gt;",
    ),
  );
  assert.ok(!bubbleSvg({ ...options, outlineText: true }).includes("<text"));
  assert.deepEqual(
    bubbleGeometry({ ...options, outlineText: true }).content,
    combined.content,
  );
  assert.ok(
    validBubbleSettings({
      ...options,
      verticalCombine: false,
      verticalAlign: "center",
    }),
  );
  assert.equal(
    validBubbleSettings({ ...options, verticalAlign: "bottom" }),
    false,
  );
});

test("egg asymmetry and independently seeded drawing perturbations preserve fitting and exact editable handles", () => {
  const base = {
    ...initialBubble,
    type: "Ellipse",
    noise: 0,
    variation: 0,
    tails: [],
    autoFit: false,
    bodyWidth: 350,
    bodyHeight: 180,
  };
  const halfWidth = (eggShape: number, bottom: boolean) =>
    Math.max(
      ...bubbleGeometry({ ...base, eggShape })
        .contours[0].filter((point) =>
          bottom ? point[1] > 245 : point[1] < 245,
        )
        .map((point) => Math.abs(point[0] - 350)),
    );
  assert.ok(halfWidth(50, true) > halfWidth(50, false));
  assert.ok(halfWidth(-50, false) > halfWidth(-50, true));
  const drawn = {
      ...base,
      eggShape: 50,
      handDrawn: 100,
      wobble: 100,
      shapeRotation: 37,
      strokeSeed: "first",
    },
    geometry = bubbleGeometry(drawn),
    handle = geometry.handles[2],
    moved = bubbleGeometry(
      editBubblePoint(drawn, `node:${handle.id}`, handle.x + 12, handle.y - 8),
    ).handles.find((point) => point.id === handle.id)!;
  assert.ok(Math.abs(moved.x - handle.x - 12) < 0.01);
  assert.ok(Math.abs(moved.y - handle.y + 8) < 0.01);
  assert.notEqual(
    geometry.path,
    bubbleGeometry({ ...drawn, strokeSeed: "second" }).path,
  );
  assert.equal(
    geometry.path,
    bubbleGeometry({ ...drawn, noiseSeed: "independent" }).path,
  );
  assert.ok(validBubbleSettings(drawn));
  assert.equal(validBubbleSettings({ ...drawn, eggShape: 51 }), false);
});

test("double and pressure strokes use finite seeded polygon bands around closed outlines and curved open tails", () => {
  const base = {
    ...initialBubble,
    type: "Ellipse",
    fill: "none",
    stroke: 16,
    tails: [
      {
        id: "line",
        type: "Line" as const,
        angle: 90,
        x: 420,
        y: 530,
        width: 30,
        bend: 80,
      },
    ],
  };
  const paths = new Set<string>();
  for (const lineStyle of [
    "double",
    "tapered",
    "handdrawn",
    "brush",
  ] as const) {
    const options = { ...base, lineStyle, strokePressure: 100 },
      geometry = bubbleGeometry(options),
      svg = bubbleSvg(options);
    assert.ok(geometry.strokePath.length > 1000);
    assert.ok(!/NaN|Infinity/.test(svg));
    assert.equal(svg, bubbleSvg(options));
    assert.ok(svg.includes('data-bubble-art="stroke"'));
    assert.notEqual(
      geometry.strokePath,
      bubbleGeometry({ ...options, strokePressure: 0 }).strokePath,
    );
    assert.equal(bubbleGeometry({ ...options, stroke: 0 }).strokePath, "");
    assert.ok(validBubbleSettings(options));
    paths.add(geometry.strokePath);
  }
  assert.equal(paths.size, 4);
  const shadow = bubbleSvg({
      ...base,
      type: "Aura",
      shadow: true,
      shadowColor: "#ff0000",
    }),
    shadowGroup = shadow.match(
      /<g data-bubble-shadow="true"[^>]*>([\s\S]*?)<\/g>/,
    )![1];
  assert.ok(shadowGroup.includes('data-bubble-art="grain"'));
  assert.ok(shadowGroup.includes('fill="#ff0000"'));
  assert.ok(shadowGroup.includes('stroke-width="0"'));
});

test("voice recipes preserve dialogue, produce their actual line/tail combinations and regenerate intensity without losing manual size", () => {
  const base = {
      ...initialBubble,
      text: "仍然是我的对白",
      autoFit: false,
      bodyWidth: 350,
      bodyHeight: 180,
    },
    plain = applyBubbleVoice(base, "plain"),
    whisper = applyBubbleVoice(base, "whisper"),
    broadcast = applyBubbleVoice(base, "broadcast"),
    eerie = applyBubbleVoice(base, "eerie"),
    caption = applyBubbleVoice(base, "caption");
  for (const options of [plain, whisper, broadcast, eerie, caption]) {
    assert.equal(options.text, base.text);
    assert.equal(options.bodyWidth, 350);
    assert.equal(options.bodyHeight, 180);
    assert.ok(validBubbleSettings(options));
  }
  assert.ok(bubbleSvg(whisper).includes("stroke-dasharray"));
  assert.equal(plain.tails![0].type, "Curved");
  assert.equal(broadcast.tails![0].type, "Lightning");
  assert.ok(bubbleGeometry(broadcast).strokePath.length > 100);
  assert.ok(bubbleSvg(eerie).includes('fill="#111111"'));
  assert.equal(bubbleTextColor(eerie), "#ffffff");
  assert.deepEqual(caption.tails, []);
  const distant = applyBubbleVoice(base, "distant"),
    root = bubbleGeometry(distant).tailHandles[0];
  assert.ok(
    Math.hypot(distant.tails![0].x - root.x, distant.tails![0].y - root.y) >
      200,
  );
  assert.notEqual(
    bubbleGeometry(applyBubbleVoice(base, "shout", 10)).path,
    bubbleGeometry(applyBubbleVoice(base, "shout", 100)).path,
  );
  assert.ok(
    bubbleGeometry(applyBubbleVoice(base, "thought")).union.length >
      bubbleGeometry(plain).union.length,
  );
  assert.equal(validBubbleSettings({ ...base, voicePreset: "unknown" }), false);
});

test("horizontal flips mirror linked geometry and tails, leave dialogue upright and retain inverse node editing", () => {
  const original = {
      ...initialBubble,
      type: "Ellipse",
      linked: true,
      linkAngle: 37,
      shapeRotation: 37,
      eggShape: 50,
      noise: 80,
      handDrawn: 30,
      text: "甲乙\n\n丙丁",
      textX: 12,
    },
    before = bubbleGeometry(original),
    flipped = flipBubble(original),
    after = bubbleGeometry(flipped);
  for (const [index, handle] of before.handles.entries()) {
    assert.ok(Math.abs(handle.x + after.handles[index].x - 700) < 0.01);
    assert.ok(Math.abs(handle.y - after.handles[index].y) < 0.01);
  }
  before.textBoxes.forEach((box, index) => {
    assert.ok(Math.abs(box.x + after.textBoxes[index].x - 700) < 0.01);
    assert.equal(box.y, after.textBoxes[index].y);
    assert.deepEqual(box.lines, after.textBoxes[index].lines);
  });
  assert.ok(validBubbleSettings(flipped));
  assert.equal(flipped.tails![0].x, 700 - original.tailX);
  assert.equal(bubbleGeometry(flipBubble(flipped)).path, before.path);
  const handle = after.handles[3],
    moved = bubbleGeometry(
      editBubblePoint(
        flipped,
        `node:${handle.id}`,
        handle.x + 10,
        handle.y - 5,
      ),
    ).handles.find((point) => point.id === handle.id)!;
  assert.ok(Math.abs(moved.x - handle.x - 10) < 0.01);
  assert.ok(Math.abs(moved.y - handle.y + 5) < 0.01);
});

test("bubble paint keeps tones, shadows, dash styles and exterior focus lines bounded and scopes repeated page definitions", () => {
  const options = {
    ...initialBubble,
    lineStyle: "dotted" as const,
    toneFill: true,
    toneDensity: 35,
    shadow: true,
    shadowX: -30,
    shadowY: 30,
    shadowBlur: 30,
    focusLines: true,
    focusCount: 80,
  };
  const svg = bubbleSvg(options),
    geometry = bubbleGeometry(options);
  assert.ok(svg.includes("<pattern") && svg.includes("<feGaussianBlur"));
  assert.ok(svg.includes('data-bubble-shadow="true"'));
  assert.ok(svg.includes('stroke-dasharray="0 '));
  assert.ok(geometry.inkPath.length > 100);
  const noEffects = bubbleGeometry({ ...initialBubble });
  assert.ok(
    geometry.content.width > noEffects.content.width &&
      geometry.content.height > noEffects.content.height,
  );
  const frames = ["none", "#ffffff"].flatMap((fill) =>
    [false, true].map(
      (showText) =>
        bubbleSvg({ ...options, fill, showText }).match(
          /viewBox="([^"]+)"/,
        )![1],
    ),
  );
  assert.equal(new Set(frames).size, 1);
  const page = bubblePageSvg({
      width: 1200,
      height: 1500,
      items: placeScript(
        [options, options, { ...options, toneDensity: 60 }],
        1200,
        1500,
        3,
      ),
    }),
    ids = [...page.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]),
    references = [...page.matchAll(/url\(#([^)]+)\)/g)].map(
      (match) => match[1],
    );
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(
    references.length >= 6 && references.every((id) => ids.includes(id)),
  );
  assert.equal(
    validBubbleSettings({ ...options, lineStyle: 'bad" onload="bad' }),
    false,
  );
  assert.equal(
    validBubbleSettings({ ...options, shadowColor: "javascript:bad" }),
    false,
  );
});

test("detailed bubbles fit padded multiline text inside every noisy contour and produce deterministic, finite unions", () => {
  for (const type of bubbleTypes)
    for (const vertical of [false, true]) {
      const options = {
        ...initialBubble,
        type,
        vertical,
        noise: 100,
        variation: 100,
        spikeLength: 100,
        text: "创作中的对白，要保持清晰。\n第二句也需要完整保留。",
        tails: [],
      };
      const geometry = bubbleGeometry(options),
        box = geometry.textBoxes[0];
      for (let i = 0; i <= 20; i++) {
        const x = (box.textWidth / 2 + options.padding) * (i / 10 - 1),
          y = (box.textHeight / 2 + options.padding) * (i / 10 - 1);
        for (const sy of [-1, 1])
          assert.equal(
            inside(
              350 + x,
              245 + sy * (box.textHeight / 2 + options.padding),
              geometry.contours[0],
            ),
            true,
            `${type}: horizontal text edge`,
          );
        for (const sx of [-1, 1])
          assert.equal(
            inside(
              350 + sx * (box.textWidth / 2 + options.padding),
              245 + y,
              geometry.contours[0],
            ),
            true,
            `${type}: vertical text edge`,
          );
      }
      assert.ok(geometry.union.flat(3).every(Number.isFinite));
      assert.equal(bubbleSvg(options), bubbleSvg(options));
    }
});
test("five tail types and linked dialogue form true unions and export all variants in the same frame", () => {
  for (const type of tailTypes) {
    const options = {
      ...initialBubble,
      type: "Ellipse",
      linked: true,
      text: "第一句\n\n第二句\n\n第三句\n\n第四句\n\n第五句",
      tails: [
        {
          id: "tail",
          type: type.value as "Triangle",
          angle: 90,
          x: 350,
          y: 460,
          width: 40,
          bend: 80,
        },
      ],
    };
    const geometry = bubbleGeometry(options);
    assert.equal(geometry.textBoxes.length, 4);
    assert.ok(geometry.textBoxes[3].lines.join("").includes("第五句"));
    if (!["Thought", "Line"].includes(type.value))
      assert.equal(geometry.union.length, 1);
    const frames = ["none", "#ffffff"].flatMap((fill) =>
      [true, false].map(
        (showText) =>
          bubbleSvg({ ...options, fill, showText }).match(
            /viewBox="([^"]+)"/,
          )![1],
      ),
    );
    assert.equal(new Set(frames).size, 1);
    assert.ok(
      !bubbleSvg({ ...options, text: '<img onerror="bad">' }).includes("<img"),
    );
  }
});
test("editable nodes, tail roots and text offsets round-trip safely while invalid imported geometry is rejected", () => {
  const options = { ...initialBubble, noise: 0 },
    before = bubbleGeometry(options),
    node = before.handles[0];
  const edited = editBubblePoint(
    options,
    `node:${node.id}`,
    node.x + 30,
    node.y,
  );
  assert.ok(validBubbleSettings(edited));
  assert.notDeepEqual(edited.nodes, bubbleNodes(options));
  assert.ok(
    Math.abs(
      bubbleGeometry(edited).handles.find((p) => p.id === node.id)!.x -
        node.x -
        30,
    ) < 0.01,
  );
  assert.ok(
    validBubbleSettings(editBubblePoint(options, "root:tail-0", 350, 50)),
  );
  assert.deepEqual(editBubblePoint(options, "text:center", 360, 250).textX, 10);
  assert.equal(
    validBubbleSettings({
      ...edited,
      nodes: [edited.nodes![0], edited.nodes![0], edited.nodes![0]],
    }),
    false,
  );
  assert.equal(
    validBubbleSettings({ ...options, color: 'red" onload="bad' }),
    false,
  );
  assert.equal(
    validBubbleSettings({
      ...options,
      tails: Array.from({ length: 9 }, () => ({ id: "invalid" })),
    }),
    false,
  );
});

test("local font metrics and portable paths preserve Chinese, kerning and vertical grapheme grouping without SVG font dependencies", async () => {
  assert.deepEqual(bubbleVerticalGroups("12！？e\u0301😀"), [
    "12",
    "！？",
    "e\u0301",
    "😀",
  ]);
  assert.deepEqual(bubbleTextLines("甲乙，。丙丁", 2), ["甲乙，。", "丙丁"]);
  await registerBubbleFont(
    new Uint8Array(await readFile("public/fonts/NotoSansSC.ttf")),
    "Noto Sans SC",
  );
  assert.ok(bubbleTextWidth("WWWW", 28) > bubbleTextWidth("iiii", 28) * 3);
  for (const vertical of [true, false]) {
    const svg = bubbleSvg({
      ...initialBubble,
      vertical,
      text: "你好，世界！12！？「ー」",
    });
    assert.ok(svg.includes('data-bubble-text="path"'));
    assert.ok(!svg.includes("<text"));
    assert.ok(!svg.includes("@font-face"));
    assert.ok(svg.includes("<title>"));
  }
});
test("bubble scripts infer explicit types before punctuation, preserve dialogue and arrange bounded manga reading order", () => {
  const base = { ...initialBubble, type: "Thought", seed: "x".repeat(200) },
    parsed = scriptBubbles(
      "\n（思考！！）\n[旁白]\n【旁白二】\n『电子音』\n开始！？\n普通对白\n",
      base,
    );
  assert.deepEqual(
    parsed.map((item) => item.type),
    ["Thought", "Rounded", "Rounded", "Electronic", "Spike", "Thought"],
  );
  assert.deepEqual(
    parsed.map((item) => item.text),
    ["思考！！", "旁白", "旁白二", "电子音", "开始！？", "普通对白"],
  );
  assert.ok(parsed.every(validBubbleSettings));
  const manual = { ...base, nodes: bubbleNodes(base), charactersPerLine: 3 },
    literal = scriptBubbles("（保留括号！！）\n重复", manual, {
      inferTypes: false,
      varyShapes: false,
      wrapLines: false,
    });
  assert.equal(literal[0].text, "（保留括号！！）");
  assert.equal(literal[0].type, base.type);
  assert.equal(literal[0].seed, literal[1].seed);
  assert.deepEqual(literal[0].nodes, manual.nodes);
  assert.equal(literal[0].charactersPerLine, 0);
  assert.equal(
    scriptBubbles(
      Array.from({ length: 120 }, (_, i) => `第${i}句`).join("\n"),
      base,
    ).length,
    120,
  );
  assert.throws(() => scriptBubbles("话\n".repeat(121), base), /120/);
  assert.throws(() => scriptBubbles("字".repeat(4001), base), /4000/);
  const placed = placeScript(parsed, 1200, 1500, 3);
  assert.ok(placed[0].x > placed[1].x && placed[1].x > placed[2].x);
  assert.ok(placed[3].y > placed[0].y);
  for (const item of placed) {
    const bounds = bubbleGeometry(item.options).content;
    assert.ok(item.x >= 0 && item.y >= 0);
    assert.ok(item.x + bounds.width * item.scale <= 1200);
    assert.ok(item.y + bounds.height * item.scale <= 1500);
  }
  const svg = bubblePageSvg({
    width: 1200,
    height: 1500,
    items: placed,
    background: 'data:image/png;base64,test"data',
  });
  assert.ok(svg.includes('width="1200" height="1500"'));
  assert.ok(svg.includes("test&quot;data"));
  assert.equal(
    (svg.match(/<rect/g) ?? []).length,
    1,
    "placed bubbles do not obscure the page with standalone white canvas rectangles",
  );
  assert.ok(!svg.includes('role="button"'));
  const background = "data:image/png;base64,test",
    page = {
      width: 1200,
      height: 1500,
      items: placed,
      background,
      backgroundScale: 0.5,
      backgroundX: 300,
      backgroundY: 375,
      backgroundOpacity: 0.5,
    };
  assert.ok(
    bubblePageSvg(page).includes(
      'x="300" y="375" width="600" height="750" opacity="0.5"',
    ),
  );
  assert.ok(sameBubblePage(page, { ...page, items: [...page.items] }));
  assert.equal(sameBubblePage(page, { ...page, backgroundX: 301 }), false);
  assert.equal(
    sameBubblePage(page, {
      ...page,
      items: page.items.map((item, i) =>
        i ? item : { ...item, options: { ...item.options, text: "已修改" } },
      ),
    }),
    false,
  );
});

test("tail roots follow actual tips after refitting, smooth merged joins and retain independent bend controls", () => {
  const tail = {
      id: "tail",
      type: "Triangle" as const,
      angle: 90,
      x: 700,
      y: 245,
      width: 70,
      bend: 0,
      followTip: true,
    },
    options = { ...initialBubble, type: "Ellipse", tails: [tail] },
    geometry = bubbleGeometry(options);
  assert.ok(geometry.tailHandles[0].x > 350);
  assert.ok(Math.abs(geometry.tailHandles[0].y - 245) < 0.001);
  for (const direction of [0, 90, 180, 270]) {
    const aimed = aimBubbleTail(
        { ...options, shapeRotation: 37 },
        "tail",
        direction,
        180,
      ),
      root = bubbleGeometry(aimed).tailHandles[0],
      tip = aimed.tails![0],
      radians = (direction * Math.PI) / 180;
    assert.ok(Math.abs(tip.x - root.x - Math.cos(radians) * 180) < 0.001);
    assert.ok(Math.abs(tip.y - root.y - Math.sin(radians) * 180) < 0.001);
  }
  const moved = editBubblePoint(options, "tail:tail", 0, 245),
    movedRoot = bubbleGeometry(moved).tailHandles[0];
  assert.ok(movedRoot.x < 350 && Math.abs(movedRoot.y - 245) < 0.001);
  const manual = editBubblePoint(options, "root:tail", 350, 50);
  assert.equal(manual.tails![0].followTip, false);
  assert.ok(bubbleGeometry(manual).tailHandles[0].y < 245);
  const rounded = bubbleGeometry({
    ...options,
    tails: [{ ...tail, rootSmoothness: 100 }],
  });
  assert.ok(rounded.path.includes("Q"));
  assert.notEqual(rounded.path, geometry.path);
  for (const type of ["Thought", "Lightning"] as const) {
    const straight = { ...options, tails: [{ ...tail, type }] };
    assert.notEqual(
      bubbleGeometry(straight).path,
      bubbleGeometry({ ...straight, tails: [{ ...tail, type, bend: 100 }] })
        .path,
    );
  }
  assert.ok(
    validBubbleSettings({
      ...options,
      tails: [{ ...tail, rootSmoothness: 100 }],
    }),
  );
  assert.equal(
    validBubbleSettings({
      ...options,
      tails: [{ ...tail, rootSmoothness: 101 }],
    }),
    false,
  );
});

test("rotated irregular bubbles refit upright dialogue and retain exact screen-space node movement, including dense contours", () => {
  for (const type of ["Ellipse", "Rounded", "Spike", "Cracked"])
    for (const shapeRotation of [-90, 37]) {
      const options = {
          ...initialBubble,
          type,
          shapeRotation,
          irregularity: 100,
          squareness: 75,
          spikeCurve: 100,
          noise: 100,
          text: "横向排列的一句对白\n文字仍要完整容纳",
          tails: [],
        },
        geometry = bubbleGeometry(options),
        box = geometry.textBoxes[0];
      for (let i = 0; i <= 16; i++) {
        const x = (box.textWidth / 2 + options.padding) * (i / 8 - 1),
          y = (box.textHeight / 2 + options.padding) * (i / 8 - 1);
        for (const sign of [-1, 1]) {
          assert.ok(
            inside(
              350 + x,
              245 + sign * (box.textHeight / 2 + options.padding),
              geometry.contours[0],
            ),
            type,
          );
          assert.ok(
            inside(
              350 + sign * (box.textWidth / 2 + options.padding),
              245 + y,
              geometry.contours[0],
            ),
            type,
          );
        }
      }
      const handle = geometry.handles[1],
        edited = editBubblePoint(
          options,
          `node:${handle.id}`,
          handle.x + 3,
          handle.y - 2,
        ),
        moved = bubbleGeometry(edited).handles.find(
          (node) => node.id === handle.id,
        )!;
      assert.ok(validBubbleSettings(edited));
      assert.ok(
        Math.abs(moved.x - handle.x - 3) < 0.02 &&
          Math.abs(moved.y - handle.y + 2) < 0.02,
        type,
      );
    }
  const dense = {
      ...initialBubble,
      type: "Urchin",
      pointCount: 220,
      irregularity: 100,
    },
    handle = bubbleGeometry(dense).handles[10];
  assert.notDeepEqual(
    editBubblePoint(dense, `node:${handle.id}`, handle.x + 2, handle.y).nodes,
    dense.nodes,
  );
  const manual = {
    ...initialBubble,
    autoFit: false,
    bodyWidth: 350,
    bodyHeight: 180,
  };
  assert.ok(validBubbleSettings(manual));
  assert.equal(
    bubbleGeometry({
      ...manual,
      text: "更长的文字也不会自动修改手动指定的尺寸",
    }).textBoxes[0].rx,
    175,
  );
  assert.ok(scriptBubbles("普通\n（心声）", manual).every(validBubbleSettings));
  assert.ok(
    validBubbleSettings(mutateBubble(manual, "mixed-manual", 50, true)),
  );
  assert.equal(validBubbleSettings({ ...manual, bodyWidth: undefined }), false);
});

test("bubble style artwork cuts real branching cracks and chips, draws seeded brush/haze/rays and keeps decorations inside exports", () => {
  const options = {
    ...initialBubble,
    type: "Cracked",
    tails: [],
    noise: 0,
    padding: 70,
    variation: 0,
  };
  const area = (geometry: ReturnType<typeof bubbleGeometry>) =>
    geometry.union.reduce(
      (sum, shape) =>
        sum +
        shape.reduce(
          (total, ring) =>
            total +
            ring.reduce((value, p, i) => {
              const next = ring[(i + 1) % ring.length];
              return value + (p[0] * next[1] - next[0] * p[1]) / 2;
            }, 0),
          0,
        ),
      0,
    );
  const clean = bubbleGeometry({ ...options, crackCount: 0, chipCount: 0 }),
    cracks = bubbleGeometry({
      ...options,
      crackCount: 4,
      branching: 0,
      chipCount: 0,
    }),
    branching = bubbleGeometry({
      ...options,
      crackCount: 4,
      branching: 100,
      chipCount: 0,
    }),
    chipped = bubbleGeometry({ ...options, crackCount: 0, chipCount: 2 });
  assert.ok(area(cracks) < area(clean) - 20);
  assert.ok(area(branching) < area(cracks));
  assert.ok(chipped.union.length > clean.union.length);
  assert.ok(cracks.union.some((shape) => inside(350, 245, shape[0])));
  const brush = bubbleGeometry({
      ...options,
      type: "Brush",
      dryBrush: 0,
      splatter: 0,
    }),
    dry = bubbleGeometry({
      ...options,
      type: "Brush",
      dryBrush: 100,
      splatter: 0,
    });
  assert.notEqual(brush.inkPath, dry.inkPath);
  assert.ok(brush.inkPath.length > 100);
  for (const type of ["Aura", "Murmur", "Sparkle", "Flash", "Urchin"]) {
    const settings = { ...initialBubble, type },
      geometry = bubbleGeometry(settings);
    assert.ok(geometry.dots.length > 0 || geometry.inkPath.length > 100);
    for (const dot of geometry.dots) {
      assert.ok(
        dot.x - dot.radius >= geometry.left &&
          dot.y - dot.radius >= geometry.top,
      );
      assert.ok(dot.x + dot.radius <= geometry.left + geometry.width);
      assert.ok(dot.y + dot.radius <= geometry.top + geometry.height);
    }
    assert.equal(bubbleSvg(settings), bubbleSvg(settings));
  }
  const tail = {
    id: "thought",
    type: "Thought" as const,
    angle: 90,
    x: 350,
    y: 700,
    bend: 0,
    width: 30,
  };
  assert.notEqual(
    bubbleGeometry({ ...initialBubble, tails: [{ ...tail, bubbleCount: 1 }] })
      .path,
    bubbleGeometry({ ...initialBubble, tails: [{ ...tail, bubbleCount: 6 }] })
      .path,
  );
  for (const type of ["Rounded", "Brush", "Tremble", "Aura"]) {
    const settings = { ...initialBubble, type },
      handle = bubbleGeometry(settings).handles[1],
      edited = editBubblePoint(
        settings,
        `node:${handle.id}`,
        handle.x + 12,
        handle.y,
      );
    assert.ok(validBubbleSettings(edited));
    const next = bubbleGeometry(edited).handles.find(
      (node) => node.id === handle.id,
    )!;
    assert.ok(
      Math.abs(next.x - handle.x - 12) < 0.02 &&
        Math.abs(next.y - handle.y) < 0.02,
      type,
    );
  }
  assert.ok(validBubbleSettings({ ...initialBubble, shapeDepth: 110 }));
  assert.equal(
    validBubbleSettings({ ...initialBubble, crackCount: 3.5 }),
    false,
  );
  assert.equal(
    validBubbleSettings({ ...initialBubble, hazeDensity: Infinity }),
    false,
  );
});

test("bubble mutations retain exact zero-strength geometry and seed deterministic bounded variations, including long-seed bases", () => {
  const base = { ...initialBubble, seed: "z".repeat(200) };
  assert.deepEqual(mutateBubble(base, "unchanged", 0), base);
  const changed = mutateBubble(base, "mutation", 60);
  assert.deepEqual(changed, mutateBubble(base, "mutation", 60));
  assert.notDeepEqual(bubbleNodes(changed), bubbleNodes(base));
  assert.ok(validBubbleSettings(changed));
  assert.ok(
    changed.nodes!.every((node) => node.radius >= 0.25 && node.radius <= 2.2),
  );
  const sheet = bubbleSheet(
    Array.from({ length: 12 }, (_, i) =>
      mutateBubble(base, String(i), 40, true),
    ),
  );
  assert.equal(sheet.width, 1120);
  assert.equal(sheet.height, 660);
  assert.ok(!/NaN|Infinity/.test(sheet.svg));
});
