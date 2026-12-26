// Starts Bun inside of the app: loads its program as if it were a library, and enters it the way the system would.
#include <android/log.h>
#include <SDL3/SDL.h>
#include <dlfcn.h>
#include <elf.h>
#include <link.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/auxv.h>
#include <unistd.h>
#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "glyde", __VA_ARGS__)
extern char **environ;

static void *listen(void *arg) {
  FILE *f = fdopen((int)(intptr_t)arg, "r"); char line[2000];
  while (fgets(line, sizeof line, f)) LOG("%s", line);
  return NULL;
}
static int find(struct dl_phdr_info *i, size_t n, void *out) {
  if (i->dlpi_name && strstr(i->dlpi_name, "libbun.so")) { *(uintptr_t *)out = i->dlpi_addr; return 1; }
  return 0;
}
__attribute__((noreturn)) static void enter(uintptr_t entry, void *block) {
#if defined(__aarch64__)
  __asm__ volatile("mov sp, %0\n mov x29, #0\n mov x30, #0\n br %1" :: "r"(block), "r"(entry));
#else
  __asm__ volatile("mov %0, %%rsp\n xor %%rbp, %%rbp\n xor %%rdx, %%rdx\n jmp *%1" :: "r"(block), "r"(entry));
#endif
  __builtin_unreachable();
}

__attribute__((visibility("default"))) int SDL_main(int argc, char **argv) {
  int p[2]; pipe(p); dup2(p[1], 1); dup2(p[1], 2); setvbuf(stdout, NULL, _IONBF, 0);
  pthread_t t; pthread_create(&t, NULL, listen, (void *)(intptr_t)p[0]);
  Dl_info me; dladdr((void *)SDL_main, &me);
  char dir[600]; strcpy(dir, me.dli_fname); *strrchr(dir, '/') = 0;
  char bun[700]; snprintf(bun, sizeof bun, "%s/libbun.so", dir);
  char tiny[700]; snprintf(tiny, sizeof tiny, "%s/libtiny.so", dir);
  const char *home = SDL_GetAndroidInternalStoragePath();
  static char js[700]; snprintf(js, sizeof js, "%s/game.js", home);
  size_t size; unlink(js); void *code = SDL_LoadFile("game.js", &size);
  FILE *f = fopen(js, "w"); fwrite(code, 1, size, f); fclose(f);
  setenv("HOME", home, 1); setenv("TMPDIR", home, 1); setenv("TINY", tiny, 1); chdir(home);
  Uint64 t0 = SDL_GetTicks();
  void *lib = dlopen(bun, RTLD_NOW | RTLD_GLOBAL);
  if (!lib) { LOG("dlopen: %s", dlerror()); return 1; }
  uintptr_t base = 0; dl_iterate_phdr(find, &base);
  const ElfW(Ehdr) *head = (const ElfW(Ehdr) *)base;
  LOG("loaded in %d ms, base %lx, entry %lx", (int)(SDL_GetTicks() - t0), (long)base, (long)head->e_entry);
  int n = 0; while (environ[n]) n++;
  // What the system puts on the stack of a new program: how many arguments, the arguments, the environment, and facts about the machine.
  size_t words = 1 + 4 + n + 1 + 2 * 12;
  uintptr_t *block = (uintptr_t *)(((uintptr_t)__builtin_alloca(words * 8 + 32) + 15) & ~(uintptr_t)15), *w = block;
  *w++ = 3; *w++ = (uintptr_t)"bun"; *w++ = (uintptr_t)"run"; *w++ = (uintptr_t)js; *w++ = 0;
  for (int i = 0; i < n; i++) *w++ = (uintptr_t)environ[i];
  *w++ = 0;
  for (int k = 0; k < 6; k++) { static const int keys[] = { AT_PAGESZ, AT_HWCAP, AT_HWCAP2, AT_RANDOM, AT_SYSINFO_EHDR, AT_CLKTCK }; *w++ = keys[k]; *w++ = getauxval(keys[k]); }
  *w++ = 0; *w++ = 0;
  enter(base + head->e_entry, block);
}
