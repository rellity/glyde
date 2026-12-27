// The program around a game where there is no Bun: an app for Android. It starts Hermes, gives it the functions of `system.cpp` and
// `phone.h`, and lets the game do what is due, again and again.

#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <hermes/Public/RuntimeConfig.h>
#include <hermes/VM/Runtime.h>
#include <memory>
#include <napi/hermes_napi.h>
#include "phone.h"

/** In `system.cpp`. */
extern "C" napi_value napi_register_module_v1(napi_env env, napi_value exports);

/** Says what went wrong, if something did. `fatal`: also to the player, who would otherwise see only black. */
static bool trouble(napi_env env, bool fatal = false) {
  bool is = false;
  napi_is_exception_pending(env, &is);
  if (!is) return false;
  napi_value error, text;
  napi_get_and_clear_last_exception(env, &error);
  if (napi_get_named_property(env, error, "stack", &text) != napi_ok || js::typeOf(text) != napi_string) napi_coerce_to_string(env, error, &text);
  js::env = env;
  const auto what = js::Type<std::string>::from(text);
  SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "%s", what.c_str());
  if (fatal) SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "The game could not start", what.c_str(), nullptr);
  return true;
}

static int play(const char* file) {
  using namespace hermes;
  size_t length = 0;
  void* code = SDL_LoadFile(file, &length);
  if (!code) { SDL_LogCritical(SDL_LOG_CATEGORY_APPLICATION, "The game has no code: %s", SDL_GetError()); return 1; }
  auto runtime = vm::Runtime::create(vm::RuntimeConfig::Builder().withMicrotaskQueue(true).withEnableJIT(true).withGCConfig(vm::GCConfig::Builder().withMaxHeapSize(1u << 30).build()).build());
  napi_env env = js::env = hermes_napi_create_env(&*runtime);
  napi_handle_scope all;
  napi_open_handle_scope(env, &all);
  napi_value world, given, turn, none, result;
  napi_get_global(env, &world);
  napi_get_undefined(env, &none);
  napi_create_object(env, &given);
  napi_register_module_v1(env, given);
  phone::addAll(given);
  napi_set_named_property(env, world, "glydeSystem", given);

  hermes_run_script_flags how{};
  how.struct_size = sizeof how;
  how.persistent = true;
  how.strict = true;
  how.compiler_mode = hermes_compiler_ir;
  static const uint8_t mark[] = {0xc6, 0x1f, 0xbc, 0x03};
  const auto* data = static_cast<const uint8_t*>(code);
  // The code stays for as long as the program runs.
  const double before = phone::now();
  const napi_status status = length > 4 && !std::memcmp(code, mark, 4) ? hermes_run_bytecode(env, data, length, nullptr, nullptr, "game", nullptr, &result)
                                                                      : hermes_run_script(env, data, length + 1, nullptr, nullptr, "game", &how, &result);
  if (trouble(env, true) || status != napi_ok) return 1;
  SDL_LogInfo(SDL_LOG_CATEGORY_APPLICATION, "The code of the game took %.0f ms", phone::now() - before);
  napi_get_named_property(env, world, "glydeTurn", &turn);
  while (!phone::ended) {
    napi_handle_scope one;
    napi_open_handle_scope(env, &one);
    runtime->drainJobs();
    trouble(env);
    double wait = 0;
    if (napi_call_function(env, none, turn, 0, nullptr, &result) == napi_ok) napi_get_value_double(env, result, &wait);
    trouble(env);
    runtime->drainJobs();
    trouble(env);
    napi_close_handle_scope(env, one);
    if (wait > 0 && !phone::ended) SDL_DelayNS(static_cast<Uint64>(wait * 1e6));
  }
  // Without cleaning up: the system does that faster.
  SDL_Quit();
  return 0;
}

int main(int count, char** given) {
  // Every message of the game, also in what is for players.
  SDL_SetLogPriority(SDL_LOG_CATEGORY_APPLICATION, SDL_LOG_PRIORITY_VERBOSE);
  return play(count > 1 ? given[1] : "game.js");
}
