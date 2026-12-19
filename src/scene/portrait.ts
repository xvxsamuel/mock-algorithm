import easyTarget from "../assets/easy-target.bin?url";
import expert from "../assets/expert.bin?url";
import fenceSitter from "../assets/fence-sitter.bin?url";
import goldfish from "../assets/goldfish.bin?url";
import innocent from "../assets/innocent.bin?url";
import thrillSeeker from "../assets/thrill-seeker.bin?url";
import tinTruther from "../assets/tin-truther.bin?url";
import type { Portrait } from "../data/portraits";
import { finishProgram, startProgram } from "./renderer";
import { SCREEN_SHARED } from "./shaders";
import { daylightAt } from "./time";

export const modelUrls: Record<Portrait["id"], string> = {
  "tin-truther": tinTruther,
  "easy-target": easyTarget,
  "fence-sitter": fenceSitter,
  "thrill-seeker": thrillSeeker,
  goldfish,
  expert,
  innocent,
};

const vertex = `#version 300 es
layout(location = 0) in vec4 aPoint;
layout(location = 1) in vec4 aNormal;
layout(location = 2) in vec4 aPaint;
uniform float uTime;
uniform float uTremor;

out vec3 vPoint;
out vec3 vNormal;
out vec3 vColor;
out float vOpen;
out float vLight;
flat out int vSurface;

mat2 turn(float angle) {
  return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
}

void main() {
  vec3 point = aPoint.xyz / 32.0;
  vec3 normal = aNormal.xyz;
  vPoint = point;
  vSurface = int(aPoint.w);
  vOpen = aNormal.w;
  vColor = aPaint.rgb;
  vLight = aPaint.a;

  mat2 yaw = turn(0.055 + 0.024 * sin(uTime * 0.76));
  float tremor = uTremor * (sin(uTime * 24.0) + 0.5 * sin(uTime * 31.0));
  mat2 roll = turn(-0.042 + 0.014 * sin(uTime * 0.62) + tremor * 0.009);
  point.xz = yaw * point.xz;
  point.xy = roll * point.xy;
  normal.xz = yaw * normal.xz;
  normal.xy = roll * normal.xy;
  vNormal = normal;

  point.x += tremor * 0.7;
  point.y += 12.0 + 1.1 * sin(uTime * 1.7) + tremor * 0.55;
  gl_Position = vec4(point.xy / vec2(108.0, 234.0), -point.z / 150.0, 1.0);
}
`;

const fragment = `#version 300 es
precision highp float;
in vec3 vPoint;
in vec3 vNormal;
in vec3 vColor;
in float vOpen;
in float vLight;
flat in int vSurface;
uniform float uTime;
uniform vec2 uFaceSize;
uniform vec3 uAmbient;
uniform float uFire;
uniform float uReveal;
out vec4 outColor;

${SCREEN_SHARED}

const int FOIL = 1;
const int EYE = 2;
const int IRIS = 3;
const int GLINT = 4;
const int ENAMEL = 5;
const int CREASE = 6;
const int CRIMP = 7;
const int PAINT = 8;
const int LENS = 9;
const int METAL = 10;
const int GLAZE = 11;
const int FRAME = 12;
const int VEIN = 13;
const int WATER = 14;

void main() {
  vec3 normal = normalize(vNormal);
  vec3 sky = max(uAmbient - vec3(0.10, 0.12, 0.18), vec3(0.0));
  float warmth = max(0.0, uFire - 0.055);
  float daylight = smoothstep(0.0, 0.52, sky.r + warmth * 0.28);
  float detail = mix(1.0, 0.32, daylight);
  vec2 texel = floor(vPoint.xy * 0.62);
  float grain = mix(0.5, hash12(texel), detail);
  float mottle = mix(0.5, hash12(floor(texel * 0.4)), detail);
  float dither = pattern(ivec2(gl_FragCoord.xy)) - 0.5;
  float flicker = 0.94 + 0.04 * sin(uTime * 2.4);
  vec3 key = normalize(vec3(0.56 + 0.08 * sin(uTime), -0.36, 0.88));
  float facing = max(0.0, dot(normal, key));
  // Both baked channels darken the bridge of the nose. Keep a little
  // reflected light there so the two shadows don't crush into a black bar.
  float value = facing * facing * mix(0.48, 1.0, vLight);
  float edge = smoothstep(0.0, 0.92, normal.z);
  float bounce = max(0.0, dot(normal, vec3(-0.74, 0.38, 0.45)));
  float mask = smoothstep(-20.0, 52.0, vPoint.z) *
               (1.0 - smoothstep(43.0, 85.0, abs(vPoint.x) / uFaceSize.x)) *
               smoothstep(uFaceSize.y, uFaceSize.y + 77.0, vPoint.y);
  float shade = (0.2 * value + 0.16 * bounce + 0.03 * edge) * mix(0.38, 1.0, vOpen);
  vec3 pigment = mix(vec3(luma(vColor)), vColor, 0.56);
  vec3 color = pigment * vec3(1.06, 1.04, 1.22) * shade;
  float rim = max(dot(normal, normalize(vec3(-0.88, -0.5, 0.19))), 0.0);
  float ridge = max(dot(normal, normalize(vec3(0.18, 0.87, 0.46))), 0.0);
  color += vec3(0.78, 0.84, 1.0) * vOpen *
    (0.099 * pow(rim, 5.0) + 0.093 * pow(ridge, 9.0));
  color *= (0.74 + 0.39 * grain + 0.22 * mottle) * mask;
  color = max(vec3(0.0), color - 0.019);

  if (vSurface == FOIL) {
    vec3 halfVector = normalize(key + vec3(0.0, 0.0, 1.0));
    float specular = pow(max(dot(halfVector, normal), 0.0), 25.0);
    float glancing = pow(max(dot(normal, normalize(vec3(-0.48, 0.23, 1.0))), 0.0), 16.0);
    float fold = 0.5 + 0.62 * mottle + 0.24 * grain;
    float height = 1.0 - smoothstep(85.0, 220.0, vPoint.y);
    vec3 reflected = reflect(vec3(0.0,0.0,-1.0), normal);
    float glint = smoothstep(0.87, 0.99, dot(reflected, normalize(vec3(0.09, 0.93, 0.41))));
    float creases = 0.09 * pow(ridge, 4.0) + 0.066 * pow(rim, 4.0);
    color = vec3(0.84, 0.9, 1.0) * luma(vColor) * fold * vOpen *
      (0.088 * facing + 0.27 * specular + 0.2 * glancing + 0.46 * glint + creases) *
      (0.78 + 0.22 * height);
  } else if (vSurface == EYE) {
    float roundness = pow(max(0.0, normal.z), 1.5);
    float dim = mix(1.0, 0.76, smoothstep(-24.0, 24.0, vPoint.x));
    color = vec3(0.98, 0.95, 0.9) * (0.105 + 0.41 * roundness) * dim *
            (0.71 + vOpen * 0.29) * (0.92 + 0.12 * grain);
  } else if (vSurface == IRIS) {
    color = vColor * (0.41 + grain * 0.12);
  } else if (vSurface == GLINT) {
    color = vec3(0.83, 0.84, 0.88);
  } else if (vSurface == ENAMEL) {
    color = vColor * vec3(0.95, 0.96, 1.09) * (0.1 + 0.16 * value) * vOpen;
  } else if (vSurface == CREASE) {
    color = vColor * vec3(0.94, 1.0, 1.14) * (0.14 + 0.1 * grain) * mask;
  } else if (vSurface == CRIMP) {
    color = vColor * (0.09 + 0.18 * mottle * grain);
  } else if (vSurface == PAINT) {
    float wear = 0.76 + 0.23 * grain + 0.18 * mottle;
    color = vColor * (0.082 + 0.21 * facing + 0.11 * bounce) * wear *
      (0.48 + 0.52 * vOpen) * (1.0 - smoothstep(44.0, 100.0, abs(vPoint.x)));
  } else if (vSurface == LENS) {
    float reflection = 0.5 + 0.5 * sin(uTime * 1.3 + vPoint.x * 0.05);
    color = vColor * (0.13 + 0.14 * reflection) * smoothstep(-12.0, 21.0, vPoint.y);
  } else if (vSurface == METAL) {
    float shine = pow(max(dot(normal, normalize(vec3(0.1, 0.4, 1.0))), 0.0), 9.0);
    color = vColor * (0.1 + 0.19 * value + 0.38 * shine + 0.05 * grain);
  } else if (vSurface == GLAZE) {
    float shift = sign(vPoint.x) * sin(1.34 * uTime);
    float light = 0.076 + 0.25 * value + 0.17 * bounce + 0.1 * pow(ridge, 5.0);
    color = vColor * light * (1.0 + 0.25 * shift) * (0.85 + 0.23 * grain) *
      mask * vOpen * (1.0 - smoothstep(70.0, 127.0, vPoint.y));
  } else if (vSurface == FRAME) {
    color = vColor * (0.23 + 0.29 * facing + 0.3 * bounce);
  } else if (vSurface == VEIN) {
    color = vColor * (0.45 + 0.18 * grain) + vec3(0.06, 0.044, 0.035);
  } else if (vSurface == WATER) {
    float shine = pow(max(dot(normal, key), 0.0), 4.0);
    color = vColor * (0.13 + 0.37 * shine + 0.065 * grain);
  }
  float window = max(dot(normal, normalize(vec3(-0.74, 0.48, 0.62))), 0.0);
  float stove = max(dot(normal, normalize(vec3(0.76, -0.3, 0.46))), 0.0);
  float falloff = 1.0 - smoothstep(-38.0, 56.0, vPoint.x / uFaceSize.x);
  vec3 fill = sky * (0.05 + falloff * (0.09 + 0.34 * window))
            + vec3(0.09, 0.056, 0.039) * warmth * (0.26 + stove);
  float open = mix(0.12, 1.0, vOpen);
  if (vSurface == 0 || vSurface == GLAZE) {
    color += mask * open * pigment * fill;
  } else if (vSurface == PAINT || vSurface == FOIL || vSurface == METAL
             || vSurface == FRAME || vSurface == WATER || vSurface == CRIMP) {
    color += open * vColor * fill * 0.83;
  } else if (vSurface == EYE) {
    color = mix(color, vec3(0.45, 0.405, 0.37) * (0.65 + 0.35 * edge), daylight);
  } else if (vSurface == IRIS || vSurface == LENS || vSurface == ENAMEL) {
    color += fill * vColor * 0.61;
  } else if (vSurface == CREASE) {
    color += mask * vColor * fill * 0.88;
  }
  float shadow = smoothstep(-115.0, -25.0, vPoint.y) *
                 (1.0 - smoothstep(30.0, 160.0, vPoint.y));
  float face = mix(0.32, 1.0, shadow) * mix(0.39, 1.0, falloff);
  if (vSurface == 0 || vSurface == GLAZE || vSurface == CREASE) {
    color *= mix(1.0, face, 0.68 * daylight);
    color = max(vec3(0.0), color - 0.022 * daylight);
  } else if (vSurface != GLINT) {
    color *= mix(1.0, 0.74 + 0.26 * falloff, daylight);
  }
  // First a glint on the lit side, then the light wraps around the face.
  float delay = 0.34 * smoothstep(-92.0, 94.0, vPoint.x - vPoint.y * 0.38);
  color *= smoothstep(delay, delay + 0.66, uReveal) * mix(flicker, 1.0, daylight);
  color = floor(color * 46.0 + 0.5 + dither * 0.91) / 46.0;
  outColor = vec4(max(color, vec3(0.009, 0.009, 0.014)), 1.0);
}
`;

const VERTEX_BYTES = 16;

export type PortraitRenderer = ReturnType<typeof createPortraitRenderer>;

export function createPortraitRenderer(
  canvas: HTMLCanvasElement,
  model: ArrayBuffer,
  id: Portrait["id"],
) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl || !model.byteLength || model.byteLength % (3 * VERTEX_BYTES)) {
    throw new Error("Cannot draw the reflection");
  }
  const pending = startProgram(gl, vertex, fragment);
  const program = pending && finishProgram(gl, pending);
  if (!program) throw new Error("Cannot shade the reflection");
  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    throw new Error("Cannot allocate the reflection mesh");
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, model, gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.SHORT, false, VERTEX_BYTES, 0);
  gl.vertexAttribPointer(1, 4, gl.BYTE, true, VERTEX_BYTES, 8);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, VERTEX_BYTES, 12);
  for (const index of [0, 1, 2]) gl.enableVertexAttribArray(index);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.009, 0.009, 0.014, 1);
  const time = gl.getUniformLocation(program, "uTime");
  const ambient = gl.getUniformLocation(program, "uAmbient");
  const stove = gl.getUniformLocation(program, "uFire");
  const reveal = gl.getUniformLocation(program, "uReveal");
  gl.uniform2f(
    gl.getUniformLocation(program, "uFaceSize"),
    id === "goldfish" ? 1.32 : id === "tin-truther" ? 1 : 1.08,
    id === "tin-truther" ? -167 : -141,
  );
  gl.uniform1f(
    gl.getUniformLocation(program, "uTremor"),
    id === "thrill-seeker" ? 1 : 0,
  );
  let last = -Infinity;
  let lastHour = -1;
  let lastFire = -1;
  const draw = (seconds: number, hour: number, fire: number, light: number) => {
    if (seconds === 0 && last === 0 && hour === lastHour && fire === lastFire)
      return;
    if (seconds > 0 && seconds - last < 1 / 60 - 0.001) return;
    last = seconds;
    lastHour = hour;
    lastFire = fire;
    const {
      ambient: [r, g, b],
    } = daylightAt(hour);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(ambient, r, g, b);
    gl.uniform1f(stove, fire);
    gl.uniform1f(reveal, light);
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, model.byteLength / VERTEX_BYTES);
  };

  const dispose = () => {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
  return { draw, dispose };
}
