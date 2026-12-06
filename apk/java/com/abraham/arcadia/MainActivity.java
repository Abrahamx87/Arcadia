package com.abraham.arcadia;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

/** La pantalla de la app: es Arcadia (la página) dentro de Android, con el plugin propio registrado. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ArcadiaNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
