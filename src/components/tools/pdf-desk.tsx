"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Download,
  FilePlus2,
  ImagePlus,
  Plus,
  RotateCw,
  Trash2,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import {
  buildPdf,
  reorderPage,
  type DeskPage,
  type PdfSources,
} from "@/lib/pdf";
import { download, loadImage, readDataUrl } from "@/lib/export";
import { newSeed } from "@/lib/random";
import PdfPreview from "../pdf-preview";
import { pdfImagePlacement } from "@/lib/pdf-image";
import { stripJpegMetadata } from "@/lib/jpeg";
import { PdfThumbnailRenderer } from "@/lib/pdf-thumbnails";
import PdfThumbnail from "../pdf-thumbnail";
import {
  Field,
  HistoryButtons,
  Section,
  Select,
  Slider,
  useHistory,
  useStoredState,
} from "../ui";

function blank(): DeskPage {
  return {
    id: newSeed(),
    label: "空白页",
    rotation: 0,
    notes: [],
    images: [],
  };
}
async function imageForPdf(file: File) {
  if (file.size > 100_000_000) throw new Error("请选择小于 100 MB 的图片。");
  let blob: Blob = file;
  if (/\.hei[cf]$/i.test(file.name) || /image\/hei[cf]/i.test(file.type)) {
    const heic2any = (await import("heic2any")).default;
    try {
      const converted = await heic2any({
        blob: file,
        toType: "image/jpeg",
        quality: 0.95,
      });
      blob = Array.isArray(converted) ? converted[0] : converted;
    } catch {
      throw new Error("无法解码此 HEIC／HEIF 图片，请先转换为 PNG 或 JPEG。");
    }
  }
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (magic[0] === 0xff && magic[1] === 0xd8) {
    const jpeg = stripJpegMetadata(new Uint8Array(await blob.arrayBuffer()));
    if (jpeg.width * jpeg.height > 40_000_000)
      throw new Error("图片超过 4000 万像素，请先缩小尺寸。");
    const data = await readDataUrl(
      new File([jpeg.data.slice().buffer], "photo.jpg", { type: "image/jpeg" }),
    );
    await loadImage(data);
    const swapped = jpeg.orientation >= 5;
    return {
      data,
      width: swapped ? jpeg.height : jpeg.width,
      height: swapped ? jpeg.width : jpeg.height,
      pixelWidth: jpeg.width,
      pixelHeight: jpeg.height,
      orientation: jpeg.orientation,
    };
  }
  const image = await loadImage(await readDataUrl(new File([blob], file.name)));
  if (image.naturalWidth * image.naturalHeight > 40_000_000)
    throw new Error("图片超过 4000 万像素，请先缩小尺寸。");
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return {
    data: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
    pixelWidth: canvas.width,
    pixelHeight: canvas.height,
    orientation: 1,
  };
}

const papers: Record<string, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A5: [148, 210],
  B4: [257, 364],
  B5: [182, 257],
  明信片: [100, 148],
  Letter: [215.9, 279.4],
};

export default function PdfDesk() {
  const history = useHistory<DeskPage[]>([]);
  const [selected, setSelected] = useState(0);
  const [noteIndex, setNoteIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveHandle, setSaveHandle] = useState<FileSystemFileHandle | null>(
    null,
  );
  const [photoSettings, setPhotoSettings] = useStoredState(
    "oy-pdf-photo-settings",
    { paper: "适合图片", orientation: "自动", margin: "0", autoSave: true },
  );
  const [sources] = useState<{ current: PdfSources }>(() => ({
    current: new Map(),
  }));
  const input = useRef<HTMLInputElement>(null);
  const thumbnails = useRef<PdfThumbnailRenderer | null>(null);
  const pageList = useRef<HTMLDivElement>(null);
  const thumbnailRenderer = useCallback(
    () => (thumbnails.current ??= new PdfThumbnailRenderer(sources.current)),
    [sources],
  );
  useEffect(
    () => () => {
      thumbnails.current?.dispose();
      thumbnails.current = null;
    },
    [],
  );
  const active = Math.min(selected, Math.max(0, history.value.length - 1));
  const page = history.value[active];
  const note = page?.notes[noteIndex];
  useEffect(() => {
    const list = pageList.current,
      item = list?.children[active];
    if (!list || !item) return;
    const parent = list.getBoundingClientRect(),
      selected = item.getBoundingClientRect();
    if (selected.top < parent.top) list.scrollTop += selected.top - parent.top;
    else if (selected.bottom > parent.bottom)
      list.scrollTop += selected.bottom - parent.bottom;
    if (selected.left < parent.left)
      list.scrollLeft += selected.left - parent.left;
    else if (selected.right > parent.right)
      list.scrollLeft += selected.right - parent.right;
  }, [active, history.value.length]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input,textarea,[contenteditable=true]"))
      )
        return;
      if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) history.redo();
        else history.undo();
      } else if (event.key.toLowerCase() === "y") {
        event.preventDefault();
        history.redo();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [history]);
  const edit = (patch: Partial<DeskPage>) =>
    history.set((current) =>
      current.map((entry) =>
        entry.id === page?.id ? { ...entry, ...patch } : entry,
      ),
    );
  const dropImages = async (files: File[], position: [number, number]) => {
    if (!page || busy) return;
    setBusy(true);
    try {
      const [width, height] = page.size ?? [595.28, 841.89];
      const images: DeskPage["images"] = [];
      for (const file of files) {
        const { data, pixelWidth, pixelHeight, orientation } =
          await imageForPdf(file);
        const image = {
          data,
          pixelWidth,
          pixelHeight,
          orientation,
          x: 0,
          y: 0,
          scale: 40,
        };
        const box = pdfImagePlacement(image, width, height);
        images.push({
          ...image,
          x: ((position[0] - box.displayWidth / 2) / width) * 100,
          y: ((position[1] - box.displayHeight / 2) / height) * 100,
        });
      }
      history.set((current) =>
        current.map((entry) =>
          entry.id === page.id
            ? { ...entry, images: [...entry.images, ...images] }
            : entry,
        ),
      );
      setMessage(
        `已插入 ${images.length} 张图片；拖动图片移动，选择后拖动角点缩放。`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法插入图片。");
    } finally {
      setBusy(false);
    }
  };
  const editNote = (patch: Partial<NonNullable<typeof note>>) =>
    edit({
      notes: page.notes.map((entry, i) =>
        i === noteIndex ? { ...entry, ...patch } : entry,
      ),
    });
  const openFiles = async (files: File[]) => {
    setBusy(true);
    setMessage("");
    try {
      const added: DeskPage[] = [];
      const ordered = files.every(
        (file) =>
          file.type.startsWith("image/") || /\.hei[cf]$/i.test(file.name),
      )
        ? [...files].sort((a, b) =>
            a.name.localeCompare(b.name, "zh-CN", { numeric: true }),
          )
        : files;
      for (const file of ordered) {
        if (file.name.toLowerCase().endsWith(".pdf")) {
          if (file.size > 200_000_000)
            throw new Error("PDF 文件必须小于 200 MB。");
          const bytes = new Uint8Array(await file.arrayBuffer());
          const pdf = await PDFDocument.load(bytes);
          if (pdf.getPageCount() > 200)
            throw new Error("请选择不超过 200 页的 PDF。");
          const id = newSeed();
          sources.current.set(id, bytes);
          for (let i = 0; i < pdf.getPageCount(); i++)
            added.push({
              id: `${id}-${i}`,
              label: `${file.name} · ${i + 1}`,
              source: id,
              sourceIndex: i,
              rotation: 0,
              notes: [],
              images: [],
              size: [pdf.getPage(i).getWidth(), pdf.getPage(i).getHeight()],
            });
        } else if (
          file.type.startsWith("image/") ||
          /\.hei[cf]$/i.test(file.name)
        ) {
          const image = await imageForPdf(file);
          const mm = 72 / 25.4,
            margin = Number(photoSettings.margin) * mm;
          let size: [number, number] =
            photoSettings.paper === "适合图片"
              ? [
                  (image.width / Math.max(image.width, image.height)) * 841.89,
                  (image.height / Math.max(image.width, image.height)) * 841.89,
                ]
              : (papers[photoSettings.paper].map((n) => n * mm) as [
                  number,
                  number,
                ]);
          if (
            photoSettings.paper !== "适合图片" &&
            (photoSettings.orientation === "横向" ||
              (photoSettings.orientation === "自动" &&
                image.width > image.height))
          )
            size = [size[1], size[0]];
          const scale = Math.max(
            1,
            (1 - (2 * margin) / Math.min(...size)) * 100,
          );
          const fit = Math.min(
            (size[0] * scale) / 100 / image.width,
            (size[1] * scale) / 100 / image.height,
          );
          added.push({
            ...blank(),
            label: file.name,
            size,
            images: [
              {
                data: image.data,
                orientation: image.orientation,
                pixelWidth: image.pixelWidth,
                pixelHeight: image.pixelHeight,
                x: ((size[0] - image.width * fit) / 2 / size[0]) * 100,
                y: ((size[1] - image.height * fit) / 2 / size[1]) * 100,
                scale,
              },
            ],
          });
        } else
          throw new Error(
            `不支持文件：${file.name}。请使用 PDF 或常见图片格式。`,
          );
      }
      history.set([...history.value, ...added]);
      setSelected(history.value.length);
      setNoteIndex(0);
      setMessage(`已添加 ${added.length} 页，原始文件未被修改。`);
      if (
        !history.value.length &&
        files.length &&
        files.every((file) => !/\.pdf$/i.test(file.name)) &&
        photoSettings.autoSave
      ) {
        const bytes = await buildPdf(added, sources.current);
        download(
          new Blob([bytes.slice().buffer], { type: "application/pdf" }),
          "photos.pdf",
        );
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "无法打开此文件；不支持加密 PDF。",
      );
    } finally {
      setBusy(false);
    }
  };
  const saveNative = async (overwrite = false) => {
    setBusy(true);
    try {
      const picker = (
        window as Window & {
          showSaveFilePicker?: (options: {
            suggestedName: string;
            types: { description: string; accept: Record<string, string[]> }[];
          }) => Promise<FileSystemFileHandle>;
        }
      ).showSaveFilePicker;
      if (!picker)
        throw new Error("当前浏览器不支持直接保存文件，请使用“下载 PDF”。");
      const handle =
        overwrite && saveHandle
          ? saveHandle
          : await picker({
              suggestedName: "oyasumi-document.pdf",
              types: [
                {
                  description: "PDF 文档",
                  accept: { "application/pdf": [".pdf"] },
                },
              ],
            });
      const bytes = await buildPdf(history.value, sources.current);
      const stream = await handle.createWritable();
      try {
        await stream.write(bytes.slice().buffer);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => undefined);
        throw error;
      }
      setSaveHandle(handle);
      setMessage(`已保存到 ${handle.name}。`);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage(
          error instanceof Error ? error.message : "文件保存失败，请下载 PDF。",
        );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="pdf-layout"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (!busy) void openFiles(Array.from(event.dataTransfer.files));
      }}
      onPaste={(event) => {
        const file = Array.from(event.clipboardData.items)
          .find((item) => item.type.startsWith("image/"))
          ?.getAsFile();
        if (!file || busy) return;
        event.preventDefault();
        if (!page) {
          void openFiles([file]);
          return;
        }
        setBusy(true);
        void imageForPdf(file)
          .then(({ data, orientation, pixelWidth, pixelHeight }) =>
            edit({
              images: [
                ...page.images,
                {
                  data,
                  orientation,
                  pixelWidth,
                  pixelHeight,
                  x: 5,
                  y: 5,
                  scale: 45,
                },
              ],
            }),
          )
          .catch((error) =>
            setMessage(
              error instanceof Error ? error.message : "无法粘贴图片。",
            ),
          )
          .finally(() => setBusy(false));
      }}
    >
      <aside className="control-panel">
        <Section title="PDF 工作台">
          <input
            ref={input}
            hidden
            type="file"
            multiple
            accept=".pdf,.heic,.heif,image/png,image/jpeg,image/webp,image/avif,image/gif,image/bmp"
            onChange={(event) => {
              void openFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <button
            className="button primary wide"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <FilePlus2 size={16} /> {busy ? "正在打开……" : "打开 PDF／照片"}
          </button>
          <button
            className="button wide"
            onClick={() => {
              history.set([...history.value, blank()]);
              setSelected(history.value.length);
            }}
          >
            <Plus size={16} /> 添加空白页
          </button>
          <HistoryButtons {...history} />
          <small>拖入文件即可追加页面，文件始终在浏览器内处理。</small>
        </Section>
        <Section title="照片转 PDF 设置">
          <Select
            label="纸张尺寸"
            value={photoSettings.paper}
            onChange={(paper) => setPhotoSettings({ ...photoSettings, paper })}
            options={["适合图片", ...Object.keys(papers)]}
          />
          <Select
            label="纸张方向"
            value={photoSettings.orientation}
            onChange={(orientation) =>
              setPhotoSettings({ ...photoSettings, orientation })
            }
            options={["自动", "纵向", "横向"]}
          />
          <Select
            label="照片页边距（毫米）"
            value={photoSettings.margin}
            onChange={(margin) =>
              setPhotoSettings({ ...photoSettings, margin })
            }
            options={["0", "5", "10", "20"]}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={photoSettings.autoSave}
              onChange={(event) =>
                setPhotoSettings({
                  ...photoSettings,
                  autoSave: event.target.checked,
                })
              }
            />
            照片首次导入后自动下载 PDF
          </label>
        </Section>
        <section
          className="control-section pdf-pages-section"
          aria-label="页面导航"
          hidden={!history.value.length}
        >
          <h3>页面（{history.value.length}）</h3>
          <div className="pdf-page-list" ref={pageList}>
            {history.value.map((entry, i) => (
              <div
                key={entry.id}
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData(
                    "application/x-oyasumi-page",
                    String(i),
                  )
                }
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  const raw = event.dataTransfer.getData(
                    "application/x-oyasumi-page",
                  );
                  if (raw === "") return;
                  event.preventDefault();
                  event.stopPropagation();
                  const from = Number(raw);
                  if (
                    !Number.isInteger(from) ||
                    from < 0 ||
                    from >= history.value.length
                  )
                    return;
                  history.set(reorderPage(history.value, from, i));
                  setSelected(i);
                }}
                className={`pdf-page-item ${i === active ? "active" : ""}`}
              >
                <button
                  className="page-select"
                  aria-current={i === active ? "page" : undefined}
                  onClick={() => {
                    setSelected(i);
                    setNoteIndex(0);
                  }}
                >
                  <span className="page-number">{i + 1}</span>
                  <PdfThumbnail page={entry} renderer={thumbnailRenderer} />
                  <span>{entry.label}</span>
                </button>
                <div className="page-actions">
                  <button
                    aria-label={`上移第 ${i + 1} 页`}
                    disabled={i === 0}
                    onClick={() => {
                      history.set(reorderPage(history.value, i, i - 1));
                      setSelected(i - 1);
                    }}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    aria-label={`下移第 ${i + 1} 页`}
                    disabled={i === history.value.length - 1}
                    onClick={() => {
                      history.set(reorderPage(history.value, i, i + 1));
                      setSelected(i + 1);
                    }}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    aria-label={`删除第 ${i + 1} 页`}
                    onClick={() => {
                      history.set(history.value.filter((_, j) => i !== j));
                      setSelected(Math.max(0, i - 1));
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
        <Section title="保存新副本">
          <button
            className="button primary wide"
            disabled={!history.value.length || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const bytes = await buildPdf(history.value, sources.current);
                download(
                  new Blob([bytes.slice().buffer as ArrayBuffer], {
                    type: "application/pdf",
                  }),
                  "oyasumi-document.pdf",
                );
                setMessage("PDF 已下载。");
              } catch (error) {
                setMessage(
                  error instanceof Error ? error.message : "PDF 导出失败。",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={15} /> 下载 PDF
          </button>
          <div className="button-row">
            <button
              className="button small"
              disabled={!history.value.length || busy}
              onClick={() => saveNative()}
            >
              另存为 PDF
            </button>
            {saveHandle && (
              <button
                className="button small"
                disabled={busy}
                onClick={() => saveNative(true)}
              >
                保存到上次文件
              </button>
            )}
          </div>
          <p className="status-message" role="status">
            {message}
          </p>
          <small>
            PDF
            与图片保留在当前标签页，关闭前请导出。注释是新增内容，不会修改原有文字。不支持加密
            PDF。
          </small>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>
            {page
              ? `第 ${active + 1} 页／共 ${history.value.length} 页`
              : "尚未打开文件"}
          </span>
          {page && (
            <button
              className="button small"
              onClick={() => edit({ rotation: (page.rotation + 90) % 360 })}
            >
              <RotateCw size={14} /> 旋转 90°
            </button>
          )}
        </div>
        <PdfPreview
          page={page}
          sources={sources.current}
          onChangeImage={(index, image) =>
            history.set((current) =>
              current.map((entry) =>
                entry.id === page?.id
                  ? {
                      ...entry,
                      images: entry.images.map((old, i) =>
                        i === index ? image : old,
                      ),
                    }
                  : entry,
              ),
            )
          }
          onDropImages={dropImages}
        />
        {page && (
          <div className="pdf-inspector">
            <Section title="添加注释或图片">
              <div className="button-row">
                <button
                  className="button small"
                  onClick={() => {
                    edit({
                      notes: [
                        ...page.notes,
                        { text: "一条小注释", x: 10, y: 85, size: 18 },
                      ],
                    });
                    setNoteIndex(page.notes.length);
                  }}
                >
                  <Plus size={14} /> 添加文字注释
                </button>
                <label className="button small file-button">
                  <ImagePlus size={14} /> 插入图片
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      try {
                        const { data, orientation, pixelWidth, pixelHeight } =
                          await imageForPdf(file);
                        edit({
                          images: [
                            ...page.images,
                            {
                              data,
                              orientation,
                              pixelWidth,
                              pixelHeight,
                              x: 10,
                              y: 30,
                              scale: 60,
                            },
                          ],
                        });
                      } catch (error) {
                        setMessage(String(error));
                      }
                    }}
                  />
                </label>
              </div>
              {page.notes.length > 0 && (
                <>
                  <div className="panel-selector">
                    {page.notes.map((_, i) => (
                      <button
                        key={i}
                        className={noteIndex === i ? "active" : ""}
                        onClick={() => setNoteIndex(i)}
                      >
                        注释 {i + 1}
                      </button>
                    ))}
                  </div>
                  {note && (
                    <div className="note-fields">
                      <Field label="注释文字">
                        <input
                          value={note.text}
                          onChange={(event) =>
                            editNote({ text: event.target.value })
                          }
                        />
                      </Field>
                      <Slider
                        label="文字大小"
                        value={note.size}
                        min={8}
                        max={60}
                        onChange={(size) => editNote({ size })}
                      />
                      <Slider
                        label="距左侧"
                        value={note.x}
                        min={0}
                        max={90}
                        unit="%"
                        onChange={(x) => editNote({ x })}
                      />
                      <Slider
                        label="距底部"
                        value={note.y}
                        min={5}
                        max={95}
                        unit="%"
                        onChange={(y) => editNote({ y })}
                      />
                      <button
                        className="button small danger"
                        onClick={() => {
                          edit({
                            notes: page.notes.filter((_, i) => i !== noteIndex),
                          });
                          setNoteIndex(0);
                        }}
                      >
                        删除注释
                      </button>
                    </div>
                  )}
                </>
              )}
              {page.images.map((image, i) => (
                <details className="image-properties" key={i}>
                  <summary>图片 {i + 1} · 位置与大小</summary>
                  <Slider
                    label={`图片 ${i + 1} 旋转`}
                    value={image.rotation ?? 0}
                    min={-180}
                    max={180}
                    unit="°"
                    onChange={(rotation) =>
                      edit({
                        images: page.images.map((entry, j) =>
                          j === i ? { ...entry, rotation } : entry,
                        ),
                      })
                    }
                  />
                  <Slider
                    label={`图片 ${i + 1} 缩放`}
                    value={image.scale}
                    min={1}
                    max={300}
                    onChange={(scale) =>
                      edit({
                        images: page.images.map((entry, j) =>
                          j === i ? { ...entry, scale } : entry,
                        ),
                      })
                    }
                  />
                  <Slider
                    label={`图片 ${i + 1} X`}
                    value={image.x}
                    min={-100}
                    max={200}
                    onChange={(x) =>
                      edit({
                        images: page.images.map((entry, j) =>
                          j === i ? { ...entry, x } : entry,
                        ),
                      })
                    }
                  />
                  <Slider
                    label={`图片 ${i + 1} Y`}
                    value={image.y}
                    min={-100}
                    max={200}
                    onChange={(y) =>
                      edit({
                        images: page.images.map((entry, j) =>
                          j === i ? { ...entry, y } : entry,
                        ),
                      })
                    }
                  />
                  <button
                    className="button small danger"
                    onClick={() =>
                      edit({ images: page.images.filter((_, j) => i !== j) })
                    }
                  >
                    移除图片
                  </button>
                </details>
              ))}
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
