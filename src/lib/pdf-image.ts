import type { PdfImage } from "./pdf";
import { exifTransforms } from "./jpeg";

export type PdfTransform = [number, number, number, number, number, number];
export function pdfPoint(
  transform: PdfTransform,
  x: number,
  y: number,
): [number, number] {
  const [a, b, c, d, e, f] = transform,
    determinant = a * d - b * c;
  return [
    (d * (x - e) - c * (y - f)) / determinant,
    (-b * (x - e) + a * (y - f)) / determinant,
  ];
}
export function pdfImagePlacement(
  image: PdfImage,
  pageWidth: number,
  pageHeight: number,
) {
  let width = image.pixelWidth ?? 1,
    height = image.pixelHeight ?? 1;
  if (image.pixelWidth === undefined || image.pixelHeight === undefined) {
    try {
      const bytes = atob(
        image.data.slice(image.data.indexOf(",") + 1).slice(0, 44),
      );
      const buffer = Uint8Array.from(bytes, (char) => char.charCodeAt(0));
      const view = new DataView(buffer.buffer);
      width = view.getUint32(16);
      height = view.getUint32(20);
      if (!width || !height) throw new Error();
    } catch {
      width = height = 1;
    }
  }
  const orientation = image.orientation ?? 1,
    swapped = orientation >= 5 && orientation <= 8;
  const fit = Math.min(
    (pageWidth * image.scale) / 100 / (swapped ? height : width),
    (pageHeight * image.scale) / 100 / (swapped ? width : height),
  );
  width *= fit;
  height *= fit;
  const displayWidth = swapped ? height : width,
    displayHeight = swapped ? width : height;
  const angle = ((image.rotation ?? 0) * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle),
    [a, b, c, d] = exifTransforms[orientation] ?? exifTransforms[1];
  return {
    width,
    height,
    displayWidth,
    displayHeight,
    centerX: (pageWidth * image.x) / 100 + displayWidth / 2,
    centerY: (pageHeight * image.y) / 100 + displayHeight / 2,
    angle,
    matrix: [
      cos * a - sin * b,
      sin * a + cos * b,
      cos * c - sin * d,
      sin * c + cos * d,
    ] as [number, number, number, number],
  };
}
export function movePdfImage(
  image: PdfImage,
  dx: number,
  dy: number,
  transform: PdfTransform,
  width: number,
  height: number,
) {
  const start = pdfPoint(transform, 0, 0),
    end = pdfPoint(transform, dx, dy);
  return {
    ...image,
    x: Math.max(
      -100,
      Math.min(200, image.x + ((end[0] - start[0]) / width) * 100),
    ),
    y: Math.max(
      -100,
      Math.min(200, image.y + ((end[1] - start[1]) / height) * 100),
    ),
  };
}
export function resizePdfImage(
  image: PdfImage,
  dx: number,
  dy: number,
  transform: PdfTransform,
  width: number,
  height: number,
) {
  const box = pdfImagePlacement(image, width, height),
    [a, b, c, d] = box.matrix;
  const vx = a * box.width - c * box.height,
    vy = b * box.width - d * box.height;
  const start = pdfPoint(transform, 0, 0),
    end = pdfPoint(transform, dx, dy);
  const requested =
    1 +
    ((end[0] - start[0]) * vx + (end[1] - start[1]) * vy) / (vx * vx + vy * vy);
  const scale = Math.max(1, Math.min(300, image.scale * requested)),
    ratio = scale / image.scale;
  const centerX = box.centerX + (vx * (ratio - 1)) / 2,
    centerY = box.centerY + (vy * (ratio - 1)) / 2;
  return {
    ...image,
    scale,
    x: ((centerX - (box.displayWidth * ratio) / 2) / width) * 100,
    y: ((centerY - (box.displayHeight * ratio) / 2) / height) * 100,
  };
}
