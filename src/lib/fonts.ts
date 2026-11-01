import { sitePath } from "./site-path";

let chineseFont: Promise<Uint8Array> | undefined;
export function loadChineseFont() {
  if (!chineseFont) {
    chineseFont = fetch(sitePath("/fonts/NotoSansSC.ttf"), {
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("中文字体加载失败，请稍后重试。");
        return new Uint8Array(await response.arrayBuffer());
      })
      .catch((error) => {
        chineseFont = undefined;
        throw error;
      });
  }
  return chineseFont;
}
