"use client";

import { useRef, useState, type PointerEvent, type KeyboardEvent } from "react";
import { bubbleSvg, type BubbleOptions } from "@/lib/graphics";
import { bubbleGeometry, bubbleNodes, bubbleTails } from "@/lib/bubble-detail";
import { editBubblePoint } from "@/lib/bubble-project";
import { newSeed } from "@/lib/random";

export default function BubbleEditor({
  value,
  onChange,
  handles,
  mode,
  textVisible,
}: {
  value: BubbleOptions;
  onChange(value: BubbleOptions): void;
  handles: boolean;
  mode: string;
  textVisible: boolean;
}) {
  const [draft, setDraft] = useState<{
    options: BubbleOptions;
    frame: ReturnType<typeof bubbleGeometry>;
  } | null>(null);
  const drag = useRef<{
    id: number;
    handle: string;
    initial: BubbleOptions;
    latest: BubbleOptions;
    offsetX: number;
    offsetY: number;
    frame: ReturnType<typeof bubbleGeometry>;
  } | null>(null);
  const current = draft?.options ?? value,
    geometry = bubbleGeometry(current);
  const frame = draft?.frame ?? geometry;
  const content = bubbleSvg({
    ...current,
    outlineText: true,
    showText: current.showText && textVisible,
  })
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>$/, "");
  const position = (event: PointerEvent<SVGSVGElement>) => {
    const transform = event.currentTarget.getScreenCTM();
    return transform
      ? new DOMPoint(event.clientX, event.clientY).matrixTransform(
          transform.inverse(),
        )
      : new DOMPoint();
  };
  const remove = (id: string) => {
    const nodes = bubbleNodes(value);
    if (nodes.length > 3)
      onChange({ ...value, nodes: nodes.filter((node) => node.id !== id) });
  };
  const box = geometry.textBoxes[0];
  const scale = Math.max(1, frame.width / 700, frame.height / 520);
  const moveKey = (
    event: KeyboardEvent,
    handle: string,
    x: number,
    y: number,
  ) => {
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const delta = directions[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 2;
    onChange(
      editBubblePoint(value, handle, x + delta[0] * step, y + delta[1] * step),
    );
  };
  return (
    <div className="preview-stage bubble-editor-stage">
      <svg
        className="bubble-editor"
        role="group"
        aria-label="气泡编辑画布"
        viewBox={`${frame.left} ${frame.top} ${frame.width} ${frame.height}`}
        onPointerDown={(event) => {
          if (!handles || event.button !== 0) return;
          const target = event.target as Element;
          const direct = target
            .closest("[data-handle]")
            ?.getAttribute("data-handle");
          const handle =
            direct ??
            (mode === "尾巴" && bubbleTails(value).length
              ? `tail:${bubbleTails(value)[0].id}`
              : "");
          if (!handle) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          const p = position(event),
            [kind, id] = handle.split(":");
          const anchor =
            kind === "node"
              ? geometry.handles.find((node) => node.id === id)
              : kind === "root"
                ? geometry.tailHandles.find((tail) => tail.id === id)
                : kind === "text"
                  ? box
                  : bubbleTails(value).find((tail) => tail.id === id);
          const offsetX = direct && anchor ? anchor.x - p.x : 0,
            offsetY = direct && anchor ? anchor.y - p.y : 0;
          const latest = direct
            ? value
            : editBubblePoint(value, handle, p.x, p.y);
          drag.current = {
            id: event.pointerId,
            handle,
            initial: value,
            latest,
            offsetX,
            offsetY,
            frame: geometry,
          };
          setDraft({ options: latest, frame: geometry });
        }}
        onPointerMove={(event) => {
          const session = drag.current;
          if (!session || session.id !== event.pointerId) return;
          const p = position(event),
            latest = editBubblePoint(
              session.initial,
              session.handle,
              p.x + session.offsetX,
              p.y + session.offsetY,
            );
          session.latest = latest;
          setDraft({ options: latest, frame: session.frame });
        }}
        onPointerUp={(event) => {
          const session = drag.current;
          if (!session || session.id !== event.pointerId) return;
          drag.current = null;
          setDraft(null);
          onChange(session.latest);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDraft(null);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setDraft(null);
        }}
        onDoubleClick={(event) => {
          if (!handles || mode !== "轮廓") return;
          const id = (event.target as Element)
            .closest("[data-node]")
            ?.getAttribute("data-node");
          if (id) remove(id);
          else if (bubbleNodes(value).length < 320) {
            const transform = event.currentTarget.getScreenCTM();
            if (!transform) return;
            const p = new DOMPoint(
              event.clientX,
              event.clientY,
            ).matrixTransform(transform.inverse());
            onChange(editBubblePoint(value, `add:${newSeed()}`, p.x, p.y));
          }
        }}
      >
        <g
          role="img"
          aria-label="对白气泡预览"
          dangerouslySetInnerHTML={{ __html: content }}
        />
        {handles && (
          <>
            {geometry.handles.map((node, i) => (
              <circle
                key={node.id}
                cx={node.x}
                cy={node.y}
                r={8 * scale}
                className="bubble-node"
                data-node={node.id}
                data-handle={`node:${node.id}`}
                role="button"
                aria-label={`轮廓点 ${i + 1}`}
                tabIndex={0}
                onContextMenu={(event) => {
                  event.preventDefault();
                  remove(node.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Delete" || event.key === "Backspace") {
                    event.preventDefault();
                    remove(node.id);
                  } else moveKey(event, `node:${node.id}`, node.x, node.y);
                }}
              />
            ))}
            {bubbleTails(current).map((tail, i) => {
              const root = geometry.tailHandles.find(
                  (entry) => entry.id === tail.id,
                )!,
                radius = 8 * scale;
              return (
                <g key={tail.id}>
                  <path
                    d={`M${tail.x},${tail.y - radius} l${radius},${radius} ${-radius},${radius} ${-radius},${-radius}Z`}
                    className="bubble-tail-handle"
                    data-handle={`tail:${tail.id}`}
                    role="button"
                    aria-label={`尾巴 ${i + 1} 尖端`}
                    tabIndex={0}
                    onKeyDown={(event) =>
                      moveKey(event, `tail:${tail.id}`, tail.x, tail.y)
                    }
                  />
                  <rect
                    x={root.x - radius}
                    y={root.y - radius}
                    width={radius * 2}
                    height={radius * 2}
                    className="bubble-tail-handle"
                    data-handle={`root:${tail.id}`}
                    role="button"
                    aria-label={`尾巴 ${i + 1} 根部`}
                    tabIndex={0}
                    onKeyDown={(event) =>
                      moveKey(event, `root:${tail.id}`, root.x, root.y)
                    }
                  />
                </g>
              );
            })}
            <path
              d={`M${box.x - 12 * scale},${box.y}h${24 * scale} M${box.x},${box.y - 12 * scale}v${24 * scale}`}
              className="bubble-text-handle"
              data-handle="text:center"
              role="button"
              aria-label="文字位置"
              tabIndex={0}
              onKeyDown={(event) => moveKey(event, "text:center", box.x, box.y)}
            />
          </>
        )}
      </svg>
    </div>
  );
}
