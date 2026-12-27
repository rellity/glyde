// Between C++ and TypeScript, through Node-API, which is stable. A plain C++ function becomes one for TypeScript with `add("name", function)`:
// the types of its arguments are read from the function itself, and checked with every call.
#pragma once
#ifndef NAPI_VERSION
#define NAPI_VERSION 8
#endif
#include <node_api.h>
#include <cmath>
#include <cstdint>
#include <limits>
#include <optional>
#include <stdexcept>
#include <string>
#include <tuple>
#include <type_traits>
#include <vector>

#ifdef _WIN32
#include <windows.h>
// The program that loads us has these functions, and every game has another name. So they are looked up, and not linked.
#define NAPI(f) (reinterpret_cast<decltype(&f)>([] { static void* at = reinterpret_cast<void*>(GetProcAddress(GetModuleHandleW(nullptr), #f)); return at; }()))
#else
#define NAPI(f) f
#endif

namespace js {
using Value = napi_value;
inline thread_local napi_env env;

struct Thrown {}; // an error of JavaScript is on its way already
inline void ok(napi_status status) {
  if (status == napi_ok) return;
  bool waiting = false;
  NAPI(napi_is_exception_pending)(env, &waiting);
  if (waiting) throw Thrown{};
  throw std::runtime_error("Node-API said no (" + std::to_string(status) + ")");
}
[[noreturn]] inline void wrong(const char* wanted) { throw std::invalid_argument(std::string("This has to be ") + wanted); }

/** Memory of a typed array. It is only good until the call returns. */
template <class T> struct List { T* data; size_t length; };
using Bytes = List<uint8_t>;
using Floats = List<float>;

/** Something of SDL that TypeScript holds. It knows what it is, and whether it is gone. */
struct Box { const void* kind; void* at; unsigned life; };
template <class T> inline const char kind = 0;
/** What belongs to the graphics card dies with it. This counts how often that has happened. */
inline unsigned life = 0;
template <class T> struct Handle {
  Box* box = nullptr;
  T* get() const {
    if (!box->at) throw std::invalid_argument("This was released already");
    return static_cast<T*>(box->at);
  }
  operator T*() const { return get(); }
  T* take() { T* at = get(); box->at = nullptr; return at; }
};
template <class T> Handle<T> hold(T* at) { return {new Box{&kind<T>, at, life}}; }

inline Value null() { Value v; ok(NAPI(napi_get_null)(env, &v)); return v; }
inline napi_valuetype typeOf(Value v) { napi_valuetype t; ok(NAPI(napi_typeof)(env, v, &t)); return t; }

template <class T> struct Type;
template <> struct Type<double> {
  static double from(Value v) { double n; if (NAPI(napi_get_value_double)(env, v, &n) != napi_ok) wrong("a number"); return n; }
  static Value to(double n) { Value v; ok(NAPI(napi_create_double)(env, n, &v)); return v; }
};
template <> struct Type<float> {
  static float from(Value v) { return static_cast<float>(Type<double>::from(v)); }
  static Value to(float n) { return Type<double>::to(n); }
};
template <class T> struct Whole {
  static T from(Value v) {
    const double n = Type<double>::from(v);
    if (!(n >= static_cast<double>(std::numeric_limits<T>::min()) && n <= static_cast<double>(std::numeric_limits<T>::max())) || n != std::floor(n)) wrong("a whole number that is not too large");
    return static_cast<T>(n);
  }
  static Value to(T n) { return Type<double>::to(static_cast<double>(n)); }
};
template <> struct Type<int> : Whole<int> {};
template <> struct Type<uint32_t> : Whole<uint32_t> {};
template <> struct Type<bool> {
  static bool from(Value v) { bool b; if (NAPI(napi_get_value_bool)(env, v, &b) != napi_ok) wrong("true or false"); return b; }
  static Value to(bool b) { Value v; ok(NAPI(napi_get_boolean)(env, b, &v)); return v; }
};
template <> struct Type<std::string> {
  static std::string from(Value v) {
    size_t n = 0;
    if (NAPI(napi_get_value_string_utf8)(env, v, nullptr, 0, &n) != napi_ok) wrong("a text");
    std::string s(n, '\0');
    ok(NAPI(napi_get_value_string_utf8)(env, v, s.data(), n + 1, &n));
    return s;
  }
  static Value to(const std::string& s) { Value v; ok(NAPI(napi_create_string_utf8)(env, s.data(), s.size(), &v)); return v; }
};
template <> struct Type<Value> { static Value from(Value v) { return v; } static Value to(Value v) { return v; } };
template <> struct Type<Bytes> {
  static Bytes from(Value v) {
    bool is = false;
    ok(NAPI(napi_is_typedarray)(env, v, &is));
    if (!is) wrong("a list of bytes");
    napi_typedarray_type type; size_t n; void* at; Value buffer; size_t offset;
    ok(NAPI(napi_get_typedarray_info)(env, v, &type, &n, &at, &buffer, &offset));
    if (type != napi_uint8_array && type != napi_uint8_clamped_array) wrong("a list of bytes");
    return {static_cast<uint8_t*>(at), n};
  }
};
template <> struct Type<Floats> {
  static Floats from(Value v) {
    bool is = false;
    ok(NAPI(napi_is_typedarray)(env, v, &is));
    if (!is) wrong("a Float32Array");
    napi_typedarray_type type; size_t n; void* at; Value buffer; size_t offset;
    ok(NAPI(napi_get_typedarray_info)(env, v, &type, &n, &at, &buffer, &offset));
    if (type != napi_float32_array) wrong("a Float32Array");
    return {static_cast<float*>(at), n};
  }
};
template <class T> struct Type<Handle<T>> {
  static Handle<T> from(Value v) {
    void* at = nullptr;
    if (typeOf(v) != napi_external || NAPI(napi_get_value_external)(env, v, &at) != napi_ok || static_cast<Box*>(at)->kind != &kind<T>) wrong("another kind of handle");
    return {static_cast<Box*>(at)};
  }
  static Value to(Handle<T> h) {
    Value v;
    ok(NAPI(napi_create_external)(env, h.box, [](napi_env, void* box, void*) { delete static_cast<Box*>(box); }, nullptr, &v));
    return v;
  }
};
template <class T> struct Type<std::optional<T>> {
  static std::optional<T> from(Value v) { const auto t = typeOf(v); return t == napi_null || t == napi_undefined ? std::nullopt : std::optional<T>(Type<T>::from(v)); }
  static Value to(const std::optional<T>& o) { return o ? Type<T>::to(*o) : null(); }
};
template <class T> struct Type<std::vector<T>> {
  static std::vector<T> from(Value v) {
    uint32_t n = 0;
    if (NAPI(napi_get_array_length)(env, v, &n) != napi_ok) wrong("a list");
    std::vector<T> out;
    out.reserve(n);
    for (uint32_t i = 0; i < n; i++) { Value one; ok(NAPI(napi_get_element)(env, v, i, &one)); out.push_back(Type<T>::from(one)); }
    return out;
  }
  static Value to(const std::vector<T>& list) {
    Value v;
    ok(NAPI(napi_create_array_with_length)(env, list.size(), &v));
    for (uint32_t i = 0; i < list.size(); i++) ok(NAPI(napi_set_element)(env, v, i, Type<T>::to(list[i])));
    return v;
  }
};

/** A new object: `Object().set("width", 3)`. */
struct Object {
  Value value;
  Object() { ok(NAPI(napi_create_object)(env, &value)); }
  template <class T> Object& set(const char* name, const T& v) { ok(NAPI(napi_set_named_property)(env, value, name, Type<T>::to(v))); return *this; }
  operator Value() const { return value; }
};
/** New memory that belongs to JavaScript. */
template <class T> Value array(napi_typedarray_type type, size_t length, T** data) {
  Value buffer, v; void* at;
  ok(NAPI(napi_create_arraybuffer)(env, length * sizeof(T), &at, &buffer));
  ok(NAPI(napi_create_typedarray)(env, type, length, buffer, 0, &v));
  *data = static_cast<T*>(at);
  return v;
}
inline Value bytes(size_t n, uint8_t** data) { return array(napi_uint8_array, n, data); }
inline Value pixels(size_t n, uint8_t** data) { return array(napi_uint8_clamped_array, n, data); }
inline Value floats(size_t n, float** data) { return array(napi_float32_array, n, data); }

template <class R, class... A, size_t... I> Value call(R (*f)(A...), Value* given, std::index_sequence<I...>) {
  std::tuple<std::decay_t<A>...> args{Type<std::decay_t<A>>::from(given[I])...};
  if constexpr (std::is_void_v<R>) { f(std::get<I>(args)...); return nullptr; }
  else return Type<R>::to(f(std::get<I>(args)...));
}
template <class R, class... A> void add(Value exports, const char* name, R (*f)(A...)) {
  struct Entry { R (*f)(A...); const char* name; };
  Value made;
  const auto run = [](napi_env e, napi_callback_info info) -> Value {
    env = e;
    Value given[sizeof...(A) + 1]; size_t n = sizeof...(A); void* data;
    NAPI(napi_get_cb_info)(e, info, &n, given, nullptr, &data);
    const auto* entry = static_cast<Entry*>(data);
    // What is missing is `undefined`, which only fits what can be left out.
    try { return call(entry->f, given, std::index_sequence_for<A...>{}); }
    catch (const Thrown&) {}
    catch (const std::invalid_argument& error) { NAPI(napi_throw_type_error)(e, nullptr, (std::string(entry->name) + ": " + error.what()).c_str()); }
    catch (const std::exception& error) { NAPI(napi_throw_error)(e, nullptr, error.what()); }
    return nullptr;
  };
  ok(NAPI(napi_create_function)(env, name, NAPI_AUTO_LENGTH, run, new Entry{f, name}, &made));
  ok(NAPI(napi_set_named_property)(env, exports, name, made));
}
} // namespace js
