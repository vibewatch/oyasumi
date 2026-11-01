import {
  motionPatterns,
  defaultMotionSettings,
  type MotionLayer,
  type MotionSettings,
} from "./animation";
import { motionFunctionGlsl, deformationGlsl } from "./animation-gpu";
import { strToU8 } from "fflate";

export function godotShader() {
  return `shader_type canvas_item;
uniform sampler2D mask0 : filter_nearest, repeat_disable;
uniform sampler2D mask1 : filter_nearest, repeat_disable;
uniform sampler2D mask2 : filter_nearest, repeat_disable;
${motionFunctionGlsl}
${deformationGlsl}
void fragment() {
  vec3 a=texture(mask0,UV).rgb, b=texture(mask1,UV).rgb, c=texture(mask2,UV).rgb;
  vec2 size=1.0/TEXTURE_PIXEL_SIZE;
  vec2 pixel=floor(UV*size);
  vec2 from=floor(pixel-displacement(pixel,size,TIME,a,b,c)+0.5);
  COLOR=spin_sample_outside(from,size,a,b,c)?vec4(0.0):texture(TEXTURE,(clamp(from,vec2(0.0),size-1.0)+0.5)*TEXTURE_PIXEL_SIZE);
}
`;
}

function controller(layers: MotionLayer[], settings: MotionSettings) {
  const array = (key: "physics" | "stiffness" | "damping", fallback: number) =>
    `PackedFloat32Array([${layers.map((layer) => layer[key] ?? fallback).join(", ")}])`;
  return `extends Node

@export_range(0.0, 2.0, 0.05) var inertia_strength := ${settings.inertia ?? 1}
@export var limit_offsets := ${settings.maxOffset !== undefined}
@export_range(0.0, 2048.0, 1.0) var max_offset: float = ${settings.maxOffset ?? 10}
@export_enum("mouse", "auto", "off") var look_mode := ${JSON.stringify(settings.lookMode ?? "mouse")}
@export var gaze_center := Vector2(${(settings.lookCenter ?? [0.5, 0.5]).join(", ")})
@export_range(0.0, 2048.0, 1.0) var gaze_range: float = ${settings.lookRange ?? 0}
var custom_gaze := ${settings.lookCenter !== undefined || settings.lookRange !== undefined}
var auto_clock := 0.0

var gains := ${array("physics", 0)}
var stiffness := ${array("stiffness", 80)}
var damping := ${array("damping", 8)}
var offsets := PackedVector2Array()
var velocities := PackedVector2Array()
var masks: Array[Image] = []
var held := -1
var grab_start := Vector2.ZERO
var grab_offset := Vector2.ZERO
var look := Vector2.ZERO
var material: ShaderMaterial
var sprite: Sprite2D
var previous_position := Vector2.ZERO
var previous_velocity := Vector2.ZERO

func _ready() -> void:
    sprite = get_parent() as Sprite2D
    if sprite == null or sprite.texture == null:
        set_process(false)
        set_process_unhandled_input(false)
        return
    material = sprite.material as ShaderMaterial
    if material == null:
        set_process(false)
        set_process_unhandled_input(false)
        return
    material = material.duplicate() as ShaderMaterial
    sprite.material = material
    previous_position = sprite.global_position
    offsets.resize(9)
    velocities.resize(9)
    for index in range(3):
        var texture := material.get_shader_parameter("mask%d" % index) as Texture2D
        masks.append(texture.get_image())

func image_point() -> Vector2:
    var point := sprite.to_local(sprite.get_global_mouse_position())
    if sprite.centered:
        point += Vector2(sprite.texture.get_size()) * 0.5
    return point - sprite.offset

func _unhandled_input(event: InputEvent) -> void:
    if not event is InputEventMouseButton or event.button_index != MOUSE_BUTTON_LEFT:
        return
    if not event.pressed:
        held = -1
        return
    var point := image_point()
    var size := sprite.texture.get_size()
    if point.x < 0 or point.y < 0 or point.x >= size.x or point.y >= size.y:
        return
    var best := 0.0
    for index in range(9):
        var pixel := masks[index / 3].get_pixel(int(point.x), int(point.y))
        var weight: float = [pixel.r, pixel.g, pixel.b][index % 3]
        if gains[index] > 0 and weight > best:
            best = weight
            held = index
    if held >= 0:
        grab_start = point
        grab_offset = offsets[held]

func gaze_angle(clock: float, frequency: float, period: float) -> float:
    if period <= 0.0:
        return clock * frequency
    var turns := maxf(1.0, floor(frequency * period / TAU + 0.5))
    return clock * turns * TAU / period

func limit_offset(index: int) -> void:
    if not limit_offsets:
        return
    if max_offset <= 0.0:
        offsets[index] = Vector2.ZERO
        velocities[index] = Vector2.ZERO
        return
    if offsets[index].length() <= max_offset:
        return
    var normal := offsets[index].normalized()
    offsets[index] = normal * max_offset
    velocities[index] -= normal * maxf(0.0, velocities[index].dot(normal))

func _process(delta: float) -> void:
    var duration := clampf(delta, 0.0, 0.1)
    var steps := maxi(1, int(ceil(duration * 120.0)))
    var dt := duration / steps
    var point := image_point()
    var size := Vector2(sprite.texture.get_size())
    var acceleration := Vector2.ZERO
    if delta > 0.0:
        var velocity := (sprite.global_position - previous_position) / delta
        acceleration = sprite.global_transform.basis_xform_inv((velocity - previous_velocity) / delta).limit_length(8000.0) * inertia_strength * 0.015
        previous_position = sprite.global_position
        previous_velocity = velocity
    var target := Vector2.ZERO
    var multiplier := float(material.get_shader_parameter("global_speed"))
    auto_clock += duration * multiplier
    var period := float(material.get_shader_parameter("loop_seconds")) * multiplier
    if look_mode == "auto":
        var clock := fmod(auto_clock, period) if period > 0.0 else auto_clock
        look = Vector2(sin(gaze_angle(clock, 0.6, period)) * 0.5, sin(gaze_angle(clock, 0.9, period)) * 0.2)
    elif look_mode == "off":
        look = Vector2.ZERO
    else:
        if Rect2(Vector2.ZERO, size).has_point(point):
            if custom_gaze or gaze_range > 0.0 or gaze_center != Vector2(0.5, 0.5):
                var radius: float = gaze_range if gaze_range > 0.0 else minf(size.x, size.y) * 0.5
                target = ((point - gaze_center * size) / radius).limit_length(1.0)
            else:
                target = (point / size * 2.0 - Vector2.ONE).clamp(-Vector2.ONE, Vector2.ONE)
        look += (target - look) * (1.0 - exp(-10.0 * duration))
    for index in range(9):
        limit_offset(index)
        if gains[index] <= 0:
            offsets[index] = Vector2.ZERO
            velocities[index] = Vector2.ZERO
        elif index == held:
            offsets[index] = grab_offset + (point - grab_start) * gains[index]
            if not limit_offsets:
                offsets[index] = offsets[index].clamp(-Vector2.ONE * maxf(size.x, size.y), Vector2.ONE * maxf(size.x, size.y))
            velocities[index] = Vector2.ZERO
            limit_offset(index)
        else:
            for step in range(steps):
                velocities[index] += (-offsets[index] * stiffness[index] - velocities[index] * damping[index] - acceleration * gains[index]) * dt
                offsets[index] += velocities[index] * dt
                limit_offset(index)
    material.set_shader_parameter("springs", offsets)
    material.set_shader_parameter("gaze", look)
`;
}

export function godotFiles(
  image: Uint8Array,
  masks: Uint8Array[],
  layers: MotionLayer[],
  settings: MotionSettings = defaultMotionSettings,
) {
  if (masks.length !== 3 || layers.length !== 9)
    throw new Error("Godot 导出需要 9 个蒙版区域。");
  const floats = (key: keyof MotionLayer, fallback = 0) =>
    `PackedFloat32Array(${layers.map((layer) => layer[key] ?? fallback).join(", ")})`;
  const material = `[gd_resource type="ShaderMaterial" load_steps=5 format=3]
[ext_resource type="Shader" path="res://oyasumi_wiggle/motion.gdshader" id="1"]
[ext_resource type="Texture2D" path="res://oyasumi_wiggle/mask-1.png" id="2"]
[ext_resource type="Texture2D" path="res://oyasumi_wiggle/mask-2.png" id="3"]
[ext_resource type="Texture2D" path="res://oyasumi_wiggle/mask-3.png" id="4"]
[resource]
shader = ExtResource("1")
shader_parameter/mask0 = ExtResource("2")
shader_parameter/mask1 = ExtResource("3")
shader_parameter/mask2 = ExtResource("4")
shader_parameter/amplitudes = ${floats("amplitude")}
shader_parameter/speeds = PackedFloat32Array(${layers.map((layer) => layer.speed * (layer.reverse ? -1 : 1)).join(", ")})
shader_parameter/directions = ${floats("direction")}
shader_parameter/phases = ${floats("phase")}
shader_parameter/roots = ${floats("root")}
shader_parameter/gaze_amounts = ${floats("gaze")}
shader_parameter/pivots = PackedVector2Array(${layers.flatMap((layer) => layer.pivot ?? [0.5, 0.5]).join(", ")})
shader_parameter/springs = PackedVector2Array(${layers.flatMap(() => [0, 0]).join(", ")})
shader_parameter/gaze = Vector2(0, 0)
shader_parameter/patterns = PackedInt32Array(${layers.map((layer) => motionPatterns.indexOf(layer.pattern)).join(", ")})
shader_parameter/global_strength = ${settings.strength}
shader_parameter/global_speed = ${settings.timeScale}
shader_parameter/loop_seconds = ${settings.loopSync ? settings.loopLength : 0}
shader_parameter/time_offset = 0.0
`;
  const scene = `[gd_scene load_steps=4 format=3]
[ext_resource type="Texture2D" path="res://oyasumi_wiggle/image.png" id="1"]
[ext_resource type="Material" path="res://oyasumi_wiggle/motion.tres" id="2"]
[ext_resource type="Script" path="res://oyasumi_wiggle/controller.gd" id="3"]
[node name="OyasumiWiggle" type="Sprite2D"]
texture = ExtResource("1")
material = ExtResource("2")
texture_filter = 1
[node name="MotionController" type="Node" parent="."]
script = ExtResource("3")
`;
  const prefix = "oyasumi_wiggle/";
  return {
    [`${prefix}image.png`]: image,
    ...Object.fromEntries(
      masks.map((mask, i) => [`${prefix}mask-${i + 1}.png`, mask]),
    ),
    [`${prefix}motion.gdshader`]: strToU8(godotShader()),
    [`${prefix}motion.tres`]: strToU8(material),
    [`${prefix}scene.tscn`]: strToU8(scene),
    [`${prefix}controller.gd`]: strToU8(controller(layers, settings)),
    [`${prefix}params.json`]: strToU8(
      JSON.stringify(
        { version: 1, layers, global: settings, masksBaked: true },
        null,
        2,
      ),
    ),
    [`${prefix}README.txt`]: strToU8(
      "移动惯性：整体移动 Sprite2D 时，有物理强度的区域会反向摆动。控制器 inertia_strength 范围 0～2，零关闭；自动转为角色局部方向，急速移动按局部加速度限幅。固定权重仍生效。参数为独立调校，不保证原站数值一致。\n\n" +
        "物理位移上限：limit_offsets 可选启用，max_offset 为像素半径，同时限制拖动、弹簧及惯性偏移；边界移除向外速度但保留切向与向内速度。零上限关闭物理位移，不关闭程序运动或视线。旧项目默认不启用。\n\n" +
        "视线：look_mode 可选 mouse／auto／off；gaze_center 为归一化中心，gaze_range 为像素作用距离，零保留旧的全图归一化（修改中心时会启用自定义中心）。自动巡视从控制器本地时钟开始，按材质倍率与循环调整频率，不保证与 Godot 全局 shader TIME 同起点。关闭模式立即清除视线偏移。逐帧图片包含自动巡视，但不包含鼠标手势。\n\n" +
        "将 oyasumi_wiggle 文件夹复制到 Godot 4 项目的根目录，再把 scene.tscn 拖入场景。请保留文件夹名，否则需要修改资源路径。蒙版已烘焙羽化、固定区域和父子关系，不要再次烘焙。浏览器和此导出使用同一份原创位移计算式及循环时钟。材质 global_strength 控制整体强度，global_speed 控制时间倍率，loop_seconds 是实际循环秒数（零关闭同步）；开启后各时间频率会按整数周期取整。time_offset 是倍率调整后的时间偏移。反向区域已保存为负 speeds。global_speed 为零时程序运动位于 time_offset 指定的相位，不冻结控制器。controller.gd 为 Sprite2D 提供鼠标拖动物理和视线跟踪，强度为零的区域不参与对应交互。物理使用 120 Hz 子步进。逐帧图片导出不记录鼠标手势，实时视频可以保留这些交互；手势不保证首尾无缝。这不是原站项目格式或着色器的直接移植；原站逐像素一致性尚未验证。",
    ),
  };
}
