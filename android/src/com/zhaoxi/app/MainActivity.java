package com.zhaoxi.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * 朝夕 · WebView 外壳
 *
 * 页面资源全部内联在 assets/www/index.html 里，以 file:// 方式加载，
 * localStorage 由 WebView 持久化，数据不离开手机。
 * 导出/导入备份通过系统文件选择器完成（SAF），并回传给页面 JS。
 */
public class MainActivity extends Activity {

    private static final int REQUEST_SAVE_BACKUP = 1001;
    private static final int REQUEST_OPEN_BACKUP = 1002;
    private static final int REQUEST_PICK_IMAGES = 1003;

    private WebView webView;
    private String pendingBackupJson;
    /** 页面 <input type="file"> 的待回调；同一时间最多一个 */
    private ValueCallback<Uri[]> fileChooserCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F7F2EA"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        // 保持浅色界面，不被系统强制深色覆盖
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            settings.setAlgorithmicDarkeningAllowed(false);
        }

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new AppWebChromeClient());

        webView.addJavascriptInterface(new NativeBridge(), "ZhaoxiAndroid");
        setContentView(webView);
        loadApp();
    }

    /** 读取内联的页面并以 https 源加载，保证 localStorage 可持久化 */
    private void loadApp() {
        try {
            InputStream in = getAssets().open("www/index.html");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            in.close();
            String html = out.toString("UTF-8");
            webView.loadDataWithBaseURL("https://app.zhaoxi.local/", html, "text/html", "UTF-8", null);
        } catch (Exception e) {
            webView.loadData("<h1>页面加载失败</h1><p>请重新安装 App 试试。</p>", "text/html", "UTF-8");
        }
    }

    /** 处理页面里的 alert / confirm，保证导入、清空等二次确认可用 */
    private class AppWebChromeClient extends WebChromeClient {
        @Override
        public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
            AlertDialog.Builder builder = new AlertDialog.Builder(MainActivity.this);
            builder.setMessage(message);
            builder.setPositiveButton("好", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    result.confirm();
                }
            });
            builder.setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override
                public void onCancel(DialogInterface dialog) {
                    result.cancel();
                }
            });
            builder.show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
            AlertDialog.Builder builder = new AlertDialog.Builder(MainActivity.this);
            builder.setMessage(message);
            builder.setPositiveButton("确定", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    result.confirm();
                }
            });
            builder.setNegativeButton("取消", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    result.cancel();
                }
            });
            builder.setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override
                public void onCancel(DialogInterface dialog) {
                    result.cancel();
                }
            });
            builder.show();
            return true;
        }

        /**
         * 页面里的 <input type="file" accept="image/*" multiple> 在 WebView 里默认没有反应，
         * 必须在这里接管：用 SAF（ACTION_GET_CONTENT）拉起系统图片选择器。
         */
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback,
                                         FileChooserParams params) {
            if (fileChooserCallback != null) {
                fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = null;
            }
            fileChooserCallback = filePathCallback;
            try {
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                startActivityForResult(Intent.createChooser(intent, "选择图片"), REQUEST_PICK_IMAGES);
                return true;
            } catch (Exception e) {
                fileChooserCallback = null;
                filePathCallback.onReceiveValue(null);
                Toast.makeText(MainActivity.this, "无法打开图片选择器", Toast.LENGTH_SHORT).show();
                return false;
            }
        }
    }

    /** 把图片选择结果回传给页面的 input；取消或异常时回传 null */
    private void deliverFileChooserResult(int resultCode, Intent data) {
        ValueCallback<Uri[]> callback = fileChooserCallback;
        fileChooserCallback = null;
        if (callback == null) return;

        Uri[] uris = null;
        if (resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                uris = new Uri[clip.getItemCount()];
                for (int i = 0; i < clip.getItemCount(); i++) {
                    uris[i] = clip.getItemAt(i).getUri();
                }
            } else if (data.getData() != null) {
                uris = new Uri[] { data.getData() };
            }
        }
        callback.onReceiveValue(uris);
    }

    /** 暴露给页面 JS 的原生能力 */
    public class NativeBridge {
        @JavascriptInterface
        public String loadState() {
            return getSharedPreferences("zhaoxi_state", MODE_PRIVATE).getString("state", "");
        }

        @JavascriptInterface
        public void saveState(final String json) {
            getSharedPreferences("zhaoxi_state", MODE_PRIVATE)
                    .edit()
                    .putString("state", json)
                    .commit();
        }

        @JavascriptInterface
        public void copyText(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager manager = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        manager.setPrimaryClip(ClipData.newPlainText("朝夕", text));
                    } catch (Exception ignored) {
                        // 复制失败时页面会给出提示
                    }
                }
            });
        }

        @JavascriptInterface
        public void saveBackup(final String json, final String filename) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    pendingBackupJson = json;
                    try {
                        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("application/json");
                        intent.putExtra(Intent.EXTRA_TITLE, filename);
                        startActivityForResult(intent, REQUEST_SAVE_BACKUP);
                    } catch (Exception e) {
                        pendingBackupJson = null;
                        Toast.makeText(MainActivity.this, "无法打开保存窗口", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void pickBackup() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("application/json");
                        startActivityForResult(intent, REQUEST_OPEN_BACKUP);
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        // 图片选择必须先处理：多选时 data.getData() 可能为 null
        if (requestCode == REQUEST_PICK_IMAGES) {
            deliverFileChooserResult(resultCode, data);
            return;
        }
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            if (requestCode == REQUEST_SAVE_BACKUP) pendingBackupJson = null;
            return;
        }
        Uri uri = data.getData();

        if (requestCode == REQUEST_SAVE_BACKUP) {
            if (pendingBackupJson == null) return;
            try {
                OutputStream out = getContentResolver().openOutputStream(uri);
                if (out == null) throw new IllegalStateException("无法写入");
                out.write(pendingBackupJson.getBytes("UTF-8"));
                out.close();
                Toast.makeText(this, "备份已保存", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "保存失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
            } finally {
                pendingBackupJson = null;
            }
        } else if (requestCode == REQUEST_OPEN_BACKUP) {
            try {
                InputStream in = getContentResolver().openInputStream(uri);
                if (in == null) throw new IllegalStateException("无法读取");
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int read;
                while ((read = in.read(chunk)) != -1) {
                    buffer.write(chunk, 0, read);
                }
                in.close();
                String text = buffer.toString("UTF-8");
                String script = "window.__zhaoxiReceiveBackup(" + JSONObject.quote(text) + ");";
                webView.evaluateJavascript(script, null);
            } catch (Exception e) {
                Toast.makeText(this, "读取失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        // 没回传的 file chooser callback 会让页面 input 一直挂起，这里兜底回传 null
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("ZhaoxiAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
