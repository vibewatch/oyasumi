"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Eraser,
  ImagePlus,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  Video,
} from "lucide-react";
import {
  motionPatterns,
  motionPresets,
  automaticGaze,
  mouseGazeTarget,
  renderMotion,
  validMotionLayer,
  validParents,
  defaultMotionSettings,
  validMotionSettings,
  stepSpring,
  limitSpring,
  type MotionDynamics,
  type SpringState,
  type MotionLayer,
  type WiggleProject,
  type MotionSettings,
} from "@/lib/animation";
import { download, loadImage, readDataUrl, canvasBlob } from "@/lib/export";
import { Field, Section, Select, Slider, useStoredState } from "../ui";
import { godotFiles } from "@/lib/animation-export";
import { readLocal, writeLocal } from "@/lib/local-files";
import { bakeMotionMasks, packMotionMasks } from "@/lib/animation-masks";
import { MotionGpu, maskColors as colors } from "@/lib/animation-gpu";
import { AnimationViewport, type TouchSession } from "../animation-viewport";
import {
  applyMotionSelection,
  colorMotionSelection,
  gradientMotionSelection,
  polygonMotionSelection,
  padMotionImage,
  type MaskPoint,
  type MaskTarget,
} from "@/lib/animation-selection";

const initial: MotionLayer[] = [
  {
    pattern: "Jelly",
    amplitude: 10,
    speed: 2,
    direction: 0,
    blur: 10,
    outward: true,
    physics: 0.6,
  },
  { pattern: "Sway", amplitude: 8, speed: 1.5, direction: 0 },
  { pattern: "Float", amplitude: 6, speed: 1, direction: 0 },
  ...Array.from({ length: 6 }, () => ({
    pattern: "Still",
    amplitude: 8,
    speed: 1,
    direction: 0,
  })),
];
function sampleCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#bfb0dd";
  ctx.strokeStyle = "#34303e";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(90, 234);
  ctx.bezierCurveTo(77, 194, 146, 177, 174, 124);
  ctx.bezierCurveTo(190, 92, 181, 75, 193, 65);
  ctx.bezierCurveTo(206, 117, 245, 157, 273, 187);
  ctx.bezierCurveTo(324, 246, 275, 268, 193, 267);
  ctx.bezierCurveTo(141, 269, 99, 266, 90, 234);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#34303e";
  ctx.beginPath();
  ctx.ellipse(159, 217, 5, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(222, 217, 5, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(181, 234);
  ctx.quadraticCurveTo(192, 245, 204, 234);
  ctx.stroke();
  ctx.fillStyle = "#edc16e";
  for (const [x, y, s] of [
    [69, 119, 12],
    [294, 69, 15],
    [316, 243, 9],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x + 2, y - 2, x + s, y);
    ctx.quadraticCurveTo(x + 2, y + 2, x, y + s);
    ctx.quadraticCurveTo(x - 2, y + 2, x - s, y);
    ctx.quadraticCurveTo(x - 2, y - 2, x, y - s);
    ctx.fill();
  }
  return canvas;
}
function masksToPng(masks: Uint8ClampedArray[], width: number, height: number) {
  return masks.map((mask) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!,
      data = context.createImageData(width, height);
    for (let i = 0; i < mask.length; i++) {
      data.data[i * 4] = mask[i];
      data.data[i * 4 + 3] = 255;
    }
    context.putImageData(data, 0, 0);
    return canvas.toDataURL("image/png");
  });
}

function fillBackground(canvas: HTMLCanvasElement, color: string | undefined) {
  if (!color) return;
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

export default function Wiggle() {
  const [storedLayers, setLayers] = useStoredState<MotionLayer[]>(
    "oy-wiggle-settings",
    initial,
  );
  const layers = useMemo(() => {
    const result = initial.map((layer, index) => storedLayers[index] ?? layer);
    return validParents(result)
      ? result
      : result.map((layer) => ({ ...layer, parent: -1 }));
  }, [storedLayers]);
  const [storedGlobal, setGlobal] = useStoredState<MotionSettings>(
    "oy-wiggle-global",
    defaultMotionSettings,
  );
  const global = validMotionSettings(storedGlobal)
    ? storedGlobal
    : defaultMotionSettings;
  const [storedFixedBlur, setFixedBlur] = useStoredState<number>(
    "oy-wiggle-fixed-blur",
    0,
  );
  const fixedBlur =
    Number.isFinite(storedFixedBlur) &&
    storedFixedBlur >= 0 &&
    storedFixedBlur <= 128
      ? storedFixedBlur
      : 0;
  const [selected, setSelected] = useState(0);
  const [brush, setBrush] = useState(26);
  const [hardness, setHardness] = useState(60);
  const [opacity, setOpacity] = useState(100);
  const [penPressure, setPenPressure] = useState(true);
  const [overlap, setOverlap] = useState(false);
  const [maskFileTarget, setMaskFileTarget] = useState("region");
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [tool, setTool] = useState("涂抹");
  const [selectionTarget, setSelectionTarget] = useState<MaskTarget>("region");
  const [tolerance, setTolerance] = useState(24);
  const [contiguous, setContiguous] = useState(true);
  const [padding, setPadding] = useState(32);
  const [showMask, setShowMask] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [duration, setDuration] = useState(2);
  const exportDuration = global.loopSync ? global.loopLength : duration;
  const [fps, setFps] = useState("12");
  const [exportScale, setExportScale] = useState("1");
  const [exportBackground, setExportBackground] = useState("transparent");
  const [exportColor, setExportColor] = useState("#ffffff");
  const backgroundColor =
    exportBackground === "white"
      ? "#ffffff"
      : exportBackground === "black"
        ? "#000000"
        : exportBackground === "custom"
          ? exportColor
          : undefined;
  const [rendererName, setRendererName] = useState("正在初始化");
  const dirty = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const source = useRef<{ data: ImageData; url: string } | null>(null);
  const masks = useRef<Uint8ClampedArray[]>([]);
  const fixed = useRef(new Uint8ClampedArray(384 * 320));
  const revision = useRef(0);
  const maskHistory = useRef<{
    past: {
      masks: Uint8ClampedArray[];
      fixed: Uint8ClampedArray<ArrayBuffer>;
    }[];
    future: {
      masks: Uint8ClampedArray[];
      fixed: Uint8ClampedArray<ArrayBuffer>;
    }[];
  }>({ past: [], future: [] });
  const touchRollback = useRef<{
    past: typeof maskHistory.current.past;
    future: typeof maskHistory.current.future;
    snapshot?: (typeof maskHistory.current.past)[number];
    source: typeof source.current;
    layers: MotionLayer[];
    selected: number;
    dirty: boolean;
    lookCenter?: [number, number];
    centerEdited: boolean;
  } | null>(null);
  const prepared = useRef<{
    revision: number;
    signature: string;
    masks: Uint8ClampedArray[];
  } | null>(null);
  const gpu = useRef<MotionGpu | null>(null);
  const springs = useRef<SpringState[]>(
    Array.from({ length: 9 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 })),
  );
  const gaze = useRef<[number, number]>([0, 0]);
  const gazeTarget = useRef<[number, number]>([0, 0]);
  const drag = useRef<{
    index: number;
    point: [number, number];
    offset: [number, number];
  } | null>(null);
  const lastPaint = useRef<[number, number] | null>(null);
  const selectionGesture = useRef<{
    tool: "套索" | "线性渐变";
    points: MaskPoint[];
    target: MaskTarget;
    selected: number;
  } | null>(null);
  const isVideo = useRef(false);
  const latest = useRef({
    layers,
    global,
    fixedBlur,
    showMask,
    playing,
    tool,
    selected,
    loading,
  });
  const elapsed = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const videoSurface = useRef<{
    canvas: HTMLCanvasElement;
    color?: string;
    fps: number;
  } | null>(null);
  const dimensions = useRef({ width: 384, height: 320 });
  const [displaySize, setDisplaySize] = useState({ width: 384, height: 320 });
  const updateLayer = (patch: Partial<MotionLayer>) => {
    dirty.current = true;
    setLayers(
      layers.map((layer, i) =>
        i === selected ? { ...layer, ...patch } : layer,
      ),
    );
  };
  const updateGlobal = (patch: Partial<MotionSettings>) => {
    dirty.current = true;
    setGlobal({ ...global, ...patch });
  };
  const snapshotMasks = () => ({
    masks: masks.current.map((mask) => mask.slice()),
    fixed: fixed.current.slice(),
  });
  const updateHistoryCounts = () =>
    setHistoryCounts({
      undo: maskHistory.current.past.length,
      redo: maskHistory.current.future.length,
    });
  const recordHistory = () => {
    const history = maskHistory.current;
    history.past.push(snapshotMasks());
    history.future = [];
    while (
      history.past.length > 12 ||
      history.past.reduce(
        (bytes, entry) =>
          bytes +
          entry.fixed.byteLength +
          entry.masks.reduce((sum, mask) => sum + mask.byteLength, 0),
        0,
      ) > 96_000_000
    )
      history.past.shift();
    updateHistoryCounts();
  };
  const restoreMasks = (redo = false) => {
    const history = maskHistory.current;
    const snapshot = (redo ? history.future : history.past).pop();
    if (!snapshot) return;
    (redo ? history.past : history.future).push(snapshotMasks());
    masks.current = snapshot.masks.map((mask) => mask.slice());
    fixed.current = snapshot.fixed.slice();
    revision.current++;
    dirty.current = true;
    updateHistoryCounts();
  };
  const touchSession = (phase: TouchSession) => {
    if (phase === "start") {
      touchRollback.current = {
        past: [...maskHistory.current.past],
        future: [...maskHistory.current.future],
        source: source.current,
        layers,
        selected,
        dirty: dirty.current,
        lookCenter: global.lookCenter,
        centerEdited: tool === "视线中心",
      };
    } else if (phase === "paint") {
      const start = touchRollback.current;
      const snapshot = maskHistory.current.past.at(-1);
      if (start && snapshot !== start.past.at(-1)) start.snapshot = snapshot;
    } else if (phase === "cancel") {
      const start = touchRollback.current;
      if (start && start.source === source.current) {
        if (start.snapshot) {
          masks.current = start.snapshot.masks.map((mask) => mask.slice());
          fixed.current = start.snapshot.fixed.slice();
          revision.current++;
        }
        maskHistory.current = { past: start.past, future: start.future };
        setLayers(start.layers);
        setSelected(start.selected);
        if (start.centerEdited)
          setGlobal({ ...global, lookCenter: start.lookCenter });
        dirty.current = start.dirty;
        updateHistoryCounts();
      }
      selectionGesture.current = null;
      lastPaint.current = null;
      drag.current = null;
      touchRollback.current = null;
    } else touchRollback.current = null;
  };
  useEffect(() => {
    latest.current = {
      layers,
      global,
      fixedBlur,
      showMask,
      playing,
      tool,
      selected,
      loading,
    };
  }, [layers, global, fixedBlur, showMask, playing, tool, selected, loading]);
  const getWeights = useCallback((currentLayers = latest.current.layers) => {
    const signature = JSON.stringify([
      latest.current.fixedBlur,
      currentLayers.map((layer) => [
        layer.blur,
        layer.outward,
        layer.parent,
        layer.muted,
      ]),
    ]);
    if (
      !prepared.current ||
      prepared.current.revision !== revision.current ||
      prepared.current.signature !== signature
    ) {
      const { width, height } = dimensions.current;
      prepared.current = {
        revision: revision.current,
        signature,
        masks: bakeMotionMasks(
          masks.current,
          currentLayers,
          width,
          height,
          fixed.current,
          latest.current.fixedBlur,
        ),
      };
    }
    return prepared.current.masks;
  }, []);
  const drawOnto = useCallback(
    (
      output: HTMLCanvasElement,
      time: number,
      currentLayers: MotionLayer[],
      dynamics: MotionDynamics = {},
      overlay = false,
      pivot?: [number, number],
      settings: MotionSettings = latest.current.global,
    ) => {
      const image = source.current;
      if (!image) return;
      const { width, height } = dimensions.current;
      if (output.width !== width) output.width = width;
      if (output.height !== height) output.height = height;
      const ctx = output.getContext("2d")!,
        weights = getWeights(currentLayers);
      const selectedMask =
        latest.current.tool === "固定" ? 9 : latest.current.selected;
      if (gpu.current) {
        try {
          gpu.current.setData(
            image.data,
            weights,
            masks.current,
            fixed.current,
            revision.current,
          );
          const frame = gpu.current.draw(
            currentLayers,
            time,
            dynamics,
            overlay,
            pivot,
            settings,
            selectedMask,
          );
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(frame, 0, 0);
          return;
        } catch (error) {
          gpu.current.dispose();
          gpu.current = null;
          setRendererName("CPU 兼容模式");
          setMessage(
            `${error instanceof Error ? error.message : "GPU 渲染失败。"}已切换 CPU，请降低图片尺寸。`,
          );
        }
      }
      const data = ctx.createImageData(width, height);
      renderMotion(
        image.data.data,
        weights,
        currentLayers,
        width,
        height,
        time,
        data.data,
        dynamics,
        settings,
      );
      if (overlay)
        for (let pixel = 0; pixel < width * height; pixel++) {
          for (let layer = 0; layer < 9; layer++) {
            const visibleMasks =
              settings.overlayMode === "effective" ? weights : masks.current;
            const weight =
              (visibleMasks[layer][pixel] / 255) *
              (settings.overlay ?? 0.45) *
              (settings.dimOthers && layer !== selectedMask ? 0.2 : 1);
            if (!weight) continue;
            for (let channel = 0; channel < 3; channel++)
              data.data[pixel * 4 + channel] = Math.round(
                data.data[pixel * 4 + channel] * (1 - weight) +
                  colors[layer][channel] * weight,
              );
            data.data[pixel * 4 + 3] = Math.max(
              data.data[pixel * 4 + 3],
              weight * 255,
            );
          }
          const pin =
            (fixed.current[pixel] / 255) *
            Math.min(1, ((settings.overlay ?? 0.45) * 13) / 9) *
            (settings.dimOthers && selectedMask !== 9 ? 0.2 : 1);
          for (let channel = 0; channel < 3; channel++)
            data.data[pixel * 4 + channel] = Math.round(
              data.data[pixel * 4 + channel] * (1 - pin) + 64 * pin,
            );
          data.data[pixel * 4 + 3] = Math.max(
            data.data[pixel * 4 + 3],
            pin * 255,
          );
        }
      ctx.putImageData(data, 0, 0);
      if (pivot) {
        const x = pivot[0] * width,
          y = pivot[1] * height;
        ctx.strokeStyle = "#e64019";
        ctx.beginPath();
        ctx.moveTo(x - 8, y);
        ctx.lineTo(x + 8, y);
        ctx.moveTo(x, y - 8);
        ctx.lineTo(x, y + 8);
        ctx.stroke();
      }
    },
    [getWeights],
  );
  const captureVideoFrame = useCallback(() => {
    const surface = videoSurface.current;
    if (!surface || !canvas.current) return;
    const { width, height } = surface.canvas;
    const ctx = surface.canvas.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(canvas.current, 0, 0, width, height);
    fillBackground(surface.canvas, surface.color);
  }, []);
  const setSourceCanvas = (
    image: HTMLCanvasElement,
    demo = false,
    preserved?: {
      masks: Uint8ClampedArray[];
      fixed: Uint8ClampedArray<ArrayBuffer>;
      fixedBlur: number;
    },
  ) => {
    const { width, height } = image;
    source.current = {
      data: image.getContext("2d")!.getImageData(0, 0, width, height),
      url: image.toDataURL("image/png"),
    };
    dimensions.current = { width, height };
    masks.current =
      preserved?.masks ??
      Array.from({ length: 9 }, () => new Uint8ClampedArray(width * height));
    fixed.current = preserved?.fixed ?? new Uint8ClampedArray(width * height);
    touchRollback.current = null;
    maskHistory.current = { past: [], future: [] };
    updateHistoryCounts();
    selectionGesture.current = null;
    lastPaint.current = null;
    drag.current = null;
    setFixedBlur(preserved?.fixedBlur ?? 0);
    revision.current++;
    springs.current.forEach((state) => {
      state.x = state.y = state.vx = state.vy = 0;
    });
    if (canvas.current) {
      canvas.current.width = width;
      canvas.current.height = height;
    }
    if (demo)
      for (let y = 75; y < 277; y++)
        for (let x = 80; x < 298; x++) {
          const index = y * width + x;
          if (source.current.data.data[index * 4 + 3] > 0)
            masks.current[0][index] = Math.round(
              Math.min(1, (y - 75) / 100) * 255,
            );
        }
    setDisplaySize({ width, height });
    elapsed.current = 0;
    dirty.current = true;
  };
  useEffect(() => {
    const image = sampleCanvas();
    source.current = {
      data: image
        .getContext("2d")!
        .getImageData(0, 0, image.width, image.height),
      url: image.toDataURL("image/png"),
    };
    masks.current = Array.from(
      { length: 9 },
      () => new Uint8ClampedArray(image.width * image.height),
    );
    try {
      gpu.current = new MotionGpu();
      queueMicrotask(() => setRendererName("WebGL2 GPU"));
    } catch (error) {
      queueMicrotask(() => {
        setRendererName("CPU 兼容模式");
        setMessage(
          error instanceof Error
            ? error.message
            : "WebGL2 不可用，已使用 CPU 兼容模式。",
        );
      });
    }
    revision.current++;
    for (let y = 75; y < 277; y++)
      for (let x = 80; x < 298; x++) {
        const index = y * image.width + x;
        if (source.current.data.data[index * 4 + 3] > 0)
          masks.current[0][index] = Math.round(
            Math.min(1, (y - 75) / 100) * 255,
          );
      }
    let frame = 0,
      last = performance.now(),
      paintTime = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (
        now - paintTime <
        1000 / (isVideo.current ? (videoSurface.current?.fps ?? 24) : 24)
      )
        return;
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      paintTime = now;
      if (latest.current.playing) elapsed.current += delta;
      const config = latest.current;
      springs.current.forEach((state, index) => {
        if (drag.current?.index !== index)
          stepSpring(
            state,
            config.layers[index],
            delta,
            [0, 0],
            config.global.maxOffset,
          );
        else limitSpring(state, config.global.maxOffset);
      });
      const smoothing = 1 - Math.exp(-10 * delta);
      if (config.global.lookMode === "auto")
        gaze.current = automaticGaze(elapsed.current, config.global);
      else if (config.global.lookMode === "off") gaze.current = [0, 0];
      else
        for (let axis = 0; axis < 2; axis++)
          gaze.current[axis] +=
            (gazeTarget.current[axis] - gaze.current[axis]) * smoothing;
      if (canvas.current)
        drawOnto(
          canvas.current,
          elapsed.current,
          config.layers,
          {
            offsets: springs.current.map((state) => [state.x, state.y]),
            gaze: gaze.current,
          },
          config.showMask && !isVideo.current,
          !isVideo.current &&
            config.showMask &&
            ["支点", "视线中心"].includes(config.tool)
            ? config.tool === "视线中心"
              ? (config.global.lookCenter ?? [0.5, 0.5])
              : (config.layers[config.selected].pivot ?? [0.5, 0.5])
            : undefined,
          config.global,
        );
      if (isVideo.current) captureVideoFrame();
      const gesture = selectionGesture.current;
      if (canvas.current && gesture && config.showMask) {
        const ctx = canvas.current.getContext("2d")!;
        ctx.save();
        ctx.beginPath();
        gesture.points.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        if (gesture.tool === "套索") ctx.closePath();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = "#34303e";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.restore();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      gpu.current?.dispose();
      gpu.current = null;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, [drawOnto, captureVideoFrame]);
  const paint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    dirty.current = true;
    const { width, height } = dimensions.current,
      rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width,
      y = ((event.clientY - rect.top) / rect.height) * height;
    const radius = brush;
    const stamp = (x: number, y: number) => {
      for (
        let py = Math.max(0, Math.floor(y - radius));
        py < Math.min(height, y + radius);
        py++
      )
        for (
          let px = Math.max(0, Math.floor(x - radius));
          px < Math.min(width, x + radius);
          px++
        ) {
          const distance = Math.hypot(px - x, py - y);
          if (distance > radius) continue;
          const index = py * width + px,
            strength =
              Math.min(
                1,
                (1 - distance / radius) / Math.max(0.001, 1 - hardness / 100),
              ) *
              (opacity / 100) *
              (penPressure && event.pointerType === "pen" ? event.pressure : 1);
          if (tool === "固定") {
            fixed.current[index] = Math.max(
              fixed.current[index],
              strength * 255,
            );
            continue;
          }
          if (tool === "Erase" || !overlap)
            fixed.current[index] *= 1 - strength;
          for (let i = 0; i < 9; i++) {
            if (tool === "涂抹" && i === selected)
              masks.current[i][index] = Math.max(
                masks.current[i][index],
                strength * 255,
              );
            else if (tool === "Erase" || !overlap)
              masks.current[i][index] *= 1 - strength;
          }
        }
    };
    const previous = lastPaint.current ?? [x, y],
      steps = Math.max(
        1,
        Math.ceil(
          Math.hypot(x - previous[0], y - previous[1]) / Math.max(1, brush / 3),
        ),
      );
    for (let i = 1; i <= steps; i++)
      stamp(
        previous[0] + ((x - previous[0]) * i) / steps,
        previous[1] + ((y - previous[1]) * i) / steps,
      );
    lastPaint.current = [x, y];
    revision.current++;
  };
  const applySelection = (
    selection: Uint8ClampedArray,
    target: MaskTarget,
    index = selected,
    gradient = false,
  ) => {
    recordHistory();
    applyMotionSelection(
      masks.current,
      fixed.current,
      index,
      target,
      selection,
      gradient,
      overlap,
    );
    revision.current++;
    dirty.current = true;
  };
  const editMask = (
    operation: "fill" | "opaque" | "invert" | "clear" | "fixed-clear",
  ) => {
    if (!source.current) return;
    if (operation === "fill" || operation === "opaque") {
      const selection = Uint8ClampedArray.from(
        { length: fixed.current.length },
        (_, pixel) =>
          operation === "fill" || source.current!.data.data[pixel * 4 + 3] > 0
            ? 255
            : 0,
      );
      applySelection(selection, "region");
      return;
    }
    recordHistory();
    if (operation === "fixed-clear") fixed.current.fill(0);
    else if (operation === "clear") masks.current[selected].fill(0);
    else
      masks.current[selected].forEach((value, pixel) => {
        masks.current[selected][pixel] = 255 - value;
      });
    revision.current++;
    dirty.current = true;
  };
  const openMask = async (file: File) => {
    if (file.size > 15_000_000) throw new Error("蒙版文件不能超过 15 MB。");
    const original = source.current;
    const image = await loadImage(await readDataUrl(file));
    const { width, height } = dimensions.current;
    if (
      source.current !== original ||
      image.width !== width ||
      image.height !== height
    )
      throw new Error("蒙版尺寸与当前图片不一致，或图片已切换；原蒙版未更改。");
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    const ctx = output.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const mask = Uint8ClampedArray.from(
      { length: width * height },
      (_, pixel) => (rgba[pixel * 4] * rgba[pixel * 4 + 3]) / 255,
    );
    recordHistory();
    if (maskFileTarget === "fixed") fixed.current = mask;
    else masks.current[selected] = mask;
    revision.current++;
    dirty.current = true;
    setMessage("蒙版已导入，使用红通道乘透明度；可撤销。");
  };
  const finishSelection = () => {
    const gesture = selectionGesture.current;
    selectionGesture.current = null;
    if (!gesture) return;
    const { width, height } = dimensions.current;
    const selection =
      gesture.tool === "套索"
        ? polygonMotionSelection(width, height, gesture.points)
        : gradientMotionSelection(
            width,
            height,
            gesture.points[0],
            gesture.points.at(-1)!,
          );
    if (selection)
      applySelection(
        selection,
        gesture.target,
        gesture.selected,
        gesture.tool === "线性渐变",
      );
  };
  const renderFrame = (time: number, scale = 1) => {
    const { width, height } = dimensions.current;
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    drawOnto(
      output,
      time,
      layers,
      { gaze: automaticGaze(time, global) },
      false,
      undefined,
      global,
    );
    if (scale !== 1) {
      const resized = document.createElement("canvas");
      resized.width = Math.max(1, Math.round(width * scale));
      resized.height = Math.max(1, Math.round(height * scale));
      resized
        .getContext("2d")!
        .drawImage(output, 0, 0, resized.width, resized.height);
      fillBackground(resized, backgroundColor);
      return resized;
    }
    fillBackground(output, backgroundColor);
    return output;
  };
  const saveSheet = () => {
    const scale = Number(exportScale);
    const width = Math.max(1, Math.round(dimensions.current.width * scale)),
      height = Math.max(1, Math.round(dimensions.current.height * scale));
    if (width * height * 12 > 36_000_000) {
      setMessage("精灵图超过 3600 万像素，请降低导出比例。");
      return;
    }
    const sheet = document.createElement("canvas");
    sheet.width = width * 4;
    sheet.height = height * 3;
    const ctx = sheet.getContext("2d")!;
    for (let i = 0; i < 12; i++)
      ctx.drawImage(
        renderFrame((i / 12) * exportDuration, scale),
        (i % 4) * width,
        Math.floor(i / 4) * height,
      );
    sheet.toBlob((blob) => {
      if (blob) download(blob, "wiggle-12-frames.png");
    });
    setMessage(
      `12 帧精灵图 · 4 列 × 3 行 · 每帧 ${width} × ${height} 像素。${global.loopSync ? `已按 ${exportDuration} 秒同步循环。` : "部分速度设置可能无法无缝循环。"}`,
    );
  };
  const record = (format: "webm" | "mp4" = "webm") => {
    if (
      !canvas.current?.captureStream ||
      typeof MediaRecorder === "undefined"
    ) {
      setMessage("当前浏览器不支持录制视频，请导出精灵图。");
      return;
    }
    const mimeType = (
      format === "mp4"
        ? ["video/mp4;codecs=avc1.42E01E", "video/mp4"]
        : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
    ).find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setMessage(
        `当前浏览器不支持 ${format.toUpperCase()} 录制，请选择其他格式或导出 APNG。`,
      );
      return;
    }
    setShowMask(false);
    setPlaying(true);
    setRecording(true);
    isVideo.current = true;
    elapsed.current = 0;
    drawOnto(
      canvas.current,
      0,
      layers,
      {
        offsets: springs.current.map((state) => [state.x, state.y]),
        gaze:
          global.lookMode === "auto"
            ? automaticGaze(0, global)
            : global.lookMode === "off"
              ? [0, 0]
              : gaze.current,
      },
      false,
      undefined,
      global,
    );
    const surface = document.createElement("canvas");
    surface.width = Math.max(
      1,
      Math.round(dimensions.current.width * Number(exportScale)),
    );
    surface.height = Math.max(
      1,
      Math.round(dimensions.current.height * Number(exportScale)),
    );
    videoSurface.current = {
      canvas: surface,
      color: backgroundColor,
      fps: Number(fps),
    };
    captureVideoFrame();
    const stream = surface.captureStream(Number(fps));
    try {
      const capture = new MediaRecorder(stream, { mimeType }),
        chunks: Blob[] = [];
      recorder.current = capture;
      capture.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      capture.onstop = () => {
        download(new Blob(chunks, { type: mimeType }), `wiggle.${format}`);
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        isVideo.current = false;
        videoSurface.current = null;
        setMessage(
          `${exportDuration} 秒 ${format.toUpperCase()} 已下载。视频不保留透明通道。`,
        );
      };
      capture.start();
      setTimeout(() => {
        if (capture.state === "recording") capture.stop();
      }, exportDuration * 1000);
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      setRecording(false);
      isVideo.current = false;
      videoSurface.current = null;
      setMessage(String(error));
    }
  };
  const openImage = async (file: File, preserve = false) => {
    setLoading(true);
    setMessage("正在打开图片…");
    try {
      if (file.size > 15_000_000) throw new Error("请选择小于 15 MB 的图片。");
      const image = await loadImage(await readDataUrl(file)),
        ratio = preserve
          ? 1
          : Math.min(
              1,
              2048 / Math.max(image.naturalWidth, image.naturalHeight),
            );
      if (
        preserve &&
        (image.naturalWidth !== dimensions.current.width ||
          image.naturalHeight !== dimensions.current.height)
      )
        throw new Error("替换图片必须与当前画布尺寸相同；原项目和蒙版未更改。");
      const output = document.createElement("canvas");
      output.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      output.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      output
        .getContext("2d")!
        .drawImage(image, 0, 0, output.width, output.height);
      setSourceCanvas(
        output,
        false,
        preserve
          ? { masks: masks.current, fixed: fixed.current, fixedBlur }
          : undefined,
      );
      setMessage(
        preserve
          ? "图片已替换，保留全部蒙版、支点与运动设置。"
          : "图片已加载，请涂抹需要运动的区域。",
      );
    } finally {
      setLoading(false);
    }
  };
  const addPadding = () => {
    if (!source.current) return;
    try {
      const { width, height } = dimensions.current;
      const padded = padMotionImage(
        source.current.data.data,
        masks.current,
        fixed.current,
        width,
        height,
        padding,
      );
      const output = document.createElement("canvas");
      output.width = padded.width;
      output.height = padded.height;
      const ctx = output.getContext("2d")!,
        image = ctx.createImageData(padded.width, padded.height);
      image.data.set(padded.source);
      ctx.putImageData(image, 0, 0);
      setSourceCanvas(output, false, {
        masks: padded.masks,
        fixed: padded.fixed,
        fixedBlur,
      });
      setLayers(
        layers.map((layer) =>
          layer.pivot
            ? {
                ...layer,
                pivot: [
                  (layer.pivot[0] * width + padding) / padded.width,
                  (layer.pivot[1] * height + padding) / padded.height,
                ],
              }
            : layer,
        ),
      );
      setMessage("已添加透明留白，原图、蒙版与支点一起平移；振幅仍以像素计。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "添加留白失败。");
    }
  };
  const saveProject = () => {
    if (!source.current) return;
    const { width, height } = dimensions.current;
    const project: WiggleProject = {
      version: 1,
      image: source.current.url,
      masks: masksToPng(masks.current, width, height),
      layers,
      global,
      fixedMask: masksToPng([fixed.current], width, height)[0],
      fixedBlur,
    };
    download(
      JSON.stringify(project),
      "wiggle-project.json",
      "application/json",
    );
    setMessage("项目已保存，包含图片与蒙版。");
  };
  const positionGazeCenter = (point: [number, number]) => {
    const { width, height } = dimensions.current;
    updateGlobal({
      lookCenter: [
        Math.max(0, Math.min(1, point[0] / width)),
        Math.max(0, Math.min(1, point[1] / height)),
      ],
    });
  };
  const openProject = async (file: File) => {
    setLoading(true);
    setMessage("正在打开项目…");
    try {
      if (file.size > 128_000_000)
        throw new Error("项目文件过大，请使用小于 128 MB 的文件。");
      const project = JSON.parse(await file.text()) as WiggleProject;
      if (
        project.version !== 1 ||
        typeof project.image !== "string" ||
        !project.image.startsWith("data:image/png;base64,") ||
        !Array.isArray(project.masks) ||
        ![3, 9].includes(project.masks.length) ||
        !project.masks.every(
          (mask) =>
            typeof mask === "string" &&
            mask.startsWith("data:image/png;base64,"),
        ) ||
        !Array.isArray(project.layers) ||
        project.layers.length !== project.masks.length ||
        !project.layers.every(validMotionLayer) ||
        !validParents(project.layers) ||
        (project.global !== undefined &&
          !validMotionSettings(project.global)) ||
        (project.fixedBlur !== undefined &&
          (typeof project.fixedBlur !== "number" ||
            !Number.isFinite(project.fixedBlur) ||
            project.fixedBlur < 0 ||
            project.fixedBlur > 128)) ||
        (project.fixedMask !== undefined &&
          (typeof project.fixedMask !== "string" ||
            !project.fixedMask.startsWith("data:image/png;base64,")))
      )
        throw new Error("这不是有效的摇动插画项目。");
      const image = await loadImage(project.image);
      if (
        image.width > 2048 ||
        image.height > 2048 ||
        !image.width ||
        !image.height
      )
        throw new Error("不支持此项目尺寸。");
      const loadedMasks: Uint8ClampedArray[] = [];
      for (const mask of [
        ...project.masks,
        ...(project.fixedMask ? [project.fixedMask] : []),
      ]) {
        const maskImage = await loadImage(mask);
        if (
          maskImage.width !== image.width ||
          maskImage.height !== image.height
        )
          throw new Error("蒙版尺寸与项目不一致。");
        const maskCanvas = document.createElement("canvas");
        maskCanvas.width = image.width;
        maskCanvas.height = image.height;
        const ctx = maskCanvas.getContext("2d")!;
        ctx.drawImage(maskImage, 0, 0);
        const rgba = ctx.getImageData(0, 0, image.width, image.height).data;
        loadedMasks.push(
          new Uint8ClampedArray(
            Array.from(
              { length: image.width * image.height },
              (_, i) => rgba[i * 4],
            ),
          ),
        );
      }
      const output = document.createElement("canvas");
      output.width = image.width;
      output.height = image.height;
      output.getContext("2d")!.drawImage(image, 0, 0);
      setSourceCanvas(output);
      if (project.fixedMask) fixed.current = loadedMasks.pop()!.slice();
      masks.current = loadedMasks;
      while (masks.current.length < 9)
        masks.current.push(new Uint8ClampedArray(image.width * image.height));
      setLayers([...project.layers, ...initial.slice(project.layers.length)]);
      setGlobal(project.global ?? defaultMotionSettings);
      setFixedBlur(project.fixedBlur ?? 0);
      setMessage("项目已恢复。");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    let saving = false;
    const interval = setInterval(async () => {
      if (
        !dirty.current ||
        saving ||
        !source.current ||
        latest.current.loading ||
        touchRollback.current
      )
        return;
      dirty.current = false;
      saving = true;
      try {
        const { width, height } = dimensions.current;
        const project: WiggleProject = {
          version: 1,
          image: source.current.url,
          masks: masksToPng(masks.current, width, height),
          layers: latest.current.layers,
          global: latest.current.global,
          fixedMask: masksToPng([fixed.current], width, height)[0],
          fixedBlur: latest.current.fixedBlur,
        };
        await writeLocal("wiggle-autosave", project);
      } catch {
        setMessage("自动保存不可用，请使用“保存项目”备份图片与蒙版。");
      } finally {
        saving = false;
      }
    }, 2000);
    return () => clearInterval(interval);
  }, []);
  const exportAnimation = async (format: "apng" | "sequence" | "godot") => {
    if (!source.current) return;
    setRecording(true);
    setMessage("正在生成导出文件……");
    try {
      const { zipSync } = await import("fflate");
      const { width, height } = dimensions.current;
      if (format === "godot") {
        const packed = [];
        const packedWeights = packMotionMasks(getWeights(layers));
        for (let group = 0; group < 3; group++) {
          const maskCanvas = document.createElement("canvas");
          maskCanvas.width = width;
          maskCanvas.height = height;
          const ctx = maskCanvas.getContext("2d")!,
            data = ctx.createImageData(width, height);
          data.data.set(packedWeights[group]);
          ctx.putImageData(data, 0, 0);
          packed.push(
            new Uint8Array(await (await canvasBlob(maskCanvas)).arrayBuffer()),
          );
        }
        const image = new Uint8Array(
          await (await fetch(source.current.url)).arrayBuffer(),
        );
        download(
          new Blob([
            zipSync(godotFiles(image, packed, layers, global)).slice().buffer,
          ]),
          "wiggle-godot4.zip",
        );
      } else {
        const scale = Number(exportScale),
          frameWidth = Math.max(1, Math.round(width * scale)),
          frameHeight = Math.max(1, Math.round(height * scale));
        const frameCount = Math.round(exportDuration * Number(fps)),
          frames: ArrayBuffer[] = [],
          files: Record<string, Uint8Array> = {};
        let sequenceBytes = 0;
        if (
          format === "apng" &&
          frameCount * frameWidth * frameHeight * 4 > 256_000_000
        )
          throw new Error(
            "APNG 帧内存超过 256 MB，请降低导出比例、时长或帧率。",
          );
        for (let i = 0; i < frameCount; i++) {
          const frame = renderFrame(i / Number(fps), scale);
          if (format === "apng")
            frames.push(
              frame
                .getContext("2d")!
                .getImageData(0, 0, frameWidth, frameHeight)
                .data.slice().buffer,
            );
          else {
            const bytes = new Uint8Array(
              await (await canvasBlob(frame)).arrayBuffer(),
            );
            sequenceBytes += bytes.byteLength;
            if (sequenceBytes > 256_000_000)
              throw new Error(
                "PNG 序列文件超过 256 MB，请降低导出比例、时长或帧率。",
              );
            files[`frame-${String(i + 1).padStart(4, "0")}.png`] = bytes;
          }
          if (i % 6 === 0)
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (format === "apng") {
          const { encode } = await import("upng-js");
          const bytes = encode(
            frames,
            frameWidth,
            frameHeight,
            0,
            Array.from(
              { length: frameCount },
              (_, i) =>
                Math.round(((i + 1) * 1000) / Number(fps)) -
                Math.round((i * 1000) / Number(fps)),
            ),
          );
          download(new Blob([bytes], { type: "image/png" }), "wiggle.apng");
        } else
          download(
            new Blob([zipSync(files).slice().buffer]),
            "wiggle-frames.zip",
          );
      }
      setMessage(
        format === "godot"
          ? "Godot 导出完成；使用原图透明度，不叠加导出背景。"
          : backgroundColor
            ? "导出完成；已将所选背景合成到全部帧。"
            : "导出完成；动画透明背景在 APNG 和 PNG 中保留。",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "动画导出失败。");
    } finally {
      setRecording(false);
    }
  };
  return (
    <div
      className="generator-layout"
      onKeyDown={(event) => {
        if (event.altKey) return;
        const key = event.key.toLowerCase();
        const modified = event.ctrlKey || event.metaKey;
        if (modified && !event.shiftKey && ["s", "o"].includes(key)) {
          event.preventDefault();
          if (recording || loading || event.repeat) return;
          if (key === "s") saveProject();
          else imageInput.current?.click();
          return;
        }
        if (
          recording ||
          loading ||
          (event.target instanceof HTMLElement &&
            (event.target.matches("input,textarea,select") ||
              event.target.isContentEditable))
        )
          return;
        if (modified) {
          if (key === "z" || key === "y") {
            event.preventDefault();
            restoreMasks(event.shiftKey || key === "y");
          }
          return;
        }
        const tools: Record<string, string> = {
          b: "涂抹",
          e: "Erase",
          l: "套索",
          g: "颜色填充",
          d: "线性渐变",
          v: "支点",
          t: "拖动物理",
        };
        if (tools[key]) {
          event.preventDefault();
          setTool(tools[key]);
          if (key === "t") setShowMask(false);
        } else if (key === "m") {
          event.preventDefault();
          if (!event.repeat) setShowMask(!showMask);
        } else if (
          key === "enter" &&
          !(
            event.target instanceof HTMLElement &&
            event.target.matches("button,a")
          )
        ) {
          event.preventDefault();
          if (!event.repeat) setPlaying(!playing);
        }
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file && !recording && !loading)
          void openImage(file).catch((error) => setMessage(String(error)));
      }}
      onPaste={(event) => {
        const file = Array.from(event.clipboardData.items)
          .find((item) => item.type.startsWith("image/"))
          ?.getAsFile();
        if (file && !recording && !loading) {
          event.preventDefault();
          void openImage(file).catch((error) => setMessage(String(error)));
        }
      }}
    >
      <aside className="control-panel">
        <fieldset
          className="animation-controls"
          disabled={recording || loading}
        >
          <Section title="选择静态图片">
            <label className="button primary wide file-button">
              <ImagePlus size={16} /> 打开图片
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                ref={imageInput}
                disabled={recording || loading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file)
                    void openImage(file).catch((error) =>
                      setMessage(String(error)),
                    );
                  event.target.value = "";
                }}
              />
            </label>
            <label className="button small wide file-button">
              替换图片（保留蒙版）
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file)
                    void openImage(file, true).catch((error) =>
                      setMessage(String(error)),
                    );
                  event.target.value = "";
                }}
              />
            </label>
            <Slider
              label="四周透明留白"
              value={padding}
              min={1}
              max={256}
              unit=" px"
              onChange={setPadding}
            />
            <button className="button small wide" onClick={addPadding}>
              增加透明留白
            </button>
            <button
              className="button small wide"
              disabled={recording || loading}
              onClick={() => {
                setSourceCanvas(sampleCanvas(), true);
                setLayers(initial);
                setGlobal(defaultMotionSettings);
              }}
            >
              试试小史莱姆
            </button>
            <button
              className="button small wide"
              disabled={recording || loading}
              onClick={async () => {
                try {
                  const project =
                    await readLocal<WiggleProject>("wiggle-autosave");
                  if (!project) {
                    setMessage("没有找到自动保存的项目。");
                    return;
                  }
                  await openProject(
                    new File([JSON.stringify(project)], "autosave.json", {
                      type: "application/json",
                    }),
                  );
                } catch {
                  setMessage("无法恢复自动保存，请打开项目文件。");
                }
              }}
            >
              恢复自动保存
            </button>
            <small>
              WebGL2 加速预览，图片最长边保留至 2048 像素；支持透明 PNG。没有
              WebGL2 时使用 CPU 兼容模式。
            </small>
          </Section>
          <Section title="涂出需要运动的部分">
            <div className="mask-colors">
              {colors.map((color, i) => (
                <button
                  key={i}
                  style={{ backgroundColor: `rgb(${color.join(",")})` }}
                  className={selected === i ? "active" : ""}
                  aria-label={`运动区域 ${i + 1}`}
                  onClick={() => setSelected(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="segmented">
              <button
                className={tool === "涂抹" ? "active" : ""}
                onClick={() => setTool("涂抹")}
              >
                <Paintbrush size={14} /> 涂抹
              </button>
              <button
                className={tool === "固定" ? "active" : ""}
                onClick={() => setTool("固定")}
              >
                固定
              </button>
              <button
                className={tool === "Erase" ? "active" : ""}
                onClick={() => setTool("Erase")}
              >
                <Eraser size={14} /> 擦除
              </button>
            </div>
            <div className="button-row">
              {["套索", "颜色填充", "线性渐变"].map((mode) => (
                <button
                  key={mode}
                  className={`button small ${tool === mode ? "primary" : ""}`}
                  onClick={() => {
                    setTool(mode);
                    setShowMask(true);
                  }}
                >
                  {mode}
                </button>
              ))}
            </div>
            {["套索", "颜色填充", "线性渐变"].includes(tool) && (
              <>
                <Select
                  label="选区作用"
                  value={selectionTarget}
                  onChange={(value) => setSelectionTarget(value as MaskTarget)}
                  options={[
                    { value: "region", label: "当前运动区域" },
                    { value: "fixed", label: "固定区域" },
                    { value: "erase", label: "擦除全部区域" },
                  ]}
                />
                {tool === "颜色填充" && (
                  <>
                    <Slider
                      label="颜色容差"
                      value={tolerance}
                      min={0}
                      max={255}
                      onChange={setTolerance}
                    />
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={contiguous}
                        onChange={(event) =>
                          setContiguous(event.target.checked)
                        }
                      />
                      只填充相邻颜色
                    </label>
                  </>
                )}
                <small>
                  {tool === "套索"
                    ? "拖动围出闭合选区；Esc 可取消。"
                    : tool === "颜色填充"
                      ? "点击图片颜色，按原图颜色与透明度选择范围。"
                      : "先涂好区域，再从固定根部拖向运动末端；只调整现有权重。"}
                </small>
              </>
            )}
            <div className="button-row">
              <button
                className={`button small ${tool === "支点" ? "primary" : ""}`}
                onClick={() => setTool("支点")}
              >
                设置支点
              </button>
              <button
                className={`button small ${tool === "拖动物理" ? "primary" : ""}`}
                onClick={() => {
                  setTool("拖动物理");
                  setShowMask(false);
                }}
              >
                拖动物理
              </button>
            </div>
            <Slider
              label="画笔半径"
              value={brush}
              min={1}
              max={256}
              unit=" px"
              onChange={setBrush}
            />
            <Slider
              label="画笔硬度"
              value={hardness}
              min={0}
              max={100}
              unit="%"
              onChange={setHardness}
            />
            <Slider
              label="画笔浓度"
              value={opacity}
              min={1}
              max={100}
              unit="%"
              onChange={setOpacity}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={penPressure}
                onChange={(event) => setPenPressure(event.target.checked)}
              />{" "}
              使用笔压（仅手写笔）
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={overlap}
                onChange={(event) => setOverlap(event.target.checked)}
              />{" "}
              叠加其他运动区域
            </label>
            <div className="button-row">
              <button
                className="button small"
                disabled={!historyCounts.undo}
                onClick={() => restoreMasks()}
              >
                撤销蒙版
              </button>
              <button
                className="button small"
                disabled={!historyCounts.redo}
                onClick={() => restoreMasks(true)}
              >
                重做蒙版
              </button>
            </div>
            <Slider
              label="固定区域羽化"
              value={fixedBlur}
              min={0}
              max={128}
              unit=" px"
              onChange={(value) => {
                dirty.current = true;
                setFixedBlur(value);
              }}
            />
            <button
              className="button small"
              onClick={() => {
                recordHistory();
                masks.current.forEach((mask) => mask.fill(0));
                fixed.current.fill(0);
                revision.current++;
                dirty.current = true;
              }}
            >
              <RotateCcw size={14} /> 清空全部蒙版
            </button>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={showMask}
                onChange={(event) => setShowMask(event.target.checked)}
              />{" "}
              显示彩色蒙版
            </label>
          </Section>
          <Section title={`运动区域 ${selected + 1}`}>
            <Field label="区域名称">
              <input
                value={layers[selected].name ?? ""}
                maxLength={80}
                onChange={(event) => updateLayer({ name: event.target.value })}
              />
            </Field>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={layers[selected].muted ?? false}
                onChange={(event) =>
                  updateLayer({ muted: event.target.checked })
                }
              />
              暂时停止此区域运动（保留蒙版）
            </label>
            <div className="button-row">
              <button className="button small" onClick={() => editMask("fill")}>
                涂满整个画布
              </button>
              <button
                className="button small"
                onClick={() => editMask("opaque")}
              >
                涂满非透明像素
              </button>
              <button
                className="button small"
                onClick={() => editMask("invert")}
              >
                反转当前蒙版
              </button>
              <button
                className="button small"
                onClick={() => editMask("clear")}
              >
                清空当前蒙版
              </button>
              <button
                className="button small"
                onClick={() => editMask("fixed-clear")}
              >
                清空固定区域
              </button>
            </div>
            <Select
              label="蒙版文件对象"
              value={maskFileTarget}
              onChange={setMaskFileTarget}
              options={[
                { value: "region", label: "当前运动区域" },
                { value: "fixed", label: "固定区域" },
              ]}
            />
            <div className="button-row">
              <button
                className="button small"
                onClick={async () => {
                  const { width, height } = dimensions.current;
                  const mask =
                    maskFileTarget === "fixed"
                      ? fixed.current
                      : masks.current[selected];
                  const png = masksToPng([mask], width, height)[0];
                  download(
                    await (await fetch(png)).blob(),
                    `wiggle-mask-${maskFileTarget === "fixed" ? "fixed" : selected + 1}.png`,
                  );
                  setMessage("红通道蒙版 PNG 已下载。");
                }}
              >
                导出蒙版 PNG
              </button>
              <label className="button small file-button">
                导入蒙版 PNG
                <input
                  type="file"
                  accept=".png"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file)
                      void openMask(file).catch((error) =>
                        setMessage(String(error)),
                      );
                    event.target.value = "";
                  }}
                />
              </label>
            </div>
            <small>
              蒙版历史最多 12 步／96
              MB；换图、打开项目及留白会重置历史。参数编辑不属于蒙版历史。
            </small>
            <Select
              label="用途预设"
              value={
                motionPresets.find(({ settings }) =>
                  Object.entries(settings).every(
                    ([key, value]) =>
                      layers[selected][key as keyof MotionLayer] === value,
                  ),
                )?.label ?? "custom"
              }
              onChange={(value) => {
                const preset = motionPresets.find(
                  ({ label }) => label === value,
                );
                if (preset) updateLayer(preset.settings);
              }}
              options={[
                { value: "custom", label: "自定义" },
                ...motionPresets.map(({ label }) => ({ value: label, label })),
              ]}
            />
            <small>
              31 个用途预设组合现有 20
              种运动；保留手动支点、根部距离、相位和父子关系。参数为独立调校。
            </small>
            <Select
              label="运动模式"
              value={layers[selected].pattern}
              onChange={(pattern) => updateLayer({ pattern })}
              options={motionPatterns}
            />
            {layers[selected].pattern === "Spin" && (
              <small>
                围绕支点完整旋转，不使用位移振幅和方向；用速度、相位和反向播放控制旋转。
              </small>
            )}
            <Slider
              label="振幅"
              value={layers[selected].amplitude}
              min={0}
              max={200}
              unit=" px"
              onChange={(amplitude) => updateLayer({ amplitude })}
            />
            <Slider
              label="速度"
              value={layers[selected].speed}
              min={0.2}
              max={6}
              step={0.1}
              unit="×"
              onChange={(speed) => updateLayer({ speed })}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={layers[selected].reverse ?? false}
                onChange={(event) =>
                  updateLayer({ reverse: event.target.checked })
                }
              />
              反向播放
            </label>
            <Slider
              label="运动方向"
              value={layers[selected].direction}
              min={-180}
              max={180}
              unit="°"
              onChange={(direction) => updateLayer({ direction })}
            />
            <Slider
              label="时间偏移"
              value={layers[selected].phase ?? 0}
              min={0}
              max={1}
              step={0.01}
              unit=" 周"
              onChange={(phase) => updateLayer({ phase })}
            />
            <Slider
              label="羽化半径"
              value={layers[selected].blur ?? 0}
              min={0}
              max={128}
              unit=" px"
              onChange={(blur) => updateLayer({ blur })}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={layers[selected].outward ?? false}
                onChange={(event) =>
                  updateLayer({ outward: event.target.checked })
                }
              />
              向外扩展羽化
            </label>
            {(layers[selected].blur ?? 0) < layers[selected].amplitude && (
              <small>
                羽化小于振幅，边缘可能拉扯。
                <button
                  className="button small"
                  onClick={() =>
                    updateLayer({
                      blur: Math.min(
                        128,
                        Math.ceil(layers[selected].amplitude * 2),
                      ),
                    })
                  }
                >
                  按振幅调整羽化
                </button>
              </small>
            )}
            <Select
              label="父部件"
              value={String(layers[selected].parent ?? -1)}
              onChange={(value) => updateLayer({ parent: Number(value) })}
              options={[
                { value: "-1", label: "无" },
                ...layers.flatMap((_, index) =>
                  index !== selected &&
                  validParents(
                    layers.map((layer, i) =>
                      i === selected ? { ...layer, parent: index } : layer,
                    ),
                  )
                    ? [{ value: String(index), label: `运动区域 ${index + 1}` }]
                    : [],
                ),
              ]}
            />
            <Slider
              label="支点 X"
              value={Math.round((layers[selected].pivot?.[0] ?? 0.5) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) =>
                updateLayer({
                  pivot: [value / 100, layers[selected].pivot?.[1] ?? 0.5],
                })
              }
            />
            <Slider
              label="支点 Y"
              value={Math.round((layers[selected].pivot?.[1] ?? 0.5) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) =>
                updateLayer({
                  pivot: [layers[selected].pivot?.[0] ?? 0.5, value / 100],
                })
              }
            />
            <Slider
              label="根部固定距离"
              value={layers[selected].root ?? 0}
              min={0}
              max={2048}
              unit=" px"
              onChange={(root) => updateLayer({ root })}
            />
            <Slider
              label="物理强度"
              value={layers[selected].physics ?? 0}
              min={0}
              max={2}
              step={0.05}
              onChange={(physics) => updateLayer({ physics })}
            />
            <Slider
              label="弹簧刚度"
              value={layers[selected].stiffness ?? 80}
              min={1}
              max={400}
              onChange={(stiffness) => updateLayer({ stiffness })}
            />
            <Slider
              label="物理阻尼"
              value={layers[selected].damping ?? 8}
              min={0.1}
              max={40}
              step={0.1}
              onChange={(damping) => updateLayer({ damping })}
            />
            <Slider
              label="视线跟踪"
              value={layers[selected].gaze ?? 0}
              min={-100}
              max={100}
              unit=" px"
              onChange={(gaze) => updateLayer({ gaze })}
            />
          </Section>
          <Section title="全局视线">
            <Select
              label="视线模式"
              value={global.lookMode ?? "mouse"}
              onChange={(value) =>
                updateGlobal({ lookMode: value as "mouse" | "auto" | "off" })
              }
              options={[
                { value: "mouse", label: "跟随鼠标" },
                { value: "auto", label: "自动巡视" },
                { value: "off", label: "关闭" },
              ]}
            />
            <Slider
              label="视线中心 X"
              value={Math.round((global.lookCenter?.[0] ?? 0.5) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) =>
                updateGlobal({
                  lookCenter: [value / 100, global.lookCenter?.[1] ?? 0.5],
                })
              }
            />
            <Slider
              label="视线中心 Y"
              value={Math.round((global.lookCenter?.[1] ?? 0.5) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) =>
                updateGlobal({
                  lookCenter: [global.lookCenter?.[0] ?? 0.5, value / 100],
                })
              }
            />
            <Slider
              label="视线作用距离"
              value={
                global.lookRange ??
                Math.min(displaySize.width, displaySize.height) / 2
              }
              min={1}
              max={2048}
              unit=" px"
              onChange={(lookRange) => updateGlobal({ lookRange })}
            />
            <button
              className={`button small ${tool === "视线中心" ? "primary" : ""}`}
              onClick={() => {
                setTool("视线中心");
                setShowMask(true);
              }}
            >
              在画布上定位视线中心
            </button>
            <small>
              每个部件的“视线跟踪”决定偏移量，负值产生反向视差。
              自动巡视进入逐帧导出及
              Godot，并遵守全局时钟与循环；鼠标手势不进入逐帧图片。
            </small>
          </Section>
          <Section title="预览显示">
            <Slider
              label="蒙版显示浓度"
              value={Math.round((global.overlay ?? 0.45) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) => updateGlobal({ overlay: value / 100 })}
            />
            <Select
              label="蒙版显示方式"
              value={global.overlayMode ?? "raw"}
              onChange={(value) =>
                updateGlobal({ overlayMode: value as "raw" | "effective" })
              }
              options={[
                { value: "raw", label: "原始涂色" },
                { value: "effective", label: "有效运动权重（含羽化与继承）" },
              ]}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={global.dimOthers ?? false}
                onChange={(event) =>
                  updateGlobal({ dimOthers: event.target.checked })
                }
              />
              淡化其他区域蒙版
            </label>
            <Select
              label="预览背景"
              value={global.bg ?? "transparent"}
              onChange={(value) =>
                updateGlobal({
                  bg: value as "checker" | "solid" | "transparent",
                })
              }
              options={[
                { value: "transparent", label: "不叠加背景" },
                { value: "checker", label: "透明棋盘格" },
                { value: "solid", label: "纯色" },
              ]}
            />
            <Field label="预览背景颜色">
              <input
                type="color"
                value={global.bgColor ?? "#ffffff"}
                onChange={(event) =>
                  updateGlobal({ bgColor: event.target.value })
                }
              />
            </Field>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={global.pixelArt ?? false}
                onChange={(event) =>
                  updateGlobal({ pixelArt: event.target.checked })
                }
              />
              像素画显示（禁用视图插值）
            </label>
            <small>
              显示设置随项目保存，只影响预览；背景、彩色蒙版和视图插值不进入导出。
            </small>
          </Section>
          <Section title="全局播放与循环">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={global.maxOffset !== undefined}
                onChange={(event) =>
                  updateGlobal({
                    maxOffset: event.target.checked ? 10 : undefined,
                  })
                }
              />
              限制物理位移
            </label>
            <Slider
              label="物理位移上限"
              value={global.maxOffset ?? 10}
              min={0}
              max={2048}
              unit=" px"
              onChange={(maxOffset) => updateGlobal({ maxOffset })}
            />
            <small>
              按径向距离限制拖动、弹簧及移动惯性；零关闭物理位移，
              不影响程序运动或视线。未启用的旧项目保持原有行为。
            </small>
            <Slider
              label="移动惯性（Godot）"
              value={global.inertia ?? 1}
              min={0}
              max={2}
              step={0.05}
              unit="×"
              onChange={(inertia) => updateGlobal({ inertia })}
            />
            <small>
              Godot
              中移动整个角色会使有物理强度的区域反向摆动；设为零关闭。固定区域仍不运动。
            </small>
            <Slider
              label="全局强度"
              value={global.strength}
              min={0}
              max={3}
              step={0.01}
              unit="×"
              onChange={(strength) => updateGlobal({ strength })}
            />
            <Slider
              label="时间倍率"
              value={global.timeScale}
              min={0}
              max={4}
              step={0.01}
              unit="×"
              onChange={(timeScale) => updateGlobal({ timeScale })}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={global.loopSync}
                onChange={(event) =>
                  updateGlobal({ loopSync: event.target.checked })
                }
              />
              同步循环
            </label>
            <Slider
              label="循环长度"
              value={global.loopLength}
              min={0.5}
              max={30}
              step={0.5}
              unit=" 秒"
              onChange={(loopLength) => updateGlobal({ loopLength })}
            />
            <small>
              全局强度作用于程序运动、物理和视线；时间倍率为零时程序运动固定在起始相位，物理与视线仍可交互。
              同步循环会将各运动频率调整为整数周期，预览和导出使用相同设置。鼠标交互不保证首尾一致。
            </small>
          </Section>
          <Section title="导出动画">
            {global.loopSync ? (
              <p>
                导出一个完整循环 · {exportDuration} 秒；不重复末尾的起始帧。
              </p>
            ) : (
              <Slider
                label="动画时长"
                value={duration}
                min={1}
                max={6}
                unit=" 秒"
                onChange={setDuration}
              />
            )}
            <Select
              label="导出帧率"
              value={fps}
              onChange={setFps}
              options={["12", "15", "24", "30", "60"]}
            />
            <Select
              label="图片导出比例"
              value={exportScale}
              onChange={setExportScale}
              options={[
                { value: "1", label: "100%" },
                { value: "0.75", label: "75%" },
                { value: "0.5", label: "50%" },
                { value: "0.25", label: "25%" },
              ]}
            />
            <Select
              label="图片与视频导出背景"
              value={exportBackground}
              onChange={setExportBackground}
              options={[
                { value: "transparent", label: "透明（视频依浏览器支持）" },
                { value: "white", label: "白色" },
                { value: "black", label: "黑色" },
                { value: "custom", label: "自定义颜色" },
              ]}
            />
            <Field label="导出背景颜色">
              <input
                type="color"
                value={exportColor}
                onChange={(event) => setExportColor(event.target.value)}
              />
            </Field>
            <small>
              背景合成到图片和视频帧；视频使用所选缩放与帧率。Godot
              保留原图透明度，不叠加背景。
            </small>
            <button
              className="button primary wide"
              disabled={recording}
              onClick={saveSheet}
            >
              <Download size={15} /> 12 帧 PNG 精灵图
            </button>
            <button
              className="button wide"
              disabled={recording}
              onClick={() => record("webm")}
            >
              <Video size={15} />{" "}
              {recording
                ? "正在处理动画……"
                : `录制 WebM · ${exportDuration} 秒`}
            </button>
            <div className="button-row">
              <button
                className="button small"
                disabled={recording}
                onClick={() => record("mp4")}
              >
                MP4（浏览器支持时）
              </button>
              <button
                className="button small"
                disabled={recording}
                onClick={() => exportAnimation("apng")}
              >
                APNG
              </button>
              <button
                className="button small"
                disabled={recording}
                onClick={() => exportAnimation("sequence")}
              >
                PNG 序列 ZIP
              </button>
              <button
                className="button small"
                disabled={recording}
                onClick={() => exportAnimation("godot")}
              >
                Godot 4 ZIP
              </button>
            </div>
            <div className="button-row">
              <button className="button small" onClick={saveProject}>
                保存项目
              </button>
              <label className="button small file-button">
                打开项目
                <input
                  type="file"
                  accept=".json"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file)
                      void openProject(file).catch((error) =>
                        setMessage(String(error)),
                      );
                    event.target.value = "";
                  }}
                />
              </label>
            </div>
            <p role="status" className="status-message">
              {message}
            </p>
            <small>
              九区域权重包含羽化、固定与父子关系；GPU 预览与 Godot
              共享位移公式。逐帧图片从静止的交互状态导出；实时视频可记录拖动与视线。Godot
              控制器支持鼠标物理、移动惯性与视线。尚未与原站做逐像素对齐。请另存项目备份。
            </small>
          </Section>
        </fieldset>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>让静态插画，轻轻动起来</span>
          <button
            className="button small"
            disabled={recording || loading}
            onClick={() => {
              elapsed.current = 0;
              gaze.current = [0, 0];
              gazeTarget.current = [0, 0];
              springs.current.forEach((state) => {
                state.x = state.y = state.vx = state.vy = 0;
              });
            }}
          >
            重置时间与物理
          </button>
          <button
            className="button small"
            disabled={recording || loading}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? "暂停" : "播放"}
          </button>
        </div>
        <AnimationViewport
          key={`${displaySize.width}-${displaySize.height}`}
          disabled={recording || loading}
          onTouchSession={touchSession}
        >
          <canvas
            ref={canvas}
            data-renderer={rendererName === "WebGL2 GPU" ? "webgl2" : "cpu"}
            width={384}
            height={320}
            style={{
              aspectRatio: `${displaySize.width}/${displaySize.height}`,
              imageRendering: global.pixelArt ? "pixelated" : "auto",
              background:
                global.bg === "solid"
                  ? (global.bgColor ?? "#ffffff")
                  : global.bg === "checker"
                    ? "repeating-conic-gradient(#d7d3db 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px"
                    : undefined,
            }}
            role="img"
            tabIndex={0}
            aria-label="动画预览；在此涂抹添加运动"
            onKeyDown={(event) => {
              if (event.key === "Escape") selectionGesture.current = null;
            }}
            onPointerDown={(event) => {
              if (loading) return;
              if (recording && (!isVideo.current || tool !== "拖动物理"))
                return;
              event.currentTarget.focus({ preventScroll: true });
              if (event.type === "pointerdown")
                event.currentTarget.setPointerCapture(event.pointerId);
              const rect = event.currentTarget.getBoundingClientRect(),
                { width, height } = dimensions.current;
              const point: [number, number] = [
                ((event.clientX - rect.left) / rect.width) * width,
                ((event.clientY - rect.top) / rect.height) * height,
              ];
              if (tool === "套索" || tool === "线性渐变") {
                selectionGesture.current = {
                  tool,
                  points: [point],
                  target: selectionTarget,
                  selected,
                };
                return;
              }
              if (tool === "颜色填充") {
                if (source.current)
                  applySelection(
                    colorMotionSelection(
                      source.current.data.data,
                      width,
                      height,
                      point,
                      tolerance,
                      contiguous,
                    ),
                    selectionTarget,
                  );
                return;
              }
              if (tool === "支点") {
                updateLayer({
                  pivot: [
                    Math.max(0, Math.min(1, point[0] / width)),
                    Math.max(0, Math.min(1, point[1] / height)),
                  ],
                });
                return;
              }
              if (tool === "视线中心") {
                positionGazeCenter(point);
                return;
              }
              if (tool === "拖动物理") {
                const pixel =
                  Math.max(0, Math.min(height - 1, Math.floor(point[1]))) *
                    width +
                  Math.max(0, Math.min(width - 1, Math.floor(point[0])));
                let index = -1,
                  best = 0;
                getWeights(layers).forEach((mask, i) => {
                  if ((layers[i].physics ?? 0) > 0 && mask[pixel] > best) {
                    index = i;
                    best = mask[pixel];
                  }
                });
                if (index >= 0) {
                  const state = springs.current[index];
                  drag.current = { index, point, offset: [state.x, state.y] };
                  setSelected(index);
                } else setMessage("请在已涂色且物理强度大于零的区域拖动。");
                return;
              }
              lastPaint.current = null;
              recordHistory();
              paint(event);
            }}
            onPointerMove={(event) => {
              if (loading) return;
              const rect = event.currentTarget.getBoundingClientRect(),
                { width, height } = dimensions.current;
              const point: [number, number] = [
                ((event.clientX - rect.left) / rect.width) * width,
                ((event.clientY - rect.top) / rect.height) * height,
              ];
              gazeTarget.current = mouseGazeTarget(
                point,
                width,
                height,
                global,
              );
              if (event.buttons !== 1 || (recording && !isVideo.current))
                return;
              if (tool === "视线中心") {
                positionGazeCenter(point);
                return;
              }
              const gesture = selectionGesture.current;
              if (gesture) {
                if (gesture.tool === "线性渐变") gesture.points[1] = point;
                else if (
                  gesture.points.length < 8192 &&
                  Math.hypot(
                    point[0] - gesture.points.at(-1)![0],
                    point[1] - gesture.points.at(-1)![1],
                  ) >= 1
                )
                  gesture.points.push(point);
                return;
              }
              if (["套索", "线性渐变", "颜色填充"].includes(tool)) return;
              if (drag.current) {
                const held = drag.current,
                  state = springs.current[held.index],
                  limit =
                    global.maxOffset === undefined
                      ? Math.max(width, height)
                      : Infinity;
                state.x = Math.max(
                  -limit,
                  Math.min(
                    limit,
                    held.offset[0] +
                      (point[0] - held.point[0]) *
                        (layers[held.index].physics ?? 0),
                  ),
                );
                state.y = Math.max(
                  -limit,
                  Math.min(
                    limit,
                    held.offset[1] +
                      (point[1] - held.point[1]) *
                        (layers[held.index].physics ?? 0),
                  ),
                );
                limitSpring(state, global.maxOffset);
                state.vx = state.vy = 0;
                return;
              }
              if (recording) return;
              if (tool === "支点")
                updateLayer({
                  pivot: [
                    Math.max(0, Math.min(1, point[0] / width)),
                    Math.max(0, Math.min(1, point[1] / height)),
                  ],
                });
              else if (tool !== "拖动物理") paint(event);
            }}
            onPointerUp={() => {
              finishSelection();
              drag.current = null;
              lastPaint.current = null;
            }}
            onPointerCancel={() => {
              selectionGesture.current = null;
              drag.current = null;
              lastPaint.current = null;
              gazeTarget.current = [0, 0];
            }}
            onLostPointerCapture={() => {
              selectionGesture.current = null;
              drag.current = null;
              lastPaint.current = null;
            }}
            onPointerLeave={() => {
              gazeTarget.current = [0, 0];
              lastPaint.current = null;
            }}
          />
        </AnimationViewport>
        <p className="canvas-caption">
          涂抹区域、选择运动，看它焕发生机；固定区域保持静止。
        </p>
        <div className="motion-explainer">
          <span className="step-number">01</span>
          <div>
            <h3>一张静态图片</h3>
            <p>一幅插画、一面旗帜、一个角色，或者一只小史莱姆。</p>
          </div>
          <span className="step-number">02</span>
          <div>
            <h3>涂一点颜色</h3>
            <p>涂抹需要运动的区域，用固定工具保护不动的部分。</p>
          </div>
          <span className="step-number">03</span>
          <div>
            <h3>加一点魔法</h3>
            <p>摇摆、飘动、呼吸。导出游戏精灵图，或分享动画视频。</p>
          </div>
        </div>
        <Field label="预览分辨率">
          <span>
            {displaySize.width} × {displaySize.height} 像素 · {rendererName} ·
            目标 24 帧／秒
          </span>
        </Field>
      </div>
    </div>
  );
}
