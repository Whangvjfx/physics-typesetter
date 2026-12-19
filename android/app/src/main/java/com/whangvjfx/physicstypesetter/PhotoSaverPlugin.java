package com.whangvjfx.physicstypesetter;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;
import java.util.UUID;

@CapacitorPlugin(name = "PhotoSaver", permissions = {
    @Permission(alias = "legacyWrite", strings = {Manifest.permission.WRITE_EXTERNAL_STORAGE})
})
public class PhotoSaverPlugin extends Plugin {
    private static final String PREFIX = "data:image/jpeg;base64,";
    private static final String FOLDER = Environment.DIRECTORY_PICTURES + "/物理排版";

    @PluginMethod
    public void savePhoto(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
                getPermissionState("legacyWrite") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyWrite", call, "afterPermission");
            return;
        }
        execute(() -> savePage(call));
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("legacyWrite") != PermissionState.GRANTED) {
            call.reject("请在应用设置中允许存储权限，再回来继续保存。", "PHOTO_DENIED");
            return;
        }
        execute(() -> savePage(call));
    }

    private void savePage(PluginCall call) {
        String data = call.getString("data", "");
        int page = call.getInt("page", 0);
        if (!data.startsWith(PREFIX) || page < 1) {
            call.reject("图片数据无效，请重新生成。", "INVALID_IMAGE");
            return;
        }
        byte[] jpeg;
        try {
            jpeg = Base64.decode(data.substring(PREFIX.length()), Base64.DEFAULT);
        } catch (IllegalArgumentException ex) {
            call.reject("无法读取图片，请重新生成。", "INVALID_IMAGE");
            return;
        }
        if (jpeg.length < 4 || jpeg[0] != (byte) 0xff || jpeg[1] != (byte) 0xd8) {
            call.reject("图片数据无效，请重新生成。", "INVALID_IMAGE");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        Uri uri = null;
        try {
            long now = System.currentTimeMillis();
            String filename = String.format(Locale.ROOT, "Physics_%d_%03d_%s.jpg",
                now, page, UUID.randomUUID().toString().substring(0, 8));
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            values.put(MediaStore.Images.Media.DATE_TAKEN, now);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, FOLDER);
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
            } else {
                File folder = new File(Environment.getExternalStorageDirectory(), FOLDER);
                if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Cannot create album");
                values.put(MediaStore.Images.Media.DATA, new File(folder, filename).getAbsolutePath());
            }

            uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IOException("MediaStore insert failed");
            try (OutputStream stream = resolver.openOutputStream(uri, "w")) {
                if (stream == null) throw new IOException("Cannot open photo");
                stream.write(jpeg);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues publish = new ContentValues();
                publish.put(MediaStore.Images.Media.IS_PENDING, 0);
                if (resolver.update(uri, publish, null, null) != 1) throw new IOException("Cannot publish photo");
            }
        } catch (IOException | RuntimeException ex) {
            // Clean up just this failed insertion, never earlier pages.
            if (uri != null) {
                try {
                    resolver.delete(uri, null, null);
                } catch (RuntimeException cleanup) {
                    ex.addSuppressed(cleanup);
                }
            }
            call.reject("无法写入相册，请检查存储空间后重试。", "SAVE_FAILED", ex);
            return;
        }
        JSObject result = new JSObject();
        result.put("success", true);
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
            call.resolve();
        } catch (RuntimeException ex) {
            call.reject("请手动打开应用设置。", "SETTINGS_FAILED", ex);
        }
    }
}
