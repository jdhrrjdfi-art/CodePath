package dev.codepath.ai.preview;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Build;

public final class ModelTransferJob extends JobService {
    private JobParameters active;

    @Override public boolean onStartJob(JobParameters params) {
        DeviceModelStore store = DeviceModelStore.shared(this);
        active = params;
        boolean started = store.executeScheduled(
            Build.VERSION.SDK_INT >= 28 ? params.getNetwork() : null,
            retry -> getMainExecutorCompat(() -> {
                if (active != params) return;
                active = null;
                jobFinished(params, retry);
            })
        );
        if (!started) active = null;
        return started;
    }

    private void getMainExecutorCompat(Runnable action) {
        new android.os.Handler(getMainLooper()).post(action);
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (active != params) return false;
        active = null;
        return DeviceModelStore.shared(this).stopWork();
    }
}
