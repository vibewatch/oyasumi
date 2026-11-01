"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import type { BubbleOptions, LetterOptions } from "@/lib/graphics";
import { letteringSnapshot } from "@/lib/story-lettering";
import type { EffectSettings } from "@/lib/effect-project";
import { loadDefaultBubbleFont } from "@/lib/bubble-font";
import { parseScript, renderStoryPage, type StorySettings } from "@/lib/story";
import {
  storyStorageKeys,
  storyPanelTarget,
  transferStoryPanel,
  validStoryProject,
  type StoryTool,
  type PanelPayload,
} from "@/lib/story-project";
import { newSeed } from "@/lib/random";
import { sitePath } from "@/lib/site-path";
import { Section, Select, useStoredState } from "./ui";
import SvgPreview from "./svg-preview";

type Props =
  | { kind: "bubble"; value: BubbleOptions }
  | { kind: "lettering"; value: LetterOptions }
  | { kind: "effect"; value: EffectSettings };
export default function PanelTransfer(props: Props) {
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [story] = useStoredState<StorySettings | null>(
      storyStorageKeys.namegacha,
      null,
    ),
    [comic] = useStoredState<StorySettings | null>(
      storyStorageKeys.comicalizer,
      null,
    ),
    [request] = useState(
      () =>
        new URLSearchParams(
          typeof window === "undefined" ? "" : window.location.search,
        ),
    );
  const [tool, setTool] = useState<StoryTool>(() =>
      request.get("story") === "comicalizer" ? "comicalizer" : "namegacha",
    ),
    [selection, setSelection] = useState(() =>
      /^\d{1,2}-\d{1,2}$/.test(request.get("panel") ?? "")
        ? request.get("panel")!
        : "0-0",
    ),
    [slot, setSlot] = useState(() =>
      /^(?:-1|[0-7])$/.test(request.get("slot") ?? "")
        ? request.get("slot")!
        : "0",
    ),
    [speaker, setSpeaker] = useState(() =>
      /^[0-2]$/.test(request.get("speaker") ?? "")
        ? request.get("speaker")!
        : "0",
    ),
    [center, setCenter] = useState(() =>
      /^(?:panel|preserve|[0-2])$/.test(request.get("center") ?? "")
        ? request.get("center")!
        : "panel",
    ),
    [sendText, setSendText] = useState(true),
    [message, setMessage] = useState(""),
    [, refreshFont] = useState(0);
  useEffect(() => {
    let active = true;
    void loadDefaultBubbleFont()
      .then(() => {
        if (active) refreshFont(1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const stored = tool === "namegacha" ? story : comic,
    project = validStoryProject(stored) ? stored : null,
    variant = project?.variant ?? 0;
  const choices = useMemo(
    () =>
      project
        ? parseScript(project.script).flatMap((page, p) =>
            page.panels.map((panel, i) => ({
              value: `${p}-${i}`,
              label: `${page.title} · 画格 ${i + 1} · ${panel.text.slice(0, 24)}`,
            })),
          )
        : [],
    [project],
  );
  const key = choices.some((choice) => choice.value === selection)
      ? selection
      : (choices[0]?.value ?? "0-0"),
    [pageIndex, panelIndex] = key.split("-").map(Number),
    target = project
      ? storyPanelTarget(project, pageIndex, panelIndex, variant)
      : null,
    count =
      props.kind === "bubble"
        ? (target?.override.balloons?.length ?? 1)
        : props.kind === "lettering"
          ? (target?.override.lettering?.length ?? 0)
          : (target?.override.effects?.length ?? 0),
    chosenSlot =
      Number(slot) < count || slot === "-1" ? slot : count ? "0" : "-1";
  const preview =
    project && target
      ? renderStoryPage(
          target.page,
          `${project.seed}-${variant}`,
          project.tone,
          project.cast,
          project.overrides,
          pageIndex,
          panelIndex,
          true,
        )
      : "";
  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const image =
        props.kind === "lettering"
          ? await letteringSnapshot(props.value)
          : undefined;
      const raw = window.localStorage.getItem(storyStorageKeys[tool]),
        latest: unknown = raw ? JSON.parse(raw) : null;
      if (!validStoryProject(latest))
        throw new Error("目标分镜未保存或无效，请从人物分镜重新打开工具。");
      const payload: PanelPayload =
        props.kind === "bubble"
          ? {
              kind: "bubble",
              value: props.value,
              speaker: Number(speaker),
              sendText,
            }
          : props.kind === "lettering"
            ? {
                kind: "lettering",
                value: props.value,
                image: image!,
                sendText,
              }
            : {
                kind: "effect",
                value: props.value,
                center:
                  center === "panel" || center === "preserve"
                    ? center
                    : Number(center),
              };
      const next = transferStoryPanel(
          latest,
          pageIndex,
          panelIndex,
          Number(chosenSlot),
          payload,
          newSeed(),
        ),
        serialized = JSON.stringify(next);
      window.localStorage.setItem(storyStorageKeys[tool], serialized);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: storyStorageKeys[tool],
          newValue: serialized,
          storageArea: window.localStorage,
        }),
      );
      setMessage(
        `已发送到第 ${pageIndex + 1} 页、画格 ${panelIndex + 1}。分镜标签页会同步更新。`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "发送失败，请检查本地存储权限或容量。",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return (
    <Section title="送入人物分镜">
      <Select
        label="联动分镜工具"
        value={tool}
        onChange={(value) => {
          setTool(value as StoryTool);
          setSelection("0-0");
          setSlot("0");
        }}
        options={[
          { value: "namegacha", label: "人物分镜扭蛋" },
          { value: "comicalizer", label: "剧本转漫画" },
        ]}
      />
      {target && project ? (
        <>
          <Select
            label="目标画格"
            value={key}
            onChange={(value) => {
              setSelection(value);
              setSlot("0");
            }}
            options={choices}
          />
          <Select
            label={
              props.kind === "bubble"
                ? "接收气泡"
                : props.kind === "lettering"
                  ? "接收拟声字"
                  : "接收效果"
            }
            value={chosenSlot}
            onChange={setSlot}
            options={[
              ...Array.from({ length: count }, (_, i) => ({
                value: String(i),
                label: `${props.kind === "bubble" ? "气泡" : props.kind === "lettering" ? "拟声字" : "效果"} ${i + 1}${props.kind === "bubble" && target.override.balloons === undefined ? "（默认对白）" : ""}`,
              })),
              ...(count < 8 ? [{ value: "-1", label: "新增一个" }] : []),
            ]}
          />
          {props.kind !== "effect" ? (
            <>
              {props.kind === "bubble" && (
                <Select
                  label="对白人物"
                  value={String(Math.min(Number(speaker), project.cast - 1))}
                  onChange={setSpeaker}
                  options={Array.from({ length: project.cast }, (_, i) => ({
                    value: String(i),
                    label: `人物 ${i + 1}`,
                  }))}
                />
              )}
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={sendText}
                  onChange={(event) => setSendText(event.target.checked)}
                />
                {props.kind === "bubble" ? "同时发送对白" : "同时发送拟声文本"}
              </label>
            </>
          ) : (
            <Select
              label="效果中心对齐"
              value={
                center === "panel" || center === "preserve"
                  ? center
                  : String(Math.min(Number(center), project.cast - 1))
              }
              onChange={setCenter}
              options={[
                { value: "preserve", label: "保留各层相对焦点" },
                { value: "panel", label: "画格中心" },
                ...Array.from({ length: project.cast }, (_, i) => ({
                  value: String(i),
                  label: `人物 ${i + 1} 脸部`,
                })),
              ]}
            />
          )}
          <SvgPreview
            svg={preview}
            label="接收画格预览"
            width={600}
            height={800}
          />
          <button className="button wide" onClick={send} disabled={busy}>
            发送到这个画格
          </button>
          <a
            className="button small"
            href={sitePath(`/tools/${tool}/?panel=${key}`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            查看分镜
          </a>
          <p className="help-note">
            {props.kind === "bubble"
              ? "分镜会按对白拟合气泡，尾巴对齐所选人物脸部。"
              : props.kind === "lettering"
                ? "发送当前效果的透明裁剪快照，保持用户字体外观；分镜 SVG 嵌入 PNG，而非可编辑字形路径。"
                : "发送全部可见图层，忽略工具背景；线宽和密度按画格尺寸适配。"}{" "}
            每格最多 8 个气泡／8 组效果／8
            个拟声字；联动需要允许本地存储，用户字体字节不随设置发送。
          </p>
        </>
      ) : (
        <p className="help-note">
          请先在<a href={sitePath(`/tools/${tool}/`)}>人物分镜工作台</a>
          选择画格，并点击对应的气泡、效果或拟声字工具编辑入口。
        </p>
      )}
      <small role="status">{message}</small>
    </Section>
  );
}
