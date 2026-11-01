"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import {
  Box,
  Camera,
  Copy,
  Download,
  FileUp,
  LocateFixed,
  Plus,
  Search,
  Shuffle,
  Trash2,
} from "lucide-react";
import {
  makePose,
  makeRoom,
  makeWorld,
  osmBuildings,
  poseActions,
  roomTypes,
  worldTypes,
  type OsmElement,
  type SceneObject,
} from "@/lib/scene-data";
import { newSeed, randomFromSeed } from "@/lib/random";
import { zh } from "@/lib/locale";
import type { RenderStyle, SceneHandle, CameraView } from "../scene-viewport";
import {
  Field,
  ProjectActions,
  Section,
  SeedField,
  Select,
  Slider,
  useStoredState,
} from "../ui";

const SceneViewport = dynamic(() => import("../scene-viewport"), {
  ssr: false,
  loading: () => (
    <div className="scene-loading">
      <Box size={28} />
      <span>正在打开三维工作台……</span>
    </div>
  ),
});
type SceneKind = "room" | "world" | "modeler" | "pose" | "location";
const defaultSettings = {
  seed: "OY-LITTLE-WORLD",
  type: "Classroom",
  density: 85,
  width: 8,
  depth: 9,
  hills: 2,
  phase: 35,
  energy: 70,
  lean: 5,
  action: "Run",
  style: "Color + lines" as RenderStyle,
  lens: 42,
  toneSize: 6,
  toneStrength: 1,
};
const initialModel: SceneObject[] = [
  {
    id: "first-cube",
    name: "第一个小方块",
    kind: "box",
    position: [0, 0.6, 0],
    rotation: [0, 0, 0],
    size: [1.2, 1.2, 1.2],
    color: "#b3c4b8",
  },
];
const renderStyles: RenderStyle[] = [
  "Color + lines",
  "Color",
  "Line art",
  "Tone + lines",
];
function validObjects(value: unknown): value is SceneObject[] {
  return (
    Array.isArray(value) &&
    value.length <= 10000 &&
    value.every(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        ["box", "sphere", "cylinder", "cone", "terrain", "footprint"].includes(
          item.kind,
        ) &&
        [item.position, item.rotation, item.size].every(
          (v) =>
            Array.isArray(v) &&
            v.length === 3 &&
            v.every(
              (n) =>
                typeof n === "number" &&
                Number.isFinite(n) &&
                Math.abs(n) <= 10000,
            ),
        ) &&
        item.size.every((n: number) => n > 0) &&
        typeof item.color === "string" &&
        /^#[\da-f]{6}$/i.test(item.color) &&
        (item.kind !== "footprint" ||
          (Array.isArray(item.points) &&
            item.points.length >= 3 &&
            item.points.length < 5000 &&
            item.points.every(
              (v: unknown) =>
                Array.isArray(v) &&
                v.length === 2 &&
                v.every(
                  (n) =>
                    typeof n === "number" &&
                    Number.isFinite(n) &&
                    Math.abs(n) <= 10000,
                ),
            ))) &&
        (item.terrainHeight === undefined ||
          (Number.isFinite(item.terrainHeight) &&
            Math.abs(item.terrainHeight) <= 100)) &&
        (item.terrainSeed === undefined ||
          typeof item.terrainSeed === "string"),
    )
  );
}

export default function Scenes({ kind }: { kind: SceneKind }) {
  const [settings, set] = useStoredState(`oy-scene-${kind}`, {
    ...defaultSettings,
    type:
      kind === "world" || kind === "location" ? "Riverside town" : "Classroom",
  });
  const [models, setModels] = useStoredState("oy-modeler", initialModel);
  const [selected, setSelected] = useState("first-cube");
  const [transform, setTransform] = useState("Position");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [location, setLocation] = useState("东京涩谷");
  const [coordinates, setCoordinates] = useState({
    lat: 35.6595,
    lon: 139.7005,
  });
  const [range, setRange] = useState(200);
  const [mapObjects, setMapObjects] = useState<SceneObject[] | null>(null);
  const [mapName, setMapName] = useState("");
  const [searchResults, setSearchResults] = useState<
    { display_name: string; lat: string; lon: string }[]
  >([]);
  const scene = useRef<SceneHandle>(null);
  const [cameraView, setCameraView] = useState<CameraView>();
  const recipe = {
    settings,
    coordinates,
    range,
    mapObjects,
    mapName,
    camera: cameraView,
  };
  const validRecipe = (value: unknown): value is typeof recipe => {
    if (!value || typeof value !== "object") return false;
    const input = value as typeof recipe;
    const config = input.settings;
    return (
      !!config &&
      typeof config.seed === "string" &&
      config.seed.length < 200 &&
      [...roomTypes, ...worldTypes].includes(config.type) &&
      poseActions.includes(config.action) &&
      renderStyles.includes(config.style) &&
      [
        config.density,
        config.width,
        config.depth,
        config.hills,
        config.phase,
        config.energy,
        config.lean,
        config.lens ?? 42,
        config.toneSize ?? 6,
        config.toneStrength ?? 1,
      ].every((n) => typeof n === "number" && Number.isFinite(n)) &&
      config.width >= 4 &&
      config.width <= 14 &&
      config.depth >= 4 &&
      config.depth <= 14 &&
      config.density >= 0 &&
      config.density <= 100 &&
      config.hills >= 0 &&
      config.hills <= 8 &&
      config.phase >= 0 &&
      config.phase <= 100 &&
      config.energy >= 0 &&
      config.energy <= 100 &&
      Math.abs(config.lean) <= 60 &&
      (config.lens ?? 42) >= 12 &&
      (config.lens ?? 42) <= 100 &&
      (config.toneSize ?? 6) >= 3 &&
      (config.toneSize ?? 6) <= 16 &&
      (config.toneStrength ?? 1) >= 0.1 &&
      (config.toneStrength ?? 1) <= 2 &&
      !!input.coordinates &&
      Number.isFinite(input.coordinates.lat) &&
      Math.abs(input.coordinates.lat) <= 85 &&
      Number.isFinite(input.coordinates.lon) &&
      Math.abs(input.coordinates.lon) <= 180 &&
      input.range >= 50 &&
      input.range <= 500 &&
      typeof input.mapName === "string" &&
      (input.mapObjects === null || validObjects(input.mapObjects)) &&
      (!input.camera ||
        [input.camera.position, input.camera.target].every(
          (v) =>
            Array.isArray(v) &&
            v.length === 3 &&
            v.every((n) => Number.isFinite(n) && Math.abs(n) < 100000),
        ))
    );
  };
  const objects = useMemo(
    () =>
      kind === "modeler"
        ? models
        : kind === "pose"
          ? makePose(
              settings.action,
              settings.phase,
              settings.energy,
              settings.lean,
              settings.seed,
            )
          : kind === "world" || kind === "location"
            ? (mapObjects ??
              makeWorld(
                settings.type,
                settings.seed,
                settings.density,
                settings.hills,
              ))
            : makeRoom(
                settings.type,
                settings.seed,
                settings.width,
                settings.depth,
                settings.density,
              ),
    [kind, models, settings, mapObjects],
  );
  const active = models.find((item) => item.id === selected);
  const update = (patch: Partial<typeof settings>) =>
    set((state) => ({ ...state, ...patch }));
  const handle = async (action: () => Promise<void> | void, success = "") => {
    try {
      setMessage("");
      await action();
      if (success) setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作未能完成。");
    }
  };
  const updateModel = (patch: Partial<SceneObject>) =>
    setModels(
      models.map((item) =>
        item.id === selected ? { ...item, ...patch } : item,
      ),
    );
  const shuffle = () => {
    const seed = newSeed();
    const random = randomFromSeed(seed);
    update({
      seed,
      ...(kind === "pose"
        ? {
            phase: Math.round(random() * 100),
            lean: Math.round((random() - 0.5) * 50),
            energy: Math.round(30 + random() * 70),
          }
        : {}),
    });
  };
  const addObject = (kind: SceneObject["kind"]) => {
    const id = newSeed();
    setModels([
      ...models,
      {
        id,
        name: `${zh(kind)} ${models.length + 1}`,
        kind,
        position: [0, 1, 0],
        rotation: [0, 0, 0],
        size: [1, 1, 1],
        color: "#b8c5b7",
      },
    ]);
    setSelected(id);
  };
  const loadMap = async (lat: number, lon: number, name: string) => {
    if (
      !Number.isFinite(lat) ||
      Math.abs(lat) > 85 ||
      !Number.isFinite(lon) ||
      Math.abs(lon) > 180
    ) {
      setMessage("纬度请输入 −85 至 85，经度请输入 −180 至 180。");
      return;
    }
    setBusy(true);
    setMessage("正在从 OpenStreetMap 请求公开建筑轮廓……");
    try {
      const query = `[out:json][timeout:25];way["building"](around:${range},${lat},${lon});out geom;`;
      const response = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(35000),
      });
      if (!response.ok)
        throw new Error(
          `地图服务返回 ${response.status}，请缩小范围或稍后重试。`,
        );
      const data = (await response.json()) as { elements: OsmElement[] };
      const buildings = osmBuildings(data.elements ?? [], lat, lon);
      if (!buildings.length)
        throw new Error("此处未找到建筑数据，请尝试附近城镇或扩大范围。");
      const floor: SceneObject = {
        id: "map-floor",
        name: "地面",
        kind: "box",
        position: [0, -0.2, 0],
        rotation: [0, 0, 0],
        size: [range * 2.5, 0.2, range * 2.5],
        color: "#d5d4c8",
      };
      setMapObjects([floor, ...buildings]);
      setMapName(name);
      setCoordinates({ lat, lon });
      setMessage(
        `已加载 ${buildings.length} 个真实建筑轮廓。缺失高度时采用估算值；未请求地形、道路及卫星影像。`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "地图服务暂时不可用，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  };
  const search = async () => {
    const parsed = location.match(
      /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
    );
    if (parsed) {
      await loadMap(Number(parsed[1]), Number(parsed[2]), location);
      return;
    }
    setBusy(true);
    setMessage("正在搜索地点……");
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(location)}`,
        { signal: AbortSignal.timeout(15000) },
      );
      if (!response.ok) throw new Error("地点搜索暂不可用，请直接输入经纬度。");
      const results = (await response.json()) as typeof searchResults;
      setSearchResults(results);
      if (!results.length)
        setMessage("未找到地点，请输入更具体的名称或经纬度。");
      else setMessage("选择搜索结果以加载建筑。");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "搜索失败，请尝试直接输入经纬度。",
      );
    } finally {
      setBusy(false);
    }
  };
  const label =
    kind === "pose"
      ? "用姿态表达动作"
      : kind === "location"
        ? mapObjects
          ? mapName
          : "虚构示例 · 尚未加载真实地图"
        : kind === "modeler"
          ? "你的专属场景"
          : settings.type;
  return (
    <div className="generator-layout scene-layout">
      <aside className="control-panel">
        {kind === "location" ? (
          <Section title="寻找真实地点">
            <Field label="地名或纬度、经度">
              <input
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !busy) void search();
                }}
              />
            </Field>
            <button
              className="button primary wide"
              disabled={busy || !location.trim()}
              onClick={search}
            >
              <Search size={15} /> 搜索 OpenStreetMap
            </button>
            {searchResults.map((result, i) => (
              <button
                key={i}
                className="location-result"
                disabled={busy}
                onClick={() =>
                  loadMap(
                    Number(result.lat),
                    Number(result.lon),
                    result.display_name,
                  )
                }
              >
                {result.display_name}
              </button>
            ))}
            <div className="two-fields">
              <Field label="纬度">
                <input
                  type="number"
                  step=".0001"
                  value={coordinates.lat}
                  onChange={(event) =>
                    setCoordinates({
                      ...coordinates,
                      lat: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <Field label="经度">
                <input
                  type="number"
                  step=".0001"
                  value={coordinates.lon}
                  onChange={(event) =>
                    setCoordinates({
                      ...coordinates,
                      lon: Number(event.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <Slider
              label="范围半径"
              value={range}
              min={50}
              max={500}
              step={50}
              unit=" m"
              onChange={setRange}
            />
            <button
              className="button wide"
              disabled={busy}
              onClick={() =>
                loadMap(
                  coordinates.lat,
                  coordinates.lon,
                  `${coordinates.lat}, ${coordinates.lon}`,
                )
              }
            >
              <LocateFixed size={15} /> 加载此处建筑
            </button>
            <small>
              仅向 Nominatim／Overpass
              发送查询地名或坐标；文件仍保留本地。公共服务可能限流。
            </small>
          </Section>
        ) : kind === "modeler" ? (
          <>
            <Section title="搭建场景">
              <div className="primitive-buttons">
                {(["box", "sphere", "cylinder", "cone"] as const).map(
                  (shape) => (
                    <button
                      className="button small"
                      onClick={() => addObject(shape)}
                      key={shape}
                    >
                      <Plus size={13} /> {zh(shape)}
                    </button>
                  ),
                )}
              </div>
              <button
                className="button small wide"
                onClick={() => {
                  setModels(makeRoom("Classroom", newSeed(), 7, 7, 50));
                  setSelected("");
                }}
              >
                从教室场景开始
              </button>
              <label className="button small wide file-button">
                <FileUp size={15} /> 导入 GLB／OBJ／FBX
                <input
                  type="file"
                  accept=".glb,.obj,.fbx"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file)
                      void handle(async () => {
                        if (!scene.current)
                          throw new Error("请等待三维视图加载。");
                        await scene.current.importModel(file);
                      }, "模型已导入；网格包含在 GLB／OBJ 导出中，不包含在基础物体项目 JSON 中。");
                    event.target.value = "";
                  }}
                />
              </label>
              <small>
                导入的网格保留在当前标签页；数值面板仅编辑程序生成的物体。
              </small>
            </Section>
            <Section title={`物体（${models.length}）`}>
              <div className="object-list">
                {models.map((item) => (
                  <button
                    className={selected === item.id ? "active" : ""}
                    key={item.id}
                    onClick={() => setSelected(item.id)}
                  >
                    <Box size={13} />
                    {item.name}
                  </button>
                ))}
              </div>
            </Section>
            {active && (
              <Section title="物体属性">
                <Field label="名称">
                  <input
                    value={active.name}
                    onChange={(event) =>
                      updateModel({ name: event.target.value })
                    }
                  />
                </Field>
                <Select
                  label="变换"
                  value={transform}
                  onChange={setTransform}
                  options={["Position", "Rotation", "Scale"]}
                />
                <div className="axis-fields">
                  {(["X", "Y", "Z"] as const).map((axis, i) => {
                    const property =
                      transform === "Position"
                        ? "position"
                        : transform === "Rotation"
                          ? "rotation"
                          : "size";
                    const value =
                      active[property][i] *
                      (property === "rotation" ? 180 / Math.PI : 1);
                    return (
                      <Field label={axis} key={axis}>
                        <input
                          aria-label={`${zh(transform)} ${axis}`}
                          type="number"
                          step={property === "rotation" ? 5 : 0.1}
                          value={Number(value.toFixed(2))}
                          onChange={(event) => {
                            const tuple = [...active[property]] as [
                              number,
                              number,
                              number,
                            ];
                            const next = Number(event.target.value);
                            tuple[i] =
                              property === "size"
                                ? Math.max(0.02, Math.min(100, next))
                                : Math.max(-1000, Math.min(1000, next)) *
                                  (property === "rotation" ? Math.PI / 180 : 1);
                            updateModel({ [property]: tuple });
                          }}
                        />
                      </Field>
                    );
                  })}
                </div>
                <Field label="材质颜色">
                  <input
                    type="color"
                    value={active.color}
                    onChange={(event) =>
                      updateModel({ color: event.target.value })
                    }
                  />
                </Field>
                <div className="button-row">
                  <button
                    className="button small"
                    onClick={() => {
                      const id = newSeed();
                      setModels([
                        ...models,
                        {
                          ...active,
                          id,
                          name: `${active.name} 副本`,
                          position: [
                            active.position[0] + 1.2,
                            active.position[1],
                            active.position[2],
                          ],
                        },
                      ]);
                      setSelected(id);
                    }}
                  >
                    <Copy size={14} /> 复制
                  </button>
                  <button
                    className="button small danger"
                    onClick={() => {
                      setModels(models.filter((item) => item.id !== selected));
                      setSelected("");
                    }}
                  >
                    <Trash2 size={14} /> 删除
                  </button>
                </div>
              </Section>
            )}
          </>
        ) : kind === "pose" ? (
          <>
            <Section title="选择动作">
              <Select
                label="Action"
                value={settings.action}
                onChange={(action) => update({ action })}
                options={poseActions}
              />
              <Slider
                label="动作时刻"
                value={settings.phase}
                unit="%"
                onChange={(phase) => update({ phase })}
              />
              <Slider
                label="动作力度"
                value={settings.energy}
                onChange={(energy) => update({ energy })}
              />
              <Slider
                label="身体倾斜"
                value={settings.lean}
                min={-60}
                max={60}
                onChange={(lean) => update({ lean })}
              />
              <button className="button primary wide" onClick={shuffle}>
                <Shuffle size={16} /> 重新生成当前动作
              </button>
              <button
                className="button wide"
                onClick={() => {
                  const seed = newSeed(),
                    random = randomFromSeed(seed);
                  update({
                    seed,
                    action:
                      poseActions[Math.floor(random() * poseActions.length)],
                    phase: Math.round(random() * 100),
                  });
                }}
              >
                <Shuffle size={16} /> 随机选择动作
              </button>
            </Section>
            <p className="help-note">
              原创可动关节三维绘画人偶；尚不支持 VRM 人物、表情及 VRMA 导出。
            </p>
          </>
        ) : (
          <>
            <Section
              title={kind === "room" ? "绘画背景设置" : "生成一个小世界"}
            >
              <Select
                label={kind === "room" ? "房间类型" : "世界类型"}
                value={settings.type}
                onChange={(type) => update({ type })}
                options={kind === "room" ? roomTypes : worldTypes}
              />
              {kind === "room" ? (
                <>
                  <Slider
                    label="房间宽度"
                    value={settings.width}
                    min={4}
                    max={14}
                    unit=" m"
                    onChange={(width) => update({ width })}
                  />
                  <Slider
                    label="房间进深"
                    value={settings.depth}
                    min={4}
                    max={14}
                    unit=" m"
                    onChange={(depth) => update({ depth })}
                  />
                </>
              ) : (
                <Slider
                  label="地形起伏"
                  value={settings.hills}
                  min={0}
                  max={8}
                  step={0.5}
                  onChange={(hills) => update({ hills })}
                />
              )}
              <Slider
                label={kind === "room" ? "家具密度" : "建筑密度"}
                value={settings.density}
                min={10}
                max={100}
                unit="%"
                onChange={(density) => update({ density })}
              />
              <SeedField
                value={settings.seed}
                onChange={(seed) => update({ seed })}
              />
              <button className="button primary wide" onClick={shuffle}>
                <Shuffle size={16} /> 生成 {kind === "room" ? "房间" : "世界"}
              </button>
            </Section>
            <p className="help-note">
              {kind === "room"
                ? "目前包含六种原创房间；尚未实现整栋建筑与多层地下城。"
                : "当前为紧凑型原创场景，并非原站的公里级地形模拟；相同种子可重现相同城镇。"}
            </p>
          </>
        )}
        <Section title="画面风格">
          <Select
            label="绘制风格"
            value={settings.style}
            onChange={(style) => update({ style: style as RenderStyle })}
            options={renderStyles}
          />
          <small>网点模式根据明暗生成网纹，算法与原站并不完全相同。</small>
          <Slider
            label="视角"
            value={settings.lens ?? 42}
            min={12}
            max={100}
            unit="°"
            onChange={(lens) => update({ lens })}
          />
          {settings.style === "Tone + lines" && (
            <>
              <Slider
                label="网点大小"
                value={settings.toneSize ?? 6}
                min={3}
                max={16}
                onChange={(toneSize) => update({ toneSize })}
              />
              <Slider
                label="网点浓度"
                value={settings.toneStrength ?? 1}
                min={0.1}
                max={2}
                step={0.1}
                onChange={(toneStrength) => update({ toneStrength })}
              />
            </>
          )}
        </Section>
        <Section title="导出作品">
          <div className="button-row">
            <button
              className="button primary"
              onClick={() =>
                handle(() => {
                  if (!scene.current) throw new Error("三维视图尚未就绪。");
                  scene.current.exportPng();
                }, "已开始导出 PNG。")
              }
            >
              <Download size={15} /> PNG
            </button>
            <button
              className="button"
              onClick={() =>
                handle(async () => {
                  if (!scene.current) throw new Error("三维视图尚未就绪。");
                  await scene.current.exportGlb();
                }, "GLB 已下载。")
              }
            >
              GLB
            </button>
            <button
              className="button"
              onClick={() =>
                handle(() => {
                  if (!scene.current) throw new Error("三维视图尚未就绪。");
                  scene.current.exportObj();
                }, "OBJ 已下载（仅几何体）。")
              }
            >
              OBJ
            </button>
            <button
              className="button"
              onClick={() =>
                handle(() => scene.current?.exportSvg(), "线稿 SVG 已下载。")
              }
            >
              SVG
            </button>
          </div>
          {kind === "modeler" ? (
            <ProjectActions
              value={models}
              name="comicmodeler"
              onLoad={setModels}
              validate={validObjects}
            />
          ) : (
            <ProjectActions
              value={recipe}
              getValue={() => ({
                ...recipe,
                camera: scene.current?.getCamera() ?? cameraView,
              })}
              name={kind}
              validate={validRecipe}
              onLoad={(project) => {
                set(project.settings);
                setCoordinates(project.coordinates);
                setRange(project.range);
                setMapObjects(project.mapObjects);
                setMapName(project.mapName);
                setCameraView(project.camera);
              }}
            />
          )}
          {kind === "location" && (
            <a
              className="map-credit"
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              © OpenStreetMap 贡献者 · ODbL
            </a>
          )}
          <p role="status" className={`status-message ${busy ? "busy" : ""}`}>
            {message}
          </p>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>{zh(label)}</span>
          <div className="camera-buttons">
            {["Perspective", "Top", "Front", "Eye level"].map((view) => (
              <button
                className="button small"
                aria-label={`${zh(view)}相机`}
                key={view}
                onClick={() => scene.current?.resetCamera(view)}
              >
                <Camera size={13} />
                {zh(view)}
              </button>
            ))}
          </div>
        </div>
        <SceneViewport
          ref={scene}
          objects={objects}
          style={settings.style}
          pose={kind === "pose"}
          selected={kind === "modeler" ? selected : undefined}
          onSelect={kind === "modeler" ? setSelected : undefined}
          attribution={kind === "location" && !!mapObjects}
          cameraView={cameraView}
          gizmoMode={
            transform === "Position"
              ? "translate"
              : transform === "Rotation"
                ? "rotate"
                : "scale"
          }
          onTransform={
            kind === "modeler"
              ? (id, patch) =>
                  setModels((current) =>
                    current.map((item) =>
                      item.id === id
                        ? {
                            ...item,
                            ...patch,
                            size: patch.size.map((n) =>
                              Math.max(0.02, Math.min(100, n)),
                            ) as SceneObject["size"],
                          }
                        : item,
                    ),
                  )
              : undefined
          }
          lens={settings.lens ?? 42}
          toneSize={settings.toneSize ?? 6}
          toneStrength={settings.toneStrength ?? 1}
        />
        <div className="canvas-toolbar bottom">
          <span>
            拖动旋转 · 右键拖动平移 · 滚轮缩放
            {kind === "modeler" ? " · 点击选择物体" : ""}
          </span>
          <span>{objects.length} 个部件</span>
        </div>
        {kind === "pose" && (
          <Section title="动作时间轴">
            <div className="pose-filmstrip">
              {Array.from({ length: 8 }, (_, i) => (
                <button
                  className={
                    Math.abs(settings.phase - (i / 7) * 100) < 8 ? "active" : ""
                  }
                  key={i}
                  onClick={() => update({ phase: Math.round((i / 7) * 100) })}
                >
                  <span
                    className="phase-dot"
                    style={{
                      transform: `translateY(${Math.sin((i / 7) * Math.PI * 2) * 10}px)`,
                    }}
                  />
                  <small>{Math.round((i / 7) * 100)}%</small>
                </button>
              ))}
            </div>
          </Section>
        )}
        {kind === "location" && (
          <p className="help-note map-note">
            {mapObjects
              ? "使用真实地图轮廓，缺失高度时采用估算值。发布时请保留 OpenStreetMap 署名；PNG 自动包含署名，GLB／OBJ 需自行注明。"
              : "初始场景为本地虚构示例，并非真实涩谷；请搜索地点或加载坐标获取真实建筑。"}
          </p>
        )}
        {kind === "modeler" && (
          <p className="help-note">
            从列表或视图中选择基础物体后编辑其变换；尚不支持顶点／边／面编辑、布尔运算和纹理绘制。
          </p>
        )}
      </div>
    </div>
  );
}
