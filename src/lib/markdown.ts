export function markdownOutline(source: string) {
  let fence: string | null = null;
  const used = new Map<string, number>();
  return source.split(/\r?\n/).flatMap((line, index) => {
    const matchFence = line.match(/^\s*(`{3,}|~{3,})/);
    if (matchFence) {
      if (!fence) fence = matchFence[1][0];
      else if (matchFence[1][0] === fence) fence = null;
      return [];
    }
    if (fence) return [];
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!match) return [];
    const title = match[2].replace(/[*_`]/g, "");
    const base =
      title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .replace(/\s+/g, "-") || "section";
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    return [
      {
        line: index + 1,
        level: match[1].length,
        title,
        id: `${base}${count ? `-${count}` : ""}`,
      },
    ];
  });
}
export const markdownSample = `# 安放灵感的小天地

每一个大项目，都始于一条小笔记。

## 创作计划

- [x] 泡一杯茶
- [x] 打开一张新页面
- [ ] 跟随有趣的灵感

> 不必一次写完整个故事，先写好下一句就行。

## 一些实用工具

| 工具 | 用途 |
| --- | --- |
| 漫画分镜生成器 | 寻找叙事节奏 |
| 对白气泡生成器 | 为灵感赋予声音 |
| 世界扭蛋 | 想象一个新世界 |

## 一小段代码

\`\`\`typescript
function makeSomething(idea: string) {
  return { idea, possibility: Infinity };
}
\`\`\`

## 创作流程

\`\`\`mermaid
flowchart LR
  A[记录灵感] --> B[创作草稿] --> C[分享作品]
\`\`\`

文件只在浏览器内处理。使用 Chrome 或 Edge 的 **打开并实时跟踪**，即可跟随本地文件的变化。
`;
