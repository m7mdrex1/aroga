package com.aroga.app;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.zip.*;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

@CapacitorPlugin(name="InboxNative")
public class InboxPlugin extends Plugin {
    private static final long MAX = 1_000_000_000L;
    private static final String KEY = "aroga-inbox-connection";
    private final ExecutorService transfers = Executors.newFixedThreadPool(2);

    @Override public void load() { routeIntent(getActivity().getIntent()); }
    @Override protected void handleOnNewIntent(Intent intent) { routeIntent(intent); }
    @Override protected void handleOnDestroy() { transfers.shutdown(); }

    private void routeIntent(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri != null && "aroga".equals(uri.getScheme()) && "cloudflare".equals(uri.getHost())
            && "/callback".equals(uri.getPath()) && uri.toString().length() < 4096) {
            notifyListeners("cloudflareCallback",new JSObject().put("url",uri.toString()),true);
            intent.setData(null);
            return;
        }
        captureShare(intent);
    }

    @PluginMethod public void inboxOpenCloudflare(PluginCall call) {
        try {
            Uri uri = endpoint(call.getString("url"));
            if (!"dash.cloudflare.com".equals(uri.getEncodedAuthority())) throw new IOException("Invalid Cloudflare URL");
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW,uri));
            call.resolve();
        } catch (Exception e) { call.reject("Could not open Cloudflare"); }
    }

    @PluginMethod public void inboxScanPairingCode(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                GmsBarcodeScannerOptions options = new GmsBarcodeScannerOptions.Builder()
                    .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                    .enableAutoZoom()
                    .build();
                GmsBarcodeScanning.getClient(getActivity(),options).startScan()
                    .addOnSuccessListener(barcode -> {
                        String value = barcode.getRawValue();
                        if (value == null) call.reject("This QR code has no text. Scan the code shown under Connect your phone.");
                        else call.resolve(new JSObject().put("value",value));
                    })
                    .addOnCanceledListener(() -> call.resolve())
                    .addOnFailureListener(error -> call.reject("Camera scanner unavailable. Try again or enter the code manually."));
            } catch (RuntimeException error) {
                call.reject("Camera scanner unavailable. Try again or enter the code manually.");
            }
        });
    }

    @PluginMethod public void inboxCloudflareRequest(PluginCall call) {
        transfers.execute(() -> {
            HttpURLConnection request = null;
            try {
                Uri uri = endpoint(call.getString("url"));
                String path = uri.getPath();
                String authority = uri.getEncodedAuthority();
                if (!("api.cloudflare.com".equals(authority) && path.startsWith("/client/v4/accounts")
                    || "dash.cloudflare.com".equals(authority) && "/oauth2/token".equals(path)))
                    throw new IOException("Invalid Cloudflare API URL");
                String method = call.getString("method","GET");
                if (!"GET".equals(method) && !"PUT".equals(method) && !"POST".equals(method))
                    throw new IOException("Invalid Cloudflare request");
                request = (HttpURLConnection)new URL(uri.toString()).openConnection();
                request.setInstanceFollowRedirects(false);
                request.setConnectTimeout(12000);
                request.setReadTimeout(45000);
                request.setRequestMethod(method);
                request.setRequestProperty("Accept","application/json");
                String bearer = call.getString("bearer");
                if (bearer != null) request.setRequestProperty("Authorization","Bearer "+bearer);
                String body = call.getString("body");
                if (body != null) {
                    byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                    if (payload.length > 1_000_000) throw new IOException("Cloudflare request is too large");
                    request.setRequestProperty("Content-Type",call.getString("contentType","application/json"));
                    request.setDoOutput(true);
                    request.setFixedLengthStreamingMode(payload.length);
                    try (OutputStream out = request.getOutputStream()) { out.write(payload); }
                }
                int status = request.getResponseCode();
                InputStream response = status >= 400 ? request.getErrorStream() : request.getInputStream();
                String result = "";
                if (response != null) {
                    try (InputStream in = response; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                        byte[] chunk = new byte[8192];
                        for (int count; (count = in.read(chunk)) != -1;) {
                            if (out.size() + count > 1_000_000) throw new IOException("Cloudflare response is too large");
                            out.write(chunk,0,count);
                        }
                        result = out.toString(StandardCharsets.UTF_8.name());
                    }
                }
                call.resolve(new JSObject().put("status",status).put("body",result));
            } catch (Exception e) { call.reject("Could not reach Cloudflare. Try again."); }
            finally { if (request != null) request.disconnect(); }
        });
    }

    private File directory() throws IOException {
        File dir = new File(getContext().getNoBackupFilesDir(),"inbox");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Inbox storage is unavailable");
        return dir;
    }
    private File staged(String id) throws IOException {
        if (id == null || !id.matches("[a-f0-9-]{36}")) throw new IOException("Invalid transfer ID");
        return new File(directory(),id);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(KEY,null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
    private synchronized JSONObject readVault(AtomicFile storage) throws Exception {
        if (!storage.getBaseFile().exists()) return null;
        byte[] stored = storage.readFully();
        if (stored.length < 29) throw new IOException("Reconnect Inbox on this device");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,stored,0,12));
        return new JSONObject(new String(cipher.doFinal(stored,12,stored.length-12),StandardCharsets.UTF_8));
    }
    private JSONObject connection() throws Exception {
        return readVault(new AtomicFile(new File(directory(),"connection.bin")));
    }
    private synchronized void writeVault(AtomicFile storage,JSONObject value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] data = value.toString().getBytes(StandardCharsets.UTF_8);
        FileOutputStream out = storage.startWrite();
        try { out.write(cipher.getIV()); out.write(cipher.doFinal(data)); storage.finishWrite(out); }
        catch (Exception e) { storage.failWrite(out); throw e; }
    }
    @PluginMethod public synchronized void inboxSetupDraft(PluginCall call) {
        try {
            String id = call.getString("id","");
            if (!id.matches("[a-fA-F0-9]{32}")) throw new IOException("Invalid Cloudflare account");
            AtomicFile storage = new AtomicFile(new File(directory(),"setup-"+id+".bin"));
            String mode = call.getString("mode","read");
            if ("clear".equals(mode)) { storage.delete(); call.resolve(); return; }
            if ("write".equals(mode)) {
                String token = call.getString("token",""), tag = call.getString("tag","");
                if (!token.matches("[a-f0-9]{64}") || !tag.matches("aroga-setup-[a-f0-9]{32}"))
                    throw new IOException("Invalid Inbox setup details");
                writeVault(storage,new JSObject().put("token",token).put("tag",tag));
                call.resolve();
                return;
            }
            JSONObject draft = readVault(storage);
            call.resolve(new JSObject().put("value",draft == null ? JSONObject.NULL : draft));
        } catch (Exception e) { call.reject("Could not access the Inbox setup on this device",e); }
    }
    private Uri endpoint(String value) throws IOException {
        Uri uri = Uri.parse(value == null ? "" : value);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null || uri.getFragment() != null)
            throw new IOException("Use an Inbox HTTPS URL");
        return uri;
    }

    @PluginMethod public void inboxConfig(PluginCall call) {
        try { JSONObject config = connection(); call.resolve(new JSObject().put("value",config == null ? JSONObject.NULL : config)); }
        catch (Exception e) { call.reject("Reconnect Inbox on this device",e); }
    }
    @PluginMethod public synchronized void inboxConnect(PluginCall call) {
        try {
            Uri uri = endpoint(call.getString("url"));
            String token = call.getString("token","");
            if (!token.matches("[!-~]{32,256}")) throw new IOException("Invalid Inbox token");
            AtomicFile storage = new AtomicFile(new File(directory(),"connection.bin"));
            writeVault(storage,new JSObject().put("url",uri.getScheme()+"://"+uri.getEncodedAuthority()).put("token",token));
            call.resolve();
        } catch (Exception e) { call.reject("Could not save the Inbox connection",e); }
    }
    @PluginMethod public synchronized void inboxDisconnect(PluginCall call) {
        try { new AtomicFile(new File(directory(),"connection.bin")).delete(); call.resolve(); }
        catch (IOException e) { call.reject(e.getMessage(),e); }
    }

    @PluginMethod public void inboxPick(PluginCall call) {
        String kind = call.getString("kind","file");
        Intent intent = new Intent("folder".equals(kind) ? Intent.ACTION_OPEN_DOCUMENT_TREE : Intent.ACTION_OPEN_DOCUMENT);
        if (!"folder".equals(kind)) {
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("photo".equals(kind) ? "image/*" : "*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        }
        startActivityForResult(call,intent,"finishPick");
    }
    @ActivityCallback private void finishPick(PluginCall call,ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("value",new JSArray())); return;
        }
        Intent data = result.getData();
        String kind = call.getString("kind","file");
        transfers.execute(() -> {
            try {
                JSArray list = new JSArray();
                for (Uri uri : uris(data)) list.put(stage(uri,kind));
                call.resolve(new JSObject().put("value",list));
            } catch (Exception e) { call.reject(e.getMessage(),e); }
        });
    }

    private List<Uri> uris(Intent intent) {
        Set<Uri> out = new LinkedHashSet<>();
        if (intent.getData() != null) out.add(intent.getData());
        ClipData clip = intent.getClipData();
        if (clip != null) for (int i=0;i<clip.getItemCount();i++) if (clip.getItemAt(i).getUri()!=null) out.add(clip.getItemAt(i).getUri());
        Object extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (extra instanceof Uri) out.add((Uri)extra);
        if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (streams != null) out.addAll(streams);
        }
        return new ArrayList<>(out);
    }
    private void captureShare(Intent intent) {
        if (intent == null || !(Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction()))) return;
        List<Uri> paths = uris(intent);
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String type = intent.getType();
        intent.setAction(Intent.ACTION_MAIN);
        transfers.execute(() -> {
            JSArray items = new JSArray();
            for (Uri uri : paths) {
                try { items.put(stage(uri,type != null && type.startsWith("image/") ? "photo" : "file")); }
                catch (Exception e) { notifyListeners("inboxError",new JSObject().put("message","Could not add a shared file"),true); }
            }
            if (items.length() > 0 || text != null) {
                notifyListeners("inboxShared",new JSObject().put("items",items).put("text",text == null ? "" : text.toString()),true);
            }
        });
    }

    private String clean(String raw) {
        String name = (raw == null ? "" : raw).replaceAll("[\\p{Cntrl}/\\\\:*?\"<>|]","").replaceAll("^[ .]+|[ .]+$","");
        if (name.equals(".") || name.equals("..") || name.isEmpty() ||
            name.matches("(?i)(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(\\..*)?")) return "Inbox file";
        return name.length() > 180 ? name.substring(0,180) : name;
    }
    private String name(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
            if (c != null && c.moveToFirst()) return clean(c.getString(0));
        }
        return clean(uri.getLastPathSegment());
    }
    private static long copy(InputStream input,OutputStream output,long max) throws IOException {
        if (input == null || output == null) throw new IOException("Could not open file");
        byte[] buffer = new byte[65536];
        long total = 0;
        int n;
        while ((n = input.read(buffer)) != -1) {
            total += n;
            if (total > max) throw new IOException("File exceeds the Inbox limit");
            output.write(buffer,0,n);
        }
        return total;
    }
    private JSObject stage(Uri uri,String kind) throws Exception {
        if (!"content".equals(uri.getScheme())) throw new IOException("Unsupported shared file");
        File file = staged(UUID.randomUUID().toString());
        String label;
        try {
            if ("folder".equals(kind)) {
                Uri root = DocumentsContract.buildDocumentUriUsingTree(uri,DocumentsContract.getTreeDocumentId(uri));
                label = name(root)+".zip";
                try (ZipOutputStream zip = new ZipOutputStream(new FileOutputStream(file))) { zip(uri,root,"",zip,new long[2],0); }
            } else {
                label = name(uri);
                try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(file)) {
                    copy(in,out,MAX);
                }
            }
            if (file.length() > MAX) throw new IOException("File exceeds the Inbox limit");
            String mime = "folder".equals(kind) ? "application/zip" : getContext().getContentResolver().getType(uri);
            return new JSObject().put("native",file.getName()).put("name",label).put("size",file.length())
                .put("kind",kind).put("mime",mime == null ? "application/octet-stream" : mime);
        } catch (Exception e) { file.delete(); throw e; }
    }
    private void zip(Uri tree,Uri parent,String prefix,ZipOutputStream zip,long[] totals,int depth) throws Exception {
        if (depth > 50) throw new IOException("Folder nesting is too deep");
        ContentResolver resolver = getContext().getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(parent));
        String[] columns = {DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE};
        try (Cursor cursor = resolver.query(children,columns,null,null,null)) {
            if (cursor == null) throw new IOException("Could not read folder");
            while (cursor.moveToNext()) {
                if (++totals[0] > 10000) throw new IOException("Folder contains too many entries");
                Uri child = DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0));
                String entry = prefix+clean(cursor.getString(1));
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2))) {
                    zip.putNextEntry(new ZipEntry(entry+"/")); zip.closeEntry();
                    zip(tree,child,entry+"/",zip,totals,depth+1);
                } else {
                    zip.putNextEntry(new ZipEntry(entry));
                    try (InputStream in = resolver.openInputStream(child)) { totals[1] += copy(in,zip,MAX-totals[1]); }
                    zip.closeEntry();
                }
            }
        }
    }

    @PluginMethod public void inboxRead(PluginCall call) {
        transfers.execute(() -> {
            try (RandomAccessFile file = new RandomAccessFile(staged(call.getString("id")),"r")) {
                // JSON offsets within the 1 GB file limit arrive at Capacitor as Integers.
                int offset = call.getInt("offset",-1);
                int length = call.getInt("length",-1);
                if (offset < 0 || length < 0 || length > 8*1024*1024 || offset > file.length()-length)
                    throw new IOException("Invalid upload part");
                byte[] data = new byte[length];
                file.seek(offset); file.readFully(data);
                call.resolve(new JSObject().put("value",Base64.encodeToString(data,Base64.NO_WRAP)));
            } catch (Exception e) { call.reject("Could not read the queued file. Select it again if retry fails.","INBOX_SOURCE",e); }
        });
    }
    @PluginMethod public void inboxDiscard(PluginCall call) {
        try { File file = staged(call.getString("id")); if (file.exists() && !file.delete()) throw new IOException("Could not remove local file"); call.resolve(); }
        catch (Exception e) { call.reject(e.getMessage(),e); }
    }

    @PluginMethod public void inboxDownload(PluginCall call) {
        String mode = call.getString("mode","save");
        if ("open".equals(mode) || ("gallery".equals(mode) && Build.VERSION.SDK_INT >= 29)) { receive(call,null); return; }
        Intent intent = new Intent("extract".equals(mode) ? Intent.ACTION_OPEN_DOCUMENT_TREE : Intent.ACTION_CREATE_DOCUMENT);
        if (!"extract".equals(mode)) {
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(call.getString("mime","application/octet-stream"));
            intent.putExtra(Intent.EXTRA_TITLE,clean(call.getString("name")));
        }
        startActivityForResult(call,intent,"finishDownload");
    }
    @ActivityCallback private void finishDownload(PluginCall call,ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.resolve(); return; }
        receive(call,result.getData().getData());
    }
    private void receive(PluginCall call,Uri target) {
        transfers.execute(() -> {
            File temp = null;
            HttpURLConnection request = null;
            boolean done = false;
            try {
                Uri dest = endpoint(call.getString("url"));
                JSONObject config = connection();
                if (config == null || !dest.getEncodedAuthority().equals(endpoint(config.getString("url")).getEncodedAuthority()) ||
                    !dest.getPath().startsWith("/v1/download/")) throw new IOException("Invalid Inbox download URL");
                request = (HttpURLConnection)new java.net.URL(dest.toString()).openConnection();
                request.setInstanceFollowRedirects(false); request.setConnectTimeout(15000); request.setReadTimeout(30000);
                if (request.getResponseCode() != 200) throw new IOException("Download expired or unavailable. Try again.");
                long size = request.getContentLengthLong();
                if (size < 0 || size > MAX) throw new IOException("Invalid download size");
                temp = File.createTempFile("aroga-download-",null,getContext().getCacheDir());
                try (InputStream input = request.getInputStream(); OutputStream out = new FileOutputStream(temp)) {
                    if (copy(input,out,size) != size) throw new IOException("Download is incomplete");
                }
                String mode = call.getString("mode","save");
                boolean gallery = "gallery".equals(mode) && target == null;
                if ("open".equals(mode)) {
                    File folder = new File(getContext().getCacheDir(),"inbox-"+UUID.randomUUID());
                    if (!folder.mkdir()) throw new IOException("Could not save file");
                    File file = new File(folder,clean(call.getString("name")));
                    if (!temp.renameTo(file)) throw new IOException("Could not save file");
                    Uri uri = FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",file);
                    Intent open = new Intent(Intent.ACTION_VIEW).setDataAndType(uri,call.getString("mime","application/octet-stream"))
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    open.setClipData(ClipData.newRawUri(file.getName(),uri));
                    getActivity().startActivity(Intent.createChooser(open,"Open with"));
                } else if (gallery) {
                    saveToGallery(temp,clean(call.getString("name")),call.getString("mime","application/octet-stream"));
                } else if ("extract".equals(mode)) {
                    Uri root = DocumentsContract.buildDocumentUriUsingTree(target,DocumentsContract.getTreeDocumentId(target));
                    extract(temp,root,clean(call.getString("name")).replaceFirst("\\.zip$",""));
                } else {
                    try (InputStream in = new FileInputStream(temp); OutputStream out = getContext().getContentResolver().openOutputStream(target,"wt")) { copy(in,out,MAX); }
                }
                done = true;
                call.resolve(new JSObject().put("saved",!"open".equals(mode)).put("gallery",gallery));
            } catch (Exception e) { call.reject(e.getMessage(),e); }
            finally {
                if (!done && target != null && !"extract".equals(call.getString("mode","save"))) {
                    try { DocumentsContract.deleteDocument(getContext().getContentResolver(),target); } catch (Exception ignored) {}
                }
                if (request != null) request.disconnect();
                if (temp != null) temp.delete();
            }
        });
    }
    private void saveToGallery(File file,String name,String mime) throws IOException {
        if (Build.VERSION.SDK_INT < 29 || !mime.startsWith("image/")) throw new IOException("Choose a location with Save to…");
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME,name);
        values.put(MediaStore.Images.Media.MIME_TYPE,mime);
        values.put(MediaStore.Images.Media.RELATIVE_PATH,Environment.DIRECTORY_PICTURES+"/Aroga");
        values.put(MediaStore.Images.Media.IS_PENDING,1);
        Uri image = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
        if (image == null) throw new IOException("Could not save image to Gallery");
        boolean published = false;
        try {
            try (InputStream in = new FileInputStream(file); OutputStream out = resolver.openOutputStream(image,"w")) {
                copy(in,out,MAX);
            }
            values.clear();
            values.put(MediaStore.Images.Media.IS_PENDING,0);
            published = resolver.update(image,values,null,null) > 0;
            if (!published) throw new IOException("Could not save image to Gallery");
        } finally {
            if (!published) resolver.delete(image,null,null);
        }
    }
    private void extract(File file,Uri parent,String name) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        Uri root = DocumentsContract.createDocument(resolver,parent,DocumentsContract.Document.MIME_TYPE_DIR,name);
        if (root == null) throw new IOException("Could not create extraction folder");
        try {
            Map<String,Uri> dirs = new HashMap<>(); dirs.put("",root);
            long total = 0; int count = 0;
            try (ZipInputStream zip = new ZipInputStream(new FileInputStream(file))) {
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    if (++count > 10000) throw new IOException("Archive contains too many entries");
                    String[] parts = entry.getName().split("/");
                    if (parts.length == 0 || parts.length > 50) throw new IOException("Unsafe archive path");
                    for (String part : parts) if (!clean(part).equals(part)) throw new IOException("Unsafe archive path");
                    String prefix = ""; Uri container = root;
                    int depth = entry.isDirectory() ? parts.length : parts.length-1;
                    for (int i=0;i<depth;i++) {
                        prefix += parts[i]+"/";
                        Uri child = dirs.get(prefix);
                        if (child == null) {
                            child = DocumentsContract.createDocument(resolver,container,DocumentsContract.Document.MIME_TYPE_DIR,parts[i]);
                            if (child == null) throw new IOException("Could not create folder");
                            dirs.put(prefix,child);
                        }
                        container = child;
                    }
                    if (!entry.isDirectory()) {
                        Uri dest = DocumentsContract.createDocument(resolver,container,"application/octet-stream",parts[parts.length-1]);
                        if (dest == null) throw new IOException("Could not create file");
                        try (OutputStream output = resolver.openOutputStream(dest,"wt")) { total += copy(zip,output,MAX-total); }
                    }
                    zip.closeEntry();
                }
            }
        } catch (Exception error) {
            try { DocumentsContract.deleteDocument(resolver,root); } catch (Exception ignored) {}
            throw error;
        }
    }
}
