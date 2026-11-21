package dev.codepath.ai.preview;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class RestoreModelTransfers extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction()) && BuildConfig.DEVICE_AI) {
            DeviceModelStore.shared(context).restore();
        }
    }
}
