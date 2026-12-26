// What SDL does not have: films, which Media Foundation reads, and the compiler for shaders that Direct3D 12 needs. Both are part of Windows.
#pragma once
#include "js.h"
#ifndef _WIN32
inline std::vector<uint8_t> compileShader(const std::string&, const std::string&, bool) { throw std::logic_error("Only Windows has Direct3D 12"); }
#else
#include <initguid.h>
#include <windows.h>
#include <d3dcompiler.h>
#include <mfapi.h>
#include <mferror.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <propvarutil.h>
#include <shlwapi.h>
#include <memory>

// The headers of mingw do not have it.
extern "C" HRESULT WINAPI MFCreateMFByteStreamOnStream(IStream*, IMFByteStream**);

/** Lets go of what Windows gave us. */
struct Release { void operator()(IUnknown* p) const { if (p) p->Release(); } };
template <class T> using Com = std::unique_ptr<T, Release>;

/** Loaded only when it is needed: editions of Windows without media features lack some of these, and still have to run the game. */
template <class F> F* systemFunction(const wchar_t* library, const char* name) {
  const HMODULE at = LoadLibraryExW(library, nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
  auto* f = at ? reinterpret_cast<F*>(reinterpret_cast<void*>(GetProcAddress(at, name))) : nullptr;
  if (!f) throw std::runtime_error(std::string("This Windows has no ") + name);
  return f;
}
#define SYSTEM(library, name) ([] { static auto* f = systemFunction<decltype(name)>(L##library, #name); return f; }())

inline void check(HRESULT code, const char* what) {
  if (SUCCEEDED(code)) return;
  char hex[16];
  snprintf(hex, sizeof hex, "0x%08lx", static_cast<unsigned long>(code));
  throw std::runtime_error(std::string(what) + " failed: " + hex);
}

inline std::vector<uint8_t> compileShader(const std::string& code, const std::string& entry, bool forPixels) {
  ID3DBlob *made = nullptr, *said = nullptr;
  const HRESULT result = SYSTEM("d3dcompiler_47.dll", D3DCompile)(code.data(), code.size(), nullptr, nullptr, nullptr, entry.c_str(), forPixels ? "ps_5_1" : "vs_5_1", D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &made, &said);
  const Com<ID3DBlob> program(made), words(said);
  if (FAILED(result)) throw std::runtime_error("[glyde] Shader error: " + (words ? std::string(static_cast<const char*>(words->GetBufferPointer()), words->GetBufferSize()) : std::to_string(result)));
  const auto* at = static_cast<const uint8_t*>(program->GetBufferPointer());
  return {at, at + program->GetBufferSize()};
}

/** One track of a film. */
struct Track { Com<IMFSourceReader> reader; DWORD stream; };
/** Windows counts time in these. */
constexpr double TICKS = 10'000'000;

/** Null if the film has no such track. */
inline std::optional<js::Handle<Track>> openTrack(js::Bytes file, bool pictures) {
  static const HRESULT started = SYSTEM("mfplat.dll", MFStartup)(MF_VERSION, MFSTARTUP_FULL);
  check(started, "Starting Media Foundation");
  // It has a copy of its own of the file.
  const Com<IStream> memory(SHCreateMemStream(file.data, static_cast<UINT>(file.length)));
  if (!memory) throw std::bad_alloc();
  IMFByteStream* stream = nullptr;
  check(SYSTEM("mfplat.dll", MFCreateMFByteStreamOnStream)(memory.get(), &stream), "Reading a film");
  const Com<IMFByteStream> bytes(stream);
  IMFSourceReader* reader = nullptr;
  check(SYSTEM("mfreadwrite.dll", MFCreateSourceReaderFromByteStream)(bytes.get(), nullptr, &reader), "Reading a film");
  auto track = std::make_unique<Track>(Track{Com<IMFSourceReader>(reader), static_cast<DWORD>(pictures ? MF_SOURCE_READER_FIRST_VIDEO_STREAM : MF_SOURCE_READER_FIRST_AUDIO_STREAM)});
  // The other tracks would collect in memory.
  check(reader->SetStreamSelection(static_cast<DWORD>(MF_SOURCE_READER_ALL_STREAMS), FALSE), "Choosing a track");
  if (reader->SetStreamSelection(track->stream, TRUE) == MF_E_INVALIDSTREAMNUMBER) return {};
  IMFMediaType* made = nullptr;
  check(SYSTEM("mfplat.dll", MFCreateMediaType)(&made), "Reading a film");
  const Com<IMFMediaType> type(made);
  check(type->SetGUID(MF_MT_MAJOR_TYPE, pictures ? MFMediaType_Video : MFMediaType_Audio), "Reading a film");
  check(type->SetGUID(MF_MT_SUBTYPE, pictures ? MFVideoFormat_NV12 : MFAudioFormat_Float), "Reading a film");
  check(reader->SetCurrentMediaType(track->stream, nullptr, type.get()), "Decoding a film");
  return js::hold(track.release());
}
inline void closeTrack(js::Handle<Track> track) { delete track.take(); }

inline js::Value trackFormat(js::Handle<Track> track) {
  IMFMediaType* made = nullptr;
  check(track.get()->reader->GetCurrentMediaType(track.get()->stream, &made), "The format of a film");
  const Com<IMFMediaType> type(made);
  js::Object out;
  if (track.get()->stream == static_cast<DWORD>(MF_SOURCE_READER_FIRST_AUDIO_STREAM)) {
    UINT32 channels = 0, rate = 0;
    check(type->GetUINT32(MF_MT_AUDIO_NUM_CHANNELS, &channels), "The sound of a film");
    check(type->GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, &rate), "The sound of a film");
    return out.set("channels", channels).set("rate", rate);
  }
  UINT64 size = 0;
  check(type->GetUINT64(MF_MT_FRAME_SIZE, &size), "The size of a film");
  const auto across = static_cast<UINT32>(size >> 32), down = static_cast<UINT32>(size);
  UINT32 stride = 0, matrix = 0;
  if (FAILED(type->GetUINT32(MF_MT_DEFAULT_STRIDE, &stride)) || static_cast<INT32>(stride) <= 0) stride = across;
  type->GetUINT32(MF_MT_YUV_MATRIX, &matrix);
  // The codec wants sizes that can be divided by 16, so there can be rows that nobody should see.
  MFVideoArea area{};
  const bool cut = SUCCEEDED(type->GetBlob(MF_MT_MINIMUM_DISPLAY_APERTURE, reinterpret_cast<UINT8*>(&area), sizeof area, nullptr)) && area.Area.cx > 0;
  PROPVARIANT length;
  PropVariantInit(&length);
  check(track.get()->reader->GetPresentationAttribute(static_cast<DWORD>(MF_SOURCE_READER_MEDIASOURCE), MF_PD_DURATION, &length), "The length of a film");
  return out.set("width", cut ? static_cast<UINT32>(area.Area.cx) : across).set("height", cut ? static_cast<UINT32>(area.Area.cy) : down)
    .set("stride", stride).set("rows", down).set("matrix", matrix).set("seconds", static_cast<double>(length.uhVal.QuadPart) / TICKS);
}

/** The next piece, with its time in seconds, or null at the end. */
inline js::Value nextPiece(js::Handle<Track> track) {
  auto& t = *track.get();
  // Now and then it has nothing yet, and wants to be asked again.
  for (int i = 0; i < 1000; i++) {
    DWORD flags = 0; LONGLONG time = 0; IMFSample* sample = nullptr;
    check(t.reader->ReadSample(t.stream, 0, nullptr, &flags, &time, &sample), "Reading a film");
    if (sample) return js::Object().set("at", static_cast<double>(time) / TICKS).set("piece", js::hold(sample));
    if (flags & (MF_SOURCE_READERF_ERROR | MF_SOURCE_READERF_ENDOFSTREAM)) break;
  }
  return js::null();
}
/** Its bytes, or null to only let go of it. */
inline js::Value pieceBytes(js::Handle<IMFSample> piece, bool wanted) {
  const Com<IMFSample> sample(piece.take());
  if (!wanted) return js::null();
  IMFMediaBuffer* made = nullptr;
  check(sample->ConvertToContiguousBuffer(&made), "A piece of a film");
  const Com<IMFMediaBuffer> buffer(made);
  BYTE* at = nullptr; DWORD size = 0;
  check(buffer->Lock(&at, nullptr, &size), "A piece of a film");
  uint8_t* to;
  js::Value out;
  try { out = js::bytes(size, &to); } catch (...) { buffer->Unlock(); throw; }
  memcpy(to, at, size);
  buffer->Unlock();
  return out;
}
inline void seekTrack(js::Handle<Track> track, double seconds) {
  PROPVARIANT to;
  PropVariantInit(&to);
  to.vt = VT_I8;
  to.hVal.QuadPart = llround(seconds * TICKS);
  check(track.get()->reader->SetCurrentPosition(GUID_NULL, to), "Moving in a film");
}
#endif
