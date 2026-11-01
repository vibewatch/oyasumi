"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="empty-page">
      <h1>工作台暂时遇到了问题。</h1>
      <p>已保存的设置仍保留在此浏览器中。</p>
      <button className="button primary" onClick={reset}>
        重试
      </button>
    </main>
  );
}
