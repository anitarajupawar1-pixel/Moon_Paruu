package com.moon.paruu;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MoonUpdatePlugin.class);
        registerPlugin(MoonControlPlugin.class);
        registerPlugin(MoonWakePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
