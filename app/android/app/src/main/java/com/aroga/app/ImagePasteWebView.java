package com.aroga.app;

import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.util.Base64;
import android.view.inputmethod.*;
import androidx.core.view.inputmethod.*;
import com.getcapacitor.CapacitorWebView;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class ImagePasteWebView extends CapacitorWebView {
    private final ExecutorService images = Executors.newSingleThreadExecutor();
    public ImagePasteWebView(Context context) { super(context, null); }

    @Override public InputConnection onCreateInputConnection(EditorInfo info) {
        InputConnection connection = super.onCreateInputConnection(info);
        if (connection == null) return null;
        EditorInfoCompat.setContentMimeTypes(info, new String[]{"image/*"});
        InputConnection clipboard = new InputConnectionWrapper(connection,false) {
            @Override public boolean performContextMenuAction(int id) {
                return pasteClipboard(id) || super.performContextMenuAction(id);
            }
        };
        return InputConnectionCompat.createWrapper(clipboard, info, (item, flags, opts) -> {
            if (!item.getDescription().hasMimeType("image/*") || !"content".equals(item.getContentUri().getScheme())) return false;
            boolean grant = (flags & InputConnectionCompat.INPUT_CONTENT_GRANT_READ_URI_PERMISSION) != 0;
            try { if (grant) item.requestPermission(); }
            catch (Exception denied) { return false; }
            paste(item.getContentUri(), () -> { if (grant) item.releasePermission(); });
            return true;
        });
    }
    private boolean pasteClipboard(int id) {
        if (id == android.R.id.paste) {
            ClipboardManager cm = getContext().getSystemService(ClipboardManager.class);
            ClipData clip = cm.getPrimaryClip();
            if (clip != null && clip.getItemCount() > 0 && clip.getDescription().hasMimeType("image/*")) {
                Uri uri = clip.getItemAt(0).getUri();
                if (uri != null && "content".equals(uri.getScheme())) { paste(uri, () -> {}); return true; }
            }
        }
        return false;
    }
    private void paste(Uri uri, Runnable release) {
        post(() -> evaluateJavascript("window.arogaPasteTarget?.() || null", target -> {
            if (target == null || target.equals("null")) { release.run(); return; }
            images.execute(() -> {
                String result = "null";
                try {
                    ContentResolver resolver = getContext().getContentResolver();
                    BitmapFactory.Options opts = new BitmapFactory.Options();
                    opts.inJustDecodeBounds = true;
                    try (InputStream in = resolver.openInputStream(uri)) { BitmapFactory.decodeStream(in,null,opts); }
                    opts.inSampleSize = 1;
                    while (Math.max(opts.outWidth,opts.outHeight) / opts.inSampleSize > 2800) opts.inSampleSize *= 2;
                    opts.inJustDecodeBounds = false;
                    try (InputStream in = resolver.openInputStream(uri)) {
                        Bitmap bm = BitmapFactory.decodeStream(in,null,opts);
                        if (bm == null) throw new IOException("Unsupported image");
                        float scale = Math.min(1f, 1400f/Math.max(bm.getWidth(),bm.getHeight()));
                        Bitmap small = Bitmap.createScaledBitmap(bm,Math.max(1,Math.round(bm.getWidth()*scale)),Math.max(1,Math.round(bm.getHeight()*scale)),true);
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        small.compress(Bitmap.CompressFormat.PNG,100,bytes);
                        result = JSONObject.quote("data:image/png;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
                        if (small != bm) small.recycle();
                        bm.recycle();
                    }
                } catch (Exception e) { android.util.Log.w("Aroga","Image paste failed",e); }
                finally { release.run(); }
                String script = "window.arogaPasteImage?.("+target+","+result+")";
                post(() -> evaluateJavascript(script,null));
            });
        }));
    }
    @Override public void destroy() { images.shutdown(); super.destroy(); }
}