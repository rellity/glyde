# bash make.sh arm64-v8a|x86_64. WORK has what is not in git: `ndk` (r29), `sdl` (the unpacked .aar of SDL 3 for Android),
# `bun-arm` and `bun-x64` (@oven/bun-linux-aarch64-android and @oven/bun-linux-x64-android from npm), and `napi` (node-api-headers from npm).
set -e
cd "$(dirname "$0")"; WORK=${WORK:?where the downloads are}
N=$WORK/ndk/android-ndk-r29/toolchains/llvm/prebuilt/linux-x86_64/bin; T=/opt/android-sdk/build-tools/36.0.0; P=/opt/android-sdk/platforms/android-36/android.jar
NAPI=$WORK/napi/package/include
mkdir -p out/lib/$1 out/classes out/dex assets; cp js/game.js assets/
case $1 in x86_64) C=x86_64; B=bun-x64; L=android.x86_64;; arm64-v8a) C=aarch64; B=bun-arm; L=android.arm64-v8a;; esac
INC=$(find $WORK/sdl/prefab -type d -name SDL3 -path '*include*' | head -1); INC=$(dirname $INC); LIB=$WORK/sdl/prefab/modules/SDL3-shared/libs/$L
cp $WORK/$B/package/bin/bun out/lib/$1/libbun.so; cp $LIB/libSDL3.so out/lib/$1/
CC="$N/$C-linux-android30-clang -O2 -fPIC -shared -fvisibility=hidden -Wl,-z,max-page-size=16384 -I$INC -I$NAPI -L$LIB"
$CC c/host.c -o out/lib/$1/libhost.so -lSDL3 -llog -ldl
mkdir -p out/stub/$1; readelf -W --dyn-syms out/lib/$1/libbun.so | grep -oE "(napi|node_api)_[a-z0-9_]+" | sort -u | sed "s/.*/void &(void) {}/" > out/stub/stub.c
$N/$C-linux-android30-clang -shared -Wno-everything -Wl,-soname,libbun.so out/stub/stub.c -o out/stub/$1/libbun.so
$CC c/tiny.c -o out/lib/$1/libtiny.so -lSDL3 -Lout/stub/$1 -lbun
javac -nowarn --release 11 -cp $P:$WORK/sdl/classes.jar -d out/classes src/glyde/Try.java 2>&1 | grep -v Picked || true
java -cp $T/lib/d8.jar com.android.tools.r8.D8 --release --lib $P --min-api 30 --output out/dex out/classes/glyde/*.class $WORK/sdl/classes.jar 2>&1 | grep -v Picked || true
$T/aapt2 link -o out/raw.apk -I $P --manifest AndroidManifest.xml -A assets --min-sdk-version 30 --target-sdk-version 36
(cd out && zip -q -r raw.apk lib/$1 && cd dex && zip -q ../raw.apk classes.dex)
$T/zipalign -f 16 out/raw.apk out/even.apk
java -cp $T/lib/apksigner.jar com.android.apksigner.ApkSignerTool sign --ks ~/.glyde/android-test.keystore --ks-pass pass:android --out out/try-$1.apk out/even.apk 2>&1 | grep -v Picked || true
ls -la out/*.apk
