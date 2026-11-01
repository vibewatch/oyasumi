import {
  motionPatterns,
  type MotionDynamics,
  type MotionLayer,
  type MotionSettings,
  defaultMotionSettings,
} from "./animation";
import { packMotionMasks } from "./animation-masks";

export const maskColors = [
  [155, 124, 201],
  [89, 160, 138],
  [231, 141, 98],
  [88, 146, 208],
  [220, 111, 155],
  [218, 183, 74],
  [118, 173, 90],
  [155, 151, 218],
  [106, 183, 189],
];

export const motionFunctionGlsl = `
float motion_angle(float time, float frequency, float period, float phase) {
  if(period<=0.0) return (time+phase)*frequency;
  float turns=max(1.0,floor(frequency*period/6.28318530718+0.5));
  return time*turns*6.28318530718/period+phase*frequency;
}
vec2 motion(int pattern, float time, vec2 p, float period, float phase) {
  float t=motion_angle(time,1.0,period,phase);
  float s=sin(t), c=cos(t), x=p.x, y=p.y;
  if(pattern==1) return vec2(sin(motion_angle(time,2.0,period,phase)-y*8.0)*y,cos(t-x*6.0)*0.15);
  if(pattern==2) return vec2(s*x*0.6,-s*y*0.5);
  if(pattern==3) return vec2(s*x*0.25,s*y*0.3);
  if(pattern==4) return p*pow(max(0.0,sin(motion_angle(time,2.0,period,phase))),8.0)*0.6;
  if(pattern==5) return vec2(0.0,-abs(s));
  if(pattern==6) return vec2(s*0.3,c*0.5);
  if(pattern==7) return vec2(sin(motion_angle(time,16.0,period,phase)),cos(motion_angle(time,13.0,period,phase))*0.25);
  if(pattern==8) return vec2(sin(motion_angle(time,29.0,period,phase))*0.3,sin(motion_angle(time,31.0,period,phase))*0.3);
  if(pattern==9) return sin(length(p)*16.0-motion_angle(time,3.0,period,phase))*p*0.3;
  if(pattern==10) return vec2(sin(t-y*8.0)*0.5,cos(t-x*7.0)*0.25);
  if(pattern==11) return vec2(sin(motion_angle(time,3.0,period,phase)+y*10.0)*(0.8-y*0.5),sin(motion_angle(time,4.0,period,phase)+x*8.0)*0.3);
  if(pattern==12) return vec2(sin(t+y*5.0)*0.5,cos(motion_angle(time,0.7,period,phase)+x*4.0)*0.3);
  if(pattern==13) return vec2(s*(y+1.0)*0.5,(1.0-c)*0.1);
  if(pattern==14) return vec2(-y*s*0.6,x*s*0.6);
  if(pattern==15) return vec2(x*c-y*s-x,x*s+y*c-y)*0.6;
  if(pattern==16) return vec2(sin(motion_angle(time,0.6,period,phase))*0.5,sin(motion_angle(time,0.9,period,phase))*0.2);
  if(pattern==17) return vec2(sin(t-y*4.0)*(y+1.0)*0.6,0.0);
  if(pattern==18) {
    float spring=sin(t*3.0)*exp(-mod(t,6.28318530718)*0.4);
    return vec2(spring*0.6,spring*0.3);
  }
  if(pattern==19) return vec2(0.0);
  if(pattern==20) return vec2(x-(x*c+y*s),y-(-x*s+y*c));
  return vec2(s*(y+1.0)*0.5,0.0);
}
`;

export const deformationGlsl = `
uniform float amplitudes[9];
uniform float speeds[9];
uniform float directions[9];
uniform float phases[9];
uniform float roots[9];
uniform vec2 pivots[9];
uniform vec2 springs[9];
uniform float gaze_amounts[9];
uniform int patterns[9];
uniform vec2 gaze;
uniform float global_strength;
uniform float global_speed;
uniform float loop_seconds;
uniform float time_offset;

vec2 displacement(vec2 pixel, vec2 size, float time, vec3 a, vec3 b, vec3 c) {
  vec2 result=vec2(0.0);
  float period=loop_seconds*global_speed;
  float clock=time*global_speed+time_offset;
  if(period>0.0) clock=mod(clock,period);
  for(int i=0;i<9;i++) {
    float weight=i<3?a[i]:i<6?b[i-3]:c[i-6];
    if(weight<=0.0) continue;
    vec2 origin=pivots[i]*size;
    float spin_scale=min(size.x,size.y)*0.5;
    vec2 coordinate=patterns[i]==20?(pixel-origin)/spin_scale:(pixel-origin)/size*2.0;
    vec2 d=motion(patterns[i],clock*speeds[i],coordinate,period*abs(speeds[i]),phases[i]*6.28318530718);
    float angle=radians(directions[i]);
    vec2 rotated=vec2(d.x*cos(angle)-d.y*sin(angle),d.x*sin(angle)+d.y*cos(angle));
    vec2 movement=patterns[i]==20?d*spin_scale:rotated*amplitudes[i];
    float envelope=roots[i]>0.0?smoothstep(0.0,roots[i],length(pixel-origin)):1.0;
    result+=(movement+springs[i]+gaze*gaze_amounts[i])*weight*envelope*global_strength;
  }
  return result;
}
bool spin_sample_outside(vec2 pixel, vec2 size, vec3 a, vec3 b, vec3 c) {
  if(pixel.x>=0.0&&pixel.y>=0.0&&pixel.x<size.x&&pixel.y<size.y) return false;
  for(int i=0;i<9;i++) {
    float weight=i<3?a[i]:i<6?b[i-3]:c[i-6];
    if(patterns[i]==20&&weight>0.0) return true;
  }
  return false;
}
`;

const vertex = `#version 300 es
void main() {
  vec2 p=gl_VertexID==0?vec2(-1.0,-1.0):gl_VertexID==1?vec2(3.0,-1.0):vec2(-1.0,3.0);
  gl_Position=vec4(p,0.0,1.0);
}`;

const fragment = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D image;
uniform sampler2D mask0;
uniform sampler2D mask1;
uniform sampler2D mask2;
uniform sampler2D raw0;
uniform sampler2D raw1;
uniform sampler2D raw2;
uniform sampler2D fixed_mask;
uniform vec2 size;
uniform float time;
uniform bool overlay;
uniform float overlay_opacity;
uniform bool effective_overlay;
uniform bool dim_others;
uniform int selected_mask;
uniform bool show_pivot;
uniform vec2 current_pivot;
uniform vec3 colors[9];
out vec4 color;
${motionFunctionGlsl}
${deformationGlsl}
void main() {
  vec2 pixel=vec2(gl_FragCoord.x-0.5,size.y-gl_FragCoord.y-0.5);
  vec2 uv=(pixel+0.5)/size;
  vec3 a=texture(mask0,uv).rgb, b=texture(mask1,uv).rgb, c=texture(mask2,uv).rgb;
  vec2 from=floor(pixel-displacement(pixel,size,time,a,b,c)+0.5);
  color=spin_sample_outside(from,size,a,b,c)?vec4(0.0):texture(image,(clamp(from,vec2(0.0),size-1.0)+0.5)/size);
  if(overlay) {
    if(!effective_overlay) {
      a=texture(raw0,uv).rgb; b=texture(raw1,uv).rgb; c=texture(raw2,uv).rgb;
    }
    for(int i=0;i<9;i++) {
      float weight=(i<3?a[i]:i<6?b[i-3]:c[i-6])*overlay_opacity;
      if(dim_others&&i!=selected_mask) weight*=0.2;
      color.rgb=mix(color.rgb,colors[i],weight); color.a=max(color.a,weight);
    }
    float pin=texture(fixed_mask,uv).r*min(1.0,overlay_opacity*13.0/9.0);
    if(dim_others&&selected_mask!=9) pin*=0.2;
    color.rgb=mix(color.rgb,vec3(0.25),pin); color.a=max(color.a,pin);
  }
  vec2 cross_distance=abs(pixel-current_pivot*size);
  if(show_pivot&&((cross_distance.x<1.0&&cross_distance.y<8.0)||(cross_distance.y<1.0&&cross_distance.x<8.0))) color=vec4(0.9,0.25,0.1,1.0);
}`;

export class MotionGpu {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private textures: WebGLTexture[] = [];
  private locations = new Map<string, WebGLUniformLocation | null>();
  private imageData?: ImageData;
  private weights?: Uint8ClampedArray[];
  private revision = -1;

  constructor() {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    if (!gl) throw new Error("WebGL2 不可用，已使用 CPU 兼容模式。");
    this.gl = gl;
    const shaders: WebGLShader[] = [];
    try {
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const shader = gl.createShader(type);
        if (!shader) throw new Error("无法创建动画着色器。");
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw new Error(`动画着色器编译失败：${gl.getShaderInfoLog(shader)}`);
      }
      const program = gl.createProgram();
      if (!program) throw new Error("无法创建 GPU 动画程序。");
      this.program = program;
      shaders.forEach((shader) => gl.attachShader(program, shader));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(`动画程序链接失败：${gl.getProgramInfoLog(program)}`);
      gl.useProgram(program);
      gl.disable(gl.DITHER);
      [
        "image",
        "mask0",
        "mask1",
        "mask2",
        "raw0",
        "raw1",
        "raw2",
        "fixed_mask",
      ].forEach((name, unit) => {
        const texture = gl.createTexture();
        if (!texture) throw new Error("无法创建蒙版纹理。");
        this.textures.push(texture);
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(this.location(name), unit);
      });
      gl.uniform3fv(
        this.location("colors[0]"),
        new Float32Array(
          maskColors.flatMap((color) => color.map((v) => v / 255)),
        ),
      );
    } catch (error) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      throw error;
    } finally {
      shaders.forEach((shader) => gl.deleteShader(shader));
    }
  }

  private location(name: string) {
    if (!this.locations.has(name))
      this.locations.set(name, this.gl.getUniformLocation(this.program, name));
    return this.locations.get(name)!;
  }
  private upload(unit: number, bytes: Uint8Array | Uint8ClampedArray) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      this.canvas.width,
      this.canvas.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bytes,
    );
  }
  setData(
    image: ImageData,
    effective: Uint8ClampedArray[],
    raw: Uint8ClampedArray[],
    fixed: Uint8ClampedArray,
    revision: number,
  ) {
    if (image !== this.imageData) {
      if (
        Math.max(image.width, image.height) >
        this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE)
      )
        throw new Error("图片超出当前 GPU 的纹理尺寸限制。");
      this.canvas.width = image.width;
      this.canvas.height = image.height;
      this.gl.viewport(0, 0, image.width, image.height);
      this.upload(0, image.data);
      this.imageData = image;
      this.revision = -1;
    }
    if (effective !== this.weights) {
      packMotionMasks(effective).forEach((bytes, i) =>
        this.upload(i + 1, bytes),
      );
      this.weights = effective;
    }
    if (this.revision !== revision) {
      packMotionMasks(raw).forEach((bytes, i) => this.upload(i + 4, bytes));
      const pins = new Uint8Array(fixed.length * 4);
      for (let i = 0; i < fixed.length; i++) {
        pins[i * 4] = fixed[i];
        pins[i * 4 + 3] = 255;
      }
      this.upload(7, pins);
      this.revision = revision;
    }
  }
  draw(
    layers: MotionLayer[],
    time: number,
    dynamics: MotionDynamics = {},
    overlay = false,
    pivot?: [number, number],
    settings: MotionSettings = defaultMotionSettings,
    selectedMask = 0,
  ) {
    const gl = this.gl;
    gl.uniform2f(this.location("size"), this.canvas.width, this.canvas.height);
    gl.uniform1f(this.location("time"), time);
    gl.uniform1f(this.location("global_strength"), settings.strength);
    gl.uniform1f(this.location("global_speed"), settings.timeScale);
    gl.uniform1f(
      this.location("loop_seconds"),
      settings.loopSync ? settings.loopLength : 0,
    );
    gl.uniform1f(this.location("time_offset"), 0);
    for (const [name, values] of Object.entries({
      amplitudes: layers.map((l) => l.amplitude),
      speeds: layers.map((l) => l.speed * (l.reverse ? -1 : 1)),
      directions: layers.map((l) => l.direction),
      phases: layers.map((l) => l.phase ?? 0),
      roots: layers.map((l) => l.root ?? 0),
      gaze_amounts: layers.map((l) => l.gaze ?? 0),
    }))
      gl.uniform1fv(this.location(`${name}[0]`), new Float32Array(values));
    gl.uniform2fv(
      this.location("pivots[0]"),
      new Float32Array(layers.flatMap((l) => l.pivot ?? [0.5, 0.5])),
    );
    gl.uniform2fv(
      this.location("springs[0]"),
      new Float32Array(
        layers.flatMap((_, i) => dynamics.offsets?.[i] ?? [0, 0]),
      ),
    );
    gl.uniform1iv(
      this.location("patterns[0]"),
      new Int32Array(layers.map((l) => motionPatterns.indexOf(l.pattern))),
    );
    gl.uniform2f(this.location("gaze"), ...(dynamics.gaze ?? [0, 0]));
    gl.uniform1i(this.location("overlay"), overlay ? 1 : 0);
    gl.uniform1f(this.location("overlay_opacity"), settings.overlay ?? 0.45);
    gl.uniform1i(
      this.location("effective_overlay"),
      settings.overlayMode === "effective" ? 1 : 0,
    );
    gl.uniform1i(this.location("dim_others"), settings.dimOthers ? 1 : 0);
    gl.uniform1i(this.location("selected_mask"), selectedMask);
    gl.uniform1i(this.location("show_pivot"), pivot ? 1 : 0);
    gl.uniform2f(this.location("current_pivot"), ...(pivot ?? [0.5, 0.5]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost())
      throw new Error("GPU 动画上下文已丢失，请保存项目并重新打开工作台。");
    return this.canvas;
  }
  dispose() {
    this.textures.forEach((texture) => this.gl.deleteTexture(texture));
    this.gl.deleteProgram(this.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
