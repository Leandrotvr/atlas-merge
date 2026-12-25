package app.atlasmerge.juego;

import android.content.res.Configuration;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AtlasDevice")
public class AtlasDevice extends Plugin {
    @PluginMethod public void info(PluginCall call) {
        JSObject result = new JSObject();
        result.put("television", (getContext().getResources().getConfiguration().uiMode
            & Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION);
        call.resolve(result);
    }
}
