package com.secnightlife.app;

import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "InstallReferrer")
public class InstallReferrerPlugin extends Plugin {
    @PluginMethod
    public void getReferrer(PluginCall call) {
        InstallReferrerClient client = InstallReferrerClient.newBuilder(getContext()).build();
        client.startConnection(new InstallReferrerStateListener() {
            @Override
            public void onInstallReferrerSetupFinished(int responseCode) {
                JSObject result = new JSObject();
                try {
                    if (responseCode == InstallReferrerClient.InstallReferrerResponse.OK) {
                        String referrer = client.getInstallReferrer().getInstallReferrer();
                        if (referrer != null) result.put("referrer", referrer);
                    }
                } catch (Exception ignored) {
                    /* A missing referrer must not block app start. */
                } finally {
                    client.endConnection();
                    call.resolve(result);
                }
            }

            @Override
            public void onInstallReferrerServiceDisconnected() {
                /* The next app open can try again. */
            }
        });
    }
}
