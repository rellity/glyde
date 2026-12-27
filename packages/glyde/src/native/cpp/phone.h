// What Bun does for a game on Windows, and what nobody does where it runs in Hermes: files and pictures. For `../os.hermes.ts`.
#pragma once
#include <SDL3/SDL.h>
#include <cmath>
#include <cstring>
#include <memory>
#include <string>
#include <vector>
#include "js.h"
#ifdef SDL_PLATFORM_ANDROID
#include <jni.h>
#endif

namespace phone {
using namespace js;
using std::string;
using std::vector;
[[noreturn]] inline void fail(const string& what) { throw std::runtime_error(what + ": " + SDL_GetError()); }

inline bool ended = false;
inline void end() { ended = true; }
inline double now() { return static_cast<double>(SDL_GetTicksNS()) / 1e6; }
inline void log(string level, string text) {
  SDL_LogMessage(SDL_LOG_CATEGORY_APPLICATION, level == "error" ? SDL_LOG_PRIORITY_ERROR : level == "warn" ? SDL_LOG_PRIORITY_WARN : SDL_LOG_PRIORITY_INFO, "%s", text.c_str());
}
inline string setting(string name) { const char* v = SDL_getenv(name.c_str()); return v ? v : ""; }
inline string homeFolder() {
#ifdef SDL_PLATFORM_ANDROID
  const char* at = SDL_GetAndroidInternalStoragePath();
  return at ? at : ".";
#else
  const string home = setting("GLYDE_HOME");
  return home.empty() ? "." : home;
#endif
}

inline Value readFile(string path) {
  SDL_IOStream* io = SDL_IOFromFile(path.c_str(), "rb");
  if (!io) return null();
  size_t length = 0;
  void* data = SDL_LoadFile_IO(io, &length, true);
  if (!data) fail("The file " + path + " cannot be read");
  uint8_t* to;
  const Value all = bytes(length, &to);
  std::memcpy(to, data, length);
  SDL_free(data);
  return all;
}
inline Value readPart(string path, double at, int length) {
  const std::unique_ptr<SDL_IOStream, bool (*)(SDL_IOStream*)> io(SDL_IOFromFile(path.c_str(), "rb"), SDL_CloseIO);
  if (!io || length < 0) fail("The file " + path + " cannot be read");
  vector<uint8_t> part(static_cast<size_t>(length));
  size_t got = 0;
  if (SDL_SeekIO(io.get(), static_cast<Sint64>(at), SDL_IO_SEEK_SET) >= 0) got = SDL_ReadIO(io.get(), part.data(), part.size());
  uint8_t* to;
  const Value all = bytes(got, &to);
  std::memcpy(to, part.data(), got);
  return all;
}
/** Written next to it first, so that a crash cannot leave half a file. */
inline void writeFile(string path, Bytes data) {
  const string folder = path.substr(0, path.find_last_of('/')), half = path + "~";
  // SDL makes those above it as well.
  if (!folder.empty() && folder != path && !SDL_CreateDirectory(folder.c_str())) fail("The folder " + folder + " cannot be made");
  if (!SDL_SaveFile(half.c_str(), data.data, data.length) || !SDL_RenamePath(half.c_str(), path.c_str())) fail("The file " + path + " cannot be written");
}
inline void removeFile(string path) { if (SDL_GetPathInfo(path.c_str(), nullptr) && !SDL_RemovePath(path.c_str())) fail("The file " + path + " cannot be removed"); }
/** Also what is in the folders inside of it, with a / in the name. Nothing if there is no such folder. */
inline vector<Value> listFolder(string path) {
  vector<Value> out;
  int n = 0;
  const std::unique_ptr<char*, void (*)(void*)> names(SDL_GlobDirectory(path.c_str(), nullptr, static_cast<SDL_GlobFlags>(0), &n), SDL_free);
  for (int i = 0; names && i < n; i++) {
    const string name = names.get()[i];
    SDL_PathInfo info;
    if (!SDL_GetPathInfo((path + "/" + name).c_str(), &info)) continue;
    out.push_back(Object().set("name", name).set("folder", info.type == SDL_PATHTYPE_DIRECTORY).set("size", static_cast<double>(info.size)).set("changed", static_cast<double>(info.modify_time) / 1e6));
  }
  return out;
}

using Surface = std::unique_ptr<SDL_Surface, void (*)(SDL_Surface*)>;
/** A PNG file, with colors that are multiplied with their alpha. */
inline Value readPicture(Bytes file) {
  const Surface any(SDL_LoadPNG_IO(SDL_IOFromConstMem(file.data, file.length), true), SDL_DestroySurface);
  if (!any) fail("Not a PNG file. Native builds load PNG images only");
  const Surface s(SDL_ConvertSurface(any.get(), SDL_PIXELFORMAT_RGBA32), SDL_DestroySurface);
  if (!s) fail("The picture cannot be read");
  uint8_t* to;
  const Value all = pixels(static_cast<size_t>(s->w) * s->h * 4, &to);
  for (int y = 0; y < s->h; y++) {
    const uint8_t* from = static_cast<uint8_t*>(s->pixels) + static_cast<size_t>(y) * s->pitch;
    for (int x = 0; x < s->w; x++, from += 4, to += 4) {
      const int a = from[3];
      for (int i = 0; i < 3; i++) to[i] = static_cast<uint8_t>((from[i] * a * 2 + 255) / 510);
      to[3] = static_cast<uint8_t>(a);
    }
  }
  return Object().set("width", s->w).set("height", s->h).set("pixels", all);
}
inline Value writePicture(int width, int height, Bytes from) {
  if (width < 1 || height < 1 || from.length != static_cast<size_t>(width) * height * 4) throw std::invalid_argument("The picture has another size");
  const Surface s(SDL_CreateSurfaceFrom(width, height, SDL_PIXELFORMAT_RGBA32, from.data, width * 4), SDL_DestroySurface);
  SDL_IOStream* io = SDL_IOFromDynamicMem();
  if (!s || !io || !SDL_SavePNG_IO(s.get(), io, false)) fail("The picture cannot be written");
  const auto length = static_cast<size_t>(SDL_TellIO(io));
  uint8_t* to;
  const Value all = bytes(length, &to);
  SDL_SeekIO(io, 0, SDL_IO_SEEK_SET);
  SDL_ReadIO(io, to, length);
  SDL_CloseIO(io);
  return all;
}

/** `Native.java` puts it next to the photos of the player. */
inline string savePicture(string name, Bytes png) {
#ifdef SDL_PLATFORM_ANDROID
  auto* java = static_cast<JNIEnv*>(SDL_GetAndroidJNIEnv());
  auto game = static_cast<jobject>(SDL_GetAndroidActivity());
  const jclass type = java->GetObjectClass(game);
  const jmethodID save = java->GetMethodID(type, "savePicture", "(Ljava/lang/String;[B)Ljava/lang/String;");
  const jstring as = java->NewStringUTF(name.c_str());
  const jbyteArray data = java->NewByteArray(static_cast<jsize>(png.length));
  java->SetByteArrayRegion(data, 0, static_cast<jsize>(png.length), reinterpret_cast<const jbyte*>(png.data));
  const auto at = static_cast<jstring>(java->CallObjectMethod(game, save, as, data));
  string where;
  if (java->ExceptionCheck()) java->ExceptionClear();
  else if (at) { const char* text = java->GetStringUTFChars(at, nullptr); where = text; java->ReleaseStringUTFChars(at, text); java->DeleteLocalRef(at); }
  for (const jobject one : {static_cast<jobject>(data), static_cast<jobject>(as), static_cast<jobject>(type), game}) java->DeleteLocalRef(one);
  if (where.empty()) throw std::runtime_error("The picture could not be saved");
  return where;
#else
  writeFile(homeFolder() + "/" + name, png);
  return homeFolder() + "/" + name;
#endif
}

inline void addAll(Value to) {
  add(to, "log", log); add(to, "now", now); add(to, "homeFolder", homeFolder); add(to, "setting", setting); add(to, "end", end);
  add(to, "readFile", readFile); add(to, "readPart", readPart); add(to, "writeFile", writeFile); add(to, "removeFile", removeFile); add(to, "listFolder", listFolder);
  add(to, "savePicture", savePicture); add(to, "readPicture", readPicture); add(to, "writePicture", writePicture);
}
} // namespace phone
