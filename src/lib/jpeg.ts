function exifOrientation(bytes: Uint8Array, start: number, end: number) {
  try {
    if (String.fromCharCode(...bytes.subarray(start, start + 6)) !== "Exif\0\0")
      return 1;
    const offset = start + 6,
      view = new DataView(bytes.buffer, bytes.byteOffset, end);
    const endian = view.getUint16(offset),
      little = endian === 0x4949;
    if (
      (!little && endian !== 0x4d4d) ||
      view.getUint16(offset + 2, little) !== 42
    )
      return 1;
    const directory = offset + view.getUint32(offset + 4, little),
      count = view.getUint16(directory, little);
    if (count > 1000 || directory + 2 + count * 12 > end) return 1;
    for (let i = 0; i < count; i++) {
      const entry = directory + 2 + i * 12;
      if (
        view.getUint16(entry, little) === 0x112 &&
        view.getUint16(entry + 2, little) === 3 &&
        view.getUint32(entry + 4, little) === 1
      ) {
        const orientation = view.getUint16(entry + 8, little);
        return orientation >= 1 && orientation <= 8 ? orientation : 1;
      }
    }
  } catch {
    return 1;
  }
  return 1;
}

export function stripJpegMetadata(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw new Error("不是有效的 JPEG 图片。");
  const chunks = [bytes.subarray(0, 2)];
  let offset = 2,
    width = 0,
    height = 0,
    orientation = 1,
    scan = false,
    ended = false;
  while (offset < bytes.length) {
    const start = offset;
    if (bytes[offset++] !== 0xff) throw new Error("JPEG 图片结构损坏。");
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) {
      chunks.push(bytes.subarray(start, offset));
      ended = true;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.subarray(start, offset));
      continue;
    }
    if (offset + 2 > bytes.length) throw new Error("JPEG 图片不完整。");
    const length = bytes[offset] * 256 + bytes[offset + 1],
      end = offset + length,
      payload = offset + 2;
    if (length < 2 || end > bytes.length) throw new Error("JPEG 图片不完整。");
    if (
      marker === 0xe1 &&
      String.fromCharCode(...bytes.subarray(payload, payload + 6)) ===
        "Exif\0\0"
    )
      orientation = exifOrientation(bytes, payload, end);
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      if (length < 8) throw new Error("JPEG 尺寸信息损坏。");
      height = bytes[payload + 1] * 256 + bytes[payload + 2];
      width = bytes[payload + 3] * 256 + bytes[payload + 4];
    }
    if (marker === 0xda) {
      let next = end;
      while (next < bytes.length) {
        if (bytes[next] !== 0xff) {
          next++;
          continue;
        }
        let code = next + 1;
        while (bytes[code] === 0xff) code++;
        if (bytes[code] === 0 || (bytes[code] >= 0xd0 && bytes[code] <= 0xd7)) {
          next = code + 1;
          continue;
        }
        break;
      }
      chunks.push(bytes.subarray(start, next));
      offset = next;
      scan = true;
      continue;
    }
    const adobe =
      marker === 0xee &&
      String.fromCharCode(...bytes.subarray(payload, payload + 5)) ===
        "Adobe" &&
      length === 14;
    if ((!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe) || adobe)
      chunks.push(bytes.subarray(start, end));
    offset = end;
  }
  if (!width || !height || !scan || !ended)
    throw new Error("JPEG 图片缺少尺寸或完整扫描数据。");
  const data = new Uint8Array(
    chunks.reduce((sum, chunk) => sum + chunk.length, 0),
  );
  offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return { data, width, height, orientation };
}

export const exifTransforms: Record<number, [number, number, number, number]> =
  {
    1: [1, 0, 0, 1],
    2: [-1, 0, 0, 1],
    3: [-1, 0, 0, -1],
    4: [1, 0, 0, -1],
    5: [0, -1, -1, 0],
    6: [0, -1, 1, 0],
    7: [0, 1, 1, 0],
    8: [0, 1, -1, 0],
  };
