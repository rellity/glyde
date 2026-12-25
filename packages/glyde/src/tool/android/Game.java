package glyde;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.SystemClock;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Collections;
import java.util.Map;
import java.util.TreeMap;

/**
 * Shows the web build of a game, which is in the assets of this app. The page
 * finds this as `glydeApp`. The other side is in web/app.ts.
 */
public class Game extends Activity {
    /** Google keeps this address free for files in apps. Browsers trust https, and WebGPU needs that. */
    private static final String HOME = "https://appassets.androidplatform.net/";
    /** In the order of browsers. 0 stands for the triggers, which are axes here. */
    private static final int[] BUTTONS = {
        KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_BUTTON_X, KeyEvent.KEYCODE_BUTTON_Y,
        KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_L2, KeyEvent.KEYCODE_BUTTON_R2,
        KeyEvent.KEYCODE_BUTTON_SELECT, KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_THUMBL, KeyEvent.KEYCODE_BUTTON_THUMBR,
        KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_BUTTON_MODE,
    };

    private WebView web;
    private FrameLayout frame;
    /** Buttons and then four axes, by the number of the device. */
    private final Map<Integer, float[]> pads = new TreeMap<>();
    private boolean telling = false;
    private long lastGone = -60_000;
    private int gone = 0;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.BLACK);
        setContentView(frame);
        // Beside a hole for the camera, not under it.
        if (Build.VERSION.SDK_INT >= 30) {
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets hole = insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(hole.left, hole.top, hole.right, hole.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        }
        show();
        hideBars();
    }

    private void show() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        // A long touch is part of the game, but not while writing.
        web.setOnLongClickListener((view) -> web.getHitTestResult().getType() != WebView.HitTestResult.EDIT_TEXT_TYPE);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // The game measures its text by itself.
        settings.setTextZoom(100);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web.addJavascriptInterface(new Page(), "glydeApp");
        web.setWebViewClient(new Files());
        web.setWebChromeClient(new Asks());
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.requestFocus();
        web.loadUrl(HOME + "index.html");
    }

    private PermissionRequest asked = null;

    /** The page wants the microphone. Only an app that says so in its manifest can ask the player. */
    private class Asks extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            boolean sound = Arrays.equals(request.getResources(), new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            if (!sound) request.deny();
            else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) request.grant(request.getResources());
            else {
                asked = request;
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, 1);
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] answers) {
        if (asked == null) return;
        if (answers.length > 0 && answers[0] == PackageManager.PERMISSION_GRANTED) asked.grant(asked.getResources());
        else asked.deny();
        asked = null;
    }

    private void sorry() {
        web = null;
        TextView words = new TextView(this);
        words.setText("The game stopped several times. It may help to update \"Android System WebView\" and \"Chrome\" in the Play Store.");
        words.setTextColor(Color.WHITE);
        words.setTextSize(16);
        words.setGravity(Gravity.CENTER);
        words.setPadding(80, 80, 80, 80);
        frame.addView(words, new FrameLayout.LayoutParams(-1, -1));
    }

    /** Answers from the assets. Nothing comes from the network. */
    private class Files extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (!url.startsWith(HOME)) return null;
            String path = request.getUrl().getPath();
            String name = path.substring(path.lastIndexOf('/') + 1);
            try {
                return new WebResourceResponse(type(name), "utf-8", getAssets().open("web" + path));
            } catch (IOException missing) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        }

        private String type(String name) {
            String ending = name.substring(name.lastIndexOf('.') + 1).toLowerCase();
            // Scripts must have the right one.
            if (ending.equals("js")) return "text/javascript";
            String known = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending);
            return known == null ? "application/octet-stream" : known;
        }

        /** Links open in the browser of the player. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request.getUrl().toString().startsWith(HOME)) return false;
            String scheme = String.valueOf(request.getUrl().getScheme());
            if (scheme.equals("https") || scheme.equals("http") || scheme.equals("mailto")) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); } catch (ActivityNotFoundException none) { }
            }
            return true;
        }

        /** Android took the memory of the page away while nobody was looking. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            frame.removeView(web);
            web.destroy();
            pads.clear();
            long now = SystemClock.elapsedRealtime();
            gone = now - lastGone < 60_000 ? gone + 1 : 1;
            lastGone = now;
            // If it happens again and again, starting it once more does not help.
            if (gone < 3) show();
            else sorry();
            return true;
        }
    }

    /** What the page can ask for. These run on another thread. */
    private class Page {
        @JavascriptInterface
        public void quit() { runOnUiThread(Game.this::finishAndRemoveTask); }

        /** Next to the photos of the player. Older versions than Android 10 would need a permission for that. */
        @JavascriptInterface
        public String save(String name, String type, String base64) {
            if (Build.VERSION.SDK_INT < 29) return null;
            String folder = "Pictures/" + getApplicationInfo().loadLabel(getPackageManager()).toString().replaceAll("[^\\p{L}\\p{N} _-]", "");
            ContentValues about = new ContentValues();
            about.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            about.put(MediaStore.MediaColumns.MIME_TYPE, type);
            about.put(MediaStore.MediaColumns.RELATIVE_PATH, folder);
            Uri place = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, about);
            if (place == null) return null;
            try (OutputStream out = getContentResolver().openOutputStream(place)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
                return folder + "/" + name;
            } catch (IOException full) {
                getContentResolver().delete(place, null, null);
                return null;
            }
        }

        @JavascriptInterface
        public void rumble(int pad, float strength, int milliseconds) {
            InputDevice device = InputDevice.getDevice(pad);
            if (device == null) return;
            Vibrator motor = device.getVibrator();
            if (!motor.hasVibrator()) return;
            int force = Math.round(Math.min(1, strength) * 255);
            if (force < 1 || milliseconds < 1) motor.cancel();
            else motor.vibrate(VibrationEffect.createOneShot(milliseconds, force));
        }
    }

    private void run(String code) { if (web != null) web.evaluateJavascript(code, null); }

    /** Like Escape: it opens the menu of the game, and leaves it again. */
    private void back() { run("glydeBack()"); }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { back(); }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        hideBars();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            frame.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    // Gamepads. The page would see some of their buttons as keys, and others not at all.

    private static boolean isPad(int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private float[] pad(int device) {
        float[] state = pads.get(device);
        if (state == null) pads.put(device, state = new float[BUTTONS.length + 4]);
        return state;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        InputDevice device = event.getDevice();
        if (device != null && isPad(device.getSources())) {
            for (int i = 0; i < BUTTONS.length; i++) {
                if (BUTTONS[i] != event.getKeyCode()) continue;
                pad(event.getDeviceId())[i] = event.getAction() == KeyEvent.ACTION_DOWN ? 1 : 0;
                tell();
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        if ((event.getSource() & InputDevice.SOURCE_JOYSTICK) != InputDevice.SOURCE_JOYSTICK) return super.dispatchGenericMotionEvent(event);
        float[] state = pad(event.getDeviceId());
        InputDevice device = event.getDevice();
        // Triggers have one of two names, and some gamepads do not have the axes at all.
        if (has(device, MotionEvent.AXIS_LTRIGGER) || has(device, MotionEvent.AXIS_BRAKE))
            state[6] = Math.max(event.getAxisValue(MotionEvent.AXIS_LTRIGGER), event.getAxisValue(MotionEvent.AXIS_BRAKE));
        if (has(device, MotionEvent.AXIS_RTRIGGER) || has(device, MotionEvent.AXIS_GAS))
            state[7] = Math.max(event.getAxisValue(MotionEvent.AXIS_RTRIGGER), event.getAxisValue(MotionEvent.AXIS_GAS));
        if (has(device, MotionEvent.AXIS_HAT_X)) {
            float x = event.getAxisValue(MotionEvent.AXIS_HAT_X), y = event.getAxisValue(MotionEvent.AXIS_HAT_Y);
            state[12] = y < -0.5f ? 1 : 0;
            state[13] = y > 0.5f ? 1 : 0;
            state[14] = x < -0.5f ? 1 : 0;
            state[15] = x > 0.5f ? 1 : 0;
        }
        int sticks = BUTTONS.length;
        state[sticks] = event.getAxisValue(MotionEvent.AXIS_X);
        state[sticks + 1] = event.getAxisValue(MotionEvent.AXIS_Y);
        state[sticks + 2] = event.getAxisValue(MotionEvent.AXIS_Z);
        state[sticks + 3] = event.getAxisValue(MotionEvent.AXIS_RZ);
        tell();
        return true;
    }

    private static boolean has(InputDevice device, int axis) { return device != null && device.getMotionRange(axis) != null; }

    /** At most once per frame. */
    private void tell() {
        if (telling) return;
        telling = true;
        frame.postOnAnimation(() -> {
            telling = false;
            StringBuilder code = new StringBuilder("glydePads([");
            for (Map.Entry<Integer, float[]> pad : pads.entrySet()) {
                if (InputDevice.getDevice(pad.getKey()) == null) continue;
                code.append("[").append(pad.getKey());
                for (float value : pad.getValue()) code.append(",").append(value);
                code.append("],");
            }
            run(code.append("])").toString());
        });
    }
}
