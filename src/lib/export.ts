export function download(
  data: Blob | string,
  filename: string,
  type = "text/plain",
) {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("无法解码此图片，请尝试 PNG 或 JPEG。"));
    image.src = source;
  });
}

export async function svgToPng(
  svg: string,
  width: number,
  height: number,
  filename: string,
) {
  const canvas = await svgToCanvas(svg, width, height);
  const blob = await canvasBlob(canvas);
  download(blob, filename);
}

export async function svgToCanvas(svg: string, width: number, height: number) {
  if (width * height > 36_000_000)
    throw new Error("导出图片过大，请降低倍率或尺寸（最多 3600 万像素）。");
  await document.fonts.ready;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器不支持画布。");
    context.drawImage(image, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function canvasBlob(
  canvas: HTMLCanvasElement,
  type = "image/png",
) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, 0.94),
  );
  if (!blob) throw new Error("图片导出失败。");
  return blob;
}

export interface SvgLayer {
  name: string;
  svg: string;
}

export async function exportPsd(
  svg: string,
  layers: SvgLayer[],
  width: number,
  height: number,
  name: string,
) {
  const { writePsd, initializeCanvas } = await import("ag-psd");
  initializeCanvas((w, h) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
  });
  const children = [];
  for (const layer of layers)
    children.push({
      name: layer.name,
      canvas: await svgToCanvas(layer.svg, width, height),
    });
  const bytes = writePsd({
    width,
    height,
    canvas: await svgToCanvas(svg, width, height),
    children,
  });
  download(
    new Blob([bytes], { type: "image/vnd.adobe.photoshop" }),
    `${name}.psd`,
  );
}

export async function exportLayerZip(
  svg: string,
  layers: SvgLayer[],
  width: number,
  height: number,
  name: string,
  rasterSvg = svg,
) {
  const { zipSync, strToU8 } = await import("fflate");
  const files: Record<string, Uint8Array> = { "合成.svg": strToU8(svg) };
  files["合成.png"] = new Uint8Array(
    await (
      await canvasBlob(await svgToCanvas(rasterSvg, width, height))
    ).arrayBuffer(),
  );
  for (const [index, layer] of layers.entries()) {
    const filename = `${String(index + 1).padStart(2, "0")}-${layer.name.replace(/[\\/:*?"<>|]/g, "_")}`;
    files[`${filename}.svg`] = strToU8(layer.svg);
    files[`${filename}.png`] = new Uint8Array(
      await (
        await canvasBlob(await svgToCanvas(layer.svg, width, height))
      ).arrayBuffer(),
    );
  }
  download(
    new Blob([zipSync(files).slice().buffer], { type: "application/zip" }),
    `${name}-layers.zip`,
  );
}

export function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("无法读取文件。"));
    reader.readAsDataURL(file);
  });
}
