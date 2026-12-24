import { SHADOW } from './solids'

/** Draws every mesh, first as the sun sees it, for the shadows. The Windows build translates it to HLSL. */
export const SOLID = /* wgsl */ `
struct Lamp { at: vec4f, color: vec4f }
struct Space {
  view: mat4x4f,
  shade: mat4x4f,
  eye: vec4f,         // and how far one can see
  sun: vec4f,         // the way to it, and the size of a texel of its picture
  sunlight: vec4f,    // and how many lamps
  sky: vec4f,
  ground: vec4f,
  fog: vec4f,         // and how strong the shadows are
  lamps: array<Lamp, 16>,
}
@group(0) @binding(0) var<uniform> space: Space;
@group(1) @binding(0) var shadows: texture_depth_2d;

struct In {
  @location(0) at: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec4f,
  @location(3) x: vec4f,
  @location(4) y: vec4f,
  @location(5) up: vec4f,
  @location(6) tint: vec4f,
  @location(7) glow: f32,
}
struct Out {
  @builtin(position) position: vec4f,
  @location(0) at: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) shade: vec3f,
  @location(4) glow: vec2f, // and how solid it is
}
fn linear(c: vec3f) -> vec3f { return pow(c, vec3f(2.2)); }

@vertex fn solid_vertex(in: In) -> Out {
  let p = vec4f(in.at, 1);
  let at = vec3f(dot(in.x, p), dot(in.y, p), dot(in.up, p));
  let normal = normalize(vec3f(dot(in.x.xyz, in.normal), dot(in.y.xyz, in.normal), dot(in.up.xyz, in.normal)));
  var out: Out;
  out.position = space.view * vec4f(at, 1);
  out.at = at;
  out.normal = normal;
  out.color = linear(in.color.rgb * in.tint.rgb);
  // A little off the surface, or it would throw a shadow on itself.
  out.shade = (space.shade * vec4f(at + normal * space.sun.w * 2.5, 1)).xyz;
  out.glow = vec2f(in.glow, in.tint.a);
  return out;
}

@vertex fn shade_vertex(in: In) -> @builtin(position) vec4f {
  let p = vec4f(in.at, 1);
  return space.shade * vec4f(dot(in.x, p), dot(in.y, p), dot(in.up, p), 1);
}

/** How much of the sun arrives. Nine texels, with weights that move along, so that the edge is soft and has no steps. */
fn sunny(at: vec3f) -> f32 {
  let size = ${SHADOW}.0;
  let uv = vec2f(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5) * size - 0.5;
  let edge = max(abs(at.x), abs(at.y));
  if (edge > 0.98 || at.z > 1) { return 1; }
  let first = floor(uv);
  let f = uv - first;
  var light = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let w = select(select(1 - f.x, 1.0, x == 0), f.x, x == 1) * select(select(1 - f.y, 1.0, y == 0), f.y, y == 1);
      let deep = textureLoad(shadows, vec2i(first) + vec2i(x, y), 0);
      light += select(0.0, w, at.z <= deep);
    }
  }
  return mix(light / 4, 1.0, smoothstep(0.8, 0.98, edge));
}

/** The color in one direction, where there is nothing. Toward the sun it is brighter. */
fn heaven(way: vec3f) -> vec3f {
  let near = max(dot(way, space.sun.xyz), 0);
  let high = smoothstep(-0.02, 0.55, way.z);
  return mix(space.fog.rgb, space.sky.rgb, high) + space.sunlight.rgb * (pow(near, 6) * 0.10 + pow(near, 80) * 0.18);
}

@fragment fn solid_fragment(in: Out) -> @location(0) vec4f {
  let ray = in.at - space.eye.xyz;
  let far = length(ray);
  let way = ray / max(far, 0.001);
  var light: vec3f;
  // Half solid things leave out pixels in a pattern, because with depth nothing can be drawn behind them later.
  let cell = vec2u(in.position.xy) % 4;
  let order = array<f32, 16>(0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  if (in.glow.y < (order[cell.y * 4 + cell.x] + 0.5) / 16) { discard; }
  if (in.glow.x < 0) {
    light = heaven(way) + space.sunlight.rgb * smoothstep(0.9993, 0.9996, dot(way, space.sun.xyz)) * 6;
  } else {
    let normal = normalize(in.normal);
    var falls = mix(space.ground.rgb, space.sky.rgb * 0.7 + space.fog.rgb * 0.35, normal.z * 0.5 + 0.5);
    let toSun = dot(normal, space.sun.xyz);
    if (toSun > 0) { falls += space.sunlight.rgb * toSun * mix(1.0, sunny(in.shade), space.fog.w); }
    for (var i = 0; i < i32(space.sunlight.w); i++) {
      let lamp = space.lamps[i];
      let to = lamp.at.xyz - in.at;
      let off = length(to);
      let k = clamp(1 - off / lamp.at.w, 0, 1);
      falls += lamp.color.rgb * k * k * max(dot(normal, to / max(off, 0.001)) * 0.75 + 0.25, 0);
    }
    light = in.color * (max(falls, vec3f(0)) + in.glow.x * 1.6);
    let mist = smoothstep(0.25, 1, far / space.eye.w);
    light = mix(light, heaven(vec3f(way.xy, max(way.z, 0))), mist * mist * (3 - 2 * mist) * select(1.0, 0.45, in.glow.x > 0.5));
  }
  // Bright light comes close to white slowly, or lamps would leave flat patches.
  light = select(light, 0.5 + 0.5 * (1 - exp(-(light - 0.5) / 0.5)), light > vec3f(0.5));
  return vec4f(pow(light, vec3f(1 / 2.2)), 1);
}
`
