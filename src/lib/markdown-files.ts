export interface MarkdownFileHandle {
  kind?: "file";
  getFile(): Promise<File>;
  requestPermission?: (options: { mode: "read" }) => Promise<PermissionState>;
}
export interface MarkdownDirectoryHandle {
  kind: "directory";
  name: string;
  values(): AsyncIterableIterator<
    MarkdownDirectoryHandle | (MarkdownFileHandle & { name: string })
  >;
}
export interface MarkdownFileEntry {
  path: string;
  file: File;
  handle?: MarkdownFileHandle;
}
interface WebkitEntry {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  file(
    success: (file: File) => void,
    failure: (error: DOMException) => void,
  ): void;
  createReader(): {
    readEntries(
      success: (entries: WebkitEntry[]) => void,
      failure: (error: DOMException) => void,
    ): void;
  };
}
const ignored = new Set([".git", "node_modules", ".next"]);
export const isMarkdown = (path: string) =>
  /\.(?:md|markdown|mdx)$/i.test(path);
export const isMarkdownImage = (path: string) =>
  /\.(?:png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i.test(path);
const isText = (path: string) =>
  /\.(?:md|markdown|mdx|txt|jsonc?|[cm]?jsx?|tsx?|py|css|scss|html?|xml|ya?ml|toml|ini|sh|bash|sql|rs|go|java|[ch](?:pp)?|log|csv|svg)$/i.test(
    path,
  );

export function resolveMarkdownPath(
  documentPath: string,
  href: string,
): { path: string; hash: string } | null {
  try {
    const hashIndex = href.indexOf("#");
    const raw = decodeURIComponent(
      (hashIndex < 0 ? href : href.slice(0, hashIndex)).split("?")[0],
    ).replace(/\\/g, "/");
    if (!raw || /^[a-z][a-z\d+.-]*:|^\/|[\0-\x1f]/i.test(raw)) return null;
    const segments = documentPath.split("/").slice(0, -1);
    for (const segment of raw.split("/")) {
      if (!segment || segment === ".") continue;
      if (segment === "..") {
        if (!segments.length) return null;
        segments.pop();
      } else segments.push(segment);
    }
    return {
      path: segments.join("/"),
      hash: hashIndex < 0 ? "" : decodeURIComponent(href.slice(hashIndex + 1)),
    };
  } catch {
    return null;
  }
}

function collector() {
  const entries: MarkdownFileEntry[] = [];
  let total = 0,
    visited = 0;
  return {
    entries,
    visit() {
      if (++visited > 5000)
        throw new Error("文件夹最多扫描 5000 个项目，请选择较小的子文件夹。");
    },
    add(entry: MarkdownFileEntry) {
      if (!isText(entry.path) && !isMarkdownImage(entry.path)) return;
      if (
        entry.file.size > (isMarkdownImage(entry.path) ? 20_000_000 : 5_000_000)
      )
        throw new Error(`${entry.path} 超出文本 5 MB／图片 20 MB 限制。`);
      total += entry.file.size;
      if (total > 64_000_000)
        throw new Error("文件夹中的文本与图片合计不能超过 64 MB。");
      entries.push(entry);
    },
  };
}

export async function collectMarkdownDirectory(root: MarkdownDirectoryHandle) {
  const result = collector();
  const walk = async (
    directory: MarkdownDirectoryHandle,
    prefix: string,
    depth: number,
  ) => {
    if (depth > 32) throw new Error("文件夹层级超过 32 层。");
    for await (const entry of directory.values()) {
      result.visit();
      if (ignored.has(entry.name)) continue;
      const path = prefix + entry.name;
      if (entry.kind === "directory") await walk(entry, path + "/", depth + 1);
      else if (isText(path) || isMarkdownImage(path))
        result.add({ path, file: await entry.getFile(), handle: entry });
    }
  };
  await walk(root, "", 0);
  return result.entries;
}

export function collectMarkdownFiles(files: File[]) {
  const result = collector();
  for (const file of files) {
    result.visit();
    result.add({ path: file.webkitRelativePath || file.name, file });
  }
  return result.entries;
}

export async function collectMarkdownDrop(
  data: DataTransfer,
): Promise<MarkdownFileEntry[]> {
  const items = Array.from(data.items).filter((item) => item.kind === "file");
  const files = Array.from(data.files);
  const handles = items.map((item) => {
    const getHandle = (
      item as DataTransferItem & {
        getAsFileSystemHandle?: () => Promise<
          MarkdownDirectoryHandle | MarkdownFileHandle | null
        >;
      }
    ).getAsFileSystemHandle;
    return getHandle?.call(item);
  });
  const webkit = items.map(
    (item) => item.webkitGetAsEntry?.() as WebkitEntry | null,
  );
  if (handles.length && handles.every(Boolean)) {
    const picked = await Promise.all(handles).catch(() => []);
    if (picked.length && picked.every(Boolean)) {
      const result = collector();
      for (const handle of picked) {
        if (!handle) continue;
        if (handle.kind === "directory") {
          for (const entry of await collectMarkdownDirectory(handle)) {
            result.visit();
            result.add({ ...entry, path: `${handle.name}/${entry.path}` });
          }
        } else {
          const file = await handle.getFile();
          result.visit();
          result.add({ path: file.name, file, handle });
        }
      }
      return result.entries;
    }
  }
  if (webkit.some((entry) => entry?.isDirectory)) {
    const result = collector();
    const walk = async (entry: WebkitEntry, prefix: string, depth: number) => {
      result.visit();
      if (ignored.has(entry.name)) return;
      if (depth > 32) throw new Error("文件夹层级超过 32 层。");
      const path = prefix + entry.name;
      if (entry.isFile) {
        if (isText(path) || isMarkdownImage(path))
          result.add({
            path,
            file: await new Promise<File>((resolve, reject) =>
              entry.file(resolve, reject),
            ),
          });
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        while (true) {
          const batch = await new Promise<WebkitEntry[]>((resolve, reject) =>
            reader.readEntries(resolve, reject),
          );
          if (!batch.length) break;
          for (const child of batch) await walk(child, path + "/", depth + 1);
        }
      }
    };
    for (const entry of webkit) if (entry) await walk(entry, "", 0);
    return result.entries;
  }
  return collectMarkdownFiles(files);
}
