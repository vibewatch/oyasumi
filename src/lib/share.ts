import { strToU8, strFromU8, zlibSync, unzlibSync } from "fflate";

export function encodeProject(tool: string, data: unknown) {
  const json = JSON.stringify({ version: 1, tool, data });
  const source = strToU8(json);
  if (source.length > 1_000_000)
    throw new Error("项目过大，无法放入分享链接，请保存项目文件。");
  const bytes = zlibSync(source);
  const encoded = btoa(
    Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  if (encoded.length > 32000)
    throw new Error("项目过大，无法放入分享链接，请保存项目文件。");
  return encoded;
}

export function decodeProject(encoded: string): {
  version: number;
  tool: string;
  data: unknown;
} {
  if (encoded.length > 32000) throw new Error("分享链接过长。");
  const bytes = Uint8Array.from(
    atob(encoded.replaceAll("-", "+").replaceAll("_", "/")),
    (char) => char.charCodeAt(0),
  );
  const output = new Uint8Array(1_000_001);
  const inflated = unzlibSync(bytes, { out: output });
  if (inflated.length > 1_000_000) throw new Error("分享项目超过大小限制。");
  const json = strFromU8(inflated);
  const project = JSON.parse(json);
  if (!project || project.version !== 1 || typeof project.tool !== "string")
    throw new Error("无效的分享链接。");
  return project;
}
