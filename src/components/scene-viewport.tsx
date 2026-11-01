"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { download } from "@/lib/export";
import { terrainElevation, type SceneObject } from "@/lib/scene-data";

export interface SceneHandle {
  exportPng: () => void;
  exportGlb: () => Promise<void>;
  exportObj: () => void;
  exportSvg: () => void;
  getCamera: () => CameraView;
  resetCamera: (view?: string) => void;
  importModel: (file: File) => Promise<void>;
}
export interface CameraView {
  position: [number, number, number];
  target: [number, number, number];
}
export type RenderStyle =
  "Color + lines" | "Color" | "Line art" | "Tone + lines";

function geometryFor(item: SceneObject) {
  switch (item.kind) {
    case "sphere":
      return new THREE.SphereGeometry(1, 16, 12);
    case "cylinder":
      return new THREE.CylinderGeometry(1, 1, 1, 12);
    case "cone":
      return new THREE.ConeGeometry(1, 1, 4);
    case "footprint": {
      const shape = new THREE.Shape(
        item.points!.map(([x, z]) => new THREE.Vector2(x, -z)),
      );
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: item.size[1],
        bevelEnabled: false,
      });
      geo.rotateX(-Math.PI / 2);
      return geo;
    }
    case "terrain": {
      const geo = new THREE.PlaneGeometry(item.size[0], item.size[2], 64, 64);
      geo.rotateX(-Math.PI / 2);
      const vertices = geo.attributes.position;
      for (let i = 0; i < vertices.count; i++)
        vertices.setY(
          i,
          terrainElevation(
            vertices.getX(i),
            vertices.getZ(i),
            item.terrainHeight ?? 0,
            item.terrainSeed ?? "",
          ),
        );
      geo.computeVertexNormals();
      return geo;
    }
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}
function disposeTree(root: THREE.Object3D) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material: THREE.Material) => material.dispose());
    }
  });
}

function exportRoot(...groups: THREE.Group[]) {
  const root = new THREE.Group();
  root.add(...groups.map((group) => group.clone()));
  const helpers: THREE.Object3D[] = [];
  root.traverse((child) => {
    if (child.userData.previewOnly) helpers.push(child);
  });
  helpers.forEach((helper) => helper.removeFromParent());
  return root;
}

const SceneViewport = forwardRef<
  SceneHandle,
  {
    objects: SceneObject[];
    style: RenderStyle;
    selected?: string;
    onSelect?: (id: string) => void;
    pose?: boolean;
    attribution?: boolean;
    gizmoMode?: "translate" | "rotate" | "scale";
    onTransform?: (
      id: string,
      patch: Pick<SceneObject, "position" | "rotation" | "size">,
    ) => void;
    lens?: number;
    toneSize?: number;
    toneStrength?: number;
    cameraView?: CameraView;
  }
>(function SceneViewport(
  {
    objects,
    style,
    selected,
    onSelect,
    pose = false,
    attribution = false,
    gizmoMode = "translate",
    onTransform,
    lens = 42,
    toneSize = 6,
    toneStrength = 1,
    cameraView,
  },
  ref,
) {
  const container = useRef<HTMLDivElement>(null);
  const runtime = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    group: THREE.Group;
    imported: THREE.Group;
    selection: THREE.BoxHelper | null;
    gizmo: TransformControls;
  } | null>(null);
  const fittedSize = useRef(0);
  const onSelectRef = useRef(onSelect);
  const onTransformRef = useRef(onTransform);
  useEffect(() => {
    onSelectRef.current = onSelect;
    onTransformRef.current = onTransform;
  }, [onSelect, onTransform]);
  const [error, setError] = useState("");

  useEffect(() => {
    const host = container.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      queueMicrotask(() =>
        setError("WebGL 不可用，请启用硬件加速，或使用支持 WebGL 的浏览器。"),
      );
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor("#f3f1eb");
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-label", "可交互三维工作台");
    renderer.domElement.setAttribute("role", "img");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 4000);
    camera.position.set(pose ? 3.5 : 14, pose ? 2.3 : 12, pose ? 5 : 17);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, pose ? 1.2 : 0, 0);
    controls.enableDamping = true;
    scene.add(new THREE.HemisphereLight("#ffffff", "#7d8178", 2.8));
    const sun = new THREE.DirectionalLight("#fff5df", 3);
    sun.position.set(12, 22, 7);
    scene.add(sun);
    const group = new THREE.Group(),
      imported = new THREE.Group();
    scene.add(group, imported);
    const gizmo = new TransformControls(camera, renderer.domElement);
    scene.add(gizmo.getHelper());
    gizmo.addEventListener("dragging-changed", (event) => {
      controls.enabled = !event.value;
    });
    gizmo.addEventListener("mouseUp", () => {
      const object = gizmo.object;
      if (object)
        onTransformRef.current?.(String(object.userData.id), {
          position: object.position.toArray() as SceneObject["position"],
          rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
          size: object.scale.toArray() as SceneObject["size"],
        });
    });
    const grid = new THREE.GridHelper(
      pose ? 8 : 160,
      pose ? 16 : 80,
      "#c8c6be",
      "#dfdcd4",
    );
    grid.position.y = -0.25;
    scene.add(grid);
    runtime.current = {
      renderer,
      scene,
      camera,
      controls,
      group,
      imported,
      selection: null,
      gizmo,
    };
    const resize = new ResizeObserver(() => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    });
    resize.observe(host);
    const raycaster = new THREE.Raycaster();
    let pointerStart = { x: 0, y: 0 };
    const down = (event: PointerEvent) => {
      pointerStart = { x: event.clientX, y: event.clientY };
    };
    const up = (event: PointerEvent) => {
      if (
        Math.hypot(
          event.clientX - pointerStart.x,
          event.clientY - pointerStart.y,
        ) > 5 ||
        !onSelectRef.current
      )
        return;
      const box = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - box.left) / box.width) * 2 - 1,
          -((event.clientY - box.top) / box.height) * 2 + 1,
        ),
        camera,
      );
      const hit = raycaster.intersectObjects(group.children, false)[0];
      if (hit) onSelectRef.current(String(hit.object.userData.id));
    };
    renderer.domElement.addEventListener("pointerdown", down);
    renderer.domElement.addEventListener("pointerup", up);
    let frame = 0;
    const render = () => {
      frame = requestAnimationFrame(render);
      controls.update();
      renderer.render(scene, camera);
    };
    render();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      gizmo.dispose();
      renderer.domElement.removeEventListener("pointerdown", down);
      renderer.domElement.removeEventListener("pointerup", up);
      disposeTree(scene);
      renderer.dispose();
      renderer.domElement.remove();
      runtime.current = null;
    };
  }, [pose]);

  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    rt.gizmo.detach();
    disposeTree(rt.group);
    rt.group.clear();
    for (const item of objects) {
      const geometry = geometryFor(item);
      const color = style === "Line art" ? "#ffffff" : item.color;
      const material = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.88,
        metalness: 0,
        flatShading: true,
      });
      if (style === "Tone + lines") {
        material.onBeforeCompile = (shader) => {
          shader.uniforms.toneSize = { value: toneSize };
          shader.uniforms.toneStrength = { value: toneStrength };
          shader.fragmentShader =
            `uniform float toneSize; uniform float toneStrength;\n${shader.fragmentShader}`.replace(
              "#include <opaque_fragment>",
              `#include <opaque_fragment>
            float brightness = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            brightness = brightness / (brightness + 1.0);
            float radius = sqrt(clamp((1.0 - brightness) * toneStrength, 0.0, 1.0) / 3.14159265);
            vec2 cell = fract(gl_FragCoord.xy / toneSize) - 0.5;
            float ink = 1.0 - smoothstep(radius - 0.025, radius + 0.025, length(cell));
            gl_FragColor.rgb = vec3(1.0 - ink);
          `,
            );
        };
        material.customProgramCacheKey = () =>
          `oy-tone-${toneSize}-${toneStrength}`;
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.fromArray(item.position);
      mesh.rotation.set(...item.rotation);
      if (item.kind !== "terrain" && item.kind !== "footprint")
        mesh.scale.fromArray(item.size);
      mesh.userData.id = item.id;
      mesh.name = item.name;
      if (style !== "Color" && item.kind !== "terrain") {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geometry, 25),
          new THREE.LineBasicMaterial({
            color: "#292d32",
            transparent: true,
            opacity: 0.7,
          }),
        );
        edges.userData.previewOnly = true;
        mesh.add(edges);
      }
      rt.group.add(mesh);
    }
    if (rt.group.children.length) {
      const bounds = new THREE.Box3().setFromObject(rt.group);
      const size = bounds.getSize(new THREE.Vector3()).length();
      if (
        !fittedSize.current ||
        size > fittedSize.current * 2 ||
        size < fittedSize.current / 2
      ) {
        const center = bounds.getCenter(new THREE.Vector3());
        rt.controls.target.copy(center);
        rt.camera.position
          .copy(center)
          .add(
            new THREE.Vector3(1, 0.8, 1.2)
              .normalize()
              .multiplyScalar((size * 1.5) / Math.min(1, rt.camera.aspect)),
          );
        rt.controls.update();
        fittedSize.current = size;
      }
    }
  }, [objects, style, error, toneSize, toneStrength]);

  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    rt.camera.fov = lens;
    rt.camera.updateProjectionMatrix();
    rt.gizmo.setMode(gizmoMode);
  }, [gizmoMode, lens]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt || !cameraView) return;
    rt.camera.position.fromArray(cameraView.position);
    rt.controls.target.fromArray(cameraView.target);
    rt.controls.update();
  }, [cameraView]);

  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    if (rt.selection) {
      rt.scene.remove(rt.selection);
      rt.selection.geometry.dispose();
      (rt.selection.material as THREE.Material).dispose();
      rt.selection = null;
    }
    const object = rt.group.children.find(
      (child) => child.userData.id === selected,
    );
    if (object) {
      if (onTransform) rt.gizmo.attach(object);
      rt.selection = new THREE.BoxHelper(object, "#e67652");
      rt.scene.add(rt.selection);
    } else rt.gizmo.detach();
  }, [selected, objects, style, onTransform, toneSize, toneStrength]);

  useImperativeHandle(
    ref,
    () => ({
      exportPng() {
        const rt = runtime.current;
        if (!rt) throw new Error("三维视图不可用。");
        const selectionVisible = rt.selection?.visible;
        const gizmoVisible = rt.gizmo.getHelper().visible;
        rt.gizmo.getHelper().visible = false;
        if (rt.selection) rt.selection.visible = false;
        rt.renderer.render(rt.scene, rt.camera);
        const canvas = document.createElement("canvas");
        canvas.width = 2400;
        canvas.height = Math.round(
          (2400 * rt.renderer.domElement.height) / rt.renderer.domElement.width,
        );
        const context = canvas.getContext("2d")!;
        context.drawImage(
          rt.renderer.domElement,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        if (attribution) {
          context.font = "20px sans-serif";
          context.fillStyle = "white";
          context.fillRect(0, canvas.height - 42, canvas.width, 42);
          context.fillStyle = "#252932";
          context.fillText(
            "© OpenStreetMap 贡献者 · openstreetmap.org/copyright · 部分高度为估算值",
            18,
            canvas.height - 15,
          );
        }
        canvas.toBlob((blob) => {
          if (blob) download(blob, "oyasumi-scene.png");
        });
        if (rt.selection) rt.selection.visible = selectionVisible ?? true;
        rt.gizmo.getHelper().visible = gizmoVisible;
      },
      async exportGlb() {
        const rt = runtime.current;
        if (!rt) throw new Error("三维视图不可用。");
        const root = exportRoot(rt.group, rt.imported);
        const result = await new GLTFExporter().parseAsync(root, {
          binary: true,
          onlyVisible: true,
        });
        if (!(result instanceof ArrayBuffer)) throw new Error("无法导出模型。");
        download(
          new Blob([result], { type: "model/gltf-binary" }),
          "oyasumi-scene.glb",
        );
      },
      exportObj() {
        const rt = runtime.current;
        if (!rt) throw new Error("三维视图不可用。");
        const root = exportRoot(rt.group, rt.imported);
        download(new OBJExporter().parse(root), "oyasumi-scene.obj");
      },
      exportSvg() {
        const rt = runtime.current;
        if (!rt) throw new Error("三维视图尚未就绪。");
        const scene = new THREE.Scene();
        const root = new THREE.Group();
        root.add(rt.group.clone(), rt.imported.clone());
        const materials: THREE.Material[] = [];
        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const material = new THREE.MeshBasicMaterial({
              color: "white",
              side: THREE.DoubleSide,
            });
            materials.push(material);
            child.material = material;
          }
        });
        scene.add(root);
        const svg = new SVGRenderer();
        const size = rt.renderer.getSize(new THREE.Vector2());
        svg.setSize(size.width, size.height);
        svg.setQuality("high");
        svg.render(scene, rt.camera);
        const output = svg.domElement;
        if (attribution) {
          const text = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text",
          );
          text.setAttribute("x", String(-size.width / 2 + 12));
          text.setAttribute("y", String(size.height / 2 - 12));
          text.setAttribute("font-size", "11");
          text.textContent = "© OpenStreetMap 贡献者 · ODbL";
          output.append(text);
        }
        download(output.outerHTML, "oyasumi-scene.svg", "image/svg+xml");
        materials.forEach((material) => material.dispose());
      },
      getCamera() {
        const rt = runtime.current;
        if (!rt) throw new Error("三维视图尚未就绪。");
        return {
          position: rt.camera.position.toArray() as CameraView["position"],
          target: rt.controls.target.toArray() as CameraView["target"],
        };
      },
      resetCamera(view = "Perspective") {
        const rt = runtime.current;
        if (!rt) return;
        const box = new THREE.Box3().setFromObject(rt.group);
        const size = box.getSize(new THREE.Vector3()).length() || 10;
        const center = box.getCenter(new THREE.Vector3());
        rt.controls.target.copy(center);
        const direction =
          view === "Top"
            ? new THREE.Vector3(0.001, 1, 0)
            : view === "Front"
              ? new THREE.Vector3(0, 0.1, 1)
              : view === "Eye level"
                ? new THREE.Vector3(1, 0.04, 1)
                : new THREE.Vector3(1, 0.8, 1.2);
        rt.camera.position
          .copy(center)
          .add(
            direction
              .normalize()
              .multiplyScalar((size * 1.5) / Math.min(1, rt.camera.aspect)),
          );
        rt.controls.update();
      },
      async importModel(file: File) {
        const rt = runtime.current;
        if (!rt) throw new Error("三维视图不可用。");
        if (file.size > 40_000_000)
          throw new Error("请选择小于 40 MB 的模型。");
        let model: THREE.Object3D;
        if (file.name.toLowerCase().endsWith(".obj"))
          model = new OBJLoader().parse(await file.text());
        else if (file.name.toLowerCase().endsWith(".fbx")) {
          const manager = new THREE.LoadingManager();
          manager.setURLModifier((url) => {
            if (/^(data:|blob:)/.test(url)) return url;
            throw new Error(
              "FBX 外部纹理被阻止，请使用内嵌纹理或仅含几何体的文件。",
            );
          });
          model = new FBXLoader(manager).parse(await file.arrayBuffer(), "");
        } else if (file.name.toLowerCase().endsWith(".glb")) {
          const loader = new GLTFLoader();
          const manager = new THREE.LoadingManager();
          manager.setURLModifier((url) => {
            if (/^(data:|blob:)/.test(url)) return url;
            throw new Error("仅支持自包含的 GLB 文件；禁止加载外部资源。");
          });
          loader.manager = manager;
          model = (await loader.parseAsync(await file.arrayBuffer(), "")).scene;
        } else throw new Error("请使用自包含的 .glb、.fbx 或 .obj 文件。");
        const box = new THREE.Box3().setFromObject(model),
          size = box.getSize(new THREE.Vector3()).length();
        if (!Number.isFinite(size) || size <= 0) {
          disposeTree(model);
          throw new Error("模型不含可见的几何体。");
        }
        model.scale.multiplyScalar(5 / size);
        model.name = file.name;
        rt.imported.add(model);
      },
    }),
    [attribution],
  );
  return (
    <div className="scene-viewport" ref={container}>
      {error && (
        <div className="scene-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
});

export default SceneViewport;
