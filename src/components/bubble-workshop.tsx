"use client";

import { useEffect, useRef, useState } from "react";
import { bubbleSvg, bubbleTypes, type BubbleOptions } from "@/lib/graphics";
import { bubbleGeometry } from "@/lib/bubble-detail";
import { validBubbleSettings } from "@/lib/bubble-project";
import {
  bubblePageSvg,
  bubbleSheet,
  mutateBubble,
  placedBubbleMarkup,
  placeScript,
  scriptBubbles,
  sameBubblePage,
  type BubblePage,
} from "@/lib/bubble-workshop";
import {
  canvasBlob,
  download,
  loadImage,
  readDataUrl,
  svgToCanvas,
} from "@/lib/export";
import { newSeed, randomFromSeed } from "@/lib/random";
import {
  Field,
  HistoryButtons,
  Section,
  Select,
  Slider,
  SvgExport,
  useHistory,
  useStoredState,
} from "./ui";
import { zh } from "@/lib/locale";

export default function BubbleWorkshop({
  options,
  onPick,
  pageEditing,
  onPageEditing,
}: {
  options: BubbleOptions;
  onPick(options: BubbleOptions): void;
  pageEditing: boolean;
  onPageEditing(value: boolean): void;
}) {
  const [inferTypes, setInferTypes] = useState(true),
    [varyShapes, setVaryShapes] = useState(true),
    [wrapLines, setWrapLines] = useState(true),
    [varySettings, setVarySettings] = useState(false),
    [moveBackground, setMoveBackground] = useState(false);
  const [count, setCount] = useState("12"),
    [strength, setStrength] = useState(35),
    [mixed, setMixed] = useState(false);
  const [candidates, setCandidates] = useState<BubbleOptions[]>([]);
  const [script, setScript] = useState(
    "（我在想……）\n【一个新的故事】\n『通讯接通』\n开始吧！！",
  );
  const [name, setName] = useState("角色气泡"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [favorites, setFavorites] = useStoredState<
    { name: string; options: BubbleOptions }[]
  >("oy-bubble-favorites", []);
  const saved = Array.isArray(favorites)
    ? favorites
        .filter(
          (entry) =>
            entry &&
            typeof entry.name === "string" &&
            validBubbleSettings(entry.options),
        )
        .slice(-100)
    : [];
  const history = useHistory<BubblePage>({
    width: 2150,
    height: 3035,
    items: [],
  });
  const [selected, setSelected] = useState<string | null>(null),
    [columns, setColumns] = useState("3");
  const effective = {
    ...history.value,
    items: history.value.items.map((item) =>
      item.id === selected ? { ...item, options } : item,
    ),
  };
  const section = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    page: BubblePage;
    latest: BubblePage;
    item: string | null;
    startX: number;
    startY: number;
  } | null>(null);
  const [draft, setDraft] = useState<BubblePage | null>(null),
    page = draft ?? effective;
  const active = page.items.find((item) => item.id === selected);
  useEffect(() => {
    if (pageEditing) section.current?.scrollIntoView({ block: "start" });
  }, [pageEditing]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败。");
    } finally {
      setBusy(false);
    }
  };
  const exportBatch = () =>
    run(async () => {
      const { zipSync, strToU8 } = await import("fflate"),
        files: Record<string, Uint8Array> = {};
      let bytes = 0;
      for (const [i, candidate] of candidates.entries()) {
        const svg = bubbleSvg(candidate),
          geometry = bubbleGeometry(candidate),
          name = `${String(i + 1).padStart(3, "0")}-${zh(candidate.type)}`;
        const png = new Uint8Array(
            await (
              await canvasBlob(
                await svgToCanvas(
                  candidate.outlineText === false
                    ? bubbleSvg({ ...candidate, outlineText: true })
                    : svg,
                  Math.ceil(geometry.width),
                  Math.ceil(geometry.height),
                ),
              )
            ).arrayBuffer(),
          ),
          vector = strToU8(svg);
        bytes += png.length + vector.length;
        if (bytes > 256_000_000)
          throw new Error("批量文件超过 256 MB，请减少方案或对白长度。");
        files[`${name}.svg`] = vector;
        files[`${name}.png`] = png;
      }
      download(
        new Blob([zipSync(files).slice().buffer], { type: "application/zip" }),
        "bubble-candidates.zip",
      );
      setMessage("全部方案已保存为 PNG／SVG ZIP。");
    });
  const arrange = () => {
    try {
      const parsed = scriptBubbles(script, options, {
        inferTypes,
        varyShapes,
        wrapLines,
      });
      if (!parsed.length) throw new Error("请先输入台本，每行一句。");
      history.set({
        ...effective,
        items: placeScript(
          parsed,
          effective.width,
          effective.height,
          Number(columns),
        ),
      });
      setSelected(null);
      onPageEditing(true);
      setMessage(`已按右到左、从上到下排入 ${parsed.length} 句。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法解析台本。");
    }
  };
  const locate = (element: SVGSVGElement, x: number, y: number) => {
    const matrix = element.getScreenCTM();
    return matrix
      ? new DOMPoint(x, y).matrixTransform(matrix.inverse())
      : new DOMPoint();
  };
  return (
    <>
      <Section title="气泡方案与台本">
        <div className="two-fields">
          <Select
            label="方案数量"
            value={count}
            onChange={setCount}
            options={["12", "24", "48"]}
          />
          <Slider label="变异程度" value={strength} onChange={setStrength} />
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={mixed}
            onChange={(event) => setMixed(event.target.checked)}
          />
          混合气泡类型
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={varySettings}
            onChange={(event) => setVarySettings(event.target.checked)}
          />
          参数也略作变化
        </label>
        <div className="button-row">
          <button
            className="button"
            onClick={() => {
              const seed = newSeed(),
                random = randomFromSeed(seed);
              setCandidates(
                Array.from({ length: Number(count) }, (_, i) => {
                  const type = mixed
                      ? bubbleTypes[Math.floor(random() * bubbleTypes.length)]
                      : options.type,
                    candidate = {
                      ...options,
                      seed: `${seed}-${i}`,
                      type,
                      ...(type !== options.type
                        ? {
                            pointCount: undefined,
                            shapeDepth: undefined,
                            cornerRadius: undefined,
                          }
                        : {}),
                      nodes: undefined,
                      bodyWidth:
                        options.autoFit === false
                          ? options.bodyWidth
                          : undefined,
                      bodyHeight:
                        options.autoFit === false
                          ? options.bodyHeight
                          : undefined,
                    };
                  return varySettings
                    ? mutateBubble(candidate, candidate.seed, 20)
                    : candidate;
                }),
              );
            }}
          >
            抽取气泡方案
          </button>
          <button
            className="button"
            onClick={() => {
              const seed = newSeed();
              setCandidates(
                Array.from({ length: Number(count) }, (_, i) =>
                  mutateBubble(options, `${seed}-${i}`, strength, mixed),
                ),
              );
            }}
          >
            从当前轮廓变异
          </button>
          <button
            className="button"
            disabled={!candidates.length || busy}
            onClick={exportBatch}
          >
            批量 PNG／SVG ZIP
          </button>
          <button
            className="button"
            disabled={!candidates.length || busy}
            onClick={() =>
              run(async () => {
                const sheet = bubbleSheet(
                  candidates.map((candidate) => ({
                    ...candidate,
                    outlineText: true,
                  })),
                );
                download(
                  await canvasBlob(
                    await svgToCanvas(sheet.svg, sheet.width, sheet.height),
                  ),
                  "bubble-sheet.png",
                );
              })
            }
          >
            保存方案联系表
          </button>
        </div>
        {!!candidates.length && (
          <div className="layout-grid bubble-candidate-grid">
            {candidates.map((candidate, i) => (
              <button
                key={i}
                className="layout-card"
                aria-label={`采用气泡方案 ${i + 1}`}
                onClick={() => onPick(candidate)}
              >
                <div
                  dangerouslySetInnerHTML={{
                    __html: bubbleSvg({
                      ...candidate,
                      outlineText: true,
                      showText:
                        candidate.text.length <= 240 && candidate.showText,
                    }),
                  }}
                />
                <span>
                  {i + 1} · {zh(candidate.type)}
                </span>
              </button>
            ))}
          </div>
        )}
        <Field label="台本（每行一句）">
          <textarea
            value={script}
            maxLength={20000}
            rows={5}
            onChange={(event) => setScript(event.target.value)}
          />
        </Field>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={inferTypes}
            onChange={(event) => setInferTypes(event.target.checked)}
          />
          按台本符号选择类型
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={varyShapes}
            onChange={(event) => setVaryShapes(event.target.checked)}
          />
          台本形状略作变化
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={wrapLines}
            onChange={(event) => setWrapLines(event.target.checked)}
          />
          台本长行自动换行
        </label>
        <div className="button-row">
          <button
            className="button"
            onClick={() => {
              try {
                setCandidates(
                  scriptBubbles(script, options, {
                    inferTypes,
                    varyShapes,
                    wrapLines,
                  }),
                );
              } catch (error) {
                setMessage(
                  error instanceof Error ? error.message : "台本无效。",
                );
              }
            }}
          >
            从台本生成方案
          </button>
          <button className="button" onClick={arrange}>
            台本排入页面
          </button>
        </div>
        <small>
          （思考）、【旁白】、『电子音』及！！／！？会自动选型。长对白候选省略文字预览，选中与导出仍保留完整内容。
        </small>
      </Section>
      <Section title="收藏样式">
        <Field label="收藏名称">
          <input
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <button
          className="button"
          onClick={() => {
            if (!name.trim()) return;
            setFavorites(
              [
                ...saved.filter((entry) => entry.name !== name.trim()),
                { name: name.trim(), options: { ...options, text: "" } },
              ].slice(-100),
            );
            setMessage("样式已收藏，不保存对白。");
          }}
        >
          收藏当前样式
        </button>
        <div className="bubble-favorites">
          {saved.map((entry, i) => (
            <div key={i} className="button-row">
              <button
                className="button small"
                onClick={() =>
                  onPick({
                    ...entry.options,
                    text: options.text,
                    bodyWidth:
                      entry.options.autoFit === false
                        ? entry.options.bodyWidth
                        : undefined,
                    bodyHeight:
                      entry.options.autoFit === false
                        ? entry.options.bodyHeight
                        : undefined,
                  })
                }
              >
                {entry.name}
              </button>
              <button
                className="button small"
                aria-label={`删除收藏 ${entry.name}`}
                onClick={() => setFavorites(saved.filter((_, n) => n !== i))}
              >
                删除
              </button>
            </div>
          ))}
        </div>
      </Section>
      <div ref={section} className="bubble-page-section">
        <Section title="页面排版">
          <button
            className="button"
            onClick={() => onPageEditing(!pageEditing)}
          >
            {pageEditing ? "收起页面，返回单气泡" : "打开页面排版"}
          </button>
          {pageEditing && (
            <>
              <Select
                label="页面规格"
                value={`${page.width}:${page.height}`}
                onChange={(format) => {
                  const [width, height] = format.split(":").map(Number);
                  history.set({ width, height, items: [] });
                  setSelected(null);
                }}
                options={[
                  { value: "2150:3035", label: "B5 原稿（300 dpi）" },
                  { value: "1200:1500", label: "社交媒体 4:5" },
                  { value: "1200:1200", label: "正方形" },
                  ...(!["2150:3035", "1200:1500", "1200:1200"].includes(
                    `${page.width}:${page.height}`,
                  )
                    ? [
                        {
                          value: `${page.width}:${page.height}`,
                          label: "背景原图尺寸",
                        },
                      ]
                    : []),
                ]}
              />
              <Select
                label="台本列数"
                value={columns}
                onChange={setColumns}
                options={["2", "3", "4", "5"]}
              />
              <label className="button file-button">
                载入底图／画格
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    void run(async () => {
                      if (file.size > 20_000_000)
                        throw new Error("底图文件不能超过 20 MB。");
                      const image = await loadImage(await readDataUrl(file));
                      if (image.naturalWidth * image.naturalHeight > 36_000_000)
                        throw new Error("底图最多 3600 万像素。");
                      const canvas = document.createElement("canvas");
                      canvas.width = image.naturalWidth;
                      canvas.height = image.naturalHeight;
                      canvas.getContext("2d")!.drawImage(image, 0, 0);
                      const background = canvas.toDataURL("image/png");
                      if (background.length > 64_000_000)
                        throw new Error(
                          "处理后的底图超过 64 MB，请先缩小尺寸。",
                        );
                      history.set({
                        width: canvas.width,
                        height: canvas.height,
                        background,
                        items: [],
                      });
                      setSelected(null);
                      setMessage(
                        "已载入原图尺寸；页面和底图仅在当前标签页保留。",
                      );
                    });
                  }}
                />
              </label>
              {page.background && (
                <>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={moveBackground}
                      onChange={(event) =>
                        setMoveBackground(event.target.checked)
                      }
                    />
                    拖动底图
                  </label>
                  <Slider
                    label="底图缩放"
                    min={5}
                    max={500}
                    value={Math.round((page.backgroundScale ?? 1) * 100)}
                    unit="%"
                    onChange={(value) => {
                      const scale = value / 100,
                        change = (effective.backgroundScale ?? 1) - scale;
                      history.set({
                        ...effective,
                        backgroundScale: scale,
                        backgroundX:
                          (effective.backgroundX ?? 0) +
                          (effective.width * change) / 2,
                        backgroundY:
                          (effective.backgroundY ?? 0) +
                          (effective.height * change) / 2,
                      });
                    }}
                  />
                  <Slider
                    label="底图透明度"
                    min={10}
                    max={100}
                    value={Math.round((page.backgroundOpacity ?? 1) * 100)}
                    unit="%"
                    onChange={(value) =>
                      history.set({
                        ...effective,
                        backgroundOpacity: value / 100,
                      })
                    }
                  />
                </>
              )}
              <div className="button-row">
                <button
                  className="button"
                  disabled={page.items.length >= 120}
                  onClick={() => {
                    const bounds = bubbleGeometry(options).content,
                      scale = Math.min(
                        (page.width * 0.4) / bounds.width,
                        (page.height * 0.3) / bounds.height,
                      ),
                      id = newSeed();
                    history.set({
                      ...effective,
                      items: [
                        ...effective.items,
                        {
                          id,
                          options,
                          scale,
                          x: (page.width - bounds.width * scale) / 2,
                          y: (page.height - bounds.height * scale) / 2,
                        },
                      ],
                    });
                    setSelected(id);
                  }}
                >
                  添加气泡到页面
                </button>
                <button
                  className="button"
                  disabled={!active}
                  onClick={() => {
                    history.set({
                      ...effective,
                      items: effective.items.filter(
                        (item) => item.id !== selected,
                      ),
                    });
                    setSelected(null);
                  }}
                >
                  删除选中气泡
                </button>
                <button className="button" onClick={arrange}>
                  重新按台本排版
                </button>
              </div>
              <div role="group" aria-label="页面撤销重做">
                <HistoryButtons
                  undo={() => {
                    setSelected(null);
                    history.undo();
                  }}
                  redo={() => {
                    setSelected(null);
                    history.redo();
                  }}
                  canUndo={history.canUndo}
                  canRedo={history.canRedo}
                />
              </div>
              {active && (
                <Slider
                  label="页面气泡缩放"
                  value={Math.round(active.scale * 100)}
                  min={1}
                  max={300}
                  onChange={(value) =>
                    history.set({
                      ...effective,
                      items: effective.items.map((item) =>
                        item.id === selected
                          ? { ...item, scale: value / 100 }
                          : item,
                      ),
                    })
                  }
                />
              )}
              <div className="preview-stage bubble-page-stage">
                <svg
                  className="bubble-page-canvas"
                  viewBox={`0 0 ${page.width} ${page.height}`}
                  role="group"
                  aria-label="气泡页面"
                  onPointerDownCapture={(event) => {
                    if (
                      !moveBackground ||
                      !page.background ||
                      event.button !== 0
                    )
                      return;
                    event.preventDefault();
                    event.stopPropagation();
                    const p = locate(
                      event.currentTarget,
                      event.clientX,
                      event.clientY,
                    );
                    event.currentTarget.setPointerCapture(event.pointerId);
                    if (!sameBubblePage(effective, history.value))
                      history.set(effective);
                    drag.current = {
                      id: event.pointerId,
                      page: effective,
                      latest: effective,
                      item: null,
                      startX: p.x,
                      startY: p.y,
                    };
                    setDraft(effective);
                  }}
                  onPointerMove={(event) => {
                    const session = drag.current;
                    if (!session || session.id !== event.pointerId) return;
                    const p = locate(
                      event.currentTarget,
                      event.clientX,
                      event.clientY,
                    );
                    session.latest =
                      session.item === null
                        ? {
                            ...session.page,
                            backgroundX:
                              (session.page.backgroundX ?? 0) +
                              p.x -
                              session.startX,
                            backgroundY:
                              (session.page.backgroundY ?? 0) +
                              p.y -
                              session.startY,
                          }
                        : {
                            ...session.page,
                            items: session.page.items.map((item) =>
                              item.id === session.item
                                ? {
                                    ...item,
                                    x: item.x + p.x - session.startX,
                                    y: item.y + p.y - session.startY,
                                  }
                                : item,
                            ),
                          };
                    setDraft(session.latest);
                  }}
                  onPointerUp={(event) => {
                    const session = drag.current;
                    if (!session || session.id !== event.pointerId) return;
                    drag.current = null;
                    if (!sameBubblePage(session.latest, history.value))
                      history.set(session.latest);
                    setDraft(null);
                  }}
                  onPointerCancel={() => {
                    drag.current = null;
                    setDraft(null);
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                    setDraft(null);
                  }}
                >
                  <rect width={page.width} height={page.height} fill="white" />
                  {page.background && (
                    <image
                      href={page.background}
                      x={page.backgroundX ?? 0}
                      y={page.backgroundY ?? 0}
                      width={page.width * (page.backgroundScale ?? 1)}
                      height={page.height * (page.backgroundScale ?? 1)}
                      opacity={page.backgroundOpacity ?? 1}
                    />
                  )}
                  {page.items.map((item, i) => (
                    <g
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`页面气泡 ${i + 1}`}
                      onPointerDown={(event) => {
                        if (event.button !== 0) return;
                        event.preventDefault();
                        const root = event.currentTarget.ownerSVGElement!,
                          p = locate(root, event.clientX, event.clientY);
                        root.setPointerCapture(event.pointerId);
                        if (!sameBubblePage(effective, history.value))
                          history.set(effective);
                        setSelected(item.id);
                        onPick(item.options);
                        drag.current = {
                          id: event.pointerId,
                          page: effective,
                          latest: effective,
                          item: item.id,
                          startX: p.x,
                          startY: p.y,
                        };
                        setDraft(effective);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          if (!sameBubblePage(effective, history.value))
                            history.set(effective);
                          setSelected(item.id);
                          onPick(item.options);
                        }
                      }}
                      dangerouslySetInnerHTML={{
                        __html: placedBubbleMarkup({
                          ...item,
                          options: { ...item.options, outlineText: true },
                        }),
                      }}
                    />
                  ))}
                  {active &&
                    (() => {
                      const bounds = bubbleGeometry(active.options).content;
                      return (
                        <rect
                          x={active.x}
                          y={active.y}
                          width={bounds.width * active.scale}
                          height={bounds.height * active.scale}
                          fill="none"
                          stroke="#7186bd"
                          strokeWidth={page.width / 500}
                          pointerEvents="none"
                        />
                      );
                    })()}
                </svg>
              </div>
              <small>
                {page.items.length} 个气泡 ·
                点击后同步编辑，拖动定位。底图与页面未自动保存；更换规格或底图会新建页面，可通过页面撤销恢复。
              </small>
              <SvgExport
                svg={bubblePageSvg(effective)}
                rasterSvg={
                  effective.items.some(
                    (item) => item.options.outlineText === false,
                  )
                    ? bubblePageSvg({
                        ...effective,
                        items: effective.items.map((item) => ({
                          ...item,
                          options: { ...item.options, outlineText: true },
                        })),
                      })
                    : undefined
                }
                name="bubble-page"
                width={page.width}
                height={page.height}
              />
            </>
          )}
        </Section>
      </div>
      <small role="status">{message}</small>
    </>
  );
}
