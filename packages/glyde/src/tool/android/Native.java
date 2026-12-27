package glyde;

import android.content.ContentValues;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.window.OnBackInvokedDispatcher;
import java.io.IOException;
import java.io.OutputStream;
import org.libsdl.app.SDLActivity;

/** A game that needs no browser. SDL does nearly everything, and starts libglyde.so, which has the game played by Hermes. */
public class Native extends SDLActivity {
    @Override
    protected String[] getLibraries() { return new String[] { "glyde" }; }

    /** The interface of a game goes deep, and SDL's own thread has little room for that. */
    @Override
    protected void main() {
        Thread game = new Thread(null, () -> {
            nativeInitMainThread();
            super.main();
        }, "game", 16L << 20);
        game.start();
        try { game.join(); } catch (InterruptedException ended) { }
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (mLayout == null) return;
        // The picture goes everywhere, also behind the camera. The game hears of the hole, and keeps its interface out of it.
        WindowManager.LayoutParams how = getWindow().getAttributes();
        how.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        getWindow().setAttributes(how);
        getWindow().setDecorFitsSystemWindows(false);
        // Or Android moves everything down as well, because the field that SDL hides for writing is behind the camera.
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        mLayout.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets hole = insets.getInsets(WindowInsets.Type.displayCutout());
            // Above the keyboard.
            view.setPadding(0, 0, 0, insets.getInsets(WindowInsets.Type.ime()).bottom);
            onNativeInsetsChanged(hole.left, hole.right, hole.top, hole.bottom);
            return WindowInsets.CONSUMED;
        });
        hideBars();
        // Newer versions of Android say it here, and not as a key any more.
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> {
            onNativeKeyDown(KeyEvent.KEYCODE_BACK);
            onNativeKeyUp(KeyEvent.KEYCODE_BACK);
        });
    }

    /** The clock and the buttons of the phone. Swiping from the edge shows them for a moment. */
    private void hideBars() {
        WindowInsetsController bars = getWindow().getInsetsController();
        if (bars == null) return;
        bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsets.Type.systemBars());
    }

    /** Dialogs and other apps bring them back. */
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }

    /** The manifest says how the phone has to be held. */
    @Override
    public void setOrientationBis(int width, int height, boolean resizable, String hint) { }

    /** Next to the photos of the player. Called by phone.h. */
    public String savePicture(String name, byte[] png) {
        String folder = "Pictures/" + getApplicationInfo().loadLabel(getPackageManager()).toString().replaceAll("[^\\p{L}\\p{N} _-]", "");
        ContentValues about = new ContentValues();
        about.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        about.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
        about.put(MediaStore.MediaColumns.RELATIVE_PATH, folder);
        Uri place = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, about);
        if (place == null) return null;
        try (OutputStream out = getContentResolver().openOutputStream(place)) {
            out.write(png);
            return folder + "/" + name;
        } catch (IOException full) {
            getContentResolver().delete(place, null, null);
            return null;
        }
    }
}
