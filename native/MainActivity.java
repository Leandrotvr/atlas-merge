package app.atlasmerge.juego;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private int stickDirection = 0;
    private long nextRepeat = 0;
    private long lastDirection = 0;

    @Override public void onCreate(Bundle state) {
        if ((getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK)
              != Configuration.UI_MODE_TYPE_TELEVISION) registerPlugin(PlayGamesPlugin.class);
        registerPlugin(AtlasDevice.class);
        super.onCreate(state);
        if ((getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK)
              == Configuration.UI_MODE_TYPE_TELEVISION) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        }
    }

    private boolean send(String key, boolean repeat) {
        if (getBridge() == null || getBridge().getWebView() == null) return false;
        getBridge().getWebView().evaluateJavascript("window.atlasControl && window.atlasControl("
            + JSONObject.quote(key) + "," + repeat + ")", null);
        return true;
    }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        String key;
        switch(e.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_LEFT: key = "ArrowLeft"; break;
            case KeyEvent.KEYCODE_DPAD_RIGHT: key = "ArrowRight"; break;
            case KeyEvent.KEYCODE_DPAD_UP: key = "ArrowUp"; break;
            case KeyEvent.KEYCODE_DPAD_DOWN: key = "ArrowDown"; break;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_BUTTON_A:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: key = "Enter"; break;
            case KeyEvent.KEYCODE_BUTTON_START:
            case KeyEvent.KEYCODE_MENU: key = "AtlasMenu"; break;
            case KeyEvent.KEYCODE_BUTTON_B:
            case KeyEvent.KEYCODE_ESCAPE: key = "Escape"; break;
            default: return super.dispatchKeyEvent(e);
        }
        if (e.getAction() == KeyEvent.ACTION_UP) return true;
        if (e.getAction() != KeyEvent.ACTION_DOWN) return super.dispatchKeyEvent(e);
        final boolean repeat = e.getRepeatCount() > 0;
        if (repeat && !key.startsWith("Arrow")) return true;
        if (key.startsWith("Arrow")) lastDirection = e.getEventTime();
        return send(key, repeat) || super.dispatchKeyEvent(e);
    }

    @Override public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.getAction() != MotionEvent.ACTION_MOVE)
            return super.dispatchGenericMotionEvent(e);
        float x = e.getAxisValue(MotionEvent.AXIS_X), y = e.getAxisValue(MotionEvent.AXIS_Y);
        float hatX = e.getAxisValue(MotionEvent.AXIS_HAT_X), hatY = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
        if (Math.abs(hatX) > .5f || Math.abs(hatY) > .5f) { x = hatX; y = hatY; }
        float threshold = stickDirection == 0 ? .60f : .45f;
        int direction = Math.max(Math.abs(x), Math.abs(y)) < threshold ? 0
            : Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 2) : (y > 0 ? 3 : 4);
        long t = e.getEventTime();
        if (direction != 0 && (direction != stickDirection || t >= nextRepeat) && t - lastDirection > 70) {
            String[] keys = {"","ArrowRight","ArrowLeft","ArrowDown","ArrowUp"};
            send(keys[direction], direction == stickDirection);
            nextRepeat = t + (direction == stickDirection ? 180 : 325);
        }
        stickDirection = direction;
        return true;
    }

    @Override public void onBackPressed() {
        if (getBridge() == null || getBridge().getWebView() == null) { super.onBackPressed(); return; }
        getBridge().getWebView().evaluateJavascript("window.atlasControl && window.atlasControl('Escape')",
            handled -> { if (!"true".equals(handled)) super.onBackPressed(); });
    }
}
