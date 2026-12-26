#include <SDL3/SDL.h>
#include "js_native_api.h"
static SDL_Window *window; static SDL_GPUDevice *gpu; static int w, h, touches;
static float tx = -1, ty = -1;
static napi_value str(napi_env e, const char *s) { napi_value v; napi_create_string_utf8(e, s, NAPI_AUTO_LENGTH, &v); return v; }
static napi_value open_(napi_env e, napi_callback_info i) {
  static char out[500];
  if (!SDL_Init(SDL_INIT_VIDEO)) { SDL_snprintf(out, 500, "init: %s", SDL_GetError()); return str(e, out); }
  window = SDL_CreateWindow("try", 0, 0, SDL_WINDOW_FULLSCREEN);
  if (!window) { SDL_snprintf(out, 500, "window: %s", SDL_GetError()); return str(e, out); }
  gpu = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_SPIRV, false, NULL);
  if (!gpu) { SDL_snprintf(out, 500, "gpu: %s", SDL_GetError()); return str(e, out); }
  if (!SDL_ClaimWindowForGPUDevice(gpu, window)) { SDL_snprintf(out, 500, "claim: %s", SDL_GetError()); return str(e, out); }
  SDL_GetWindowSizeInPixels(window, &w, &h);
  SDL_snprintf(out, 500, "ok %s %s %dx%d", SDL_GetGPUDeviceDriver(gpu), SDL_GetStringProperty(SDL_GetGPUDeviceProperties(gpu), SDL_PROP_GPU_DEVICE_NAME_STRING, "?"), w, h);
  return str(e, out);
}
/** draw([x, y, w, h, r, g, b, …]): boxes, each a clear of its own part. */
static napi_value draw(napi_env e, napi_callback_info i) {
  size_t n = 1; napi_value a, v; napi_get_cb_info(e, i, &n, &a, NULL, NULL);
  SDL_Event ev; while (SDL_PollEvent(&ev)) {
    if (ev.type == SDL_EVENT_FINGER_DOWN || ev.type == SDL_EVENT_FINGER_MOTION) { tx = ev.tfinger.x; ty = ev.tfinger.y; if (ev.type == SDL_EVENT_FINGER_DOWN) touches++; }
    if (ev.type == SDL_EVENT_QUIT) touches = -1000;
  }
  float *d; size_t len; napi_get_typedarray_info(e, a, NULL, &len, (void **)&d, NULL, NULL);
  SDL_GPUCommandBuffer *c = SDL_AcquireGPUCommandBuffer(gpu); SDL_GPUTexture *t = NULL; Uint32 tw, th; bool shown = false;
  if (c && SDL_WaitAndAcquireGPUSwapchainTexture(c, window, &t, &tw, &th) && t) {
    shown = true; w = tw; h = th;
    SDL_GPUColorTargetInfo into = { .texture = t, .load_op = SDL_GPU_LOADOP_CLEAR, .store_op = SDL_GPU_STOREOP_STORE, .clear_color = { d[0], d[1], d[2], 1 } };
    SDL_EndGPURenderPass(SDL_BeginGPURenderPass(c, &into, 1, NULL));
    static SDL_GPUTexture *dot; static float dr;
    if (!dot) dot = SDL_CreateGPUTexture(gpu, &(SDL_GPUTextureCreateInfo){ .format = SDL_GetGPUSwapchainTextureFormat(gpu, window), .usage = SDL_GPU_TEXTUREUSAGE_COLOR_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER, .width = 1, .height = 1, .layer_count_or_depth = 1, .num_levels = 1 });
    for (size_t k = 3; k + 6 < len; k += 7) {
      SDL_GPUColorTargetInfo p = { .texture = dot, .load_op = SDL_GPU_LOADOP_CLEAR, .store_op = SDL_GPU_STOREOP_STORE, .clear_color = { d[k + 4], d[k + 5], d[k + 6], 1 } };
      SDL_EndGPURenderPass(SDL_BeginGPURenderPass(c, &p, 1, NULL));
      float x = SDL_clamp(d[k], 0, tw - 1), y = SDL_clamp(d[k + 1], 0, th - 1);
      SDL_BlitGPUTexture(c, &(SDL_GPUBlitInfo){ .source = { .texture = dot, .w = 1, .h = 1 }, .destination = { .texture = t, .x = x, .y = y, .w = SDL_min(d[k + 2], tw - x), .h = SDL_min(d[k + 3], th - y) }, .load_op = SDL_GPU_LOADOP_LOAD, .filter = SDL_GPU_FILTER_NEAREST });
    }
    (void)dr;
  }
  if (c) SDL_SubmitGPUCommandBuffer(c);
  double all[] = { w, h, tx * w, ty * h, touches, shown };
  napi_create_array(e, &v);
  for (int k = 0; k < 6; k++) { napi_value x; napi_create_double(e, all[k], &x); napi_set_element(e, v, k, x); }
  return v;
}
__attribute__((visibility("default"))) napi_value napi_register_module_v1(napi_env e, napi_value exports) {
  napi_value f;
  napi_create_function(e, "open", NAPI_AUTO_LENGTH, open_, NULL, &f); napi_set_named_property(e, exports, "open", f);
  napi_create_function(e, "draw", NAPI_AUTO_LENGTH, draw, NULL, &f); napi_set_named_property(e, exports, "draw", f);
  return exports;
}
