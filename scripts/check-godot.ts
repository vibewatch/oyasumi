import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import * as UPNG from "upng-js";
import { godotFiles } from "../src/lib/animation-export";
import { packMotionMasks } from "../src/lib/animation-masks";
import { stepSpring, automaticGaze } from "../src/lib/animation";

async function main() {
  const expectedLook = automaticGaze(0.05, {
    strength: 0.6,
    timeScale: 1.7,
    loopSync: true,
    loopLength: 1.5,
    lookMode: "auto",
  });
  const expected = { x: 0, y: 0, vx: 0, vy: 0 };
  stepSpring(
    expected,
    { pattern: "Still", amplitude: 0, speed: 1, direction: 0, physics: 1 },
    1 / 60,
    [90, 0],
  );
  const bounded = { x: 0, y: 0, vx: 0, vy: 0 };
  stepSpring(
    bounded,
    { pattern: "Still", amplitude: 0, speed: 1, direction: 0, physics: 1 },
    1 / 60,
    [90, 0],
    0.01,
  );
  const directory = await mkdtemp(join(tmpdir(), "oyasumi-godot-"));
  try {
    const rgba = new Uint8Array(32 * 16 * 4).fill(255);
    const image = new Uint8Array(UPNG.encode([rgba.buffer], 32, 16, 0));
    const masks = Array.from({ length: 9 }, (_, i) =>
      new Uint8ClampedArray(32 * 16).fill(i === 0 ? 255 : 0),
    );
    const packed = packMotionMasks(masks).map(
      (bytes) => new Uint8Array(UPNG.encode([bytes.slice().buffer], 32, 16, 0)),
    );
    const layers = Array.from({ length: 9 }, () => ({
      pattern: "Jelly",
      amplitude: 5,
      speed: 1,
      reverse: true,
      direction: 0,
      physics: 1,
      phase: 0.2,
      root: 10,
      gaze: 3,
    }));
    await mkdir(join(directory, "oyasumi_wiggle"));
    for (const [name, bytes] of Object.entries(
      godotFiles(image, packed, layers, {
        strength: 0.6,
        timeScale: 1.7,
        loopSync: true,
        loopLength: 1.5,
        inertia: 0.75,
      }),
    ))
      await writeFile(join(directory, name), bytes);
    await writeFile(
      join(directory, "project.godot"),
      'config_version=5\n[application]\nconfig/name="Export verification"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n',
    );
    await writeFile(
      join(directory, "check.gd"),
      `extends SceneTree
func _initialize() -> void:
    call_deferred("_verify")

func _verify() -> void:
    var packed = load("res://oyasumi_wiggle/scene.tscn")
    assert(packed is PackedScene)
    var sprite = packed.instantiate()
    root.add_child(sprite)
    var names = []
    for entry in sprite.material.shader.get_shader_uniform_list():
        names.append(entry.name)
    assert("phases" in names and "roots" in names and "springs" in names and "gaze" in names)
    assert("global_strength" in names and "global_speed" in names and "loop_seconds" in names)
    assert(absf(sprite.material.get_shader_parameter("global_strength") - 0.6) < 0.00001)
    assert(absf(sprite.material.get_shader_parameter("global_speed") - 1.7) < 0.00001)
    assert(sprite.material.get_shader_parameter("loop_seconds") == 1.5)
    assert(sprite.material.get_shader_parameter("speeds")[0] == -1.0)
    var control = sprite.get_node("MotionController")
    assert(control.offsets.size() == 9)
    var press = InputEventMouseButton.new()
    press.button_index = MOUSE_BUTTON_LEFT
    press.pressed = true
    control._unhandled_input(press)
    assert(control.held == 0)
    sprite.position = Vector2(-4, 0)
    control._process(1.0 / 60.0)
    assert(control.offsets[0].x > 0)
    press.pressed = false
    control._unhandled_input(press)
    assert(control.held == -1)
    sprite.position = Vector2.ZERO
    control.offsets[0] = Vector2(12, 0)
    for index in range(120):
        control._process(1.0 / 60.0)
    assert(control.offsets[0].length() < 0.1)
    sprite.position = Vector2.ZERO
    control.previous_position = sprite.global_position
    control.previous_velocity = Vector2.ZERO
    control.offsets[0] = Vector2.ZERO
    control.velocities[0] = Vector2.ZERO
    control.gains[8] = 0.0
    assert(absf(control.inertia_strength - 0.75) < 0.00001)
    sprite.position = Vector2(4, 0)
    control._process(1.0 / 60.0)
    assert(absf(control.offsets[0].x - ${expected.x}) < 0.00001)
    assert(absf(control.velocities[0].x - ${expected.vx}) < 0.00001)
    assert(control.offsets[8] == Vector2.ZERO)
    sprite.rotation = PI * 0.5
    control.previous_position = sprite.global_position
    control.previous_velocity = Vector2.ZERO
    control.offsets[0] = Vector2.ZERO
    control.velocities[0] = Vector2.ZERO
    sprite.position += Vector2(4, 0)
    control._process(1.0 / 60.0)
    assert(absf(control.offsets[0].x) < 0.00001 and control.offsets[0].y > 0.0)
    control.inertia_strength = 0.0
    control.offsets[0] = Vector2.ZERO
    control.velocities[0] = Vector2.ZERO
    sprite.position += Vector2(4, 0)
    control._process(1.0 / 60.0)
    assert(control.offsets[0] == Vector2.ZERO)
    control.look_mode = "auto"
    control.auto_clock = 0.0
    control._process(0.05)
    assert(absf(control.look.x - ${expectedLook[0]}) < 0.00001)
    assert(absf(control.look.y - ${expectedLook[1]}) < 0.00001)
    control.look_mode = "off"
    control._process(1.0 / 60.0)
    assert(control.look == Vector2.ZERO)
    sprite.position = Vector2.ZERO
    sprite.rotation = 0.0
    control.look_mode = "mouse"
    control.gaze_center = Vector2(0.25, 0.5)
    control.gaze_range = 8.0
    control.look = Vector2.ZERO
    control._process(0.1)
    assert(absf(control.look.x - (1.0 - exp(-1.0))) < 0.00001)
    assert(absf(control.look.y) < 0.00001)
    control.limit_offsets = true
    control.max_offset = 0.01
    control.inertia_strength = 0.75
    control.previous_position = sprite.global_position
    control.previous_velocity = Vector2.ZERO
    control.offsets[0] = Vector2.ZERO
    control.velocities[0] = Vector2.ZERO
    sprite.position += Vector2(4, 0)
    control._process(1.0 / 60.0)
    assert(absf(control.offsets[0].x - ${bounded.x}) < 0.00001)
    assert(absf(control.velocities[0].x - ${bounded.vx}) < 0.00001)
    control.max_offset = 10.0
    control.offsets[0] = Vector2(30, 40)
    control.velocities[0] = Vector2(13, 9)
    control.limit_offset(0)
    assert(control.offsets[0].distance_to(Vector2(6, 8)) < 0.00001)
    assert(absf(control.velocities[0].dot(Vector2(0.6, 0.8))) < 0.00001)
    control.max_offset = 0.0
    control._process(1.0 / 60.0)
    assert(control.offsets[0] == Vector2.ZERO and control.velocities[0] == Vector2.ZERO)
    print("GODOT_EXPORT_OK")
    quit()
`,
    );
    const binary = process.env.GODOT_BINARY || "godot";
    for (const args of [
      ["--headless", "--path", directory, "--editor", "--import", "--quit"],
      [
        "--headless",
        "--path",
        directory,
        "--script",
        "check.gd",
        "--quit-after",
        "10",
      ],
    ]) {
      const result = spawnSync(binary, args, {
        encoding: "utf8",
        timeout: 120_000,
      });
      const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
      if (result.error)
        throw new Error(
          `Godot 检查未完成；请检查 GODOT_BINARY 和引擎日志。\n${result.error.message}\n${output}`,
        );
      if (
        result.status !== 0 ||
        /(?:SCRIPT ERROR|SHADER ERROR|ERROR:)/.test(output)
      )
        throw new Error(output);
      if (args.includes("check.gd") && !output.includes("GODOT_EXPORT_OK"))
        throw new Error(output);
    }
    console.log(
      "Godot 场景、着色器、鼠标物理／弹簧衰减、移动惯性／径向位移上限及自动／关闭／自定义中心视线检查通过（无图形模式，不代表像素对齐）。",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
