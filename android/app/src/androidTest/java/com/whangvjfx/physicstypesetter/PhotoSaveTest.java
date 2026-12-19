package com.whangvjfx.physicstypesetter;

import static org.junit.Assert.*;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.provider.MediaStore;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.filters.SdkSuppress;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
@SdkSuppress(minSdkVersion = 29)
public class PhotoSaveTest {
    private static String js(ActivityScenario<MainActivity> app, String expression) throws Exception {
        LinkedBlockingQueue<String> response = new LinkedBlockingQueue<>();
        app.onActivity(activity -> activity.getBridge().getWebView()
            .evaluateJavascript(expression, response::offer));
        return response.poll(15, TimeUnit.SECONDS);
    }

    private static void waitFor(ActivityScenario<MainActivity> app, String condition) throws Exception {
        long end = SystemClock.elapsedRealtime() + 90000;
        while (SystemClock.elapsedRealtime() < end) {
            if ("true".equals(js(app, "Boolean(" + condition + ")"))) return;
            SystemClock.sleep(300);
        }
        fail(condition + " — " + js(app, "document.body.innerText.slice(-450)"));
    }

    @Test
    public void generateAndSaveTwoPages() throws Exception {
        ContentResolver resolver = InstrumentationRegistry.getInstrumentation()
            .getTargetContext().getContentResolver();
        long started = System.currentTimeMillis();
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "document.readyState === 'complete' && document.getElementById('ai-input')");
            js(app, "document.getElementById('ai-input').value = Array.from({length:14},"
                + "(_,i)=>'第'+(i+1)+'行，由牛顿定律得$F=ma$').join('\\\\\\\\');"
                + "document.getElementById('gen-btn').click()");
            waitFor(app, "document.querySelectorAll('.output-card img').length===2 && !document.getElementById('save-all').hidden");
            js(app, "document.getElementById('save-all').click()");
            waitFor(app, "document.getElementById('save-label').innerText === '已保存 2 页'");
            Uri photos = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
            try (Cursor c = resolver.query(photos, new String[]{"_id", "_display_name"},
                    "relative_path=? AND date_added>=? AND is_pending=0 AND mime_type=?",
                    new String[]{"Pictures/物理排版/", Long.toString(started / 1000), "image/jpeg"}, "_id ASC")) {
                assertNotNull(c);
                assertEquals(2, c.getCount());
                while (c.moveToNext()) {
                    int page = c.getPosition() + 1;
                    assertTrue(c.getString(1).contains("_00" + page + "_"));
                    Uri uri = ContentUris.withAppendedId(photos, c.getLong(0));
                    try (InputStream stream = resolver.openInputStream(uri)) {
                        BitmapFactory.Options bounds = new BitmapFactory.Options();
                        bounds.inJustDecodeBounds = true;
                        BitmapFactory.decodeStream(stream, null, bounds);
                        assertEquals(1600, bounds.outWidth);
                        assertEquals(2262, bounds.outHeight);
                    }
                }
            }
        }
    }
}
