"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  Command,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { categories, tools, type Category } from "@/lib/catalog";
import Artwork from "./artwork";

export function Brand() {
  return (
    <Link href="/tools" className="brand" aria-label="晚安创作工坊首页">
      <span className="brand-mark">
        <Moon size={21} strokeWidth={2.2} />
        <i />
      </span>
      <span>
        oyasumi<span className="brand-studio"> 创作工坊</span>
        <small>晚安 · 创作者的工具箱</small>
      </span>
    </Link>
  );
}

export default function Catalog() {
  const [category, setCategory] = useState<Category | "all">("all");
  const [query, setQuery] = useState("");
  const [about, setAbout] = useState(false);
  const filtered = tools.filter(
    (tool) =>
      (category === "all" || tool.category === category) &&
      `${tool.name} ${tool.japanese} ${tool.description}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav aria-label="主导航">
            <a href="#toolbox" className="nav-active">
              创作工具箱 <span>15</span>
            </a>
            <button onClick={() => setAbout(true)}>
              关于工坊 <ArrowUpRight size={14} />
            </button>
          </nav>
          <span className="header-note">
            <i /> 为下一个灵感，添一点助力
          </span>
        </div>
      </header>
      <main className="catalog">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="tiny-star">✳</span> 给创作者的小小工具箱
            </span>
            <h1>
              小小工具，
              <br />
              大大 <em>灵感。</em>
              <svg viewBox="0 0 220 16" aria-hidden="true">
                <path
                  d="M3 10Q100 -3 215 7M22 15Q110 4 192 11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </h1>
            <p>为你想讲的故事、想描绘的世界，以及尚未浮现的新灵感。</p>
            <div className="hero-actions">
              <a className="button primary" href="#toolbox">
                寻找创作工具 <ArrowDown size={16} />
              </a>
              <span>免费使用，打开即刻创作。</span>
            </div>
            <div className="hero-benefits">
              <span>
                <Check size={14} /> 无需注册
              </span>
              <span>
                <Check size={14} /> 浏览器直接使用
              </span>
              <span>
                <Check size={14} /> 自由发挥创意
              </span>
            </div>
          </div>
          <div className="hero-visual">
            <span className="handwritten hero-note">
              从一张白纸开始，就很好{" "}
              <svg width="50" height="40" viewBox="0 0 50 40">
                <path
                  d="M4 3Q40 0 34 31M26 23L34 33 43 23"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </span>
            <div className="hero-window">
              <div className="window-title">
                <span>
                  <i />
                  <i />
                  <i />
                </span>
                <small>你的下一个精彩故事</small>
                <Sparkles size={14} />
              </div>
              <div className="hero-canvas">
                <Artwork id="komawari" hero />
                <span className="mini-bubble">如果……？</span>
                <span className="hero-pencil">✎</span>
              </div>
              <div className="window-bottom">
                <span>
                  <i /> 每次尝试，都有新视角。
                </span>
                <span>01 / ∞</span>
              </div>
            </div>
            <div className="floating-label">
              <span className="label-icon">
                <Command size={17} />
              </span>
              <span>
                少一点阻碍，
                <br />
                <strong>多一点创作。</strong>
              </span>
            </div>
            <span className="hero-spark spark-one">✦</span>
            <span className="hero-spark spark-two">✳</span>
          </div>
        </section>
        <div className="divider-note">
          <span>让“如果可以”变成“我做到了”</span>
          <span className="divider-jp">让创作，更轻松。</span>
        </div>
        <section id="toolbox" className="toolbox">
          <div className="toolbox-heading">
            <div>
              <span className="eyebrow">选一件工具，跟着灵感走。</span>
              <h2>
                今天，想做点什么？
                <span className="count-badge">15 件工具</span>
              </h2>
            </div>
            <span className="handwritten">每个灵感，都有合适的工具 ↙</span>
          </div>
          <div className="filter-bar">
            <div className="filter-tabs" role="group" aria-label="按分类筛选">
              {[
                { id: "all", label: "全部工具", count: 15 },
                { id: "manga", label: "漫画与插画", count: 11 },
                { id: "animation", label: "动画", count: 1 },
                { id: "utility", label: "实用工具", count: 3 },
              ].map((tab) => (
                <button
                  key={tab.id}
                  aria-pressed={category === tab.id}
                  className={category === tab.id ? "selected" : ""}
                  onClick={() => setCategory(tab.id as Category | "all")}
                >
                  {tab.label}
                  <span>{tab.count}</span>
                </button>
              ))}
            </div>
            <label className="search-box">
              <Search size={16} />
              <input
                placeholder="寻找创作助手……"
                aria-label="搜索工具"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button aria-label="清除搜索" onClick={() => setQuery("")}>
                  <X size={14} />
                </button>
              )}
            </label>
          </div>
          {categories
            .filter((section) => category === "all" || category === section.id)
            .map((section) => {
              const entries = filtered.filter(
                (tool) => tool.category === section.id,
              );
              if (!entries.length) return null;
              return (
                <section
                  className="tool-section"
                  key={section.id}
                  aria-labelledby={section.id}
                >
                  <div className="section-heading">
                    <span className={`category-dot ${section.id}`} />
                    <h3 id={section.id}>{section.label}</h3>
                    <span className="section-japanese">{section.japanese}</span>
                    <span className="section-description">
                      {section.description}
                    </span>
                  </div>
                  <div className="tool-grid">
                    {entries.map((tool, i) => (
                      <Link
                        className="tool-card"
                        href={`/tools/${tool.id}`}
                        key={tool.id}
                      >
                        <div className={`card-art ${tool.color}`}>
                          <span className="art-index">
                            {String(tools.indexOf(tool) + 1).padStart(2, "0")}
                          </span>
                          <Artwork id={tool.id} />
                          <span className="art-open">
                            <ArrowUpRight size={19} />
                          </span>
                          {i === 0 && section.id === "manga" && (
                            <span className="art-sticker">从这里开始</span>
                          )}
                        </div>
                        <div className="card-content">
                          <div className="card-meta">
                            <span>{tool.tag}</span>
                            <span>{tool.formats}</span>
                          </div>
                          <h4>
                            {tool.name}
                            <ArrowUpRight size={18} />
                          </h4>
                          <div className="card-japanese">{tool.japanese}</div>
                          <p>{tool.description}</p>
                          <div className="card-footer">
                            <span>
                              <i /> 免费 · 浏览器内使用
                            </span>
                            <ArrowRight size={16} />
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          {!filtered.length && (
            <div className="no-results">
              <Search size={28} />
              <h3>没有找到匹配的工具。</h3>
              <p>试试其他关键词或分类。</p>
              <button
                className="button"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                }}
              >
                显示全部工具
              </button>
            </div>
          )}
        </section>
        <section className="privacy-strip">
          <span className="privacy-icon">
            <ShieldCheck size={28} />
          </span>
          <div>
            <h3>你的创意，始终属于你。</h3>
            <p>
              文件仅在浏览器内处理，不会上传服务器。实景采风只请求公开地图数据。
            </p>
          </div>
          <span className="privacy-label">
            无需账号，不上传文件，专注创作。
          </span>
        </section>
        <section className="closing">
          <span className="closing-star">✳</span>
          <h2>
            动手创作，
            <br />
            <em>然后，好好休息。</em>
          </h2>
          <p>下次回来，工具依然在这里。</p>
          <span className="handwritten">晚安，明天见。</span>
        </section>
      </main>
      <footer className="site-footer">
        <Brand />
        <span>
          独立开发的创作工具箱。
          <br />
          灵感来自 Oyasumi Game Dev，非官方项目。
        </span>
        <a
          href="https://oyasumi-gamedev.com/tools/"
          target="_blank"
          rel="noreferrer"
        >
          访问原站工具集 <ArrowUpRight size={14} />
        </a>
        <span>为创作而生。© {new Date().getFullYear()}</span>
      </footer>
      {about && (
        <div className="modal-backdrop" onClick={() => setAbout(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="关于本项目"
            className="about-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              autoFocus
              className="modal-close"
              aria-label="关闭说明"
              onClick={() => setAbout(false)}
            >
              <X size={20} />
            </button>
            <Moon size={30} />
            <h2>小小工坊，容纳大大灵感。</h2>
            <p>
              本项目使用 Next.js 与 TypeScript 独立实现，参考 Oyasumi Game Dev
              公开的工具工作流程。
            </p>
            <p>
              未使用原站源码、插画或专有人物模型。各工作台明确说明已支持的功能；与原站仍有差异，尚不能宣称完全一致。
            </p>
            <a
              className="button primary"
              href="https://oyasumi-gamedev.com/tools/"
              target="_blank"
              rel="noreferrer"
            >
              了解原站 <ArrowUpRight size={16} />
            </a>
          </section>
        </div>
      )}
    </>
  );
}
