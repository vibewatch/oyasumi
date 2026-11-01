import test from "node:test";
import assert from "node:assert/strict";
import { stripJpegMetadata } from "../src/lib/jpeg";

const segment = (marker: number, bytes: number[]) => [
  0xff,
  marker,
  (bytes.length + 2) >> 8,
  (bytes.length + 2) & 255,
  ...bytes,
];
function exif(orientation: number) {
  return [
    ...Buffer.from("Exif\0\0"),
    0x49,
    0x49,
    42,
    0,
    8,
    0,
    0,
    0,
    1,
    0,
    0x12,
    1,
    3,
    0,
    1,
    0,
    0,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    ...Buffer.from("GPS_SENTINEL"),
  ];
}
const frame = segment(
  0xc0,
  [8, 0, 20, 0, 40, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0],
);
const scan = [0xff, 0xda, 0, 2, 42, 0xff, 0, 0x11, 0xff, 0xd9];
test("JPEG metadata removal keeps compressed scans byte-for-byte, strips GPS/XMP/comments and retains every EXIF transform", () => {
  for (let orientation = 1; orientation <= 8; orientation++) {
    const bytes = Uint8Array.from([
      0xff,
      0xd8,
      ...segment(0xe1, exif(orientation)),
      ...segment(0xe1, [...Buffer.from("XMP_PRIVATE_SENTINEL")]),
      ...segment(0xfe, [...Buffer.from("COMMENT_SENTINEL")]),
      ...frame,
      ...scan,
    ]);
    const result = stripJpegMetadata(bytes);
    assert.equal(result.orientation, orientation);
    assert.deepEqual([result.width, result.height], [40, 20]);
    assert.deepEqual(
      result.data,
      Uint8Array.from([0xff, 0xd8, ...frame, ...scan]),
    );
    assert.equal(Buffer.from(result.data).includes("SENTINEL"), false);
  }
});
test("malformed JPEG segment bounds fail safely and malformed EXIF cannot read outside its segment", () => {
  assert.throws(() => stripJpegMetadata(new Uint8Array([0, 0])), /JPEG/);
  assert.throws(
    () =>
      stripJpegMetadata(
        new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0]),
      ),
    /不完整/,
  );
  const bytes = Uint8Array.from([
    0xff,
    0xd8,
    ...segment(0xe1, [...Buffer.from("Exif\0\0II")]),
    ...frame,
    ...scan,
  ]);
  assert.equal(stripJpegMetadata(bytes).orientation, 1);
});
test("JPEG metadata between scans and after EOI is removed without altering stuffed/restart entropy or Adobe color transforms", () => {
  const adobe = segment(0xee, [...Buffer.from("Adobe"), 0, 100, 0, 0, 0, 0, 1]),
    first = [0xff, 0xda, 0, 2, 1, 0xff, 0, 42, 0xff, 0xd0, 2],
    quantization = segment(0xdb, [0, 1, 2, 3]),
    bytes = Uint8Array.from([
      0xff,
      0xd8,
      ...adobe,
      ...frame,
      ...first,
      ...segment(0xe1, exif(6)),
      ...quantization,
      ...scan,
      ...Buffer.from("TRAILING_PRIVATE_SENTINEL"),
    ]);
  const result = stripJpegMetadata(bytes);
  assert.equal(result.orientation, 6);
  assert.deepEqual(
    result.data,
    Uint8Array.from([
      0xff,
      0xd8,
      ...adobe,
      ...frame,
      ...first,
      ...quantization,
      ...scan,
    ]),
  );
  const bigEndian = [
    ...Buffer.from("Exif\0\0MM"),
    0,
    42,
    0,
    0,
    0,
    8,
    0,
    1,
    1,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    8,
    0,
    0,
    0,
    0,
    0,
    0,
  ];
  assert.equal(
    stripJpegMetadata(
      Uint8Array.from([
        0xff,
        0xd8,
        ...segment(0xe1, bigEndian),
        ...frame,
        ...scan,
      ]),
    ).orientation,
    8,
  );
});
