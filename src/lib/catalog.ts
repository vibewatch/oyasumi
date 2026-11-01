export type Category = "manga" | "animation" | "utility";
export type ToolId =
  | "komawari"
  | "namegacha"
  | "comicalizer"
  | "haikeigacha"
  | "rokehan"
  | "worldgacha"
  | "comicmodeler"
  | "posegacha"
  | "fukidashi"
  | "koukasen"
  | "giongo"
  | "yurashie"
  | "md-viewer"
  | "pdf-editor"
  | "thumbgacha";

export interface Tool {
  id: ToolId;
  name: string;
  japanese: string;
  description: string;
  category: Category;
  tag: string;
  color: string;
  formats: string;
}

export const tools: Tool[] = [
  {
    id: "komawari",
    name: "漫画分镜生成器",
    japanese: "画格布局与变异",
    description: "找到漫画的叙事节奏，批量生成、变异并导出分镜布局。",
    category: "manga",
    tag: "从这里开始",
    color: "lavender",
    formats: "SVG · PNG",
  },
  {
    id: "namegacha",
    name: "人物分镜扭蛋",
    japanese: "人物、对白与镜头",
    description: "用人物站位、镜头变化和对白，构思你的故事场景。",
    category: "manga",
    tag: "故事创作",
    color: "peach",
    formats: "SVG · PNG",
  },
  {
    id: "comicalizer",
    name: "剧本转漫画",
    japanese: "从剧本到分镜",
    description: "将逐页剧本和对白转化为漫画分镜草稿。",
    category: "manga",
    tag: "故事创作",
    color: "mint",
    formats: "SVG · PNG · JSON",
  },
  {
    id: "haikeigacha",
    name: "室内背景扭蛋",
    japanese: "程序化室内场景",
    description: "教室、温馨卧室、图书馆，为绘画生成三维室内背景。",
    category: "manga",
    tag: "三维工作台",
    color: "butter",
    formats: "PNG · GLB · OBJ",
  },
  {
    id: "rokehan",
    name: "实景采风",
    japanese: "真实建筑参考",
    description: "从真实建筑轮廓出发，用新的视角探索熟悉的街道。",
    category: "manga",
    tag: "OpenStreetMap",
    color: "blue",
    formats: "PNG · GLB · OBJ",
  },
  {
    id: "worldgacha",
    name: "世界扭蛋",
    japanese: "程序化小镇与地形",
    description: "创造不存在的小镇，塑造天际线、街区与地形。",
    category: "manga",
    tag: "三维工作台",
    color: "mint",
    formats: "PNG · GLB · OBJ",
  },
  {
    id: "comicmodeler",
    name: "漫画建模器",
    japanese: "三维场景搭建",
    description: "摆放、变换和组合三维物体，搭建自己的场景。",
    category: "manga",
    tag: "三维工作台",
    color: "lavender",
    formats: "GLB · OBJ · PNG",
  },
  {
    id: "posegacha",
    name: "姿势扭蛋",
    japanese: "可调节绘画人偶",
    description: "通过可调节的三维绘画人偶，研究动作与身体姿态。",
    category: "manga",
    tag: "人物练习",
    color: "peach",
    formats: "PNG · GLB · JSON",
  },
  {
    id: "fukidashi",
    name: "对白气泡生成器",
    japanese: "漫画对白与气泡",
    description: "耳语、思考或大喊，为每句对白找到合适的气泡。",
    category: "manga",
    tag: "16 种形状",
    color: "butter",
    formats: "SVG · PNG",
  },
  {
    id: "koukasen",
    name: "效果线与网点",
    japanese: "集中线、网点与纹理",
    description: "叠加集中线、网点和纹理，让画面更有表现力。",
    category: "manga",
    tag: "多层叠加",
    color: "blue",
    formats: "SVG · PNG",
  },
  {
    id: "giongo",
    name: "拟声字生成器",
    japanese: "中文拟声字设计",
    description: "让文字发出震撼的声音，自由弯曲、旋转和设计漫画拟声字。",
    category: "manga",
    tag: "字体实验",
    color: "peach",
    formats: "SVG · PNG",
  },
  {
    id: "yurashie",
    name: "摇动插画工坊",
    japanese: "静态插画动画化",
    description: "涂出静态插画中需要摇动的部分，让头发飘动、人物呼吸。",
    category: "animation",
    tag: "让画面动起来",
    color: "lavender",
    formats: "PNG 精灵图 · APNG · 视频",
  },
  {
    id: "md-viewer",
    name: "Markdown 阅读器",
    japanese: "本地笔记与代码预览",
    description: "阅读、编辑并实时跟踪本地笔记、代码与创意文档。",
    category: "utility",
    tag: "阅读与写作",
    color: "mint",
    formats: "MD · Print / PDF",
  },
  {
    id: "pdf-editor",
    name: "PDF 编辑器",
    japanese: "PDF 与照片整理",
    description: "调整页面顺序、添加注释，或将多张照片合成为 PDF。",
    category: "utility",
    tag: "本地文件处理",
    color: "butter",
    formats: "PDF",
  },
  {
    id: "thumbgacha",
    name: "封面扭蛋",
    japanese: "标题、配色与封面",
    description: "输入标题，尝试不同配色与构图，找到令人眼前一亮的封面。",
    category: "utility",
    tag: "醒目封面",
    color: "blue",
    formats: "SVG · PNG",
  },
];

export const categories = [
  {
    id: "manga" as const,
    label: "漫画与插画",
    japanese: "漫画",
    description: "从第一格草稿，到最后一处拟声字。",
  },
  {
    id: "animation" as const,
    label: "动画",
    japanese: "让静态画面动起来",
    description: "小小的动态，让画面焕发生机。",
  },
  {
    id: "utility" as const,
    label: "实用工具",
    japanese: "本地文件小帮手",
    description: "少些繁琐操作，多些创作时间。",
  },
];
