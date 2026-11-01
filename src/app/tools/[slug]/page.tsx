import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tools } from "@/lib/catalog";
import ToolWorkspace from "@/components/tool-workspace";

export function generateStaticParams() {
  return tools.map((tool) => ({ slug: tool.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = tools.find((entry) => entry.id === slug);
  return {
    title: tool?.name ?? "Tool not found",
    description: tool?.description,
  };
}

export default async function ToolPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = tools.find((entry) => entry.id === slug);
  if (!tool) notFound();
  return <ToolWorkspace tool={tool} />;
}
