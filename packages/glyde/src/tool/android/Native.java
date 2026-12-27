package glyde;

import android.content.ContentValues;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.WindowInsets;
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
        // Beside a hole for the camera, not under it, and above the keyboard.
        mLayout.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets hole = insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(hole.left, hole.top, hole.right, hole.bottom);
            return WindowInsets.CONSUMED;
        });
        setWindowStyle(true);
        // Newer versions of Android say it here, and not as a key any more.
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> {
            onNativeKeyDown(KeyEvent.KEYCODE_BACK);
            onNativeKeyUp(KeyEvent.KEYCODE_BACK);
        });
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
