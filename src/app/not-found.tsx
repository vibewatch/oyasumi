import Link from "next/link";

export default function NotFound() {
  return (
    <main className="empty-page">
      <span className="eyebrow">似乎走出了页面</span>
      <h1>这里没有这个工具。</h1>
      <p>回到工具箱，寻找其他创作灵感。</p>
      <Link className="button primary" href="/tools">
        返回全部工具
      </Link>
    </main>
  );
}
