"use client";

import {
  useEffect,
  useRef,
  useState,
  type CanvasHTMLAttributes,
  type PointerEvent,
  type ReactElement,
} from "react";
import {
  defaultMotionView,
  scaleMotionView,
  type MotionView,
  type ViewPoint,
} from "@/lib/animation-view";

export type TouchSession = "start" | "paint" | "cancel" | "end";

export function AnimationViewport({
  children,
  disabled,
  onTouchSession,
}: {
  children: ReactElement<CanvasHTMLAttributes<HTMLCanvasElement>>;
  disabled: boolean;
  onTouchSession: (phase: TouchSession) => void;
}) {
  const [view, setView] = useState(defaultMotionView);
  const [pan, setPan] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const space = useRef(false);
  const current = useRef(view);
  const fingers = useRef(new Map<number, ViewPoint>());
  const pending = useRef<{ id: number; point: ViewPoint } | null>(null);
  const navigating = useRef(false);
  const panning = useRef<{ point: ViewPoint; view: MotionView } | null>(null);
  const pinch = useRef<{
    point: ViewPoint;
    origin: ViewPoint;
    distance: number;
    view: MotionView;
  } | null>(null);
  useEffect(() => {
    current.current = view;
  }, [view]);
  useEffect(() => {
    const element = stage.current?.querySelector("canvas");
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (disabled) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const multiplier = Math.exp(
        Math.max(-1, Math.min(1, -event.deltaY / 500)),
      );
      setView((value) =>
        scaleMotionView(
          value,
          value.zoom * multiplier,
          { x: event.clientX, y: event.clientY },
          { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        ),
      );
    };
    const blur = () => {
      space.current = false;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("blur", blur);
    return () => {
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("blur", blur);
    };
  }, [disabled]);
  const contact = (event: PointerEvent<HTMLCanvasElement>) => ({
    x: event.clientX,
    y: event.clientY,
  });
  const pair = () => {
    const [a, b] = [...fingers.current.values()];
    return {
      point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  };
  const deferredDown = (
    event: PointerEvent<HTMLCanvasElement>,
    point: ViewPoint,
  ) => {
    const delayed = Object.assign(Object.create(event), {
      clientX: point.x,
      clientY: point.y,
      type: "deferred",
    }) as PointerEvent<HTMLCanvasElement>;
    children.props.onPointerDown?.(delayed);
    onTouchSession("paint");
  };
  const removeFinger = (event: PointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
    if (fingers.current.size === 0) {
      navigating.current = false;
      pending.current = null;
      onTouchSession("end");
    }
  };
  const original = children.props;
  return (
    <>
      <div
        className="button-row"
        style={{ flexWrap: "wrap", marginBottom: 12 }}
      >
        <button
          className={`button small ${pan ? "primary" : ""}`}
          disabled={disabled}
          aria-pressed={pan}
          onClick={() => setPan(!pan)}
        >
          平移视图
        </button>
        <button
          className="button small"
          disabled={disabled || view.zoom <= 0.25}
          onClick={() =>
            setView((value) => ({
              ...value,
              zoom: Math.max(0.25, value.zoom / 1.25),
            }))
          }
        >
          缩小预览
        </button>
        <button
          className="button small"
          disabled={disabled || view.zoom >= 8}
          onClick={() =>
            setView((value) => ({
              ...value,
              zoom: Math.min(8, value.zoom * 1.25),
            }))
          }
        >
          放大预览
        </button>
        <button
          className="button small"
          disabled={disabled}
          onClick={() => {
            setView(defaultMotionView);
            setPan(false);
          }}
        >
          适应视图
        </button>
        <span aria-live="polite">
          {Math.round(view.zoom * 100)}% · 相对适应尺寸
        </span>
      </div>
      <div className="animation-stage" ref={stage}>
        <canvas
          {...original}
          style={{
            ...original.style,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            transformOrigin: "center",
            cursor: pan ? "grab" : "crosshair",
          }}
          onKeyDown={(event) => {
            if (!disabled && event.code === "Space") {
              event.preventDefault();
              space.current = true;
              return;
            }
            if (
              !disabled &&
              !event.ctrlKey &&
              !event.metaKey &&
              event.key.toLowerCase() === "f"
            ) {
              event.preventDefault();
              setView(defaultMotionView);
              return;
            }
            if (
              !disabled &&
              !event.ctrlKey &&
              !event.metaKey &&
              event.key.toLowerCase() === "h"
            ) {
              event.preventDefault();
              setPan(!pan);
              return;
            }
            original.onKeyDown?.(event);
          }}
          onKeyUp={(event) => {
            if (event.code === "Space") space.current = false;
            original.onKeyUp?.(event);
          }}
          onPointerDown={(event) => {
            if (disabled) {
              original.onPointerDown?.(event);
              return;
            }
            event.currentTarget.focus({ preventScroll: true });
            event.currentTarget.setPointerCapture(event.pointerId);
            if (event.pointerType === "touch") {
              fingers.current.set(event.pointerId, contact(event));
              if (fingers.current.size === 1) {
                onTouchSession("start");
                pending.current = {
                  id: event.pointerId,
                  point: contact(event),
                };
              } else {
                if (!navigating.current) {
                  onTouchSession("cancel");
                  const box = event.currentTarget.getBoundingClientRect();
                  pinch.current = {
                    ...pair(),
                    origin: {
                      x: box.x + box.width / 2,
                      y: box.y + box.height / 2,
                    },
                    view: current.current,
                  };
                }
                pending.current = null;
                navigating.current = true;
              }
              return;
            }
            if (pan || space.current) {
              panning.current = {
                point: contact(event),
                view: current.current,
              };
              return;
            }
            original.onPointerDown?.(event);
          }}
          onPointerMove={(event) => {
            if (disabled) {
              original.onPointerMove?.(event);
              return;
            }
            if (
              !disabled &&
              event.pointerType === "touch" &&
              fingers.current.has(event.pointerId)
            ) {
              fingers.current.set(event.pointerId, contact(event));
              if (navigating.current) {
                const start = pinch.current;
                if (start && fingers.current.size >= 2) {
                  const next = pair();
                  const scaled = scaleMotionView(
                    start.view,
                    (start.view.zoom * next.distance) / start.distance,
                    start.point,
                    start.origin,
                  );
                  setView({
                    ...scaled,
                    x: scaled.x + next.point.x - start.point.x,
                    y: scaled.y + next.point.y - start.point.y,
                  });
                }
                return;
              }
              const first = pending.current;
              if (first?.id === event.pointerId) {
                pending.current = null;
                if (pan || space.current)
                  panning.current = {
                    point: first.point,
                    view: current.current,
                  };
                else deferredDown(event, first.point);
              }
            }
            const held = panning.current;
            if (held && event.buttons === 1) {
              setView({
                ...held.view,
                x: held.view.x + event.clientX - held.point.x,
                y: held.view.y + event.clientY - held.point.y,
              });
              return;
            }
            original.onPointerMove?.(event);
          }}
          onPointerUp={(event) => {
            if (
              !navigating.current &&
              pending.current?.id === event.pointerId &&
              !pan &&
              !space.current
            )
              deferredDown(event, pending.current.point);
            if (!navigating.current && !panning.current)
              original.onPointerUp?.(event);
            panning.current = null;
            removeFinger(event);
          }}
          onPointerCancel={(event) => {
            if (event.pointerType === "touch" && !navigating.current)
              onTouchSession("cancel");
            original.onPointerCancel?.(event);
            panning.current = null;
            removeFinger(event);
          }}
          onLostPointerCapture={(event) => {
            original.onLostPointerCapture?.(event);
            panning.current = null;
            removeFinger(event);
          }}
        />
      </div>
      <small>
        滚轮以光标为中心缩放；H 或按住空格拖动平移，F
        适应；双指缩放和平移，不修改导出尺寸。
      </small>
    </>
  );
}
