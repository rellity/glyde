package glyde;
import org.libsdl.app.SDLActivity;
/** Bun needs more stack than SDL's own thread has. */
public class Try extends SDLActivity {
  @Override protected String[] getLibraries() { return new String[] { "SDL3", "host" }; }
  @Override protected String getMainSharedObject() { return getContext().getApplicationInfo().nativeLibraryDir + "/libhost.so"; }
  @Override protected String getMainFunction() { return "SDL_main"; }
  @Override protected void main() {
    Thread t = new Thread(null, () -> { nativeInitMainThread(); super.main(); }, "bun", 64L << 20);
    t.start();
    try { t.join(); } catch (InterruptedException e) {}
  }
}
