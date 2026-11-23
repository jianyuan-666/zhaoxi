# 朝夕 Android 外壳

这里是把网页版「朝夕」打包成 APK 的源码。APK 本身是一个很薄的 WebView 外壳：

- `assets/www/index.html`：由 `tools/build_apk.py` 在打包时把 `index.html`、`styles.css`、`app.js` 内联成单文件；
- `MainActivity.java`：加载这个页面，提供复制、导出备份、导入备份的原生能力；
- 页面里的 `<input type="file" accept="image/*" multiple>`（添加/编辑备忘、待办时选图）通过 `WebChromeClient.onShowFileChooser` 接管，用系统文件选择器（SAF）选图后回传 `Uri[]`；不需要相机权限或 FileProvider；
- 页面以 `loadDataWithBaseURL("https://app.zhaoxi.local/", ...)` 加载，localStorage 会持久化在 App 自己的数据目录里；
- 每次保存同时写入 `SharedPreferences`（`zhaoxi_state`），启动时优先从原生读取，作为数据持久化的兜底；
- 不申请任何权限（没有 INTERNET），完全离线。

## 产物

```
apk/朝夕-v1.1.0.apk      ← 中文名，直接发手机安装
apk/zhaoxi-v1.1.0.apk    ← 同一文件的 ASCII 文件名副本
```

- package：`com.zhaoxi.app`
- versionCode / versionName：`2` / `1.1.0`
- minSdk / targetSdk：`23`（Android 6.0）/ `34`
- 已用 `apksigner` 校验通过 v1 + v2 + v3 签名。

## 签名密钥（重要）

```
android/keystore/zhaoxi.keystore
alias    : zhaoxi
store/key: zhaoxi2026
```

**请不要删除或丢失这个文件**：以后发布更新 APK 必须用同一把密钥签名，才能覆盖安装并保留用户数据。
如果要改密码或换密钥，需要先卸载旧版再安装新版（数据会丢，先导出备份）。

## 重新打包

需要：

1. **JDK 17+**（本机可以直接用 PyCharm 自带的 `jbr`）
2. **Android build-tools 34**（其中要有 `aapt2`、`zipalign`、`apksigner`）
3. **Android platform 的 `android.jar`**（API 34 或 35）
4. 建议再放一份 **R8 8.7.x** 的 `r8.jar`：build-tools 34 自带的 d8 8.2 在 JDK 21 编译出的带内部类的 class 上会崩溃。

工具链目录默认放在 `%TEMP%\zhaoxi-apk\toolchain`，结构如下：

```
toolchain/
├─ build-tools/android-14/        ← build-tools_r34-windows.zip 解压后的内容
│  ├─ aapt2.exe
│  ├─ zipalign.exe
│  └─ lib/apksigner.jar
├─ platform/android-35/android.jar
└─ r8.jar                          ← 可选但推荐，优先于 build-tools 自带的 d8
```

也可以用环境变量 `ZHAOXI_TOOLCHAIN` 指定工具链目录，用 `ZHAOXI_JAVA_HOME` / `JAVA_HOME` 指定 JDK。

然后运行：

```bash
python tools/build_apk.py
```

脚本会：内联网页 → javac → d8（生成 classes.dex）→ aapt2 链接资源 → 合并 dex → zipalign → 签名 → 校验，最后把 APK 复制到 `apk/`。

## 升级版本

1. 改 `AndroidManifest.xml` 里的 `android:versionCode`（必须比旧版大）和 `android:versionName`；
2. 改 `tools/build_apk.py` 里的 `APP_VERSION` / `APK_NAME`（可选）；
3. 运行 `python tools/build_apk.py`，产物覆盖安装即可。

## 原生桥接（页面和 Java 之间）

页面里通过 `window.ZhaoxiAndroid` 调用：

| JS 调用 | Java 行为 |
| --- | --- |
| `loadState()` | 读取 `SharedPreferences` 里的状态 JSON（启动时优先使用） |
| `saveState(json)` | 同步写入 `SharedPreferences` |
| `copyText(text)` | 写入系统剪贴板 |
| `saveBackup(json, filename)` | 打开系统「保存文件」选择器，写入 JSON |
| `pickBackup()` | 打开系统文件选择器，读取 JSON 后回调 `window.__zhaoxiReceiveBackup(text)` |

页面里对应的改动在 `app.js` 的 `nativeBridge` 分支，网页版没有这个对象时会自动回退到浏览器下载 / 文件选择。

## 图片选择（`<input type="file">`）

页面里点「添加图片」时会出现 `<input type="file" accept="image/*" multiple>`，WebView 默认不会弹选择器。
`MainActivity` 里做了两件事：

1. `AppWebChromeClient.onShowFileChooser`：保存 `ValueCallback<Uri[]>`，用 `ACTION_GET_CONTENT` +
   `CATEGORY_OPENABLE` + `EXTRA_ALLOW_MULTIPLE` 拉起系统选择器（requestCode `1003`）；
2. `onActivityResult`：多选读 `data.getClipData()`、单选读 `data.getData()`，回传 `Uri[]`；
   取消或异常回传 `null`，`onDestroy` 里也会兜底回传，避免页面 input 一直挂起。

选中的图片由页面 JS 用 `FileReader` 读成 dataURL 再压缩后存进 localStorage，不写入 App 私有目录，
也不需要存储权限或相机权限。
