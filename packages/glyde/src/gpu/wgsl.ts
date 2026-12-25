/** Draws every quad. A fill's own `paint` function is added at the end. The Windows build translates it to HLSL. */
export const WGSL = /* wgsl */ `
struct Paint { uv: vec2f, size: vec2f, pos: vec2f, time: f32, color: vec4f, value: f32 }
struct GlView { size: vec2f, offset: vec2f, scale: f32, time: f32 }
@group(0) @binding(0) var<uniform> gl_view: GlView;
@group(0) @binding(1) var gl_atlas: texture_2d<f32>;
@group(1) @binding(0) var gl_image: texture_2d<f32>;
@group(2) @binding(0) var gl_mask: texture_2d<f32>;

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

// The corner 'at' of a piece, moved out so that both of its sides move by more than a pixel. Of
// a triangle, two corners are the same: then the side goes to the one after that.
fn gl_around(before: vec2f, at: vec2f, after: vec2f, opposite: vec2f) -> vec2f {
  let into = at - select(before, opposite, all(before == at));
  let away = select(after, opposite, all(after == at)) - at;
  if (all(into == vec2f(0)) || all(away == vec2f(0))) { return at; }
  let one = normalize(into);
  let two = normalize(away);
  let out = vec2f(one.y + two.y, -one.x - two.x);
  // At a sharp corner that would be far away, and there is nothing to see there.
  return at + out * min(1.5 / max(1 + dot(one, two), 1e-4), 12 / max(length(out), 1e-4));
}

@vertex fn gl_vertex(@builtin(vertex_index) i: u32, in: GlIn) -> GlOut {
  let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 2 - 1;
  let scale = gl_view.scale;
  let kind = in.extra.y % 8;
  // A line goes from one point to another, and has no half size of its own.
  let isLine = kind == 5;
  let way = in.rect.zw - in.rect.xy;
  let half = select(in.rect.zw, vec2f(length(way) / 2, max(in.shape.x, in.shape.y)), isLine) * scale;
  let middle = select(in.rect.xy, (in.rect.xy + in.rect.zw) / 2, isLine);
  let turn = select(in.shape.z, atan2(way.y, way.x), isLine);
  // Room for antialiasing and blur. Text maps texels to pixels exactly, so it gets none.
  let isText = kind == 1 || kind == 3;
  let grow = select(1 + in.shape.w * scale, 0, isText);
  let local = corner * (half + grow);
  let across = corner * (half + grow) / max(half, vec2f(1e-6));
  let c = cos(turn);
  let s = sin(turn);
  let p = middle * scale + gl_view.offset + vec2f(local.x * c - local.y * s, local.x * s + local.y * c);
  var out: GlOut;
  out.position = vec4f(p.x / gl_view.size.x * 2 - 1, 1 - p.y / gl_view.size.y * 2, 0, 1);
  out.local = local;
  out.uv = mix(in.uv.xy, in.uv.zw, across * 0.5 + 0.5);
  out.half = half;
  // A lit sprite has a color there, which must stay as it is.
  out.shape = vec4f(select(in.shape.x * scale, in.shape.x, kind == 6), in.shape.y * scale, in.shape.z, in.shape.w * scale);
  out.clip = in.clip;
  out.fill = in.fill;
  out.fillTo = in.fillTo;
  out.border = in.border;
  out.extra = in.extra;
  out.offset = in.uv.xy * scale;
  out.frame = vec4f(min(in.uv.xy, in.uv.zw), max(in.uv.xy, in.uv.zw));
  if (isLine) {
    // Both ends in pixels, and the direction in which each is cut.
    out.frame = vec4f(in.rect.xy * scale + gl_view.offset, in.rect.zw * scale + gl_view.offset);
    out.border = in.uv;
  }
  if (kind == 7) {
    // The four corners in pixels, always around the same way: when it is mirrored, from the other side.
    let first = in.rect * scale + vec4f(gl_view.offset, gl_view.offset);
    let last = in.uv * scale + vec4f(gl_view.offset, gl_view.offset);
    let mirrored = (first.z - first.x) * (last.y - first.y) - (first.w - first.y) * (last.x - first.x) <= 0;
    let a = first.xy;
    let b = select(first.zw, last.zw, mirrored);
    let c = last.xy;
    let d = select(last.zw, first.zw, mirrored);
    let soft = u32(in.extra.x);
    if (mirrored) { out.extra.x = f32((soft & 1) * 8 + (soft & 2) * 2 + (soft & 4) / 2 + (soft & 8) / 8); }
    // Only a little larger than it is, because a large box around a thin piece is mostly empty.
    var q = gl_around(d, a, b, c);
    if (i == 1) { q = gl_around(a, b, c, d); }
    if (i == 2) { q = gl_around(c, d, a, b); }
    if (i == 3) { q = gl_around(b, c, d, a); }
    out.position = vec4f(q.x / gl_view.size.x * 2 - 1, 1 - q.y / gl_view.size.y * 2, 0, 1);
    out.frame = vec4f(a, b);
    out.border = vec4f(c, d);
    out.shape = vec4f(in.shape.x / scale, in.shape.y / scale, in.shape.z, 0);
  }
  return out;
}

// A triangle of a picture. Its corners are in 'rect' and at the start of 'shape', their places in the
// picture in 'uv' and at the end of 'shape', and the part of the picture that it may show is in 'clip'.
@vertex fn gl_bend(@builtin(vertex_index) i: u32, in: GlIn) -> GlOut {
  let first = in.rect * gl_view.scale + vec4f(gl_view.offset, gl_view.offset);
  let a = first.xy;
  let b = first.zw;
  let c = in.shape.xy * gl_view.scale + gl_view.offset;
  var q = gl_around(c, a, b, c);
  if (i == 1) { q = gl_around(a, b, c, c); }
  if (i == 2) { q = gl_around(c, c, a, b); }
  if (i == 3) { q = gl_around(b, c, c, a); }
  var out: GlOut;
  out.position = vec4f(q.x / gl_view.size.x * 2 - 1, 1 - q.y / gl_view.size.y * 2, 0, 1);
  out.frame = vec4f(a, b);
  out.half = c;
  out.shape = in.uv;
  out.offset = in.shape.zw;
  out.clip = in.clip;
  out.fill = in.fill;
  out.fillTo = in.fillTo;
  out.border = in.border;
  out.extra = in.extra;
  return out;
}

// How much of a pixel is on the inner side of a polygon's side. At a seam both pieces do the same
// sum, whichever way around they have it, so that the pixel belongs to exactly one of them.
fn gl_side(at: vec2f, a: vec2f, b: vec2f, soft: bool) -> f32 {
  if (all(a == b)) { return 1; }
  if (soft) {
    let way = normalize(b - a);
    return clamp(0.5 + way.x * (at.y - a.y) - way.y * (at.x - a.x), 0, 1);
  }
  let turned = a.x > b.x || (a.x == b.x && a.y > b.y);
  let p = select(a, b, turned);
  let q = select(b, a, turned);
  let inside = (q.x - p.x) * (at.y - p.y) - (q.y - p.y) * (at.x - p.x) >= 0;
  return select(0.0, 1.0, inside != turned);
}

fn gl_distance(p: vec2f, half: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(half.x, half.y));
  let q = abs(p) - half + r;
  return length(max(q, vec2f(0))) + min(max(q.x, q.y), 0) - r;
}
fn gl_beyond(at: vec2f, cut: vec2f, way: vec2f) -> bool { return dot(at - cut, way) >= 0; }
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

fn gl_plain(in: GlOut) -> vec4f {
  let color = gl_color(in, in.extra.y % 8);
  // Colors are premultiplied, so one without alpha takes nothing away from what is below.
  return vec4f(color.rgb, select(color.a, 0, in.extra.y >= 8));
}

// Polygons have a program of their own. As a part of the one above they made every game slower,
// because some GPUs work through all branches for each pixel.
fn gl_part(in: GlOut) -> vec4f {
  let at = in.position.xy;
  if (at.x < in.clip.x || at.y < in.clip.y || at.x > in.clip.z || at.y > in.clip.w) { discard; }
  let a = in.frame.xy;
  let b = in.frame.zw;
  let c = in.border.xy;
  let d = in.border.zw;
  let soft = u32(in.extra.x);
  let inside = min(
    min(gl_side(at, a, b, (soft & 1) != 0), gl_side(at, b, c, (soft & 2) != 0)),
    min(gl_side(at, c, d, (soft & 4) != 0), gl_side(at, d, a, (soft & 8) != 0)));
  let far = at - (a + b + c + d) / 4;
  let color = gl_premultiply(mix(in.fill, in.fillTo, clamp(in.shape.z + dot(far, in.shape.xy), 0, 1))) * inside;
  return vec4f(color.rgb, select(color.a, 0, in.extra.y >= 8));
}

// Colors for the corners of a tile, which is a diamond at the top of the picture. Back, right,
// front, left. A wall has no height for it, and goes from the first color to the second.
fn gl_light(in: GlOut) -> vec3f {
  let x = in.local.x / (in.half.x * 2);
  if (in.shape.y == 0) { return mix(in.fill.rgb, in.fillTo.rgb, clamp(x + 0.5, 0, 1)); }
  let y = (in.local.y + in.half.y) / in.shape.y;
  let a = clamp(y + x, 0, 1);
  let b = clamp(y - x, 0, 1);
  let c = in.shape.x;
  let left = vec3f(c % 256, floor(c / 256) % 256, floor(c / 65536)) / 255;
  return mix(mix(in.fill.rgb, in.fillTo.rgb, a), mix(left, in.border.rgb, a), b);
}

// The picture at a place in its own pixels. Blended by hand, so that every backend gives the same pixels.
fn gl_texel(at: vec2f, end: vec2f) -> vec4f {
  let low = vec2i(floor(at - 0.5));
  let part = fract(at - 0.5);
  let high = min(low + 1, vec2i(end) - 1);
  return mix(
    mix(textureLoad(gl_image, low, 0), textureLoad(gl_image, vec2i(high.x, low.y), 0), part.x),
    mix(textureLoad(gl_image, vec2i(low.x, high.y), 0), textureLoad(gl_image, high, 0), part.x), part.y);
}

fn gl_cross(a: vec2f, b: vec2f) -> f32 { return a.x * b.y - a.y * b.x; }

fn gl_bent(in: GlOut) -> vec4f {
  let at = in.position.xy;
  let a = in.frame.xy;
  let b = in.frame.zw;
  let c = in.half;
  let flags = u32(in.extra.x);
  let inside = min(min(gl_side(at, a, b, (flags & 1) != 0), gl_side(at, b, c, (flags & 2) != 0)), gl_side(at, c, a, (flags & 4) != 0));
  let area = gl_cross(b - a, c - a);
  if (inside <= 0 || area == 0) { return vec4f(0); }
  // How much of each corner is here.
  let two = gl_cross(at - a, c - a) / area;
  let three = gl_cross(b - a, at - a) / area;
  let color = clamp(in.fill * (1 - two - three) + in.fillTo * two + in.border * three, vec4f(0), vec4f(1));
  var result = gl_premultiply(color);
  if ((flags & 16) != 0) {
    let along = in.shape.zw - in.shape.xy;
    let down = in.offset - in.shape.xy;
    let uv = in.shape.xy + along * two + down * three;
    // Texels for one pixel of the screen, to blend only at their seams. See the sprites below.
    let perPixel = max(abs(along * (c.y - a.y) - down * (b.y - a.y)) + abs(down * (b.x - a.x) - along * (c.x - a.x)), vec2f(1e-6)) / area;
    let seam = floor(uv + 0.5);
    let sharp = seam + clamp((uv - seam) / perPixel, vec2f(-0.5), vec2f(0.5));
    let texel = gl_texel(clamp(select(sharp, uv, (flags & 8) != 0), in.clip.xy + 0.5, in.clip.zw - 0.5), in.clip.zw);
    result = texel * vec4f(color.rgb, 1) * color.a;
  }
  result *= inside;
  return vec4f(result.rgb, select(result.a, 0, in.extra.y >= 8));
}

@fragment fn gl_fragment(in: GlOut) -> @location(0) vec4f { return gl_plain(in); }
@fragment fn gl_piece(in: GlOut) -> @location(0) vec4f { return gl_part(in); }
@fragment fn gl_mesh(in: GlOut) -> @location(0) vec4f { return gl_bent(in); }
// The same three, seen through a mask. It is as large as the picture that they are drawn on.
fn gl_shown(in: GlOut) -> f32 { return textureLoad(gl_mask, vec2i(in.position.xy), 0).a; }
@fragment fn gl_fragment_masked(in: GlOut) -> @location(0) vec4f { return gl_plain(in) * gl_shown(in); }
@fragment fn gl_piece_masked(in: GlOut) -> @location(0) vec4f { return gl_part(in) * gl_shown(in); }
@fragment fn gl_mesh_masked(in: GlOut) -> @location(0) vec4f { return gl_bent(in) * gl_shown(in); }

fn gl_color(in: GlOut, kind: f32) -> vec4f {
  let at = in.position.xy;
  if (at.x < in.clip.x || at.y < in.clip.y || at.x > in.clip.z || at.y > in.clip.w) { discard; }
  if (kind == 1) { return gl_premultiply(in.fill) * textureLoad(gl_atlas, vec2i(in.uv), 0).a; }
  if (kind == 4 || kind == 6) {
    let edge = clamp(0.5 - gl_distance(in.local, in.half, 0), 0, 1);
    // Blend only across the seam between two texels, one screen pixel wide. That keeps
    // pixel art even at any zoom. 'extra.x' is 1 for images that should blend normally.
    let perPixel = max((in.frame.zw - in.frame.xy) / (in.half * 2), vec2f(1e-6));
    let seam = floor(in.uv + 0.5);
    let sharp = seam + clamp((in.uv - seam) / perPixel, vec2f(-0.5), vec2f(0.5));
    // Half a texel inside the frame, so its neighbours do not leak in.
    let at = clamp(select(sharp, in.uv, in.extra.x == 1), in.frame.xy + 0.5, in.frame.zw - 0.5);
    var texel = gl_texel(at, in.frame.zw);
    if (kind == 6) { return vec4f(texel.rgb * gl_light(in), texel.a) * in.fill.a * edge; }
    texel *= vec4f(in.fill.rgb, 1);
    return vec4f(mix(texel.rgb, in.fillTo.rgb * texel.a, in.fillTo.a), texel.a) * in.fill.a * edge;
  }
  if (kind == 3) { return textureLoad(gl_atlas, vec2i(in.uv), 0) * in.fill.a; }
  if (kind == 5) {
    // A piece of a line. The next one begins where this is cut, and gets the same result
    // from the same numbers, so that each pixel belongs to exactly one of them.
    let along = in.local.x;
    if (any(in.border.xy != vec2f(0)) && !gl_beyond(in.position.xy, in.frame.xy, in.border.xy)) { return vec4f(0); }
    if (any(in.border.zw != vec2f(0)) && gl_beyond(in.position.xy, in.frame.zw, in.border.zw)) { return vec4f(0); }
    let t = clamp(along / max(in.half.x * 2, 0.001) + 0.5, 0, 1);
    let far = length(vec2f(max(abs(along) - in.half.x, 0), in.local.y)) - mix(in.shape.x, in.shape.y, t);
    return gl_premultiply(mix(in.fill, in.fillTo, t)) * clamp(0.5 - far, 0, 1);
  }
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
