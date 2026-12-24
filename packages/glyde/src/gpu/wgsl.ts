/** Draws every quad. A fill's own `paint` function is added at the end. The Windows build translates it to HLSL. */
export const WGSL = /* wgsl */ `
struct Paint { uv: vec2f, size: vec2f, pos: vec2f, time: f32, color: vec4f, value: f32 }
struct GlView { size: vec2f, offset: vec2f, scale: f32, time: f32 }
@group(0) @binding(0) var<uniform> gl_view: GlView;
@group(0) @binding(1) var gl_atlas: texture_2d<f32>;
@group(1) @binding(0) var gl_image: texture_2d<f32>;

struct GlIn {
  @location(0) rect: vec4f,    // centre, half size
  @location(1) shape: vec4f,   // radius, border width, rotation, blur
  @location(2) uv: vec4f,
  @location(3) clip: vec4f,
  @location(4) fill: vec4f,
  @location(5) fillTo: vec4f,
  @location(6) border: vec4f,
  @location(7) extra: vec2f,   // gradient angle or a shader's value, kind
}
struct GlOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,   // pixels from the centre, before rotation
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) half: vec2f,
  @location(3) @interpolate(flat) shape: vec4f,
  @location(4) @interpolate(flat) clip: vec4f,
  @location(5) @interpolate(flat) fill: vec4f,
  @location(6) @interpolate(flat) fillTo: vec4f,
  @location(7) @interpolate(flat) border: vec4f,
  @location(8) @interpolate(flat) extra: vec2f,
  @location(9) @interpolate(flat) offset: vec2f, // from a shadow to its box
  @location(10) @interpolate(flat) frame: vec4f,
}

@vertex fn gl_vertex(@builtin(vertex_index) i: u32, in: GlIn) -> GlOut {
  let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 2 - 1;
  let scale = gl_view.scale;
  let half = in.rect.zw * scale;
  // Room for antialiasing and blur. Text maps texels to pixels exactly, so it gets none.
  let isText = in.extra.y == 1 || in.extra.y == 3;
  let grow = select(1 + in.shape.w * scale, 0, isText);
  let local = corner * (half + grow);
  let across = corner * (half + grow) / max(half, vec2f(1e-6));
  let c = cos(in.shape.z);
  let s = sin(in.shape.z);
  let p = in.rect.xy * scale + gl_view.offset + vec2f(local.x * c - local.y * s, local.x * s + local.y * c);
  var out: GlOut;
  out.position = vec4f(p.x / gl_view.size.x * 2 - 1, 1 - p.y / gl_view.size.y * 2, 0, 1);
  out.local = local;
  out.uv = mix(in.uv.xy, in.uv.zw, across * 0.5 + 0.5);
  out.half = half;
  out.shape = vec4f(in.shape.xy * scale, in.shape.z, in.shape.w * scale);
  out.clip = in.clip;
  out.fill = in.fill;
  out.fillTo = in.fillTo;
  out.border = in.border;
  out.extra = in.extra;
  out.offset = in.uv.xy * scale;
  out.frame = vec4f(min(in.uv.xy, in.uv.zw), max(in.uv.xy, in.uv.zw));
  return out;
}

fn gl_distance(p: vec2f, half: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(half.x, half.y));
  let q = abs(p) - half + r;
  return length(max(q, vec2f(0))) + min(max(q.x, q.y), 0) - r;
}
fn gl_premultiply(c: vec4f) -> vec4f { return vec4f(c.rgb * c.a, c.a); }

// The picture that a filter works on, blended by hand like the sprites below.
fn gl_screen(x: f32, y: f32) -> vec4f {
  let last = vec2i(textureDimensions(gl_image)) - 1;
  let at = clamp(vec2f(x, y), vec2f(0), vec2f(1)) * vec2f(last + 1) - 0.5;
  let low = vec2i(floor(at));
  let part = fract(at);
  let a = clamp(low, vec2i(0), last);
  let b = clamp(low + 1, vec2i(0), last);
  return mix(
    mix(textureLoad(gl_image, a, 0), textureLoad(gl_image, vec2i(b.x, a.y), 0), part.x),
    mix(textureLoad(gl_image, vec2i(a.x, b.y), 0), textureLoad(gl_image, b, 0), part.x), part.y);
}

@fragment fn gl_fragment(in: GlOut) -> @location(0) vec4f {
  let at = in.position.xy;
  if (at.x < in.clip.x || at.y < in.clip.y || at.x > in.clip.z || at.y > in.clip.w) { discard; }
  let kind = in.extra.y;
  if (kind == 1) { return gl_premultiply(in.fill) * textureLoad(gl_atlas, vec2i(in.uv), 0).a; }
  if (kind == 4) {
    let edge = clamp(0.5 - gl_distance(in.local, in.half, 0), 0, 1);
    // Blend only across the seam between two texels, one screen pixel wide. That keeps
    // pixel art even at any zoom. 'extra.x' is 1 for images that should blend normally.
    let perPixel = max((in.frame.zw - in.frame.xy) / (in.half * 2), vec2f(1e-6));
    let seam = floor(in.uv + 0.5);
    let sharp = seam + clamp((in.uv - seam) / perPixel, vec2f(-0.5), vec2f(0.5));
    // Half a texel inside the frame, so its neighbours do not leak in.
    let at = clamp(select(sharp, in.uv, in.extra.x == 1), in.frame.xy + 0.5, in.frame.zw - 0.5);
    // Blended by hand, so that every backend gives the same pixels.
    let low = vec2i(floor(at - 0.5));
    let part = fract(at - 0.5);
    let high = min(low + 1, vec2i(in.frame.zw) - 1);
    let texel = mix(
      mix(textureLoad(gl_image, low, 0), textureLoad(gl_image, vec2i(high.x, low.y), 0), part.x),
      mix(textureLoad(gl_image, vec2i(low.x, high.y), 0), textureLoad(gl_image, high, 0), part.x), part.y) * vec4f(in.fill.rgb, 1);
    return vec4f(mix(texel.rgb, in.fillTo.rgb * texel.a, in.fillTo.a), texel.a) * in.fill.a * edge;
  }
  if (kind == 3) { return textureLoad(gl_atlas, vec2i(in.uv), 0) * in.fill.a; }
  let d = gl_distance(in.local, in.half, in.shape.x);
  if (kind == 2) {
    // Nothing under the box itself, or it would show through a translucent fill.
    let outside = clamp(0.5 + gl_distance(in.local + in.offset, in.half, in.shape.x), 0, 1);
    return gl_premultiply(in.fill) * (1 - smoothstep(-in.shape.w, in.shape.w + 0.001, d)) * outside;
  }

  let dir = vec2f(cos(in.extra.x), sin(in.extra.x));
  let t = dot(in.local, dir) / max(dot(in.half, abs(dir)), 0.001) * 0.5 + 0.5;
  let base = mix(in.fill, in.fillTo, clamp(t, 0, 1));
  let size = in.half * 2;
  var color = gl_premultiply(paint(Paint(clamp(in.local / size + 0.5, vec2f(0), vec2f(1)), size, in.local + in.half, gl_view.time, base, in.extra.x)));
  if (in.shape.y > 0) {
    let line = gl_premultiply(in.border) * clamp(0.5 + d + in.shape.y, 0, 1);
    color = line + color * (1 - line.a);
  }
  return color * clamp(0.5 - d, 0, 1);
}
`
export const PLAIN = 'fn paint(p: Paint) -> vec4f { return p.color; }'
