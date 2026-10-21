package dev.codepath.ai.preview;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;

public final class CompactModel {
    private CompactModel() {}
    public static synchronized File verifiedFile(Context context) throws Exception {
        File model = new File(context.getNoBackupFilesDir(), "compact-assistant.gguf");
        if (model.isFile() && verify(model)) return model;
        File temporary = new File(context.getNoBackupFilesDir(), "compact-assistant.part");
        try (InputStream input = context.getAssets().open("ai/model.gguf"); FileOutputStream output = new FileOutputStream(temporary)) {
            byte[] buffer = new byte[65536];
            long total = 0;
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > BuildConfig.MODEL_BYTES) throw new Exception("Model size mismatch");
                output.write(buffer, 0, count);
            }
            output.getFD().sync();
        }
        if (!verify(temporary)) throw new Exception("Model integrity mismatch");
        if (!temporary.renameTo(model)) throw new Exception("Model cache unavailable");
        return model;
    }
    private static boolean verify(File model) throws Exception {
        if (model.length() != BuildConfig.MODEL_BYTES) return false;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream input = new FileInputStream(model)) {
            byte[] buffer = new byte[65536];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder hex = new StringBuilder();
        for (byte value : digest.digest()) hex.append(String.format(java.util.Locale.ROOT, "%02x", value & 255));
        return hex.toString().equals(BuildConfig.MODEL_SHA256);
    }
}
