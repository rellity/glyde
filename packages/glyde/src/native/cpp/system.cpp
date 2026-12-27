// Everything between a game and the system. SDL does it, and is inside of this file. TypeScript decides what happens: here is only what needs
// SDL's own types, so that its headers are what checks them. `../system.ts` has the same functions for TypeScript.

#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <SDL3_mixer/SDL_mixer.h>
#include <SDL3_ttf/SDL_ttf.h>
#include <algorithm>
#include <cstring>
#include <memory>
#include "js.h"
#include "media.h"

using namespace js;
using std::optional;
using std::string;
using std::vector;

[[noreturn]] static void fail(const string& what) { throw std::runtime_error(what + ": " + SDL_GetError()); }
template <class T> static T must(T value, const char* what) { if (!value) fail(string(what) + " failed"); return value; }

// ------------------------------------------------------------------ window

static SDL_Window* window = nullptr;
static SDL_Window* theWindow() { if (!window) throw std::logic_error("There is no window"); return window; }

/** While the player drags the window, Windows stays in a loop of its own. Its messages still pass through here, and the game goes on from in there. */
static napi_ref onDrag = nullptr;
#ifdef _WIN32
static bool SDLCALL passing(void*, MSG* message) {
  static bool dragging = false;
  switch (message->message) {
    case WM_ENTERSIZEMOVE: case WM_ENTERMENULOOP: dragging = true; break;
    case WM_EXITSIZEMOVE: case WM_EXITMENULOOP: dragging = false; break;
    case WM_TIMER: if (dragging && onDrag) {
      napi_handle_scope scope;
      if (NAPI(napi_open_handle_scope)(env, &scope) != napi_ok) break;
      Value f, self, result;
      // It catches its own errors: none may pass through Windows.
      if (NAPI(napi_get_reference_value)(env, onDrag, &f) == napi_ok && NAPI(napi_get_undefined)(env, &self) == napi_ok) NAPI(napi_call_function)(env, self, f, 0, nullptr, &result);
      NAPI(napi_close_handle_scope)(env, scope);
    }
  }
  return true;
}
#endif

static void openWindow(string title, int width, int height, bool resizable, Value drag) {
  if (window) throw std::logic_error("There is a window already");
  SDL_SetMainReady();
  SDL_SetHint(SDL_HINT_NO_SIGNAL_HANDLERS, "1");
  // A click on a window that is behind others counts, as for other programs.
  SDL_SetHint(SDL_HINT_MOUSE_FOCUS_CLICKTHROUGH, "1");
  // The speed that the player has set for the mouse, as in browsers.
  SDL_SetHint(SDL_HINT_MOUSE_RELATIVE_SYSTEM_SCALE, "1");
  SDL_SetHint(SDL_HINT_VIDEO_MINIMIZE_ON_FOCUS_LOSS, "0");
#ifdef _WIN32
  // Without this a game that has no icon shows the one of Bun, which is inside of every .exe. There is none with this number.
  SDL_SetHint(SDL_HINT_WINDOWS_INTRESOURCE_ICON, "65000");
  SDL_SetHint(SDL_HINT_WINDOWS_INTRESOURCE_ICON_SMALL, "65000");
#endif
#ifdef SDL_PLATFORM_ANDROID
  // Fingers are told one by one. SDL would make a mouse out of the first one as well.
  SDL_SetHint(SDL_HINT_TOUCH_MOUSE_EVENTS, "0");
  // It comes as a key, and does not end the game.
  SDL_SetHint(SDL_HINT_ANDROID_TRAP_BACK_BUTTON, "1");
  // SDL would stop in the middle of asking what has happened, and the game would only hear about it when it is over.
  SDL_SetHint(SDL_HINT_ANDROID_BLOCK_ON_PAUSE, "0");
#endif
  // The system shows it next to the sound of the game.
  SDL_SetAppMetadata(title.c_str(), nullptr, nullptr);
  if (!SDL_InitSubSystem(SDL_INIT_VIDEO)) fail("There is no screen to open a window on");
#ifdef SDL_PLATFORM_ANDROID
  const SDL_WindowFlags whole = SDL_WINDOW_FULLSCREEN;
#else
  const SDL_WindowFlags whole = 0;
#endif
  window = SDL_CreateWindow(title.c_str(), width, height, whole | SDL_WINDOW_HIDDEN | SDL_WINDOW_HIGH_PIXEL_DENSITY | (resizable ? SDL_WINDOW_RESIZABLE : 0));
  if (!window) fail("The window did not open");
#ifndef SDL_PLATFORM_ANDROID
  SDL_StartTextInput(window);
#endif
  ok(NAPI(napi_create_reference)(env, drag, 1, &onDrag));
#ifdef _WIN32
  SDL_SetWindowsMessageHook(passing, nullptr);
#endif
}
static void closeWindow() {
#ifdef _WIN32
  SDL_SetWindowsMessageHook(nullptr, nullptr);
#endif
  if (onDrag) NAPI(napi_delete_reference)(env, onDrag);
  onDrag = nullptr;
  if (window) SDL_DestroyWindow(window);
  window = nullptr;
  SDL_Quit();
}
/** A phone shows its keyboard for that. Elsewhere every key can be a letter, always. */
static void writing([[maybe_unused]] bool on) {
#ifdef SDL_PLATFORM_ANDROID
  if (on) SDL_StartTextInput(theWindow()); else SDL_StopTextInput(theWindow());
#endif
}
static void showWindow() { SDL_ShowWindow(theWindow()); SDL_RaiseWindow(window); }
static bool minimized() { return (SDL_GetWindowFlags(theWindow()) & SDL_WINDOW_MINIMIZED) != 0; }
static bool focused() { return (SDL_GetWindowFlags(theWindow()) & SDL_WINDOW_INPUT_FOCUS) != 0; }
static float density() { const float d = SDL_GetWindowDisplayScale(theWindow()); return d > 0 ? d : 1; }
/** What a hole for the camera takes: top, right, bottom and left. */
static vector<int> safeArea() {
  SDL_Rect r;
  int w = 0, h = 0;
  // In the units of the window, which are pixels on every system that we have.
  if (!SDL_GetWindowSafeArea(theWindow(), &r) || !SDL_GetWindowSize(window, &w, &h)) return {0, 0, 0, 0};
  return {std::max(0, r.y), std::max(0, w - r.x - r.w), std::max(0, h - r.y - r.h), std::max(0, r.x)};
}
static vector<int> windowSize() { int w = 1, h = 1; SDL_GetWindowSizeInPixels(theWindow(), &w, &h); return {std::max(1, w), std::max(1, h)}; }
static void resizeWindow(int w, int h) { SDL_SetWindowSize(theWindow(), w, h); }
static void smallest(int w, int h) { SDL_SetWindowMinimumSize(theWindow(), w, h); }
/** In the middle of a monitor, and never larger than it. The size is that of the inside. */
static void fitWindow(uint32_t display, int w, int h) {
  SDL_Rect area; int top = 0, left = 0, bottom = 0, right = 0;
  if (!SDL_GetDisplayUsableBounds(display, &area)) return;
  SDL_GetWindowBordersSize(theWindow(), &top, &left, &bottom, &right);
  const int wide = left + right, high = top + bottom;
  w = std::min(w, area.w - wide);
  h = std::min(h, area.h - high);
  SDL_SetWindowSize(window, w, h);
  SDL_SetWindowPosition(window, area.x + left + (area.w - wide - w) / 2, area.y + top + (area.h - high - h) / 2);
}
static void fullscreen(bool on) { SDL_SetWindowFullscreen(theWindow(), on); SDL_SyncWindow(window); }
static bool lockMouse(bool on) { return SDL_SetWindowRelativeMouseMode(theWindow(), on); }
static uint32_t display() { return SDL_GetDisplayForWindow(theWindow()); }
static vector<Value> displays() {
  int n = 0;
  const std::unique_ptr<SDL_DisplayID, void (*)(void*)> ids(SDL_GetDisplays(&n), SDL_free);
  vector<Value> out;
  for (int i = 0; i < n; i++) {
    SDL_Rect r{};
    SDL_GetDisplayBounds(ids.get()[i], &r);
    out.push_back(Object().set("id", ids.get()[i]).set("x", r.x).set("y", r.y).set("width", r.w).set("height", r.h));
  }
  return out;
}

/** A picture for SDL. It wants colors that are not multiplied with their alpha, and ours are. */
static std::unique_ptr<SDL_Surface, void (*)(SDL_Surface*)> surfaceOf(int width, int height, Bytes pixels, int scale) {
  if (width < 1 || height < 1 || scale < 1 || pixels.length != static_cast<size_t>(width) * height * 4) throw std::invalid_argument("The picture has another size");
  auto* s = must(SDL_CreateSurface(width * scale, height * scale, SDL_PIXELFORMAT_RGBA32), "A picture");
  for (int y = 0; y < s->h; y++) for (int x = 0; x < s->w; x++) {
    const uint8_t* from = pixels.data + ((y / scale) * width + x / scale) * 4;
    uint8_t* to = static_cast<uint8_t*>(s->pixels) + y * s->pitch + x * 4;
    for (int i = 0; i < 3; i++) to[i] = static_cast<uint8_t>(from[3] ? std::min(255, from[i] * 255 / from[3]) : 0);
    to[3] = from[3];
  }
  return {s, SDL_DestroySurface};
}
static void setIcon(int width, int height, Bytes pixels) { SDL_SetWindowIcon(theWindow(), surfaceOf(width, height, pixels, 1).get()); }
static Handle<SDL_Cursor> cursorOf(int number) { return hold(must(SDL_CreateSystemCursor(static_cast<SDL_SystemCursor>(number)), "A cursor")); }
static Handle<SDL_Cursor> cursorPicture(int width, int height, Bytes pixels, int scale, int x, int y) {
  return hold(must(SDL_CreateColorCursor(surfaceOf(width, height, pixels, scale).get(), x * scale, y * scale), "A cursor"));
}
static void showCursor(optional<Handle<SDL_Cursor>> cursor) { if (cursor) { SDL_SetCursor(*cursor); SDL_ShowCursor(); } else SDL_HideCursor(); }
static void freeCursor(Handle<SDL_Cursor> cursor) { SDL_DestroyCursor(cursor.take()); }

/** What has happened, one after the other, and null at the end. With `waiting`, only what is there already: inside of Windows' loop, asking for more would ask Windows again. */
static Value next(bool waiting) {
  for (SDL_Event e; waiting ? SDL_PeepEvents(&e, 1, SDL_GETEVENT, SDL_EVENT_FIRST, SDL_EVENT_LAST) > 0 : SDL_PollEvent(&e);) {
    const auto is = [](const char* kind) { return Object().set("kind", string(kind)); };
    switch (e.type) {
      case SDL_EVENT_KEY_DOWN: case SDL_EVENT_KEY_UP:
        return is("key").set("key", static_cast<int>(e.key.scancode)).set("down", e.key.down).set("again", e.key.repeat)
          .set("shift", (e.key.mod & SDL_KMOD_SHIFT) != 0).set("control", (e.key.mod & SDL_KMOD_CTRL) != 0).set("alt", (e.key.mod & SDL_KMOD_ALT) != 0);
      case SDL_EVENT_TEXT_INPUT: return is("text").set("text", string(e.text.text ? e.text.text : ""));
      case SDL_EVENT_MOUSE_MOTION: return is("move").set("x", e.motion.x).set("y", e.motion.y).set("dx", e.motion.xrel).set("dy", e.motion.yrel);
      case SDL_EVENT_MOUSE_BUTTON_DOWN: case SDL_EVENT_MOUSE_BUTTON_UP:
        return is("button").set("button", static_cast<int>(e.button.button)).set("down", e.button.down).set("x", e.button.x).set("y", e.button.y);
      case SDL_EVENT_MOUSE_WHEEL: return is("wheel").set("across", e.wheel.x).set("up", e.wheel.y).set("x", e.wheel.mouse_x).set("y", e.wheel.mouse_y);
      case SDL_EVENT_FINGER_DOWN: case SDL_EVENT_FINGER_MOTION: case SDL_EVENT_FINGER_UP: case SDL_EVENT_FINGER_CANCELED: {
        const auto size = windowSize();
        return is("finger").set("how", string(e.type == SDL_EVENT_FINGER_DOWN ? "down" : e.type == SDL_EVENT_FINGER_MOTION ? "move" : e.type == SDL_EVENT_FINGER_UP ? "up" : "cancel"))
          .set("id", static_cast<double>(e.tfinger.fingerID)).set("x", e.tfinger.x * static_cast<float>(size[0])).set("y", e.tfinger.y * static_cast<float>(size[1]));
      }
      case SDL_EVENT_DROP_BEGIN: return is("drop");
      case SDL_EVENT_DROP_FILE: return is("file").set("path", string(e.drop.data ? e.drop.data : ""));
      case SDL_EVENT_DROP_COMPLETE: return is("dropped").set("x", e.drop.x).set("y", e.drop.y);
      case SDL_EVENT_WINDOW_SAFE_AREA_CHANGED:
      case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED: return is("resized");
      case SDL_EVENT_WINDOW_DISPLAY_SCALE_CHANGED: return is("density");
      case SDL_EVENT_WINDOW_MOUSE_LEAVE: return is("leave");
      case SDL_EVENT_WINDOW_FOCUS_GAINED: SDL_DisableScreenSaver(); return is("focus");
      case SDL_EVENT_WINDOW_FOCUS_LOST: SDL_EnableScreenSaver(); return is("blur");
      case SDL_EVENT_WINDOW_ENTER_FULLSCREEN: return is("full");
      case SDL_EVENT_WINDOW_LEAVE_FULLSCREEN: return is("window");
      case SDL_EVENT_WINDOW_CLOSE_REQUESTED: case SDL_EVENT_QUIT: return is("close");
    }
  }
  return null();
}

static string clipboard() { const std::unique_ptr<char, void (*)(void*)> text(SDL_GetClipboardText(), SDL_free); return text ? text.get() : ""; }
static bool setClipboard(string text) { return SDL_SetClipboardText(text.c_str()); }
static void openLink(string url) { SDL_OpenURL(url.c_str()); }
static string picturesFolder() { const char* at = SDL_GetUserFolder(SDL_FOLDER_PICTURES); return at ? at : ""; }

// --------------------------------------------------------------- gamepads

static bool startGamepads() { return SDL_InitSubSystem(SDL_INIT_GAMEPAD); }
static vector<uint32_t> gamepads() {
  int n = 0;
  const std::unique_ptr<SDL_JoystickID, void (*)(void*)> ids(SDL_GetGamepads(&n), SDL_free);
  return ids ? vector<uint32_t>(ids.get(), ids.get() + n) : vector<uint32_t>();
}
static optional<Handle<SDL_Gamepad>> openGamepad(uint32_t id) { auto* pad = SDL_OpenGamepad(id); return pad ? optional(hold(pad)) : std::nullopt; }
static void closeGamepad(Handle<SDL_Gamepad> pad) { SDL_CloseGamepad(pad.take()); }
static vector<bool> gamepadButtons(Handle<SDL_Gamepad> pad) {
  vector<bool> out;
  for (int i = 0; i < SDL_GAMEPAD_BUTTON_COUNT; i++) out.push_back(SDL_GetGamepadButton(pad, static_cast<SDL_GamepadButton>(i)));
  return out;
}
static vector<double> gamepadAxes(Handle<SDL_Gamepad> pad) {
  vector<double> out;
  for (int i = 0; i < SDL_GAMEPAD_AXIS_COUNT; i++) out.push_back(std::max(-1.0, SDL_GetGamepadAxis(pad, static_cast<SDL_GamepadAxis>(i)) / 32767.0));
  return out;
}
static void rumble(Handle<SDL_Gamepad> pad, double strength, double seconds) {
  const auto speed = static_cast<Uint16>(std::lround(std::clamp(strength, 0.0, 1.0) * 65535));
  SDL_RumbleGamepad(pad, speed, speed, static_cast<Uint32>(std::lround(std::max(0.0, seconds) * 1000)));
}

// ------------------------------------------------------------------ sound

static optional<Handle<SDL_AudioStream>> openSound(bool microphone, int channels, int rate) {
  if (!SDL_InitSubSystem(SDL_INIT_AUDIO)) return {};
  const SDL_AudioSpec spec{SDL_AUDIO_F32, channels, rate};
  auto* stream = SDL_OpenAudioDeviceStream(microphone ? SDL_AUDIO_DEVICE_DEFAULT_RECORDING : SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, nullptr, nullptr);
  if (!stream) return {};
  SDL_ResumeAudioStreamDevice(stream);
  return hold(stream);
}
/** How many numbers wait to be played. */
static int queued(Handle<SDL_AudioStream> stream) { return SDL_GetAudioStreamQueued(stream) / static_cast<int>(sizeof(float)); }
static void play(Handle<SDL_AudioStream> stream, Floats samples) { SDL_PutAudioStreamData(stream, samples.data, static_cast<int>(samples.length * sizeof(float))); }
/** Writes what was heard to the start of `into`, and says how much it was. */
static int heard(Handle<SDL_AudioStream> stream, Floats into) {
  return std::max(0, SDL_GetAudioStreamData(stream, into.data, static_cast<int>(into.length * sizeof(float)))) / static_cast<int>(sizeof(float));
}
static void closeSound(Handle<SDL_AudioStream> stream) { SDL_DestroyAudioStream(stream.take()); }

/** A file of sound: MP3 or FLAC. */
static Value decode(Bytes file) {
  static const bool ready = MIX_Init();
  if (!ready) fail("Sounds cannot be read");
  auto* io = must(SDL_IOFromConstMem(file.data, file.length), "Reading a sound");
  const std::unique_ptr<MIX_AudioDecoder, void (*)(MIX_AudioDecoder*)> decoder(MIX_CreateAudioDecoder_IO(io, true, 0), MIX_DestroyAudioDecoder);
  SDL_AudioSpec spec;
  if (!decoder || !MIX_GetAudioDecoderFormat(decoder.get(), &spec) || spec.channels < 1) fail("This is no sound");
  spec.format = SDL_AUDIO_F32;
  const size_t count = spec.channels;
  vector<float> all, piece(65'536 * count);
  for (int got; (got = MIX_DecodeAudio(decoder.get(), piece.data(), static_cast<int>(piece.size() * sizeof(float)), &spec)) > 0;) all.insert(all.end(), piece.begin(), piece.begin() + got / sizeof(float));
  const size_t length = all.size() / count;
  vector<Value> channels;
  for (size_t c = 0; c < count; c++) {
    float* to;
    channels.push_back(floats(length, &to));
    for (size_t i = 0; i < length; i++) to[i] = all[i * count + c];
  }
  return Object().set("rate", spec.freq).set("channels", channels);
}

// ------------------------------------------------------------------ fonts

/** From a file on the computer, or from the bytes of one. Fonts stay as long as the game runs, and so do their bytes. */
static Handle<TTF_Font> openFont(Value from, int face, double size) {
  static const bool ready = TTF_Init();
  if (!ready) fail("Letters cannot be drawn");
  const SDL_PropertiesID how = SDL_CreateProperties();
  string path = "of the game";
  if (typeOf(from) == napi_string) {
    path = Type<string>::from(from);
    SDL_SetStringProperty(how, TTF_PROP_FONT_CREATE_FILENAME_STRING, path.c_str());
    SDL_SetNumberProperty(how, TTF_PROP_FONT_CREATE_FACE_NUMBER, face);
  } else {
    const Bytes file = Type<Bytes>::from(from);
    // SDL reads from them later as well, so JavaScript may not throw them away.
    napi_ref keep;
    ok(NAPI(napi_create_reference)(env, from, 1, &keep));
    SDL_SetPointerProperty(how, TTF_PROP_FONT_CREATE_IOSTREAM_POINTER, SDL_IOFromConstMem(file.data, file.length));
    SDL_SetBooleanProperty(how, TTF_PROP_FONT_CREATE_IOSTREAM_AUTOCLOSE_BOOLEAN, true);
  }
  SDL_SetFloatProperty(how, TTF_PROP_FONT_CREATE_SIZE_FLOAT, static_cast<float>(size));
  auto* font = TTF_OpenFontWithProperties(how);
  SDL_DestroyProperties(how);
  if (!font) fail("The font " + path + " cannot be read");
  TTF_SetFontHinting(font, TTF_HINTING_NONE);
  return hold(font);
}
static void makeBold(Handle<TTF_Font> font) { TTF_SetFontStyle(font, TTF_STYLE_BOLD); }
static bool hasShapes(Handle<TTF_Font> font) { return TTF_FontIsScalable(font); }
static bool hasLetter(Handle<TTF_Font> font, uint32_t code) { return TTF_FontHasGlyph(font, code); }
static vector<int> fontHeight(Handle<TTF_Font> font) { return {TTF_GetFontAscent(font), -TTF_GetFontDescent(font)}; }
static int textWidth(Handle<TTF_Font> font, string text) { int w = 0, h = 0; TTF_GetStringSize(font, text.data(), text.size(), &w, &h); return w; }
/** How far the ink of a letter reaches: to the left, and up. Null if there is no such letter. */
static optional<vector<int>> letterReach(Handle<TTF_Font> font, uint32_t code) {
  int left = 0, top = 0;
  if (!TTF_GetGlyphMetrics(font, code, &left, nullptr, nullptr, &top, nullptr)) return {};
  return vector<int>{left, top};
}
/** A picture of words, in blue, green, red and alpha. Null if there is no ink. */
static Value drawText(Handle<TTF_Font> font, string text, uint32_t color) {
  const std::unique_ptr<SDL_Surface, void (*)(SDL_Surface*)> s(TTF_RenderText_Blended(font, text.data(), text.size(), {static_cast<Uint8>(color), static_cast<Uint8>(color >> 8), static_cast<Uint8>(color >> 16), 255}), SDL_DestroySurface);
  if (!s) return null();
  uint8_t* to;
  const Value all = bytes(static_cast<size_t>(s->w) * s->h * 4, &to);
  for (int y = 0; y < s->h; y++) std::memcpy(to + static_cast<size_t>(y) * s->w * 4, static_cast<uint8_t*>(s->pixels) + static_cast<size_t>(y) * s->pitch, static_cast<size_t>(s->w) * 4);
  return Object().set("width", s->w).set("height", s->h).set("pixels", all);
}

// --------------------------------------------------------------- graphics

using Device = SDL_GPUDevice; using Texture = SDL_GPUTexture; using Commands = SDL_GPUCommandBuffer; using Half = SDL_GPUShader; using Pipeline = SDL_GPUGraphicsPipeline;
static Device* gpu = nullptr;
static bool direct = false;
/** That of the window. Everything we draw on has the same, so that one pipeline fits all of it. */
static SDL_GPUTextureFormat format;
/** SDL wants one with each texture, but the shader reads single pixels. */
static SDL_GPUSampler* sampler = nullptr;
static struct { SDL_GPUBuffer* buffer; SDL_GPUTransferBuffer* transfer; Uint32 size; } vertices{};
/** Picture, atlas and mask. */
static constexpr Uint32 TEXTURES = 3;

static Device* theGpu() { if (!gpu) throw std::logic_error("The graphics card is not ready"); return gpu; }
template <class T> static T* alive(const Handle<T>& h) { T* at = h.get(); if (h.box->life != life) throw std::invalid_argument("This is from before the graphics card was lost"); return at; }
/** Passes and commands are over when they are over. */
template <class T> static T* finish(Handle<T>& h) { T* at = alive(h); h.box->at = nullptr; return at; }

static void stopGpu() {
  if (!gpu) return;
  life++;
  if (window) SDL_ReleaseWindowFromGPUDevice(gpu, window);
  SDL_DestroyGPUDevice(gpu);
  gpu = nullptr; sampler = nullptr; vertices = {};
}
/** Says what draws: direct3d12, vulkan or metal. */
/** For what goes wrong before the game can draw. Waits until the player has read it. */
static void complain(string title, string text) {
  // Many faults are those of one driver, and whoever gets a picture of this has to know which.
  if (gpu) {
    const SDL_PropertiesID card = SDL_GetGPUDeviceProperties(gpu);
    text += string("\n\n") + SDL_GetStringProperty(card, SDL_PROP_GPU_DEVICE_NAME_STRING, "") + "\n" + SDL_GetStringProperty(card, SDL_PROP_GPU_DEVICE_DRIVER_NAME_STRING, "") +
            " " + SDL_GetStringProperty(card, SDL_PROP_GPU_DEVICE_DRIVER_INFO_STRING, SDL_GetStringProperty(card, SDL_PROP_GPU_DEVICE_DRIVER_VERSION_STRING, ""));
  }
  SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, title.c_str(), text.c_str(), window);
}

static string startGpu(optional<string> wanted, bool checks) {
  stopGpu();
  const SDL_PropertiesID wants = SDL_CreateProperties();
  // SDL refuses a graphics card without these, and most phones lack the first. We use none of them.
  for (const char* unused : {SDL_PROP_GPU_DEVICE_CREATE_FEATURE_CLIP_DISTANCE_BOOLEAN, SDL_PROP_GPU_DEVICE_CREATE_FEATURE_DEPTH_CLAMPING_BOOLEAN,
                             SDL_PROP_GPU_DEVICE_CREATE_FEATURE_INDIRECT_DRAW_FIRST_INSTANCE_BOOLEAN, SDL_PROP_GPU_DEVICE_CREATE_FEATURE_ANISOTROPY_BOOLEAN})
    SDL_SetBooleanProperty(wants, unused, false);
  SDL_SetBooleanProperty(wants, SDL_PROP_GPU_DEVICE_CREATE_SHADERS_SPIRV_BOOLEAN, true);
#ifdef _WIN32
  SDL_SetBooleanProperty(wants, SDL_PROP_GPU_DEVICE_CREATE_SHADERS_DXBC_BOOLEAN, true);
#endif
  SDL_SetBooleanProperty(wants, SDL_PROP_GPU_DEVICE_CREATE_DEBUGMODE_BOOLEAN, checks);
  // Older graphics of Intel. We never use as many textures at once as they would lack.
  SDL_SetBooleanProperty(wants, SDL_PROP_GPU_DEVICE_CREATE_D3D12_ALLOW_FEWER_RESOURCE_SLOTS_BOOLEAN, true);
  SDL_SetStringProperty(wants, SDL_PROP_GPU_DEVICE_CREATE_D3D12_SEMANTIC_NAME_STRING, "LOC");
  if (wanted) SDL_SetStringProperty(wants, SDL_PROP_GPU_DEVICE_CREATE_NAME_STRING, wanted->c_str());
  gpu = SDL_CreateGPUDeviceWithProperties(wants);
  SDL_DestroyProperties(wants);
  if (!gpu) fail("This device has neither Direct3D 12 nor Vulkan, or its graphics driver is too old");
  const string driver = SDL_GetGPUDeviceDriver(gpu);
  direct = driver == "direct3d12";
  must(SDL_ClaimWindowForGPUDevice(gpu, theWindow()), "Drawing in the window");
  const SDL_GPUSamplerCreateInfo plain{};
  sampler = must(SDL_CreateGPUSampler(gpu, &plain), "A sampler");
  format = SDL_GetGPUSwapchainTextureFormat(gpu, window);
  return driver;
}

/** One half of a program: that for corners, or that for pixels. The code is HLSL for Direct3D 12, and SPIR-V for all others. */
static Handle<Half> makeHalf(Value code, string entry, bool forPixels) {
  theGpu();
  const vector<uint8_t> made = direct ? compileShader(Type<string>::from(code), entry, forPixels) : vector<uint8_t>();
  const Bytes given = direct ? Bytes{const_cast<uint8_t*>(made.data()), made.size()} : Type<Bytes>::from(code);
  SDL_GPUShaderCreateInfo info{};
  info.code = given.data;
  info.code_size = given.length;
  info.entrypoint = entry.c_str();
  info.format = direct ? SDL_GPU_SHADERFORMAT_DXBC : SDL_GPU_SHADERFORMAT_SPIRV;
  info.stage = forPixels ? SDL_GPU_SHADERSTAGE_FRAGMENT : SDL_GPU_SHADERSTAGE_VERTEX;
  info.num_samplers = forPixels ? TEXTURES : 0;
  info.num_uniform_buffers = 1;
  return hold(must(SDL_CreateGPUShader(gpu, &info), "A shader"));
}

static SDL_GPUBlendFactor factor(const string& name) {
  if (name == "zero") return SDL_GPU_BLENDFACTOR_ZERO;
  if (name == "one") return SDL_GPU_BLENDFACTOR_ONE;
  if (name == "one-minus-src") return SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_COLOR;
  if (name == "one-minus-src-alpha") return SDL_GPU_BLENDFACTOR_ONE_MINUS_SRC_ALPHA;
  if (name == "dst") return SDL_GPU_BLENDFACTOR_DST_COLOR;
  throw std::invalid_argument("There is no blend factor " + name);
}
/** `fields` are the parts of a quad: 'float4', 'float2' or 'bytes4', one after the other. `blend` is what is taken of the new color and what is left of the old one, and then the same for alpha. */
static Handle<Pipeline> makePipeline(Handle<Half> corners, Handle<Half> pixels, vector<string> fields, vector<string> blend) {
  if (blend.size() != 4) throw std::invalid_argument("Blending has four parts");
  vector<SDL_GPUVertexAttribute> attributes;
  Uint32 at = 0;
  for (const auto& f : fields) {
    const bool four = f == "float4", two = f == "float2";
    if (!four && !two && f != "bytes4") throw std::invalid_argument("There is no field " + f);
    attributes.push_back({static_cast<Uint32>(attributes.size()), 0, four ? SDL_GPU_VERTEXELEMENTFORMAT_FLOAT4 : two ? SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2 : SDL_GPU_VERTEXELEMENTFORMAT_UBYTE4_NORM, at});
    at += four ? 16 : two ? 8 : 4;
  }
  const SDL_GPUVertexBufferDescription buffer{0, at, SDL_GPU_VERTEXINPUTRATE_INSTANCE, 0};
  SDL_GPUColorTargetDescription target{};
  target.format = format;
  auto& b = target.blend_state;
  b.enable_blend = true;
  b.color_blend_op = b.alpha_blend_op = SDL_GPU_BLENDOP_ADD;
  b.src_color_blendfactor = factor(blend[0]); b.dst_color_blendfactor = factor(blend[1]);
  b.src_alpha_blendfactor = factor(blend[2]); b.dst_alpha_blendfactor = factor(blend[3]);
  SDL_GPUGraphicsPipelineCreateInfo info{};
  // The other way needs what many phones lack.
  info.rasterizer_state.enable_depth_clip = true;
  info.vertex_shader = alive(corners);
  info.fragment_shader = alive(pixels);
  info.vertex_input_state = {&buffer, 1, attributes.data(), static_cast<Uint32>(attributes.size())};
  info.primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLESTRIP;
  info.target_info.color_target_descriptions = &target;
  info.target_info.num_color_targets = 1;
  return hold(must(SDL_CreateGPUGraphicsPipeline(theGpu(), &info), "A pipeline"));
}

/** Four bytes for each pixel. Only those that are for drawing `on` have the format of the window. */
static Handle<Texture> makeTexture(uint32_t width, uint32_t height, bool on) {
  SDL_GPUTextureCreateInfo info{};
  info.type = SDL_GPU_TEXTURETYPE_2D;
  info.format = on ? format : SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM;
  info.usage = SDL_GPU_TEXTUREUSAGE_SAMPLER | (on ? SDL_GPU_TEXTUREUSAGE_COLOR_TARGET : 0);
  info.width = width; info.height = height; info.layer_count_or_depth = 1; info.num_levels = 1;
  return hold(must(SDL_CreateGPUTexture(theGpu(), &info), "A texture"));
}
static void freeTexture(Handle<Texture> texture) { SDL_ReleaseGPUTexture(theGpu(), finish(texture)); }

static SDL_GPUTransferBuffer* roomFor(Uint32 size, bool up) {
  const SDL_GPUTransferBufferCreateInfo info{up ? SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD : SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD, size, 0};
  return must(SDL_CreateGPUTransferBuffer(theGpu(), &info), "Room for the graphics card");
}

/** All that is drawn at once. Null if the card is gone. */
static optional<Handle<Commands>> beginCommands() { auto* c = SDL_AcquireGPUCommandBuffer(theGpu()); return c ? optional(hold(c)) : std::nullopt; }
static bool sendCommands(Handle<Commands> commands) { return SDL_SubmitGPUCommandBuffer(finish(commands)); }

static Handle<SDL_GPUCopyPass> beginCopy(Handle<Commands> commands) { return hold(must(SDL_BeginGPUCopyPass(alive(commands)), "Sending pictures")); }
static void endCopy(Handle<SDL_GPUCopyPass> copy) { SDL_EndGPUCopyPass(finish(copy)); }
/** Rows of a texture, always over its whole width. With `fresh`, what is drawn right now keeps the old ones. */
static void fillTexture(Handle<SDL_GPUCopyPass> copy, Handle<Texture> texture, uint32_t width, uint32_t top, uint32_t rows, Bytes pixels, bool fresh) {
  const size_t size = static_cast<size_t>(width) * rows * 4;
  if (!size || pixels.length < size || size > UINT32_MAX) throw std::invalid_argument("There are not enough pixels for this texture");
  auto* transfer = roomFor(static_cast<Uint32>(size), true);
  std::memcpy(must(SDL_MapGPUTransferBuffer(gpu, transfer, false), "Writing for the graphics card"), pixels.data, size);
  SDL_UnmapGPUTransferBuffer(gpu, transfer);
  const SDL_GPUTextureTransferInfo from{transfer, 0, width, rows};
  SDL_GPUTextureRegion to{};
  to.texture = alive(texture); to.y = top; to.w = width; to.h = rows; to.d = 1;
  SDL_UploadToGPUTexture(alive(copy), &from, &to, fresh);
  // SDL keeps it until the card has read it.
  SDL_ReleaseGPUTransferBuffer(gpu, transfer);
}
/** All quads of a picture, one list after the other. */
static void fillQuads(Handle<SDL_GPUCopyPass> copy, vector<Floats> lists) {
  size_t size = 0;
  for (const auto& l : lists) size += l.length * sizeof(float);
  if (!size) return;
  if (size > UINT32_MAX / 2) throw std::length_error("There is too much to draw");
  if (vertices.size < size) {
    if (vertices.buffer) { SDL_ReleaseGPUBuffer(theGpu(), vertices.buffer); SDL_ReleaseGPUTransferBuffer(gpu, vertices.transfer); vertices = {}; }
    const Uint32 room = std::max<Uint32>(static_cast<Uint32>(size) * 2, 65'536);
    const SDL_GPUBufferCreateInfo info{SDL_GPU_BUFFERUSAGE_VERTEX, room, 0};
    auto* transfer = roomFor(room, true);
    vertices = {must(SDL_CreateGPUBuffer(gpu, &info), "A buffer"), transfer, room};
  }
  auto* to = static_cast<uint8_t*>(must(SDL_MapGPUTransferBuffer(gpu, vertices.transfer, true), "Writing for the graphics card"));
  for (const auto& l : lists) { std::memcpy(to, l.data, l.length * sizeof(float)); to += l.length * sizeof(float); }
  SDL_UnmapGPUTransferBuffer(gpu, vertices.transfer);
  const SDL_GPUTransferBufferLocation from{vertices.transfer, 0};
  const SDL_GPUBufferRegion region{vertices.buffer, 0, static_cast<Uint32>(size)};
  SDL_UploadToGPUBuffer(alive(copy), &from, &region, true);
}

/** Waits for the screen, which sets the pace of the game. `texture` is null while the window is minimized, and all is null if the window is gone. */
static Value windowTexture(Handle<Commands> commands) {
  Texture* texture = nullptr;
  if (!SDL_WaitAndAcquireGPUSwapchainTexture(alive(commands), theWindow(), &texture, nullptr, nullptr)) return null();
  return Object().set("texture", texture ? optional(hold(texture)) : std::nullopt);
}
/** Without a color, it goes on with what is there. */
static Handle<SDL_GPURenderPass> beginDrawing(Handle<Commands> commands, Handle<Texture> on, optional<vector<double>> color) {
  SDL_GPUColorTargetInfo target{};
  target.texture = alive(on);
  target.load_op = color ? SDL_GPU_LOADOP_CLEAR : SDL_GPU_LOADOP_LOAD;
  target.store_op = SDL_GPU_STOREOP_STORE;
  if (color) {
    if (color->size() != 4) throw std::invalid_argument("A color has four parts");
    target.clear_color = {static_cast<float>((*color)[0]), static_cast<float>((*color)[1]), static_cast<float>((*color)[2]), static_cast<float>((*color)[3])};
  }
  return hold(must(SDL_BeginGPURenderPass(alive(commands), &target, 1, nullptr), "Drawing"));
}
static void endDrawing(Handle<SDL_GPURenderPass> pass) { SDL_EndGPURenderPass(finish(pass)); }
/** For the list that starts at this number among all quads. */
static void useList(Handle<Commands> commands, Handle<SDL_GPURenderPass> pass, Floats view, double start) {
  const auto size = static_cast<Uint32>(view.length * sizeof(float));
  SDL_PushGPUVertexUniformData(alive(commands), 0, view.data, size);
  SDL_PushGPUFragmentUniformData(alive(commands), 0, view.data, size);
  if (!(start >= 0 && start * sizeof(float) < vertices.size)) throw std::invalid_argument("There are no quads there");
  const SDL_GPUBufferBinding from{vertices.buffer, static_cast<Uint32>(start * sizeof(float))};
  SDL_BindGPUVertexBuffers(alive(pass), 0, &from, 1);
}
static void usePipeline(Handle<SDL_GPURenderPass> pass, Handle<Pipeline> pipeline) { SDL_BindGPUGraphicsPipeline(alive(pass), alive(pipeline)); }
static void drawQuads(Handle<SDL_GPURenderPass> pass, Handle<Texture> picture, Handle<Texture> atlas, Handle<Texture> mask, uint32_t count, uint32_t first) {
  const SDL_GPUTextureSamplerBinding textures[TEXTURES]{{alive(picture), sampler}, {alive(atlas), sampler}, {alive(mask), sampler}};
  SDL_BindGPUFragmentSamplers(alive(pass), 0, textures, TEXTURES);
  SDL_DrawGPUPrimitives(alive(pass), 4, count, 0, first);
}

/** Sends the commands, and waits until this texture is drawn. Gives its pixels. */
static Value readTexture(Handle<Commands> commands, Handle<Texture> texture, uint32_t width, uint32_t height) {
  const size_t size = static_cast<size_t>(width) * height * 4;
  if (!size || size > UINT32_MAX) throw std::invalid_argument("This picture has no size that can be read");
  const std::unique_ptr<SDL_GPUTransferBuffer, void (*)(SDL_GPUTransferBuffer*)> transfer(roomFor(static_cast<Uint32>(size), false), [](SDL_GPUTransferBuffer* t) { SDL_ReleaseGPUTransferBuffer(gpu, t); });
  auto* copy = must(SDL_BeginGPUCopyPass(alive(commands)), "Reading the picture");
  SDL_GPUTextureRegion from{};
  from.texture = alive(texture); from.w = width; from.h = height; from.d = 1;
  const SDL_GPUTextureTransferInfo to{transfer.get(), 0, width, height};
  SDL_DownloadFromGPUTexture(copy, &from, &to);
  SDL_EndGPUCopyPass(copy);
  auto* fence = must(SDL_SubmitGPUCommandBufferAndAcquireFence(finish(commands)), "Reading the picture");
  SDL_WaitForGPUFences(gpu, true, &fence, 1);
  SDL_ReleaseGPUFence(gpu, fence);
  uint8_t* out;
  const Value made = pixels(size, &out);
  std::memcpy(out, must(SDL_MapGPUTransferBuffer(gpu, transfer.get(), false), "Reading the picture"), size);
  SDL_UnmapGPUTransferBuffer(gpu, transfer.get());
  if (format == SDL_GPU_TEXTUREFORMAT_B8G8R8A8_UNORM) for (size_t i = 0; i < size; i += 4) std::swap(out[i], out[i + 2]);
  return made;
}

/** Says which code this was built from, see `build.ts`. `volatile` keeps the text in one piece, so that a test finds it. */
static const char* volatile source = SOURCE;

NAPI_MODULE_INIT() {
  js::env = env;
#define ADD(name) add(exports, #name, name)
  try {
    ok(NAPI(napi_set_named_property)(env, exports, "source", Type<string>::to(source)));
    ADD(openWindow); ADD(closeWindow); ADD(showWindow); ADD(writing); ADD(minimized); ADD(focused); ADD(density); ADD(windowSize); ADD(safeArea); ADD(resizeWindow); ADD(smallest); ADD(fitWindow);
    ADD(fullscreen); ADD(lockMouse); ADD(display); ADD(displays); ADD(setIcon); ADD(cursorOf); ADD(cursorPicture); ADD(showCursor); ADD(freeCursor); ADD(next);
    ADD(clipboard); ADD(setClipboard); ADD(openLink); ADD(picturesFolder);
    ADD(startGamepads); ADD(gamepads); ADD(openGamepad); ADD(closeGamepad); ADD(gamepadButtons); ADD(gamepadAxes); ADD(rumble);
    ADD(openSound); ADD(queued); ADD(play); ADD(heard); ADD(closeSound); ADD(decode);
    ADD(openFont); ADD(makeBold); ADD(hasShapes); ADD(hasLetter); ADD(fontHeight); ADD(textWidth); ADD(letterReach); ADD(drawText);
    ADD(complain); ADD(startGpu); ADD(stopGpu); ADD(makeHalf); ADD(makePipeline); ADD(makeTexture); ADD(freeTexture); ADD(beginCommands); ADD(sendCommands); ADD(beginCopy); ADD(endCopy);
    ADD(fillTexture); ADD(fillQuads); ADD(windowTexture); ADD(beginDrawing); ADD(endDrawing); ADD(useList); ADD(usePipeline); ADD(drawQuads); ADD(readTexture);
#ifdef _WIN32
    ADD(openTrack); ADD(trackFormat); ADD(nextPiece); ADD(pieceBytes); ADD(seekTrack); ADD(closeTrack);
#endif
  } catch (const std::exception& error) { NAPI(napi_throw_error)(env, nullptr, error.what()); }
  return exports;
}
