import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "晚安创作工坊 — 小小工具，大大灵感",
    template: "%s · 晚安创作工坊",
  },
  description:
    "漫画、插画、动画与日常创作工具集。浏览器内本地处理，免费使用，无需注册。",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
