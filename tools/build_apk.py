#!/usr/bin/env python3
"""把朝夕 PWA 打包成一个真正的 Android APK（WebView 外壳）。

不依赖 Android Studio / Gradle，只需要：
  * JDK 17+（本机可用 PyCharm 自带的 JBR）
  * Android SDK build-tools 34（aapt2 / d8 / apksigner / zipalign）
  * Android platform 的 android.jar（API 34 或 35）

默认工具链目录：%TEMP%\\zhaoxi-apk\\toolchain
  toolchain/build-tools/android-14/     （build-tools 34 解压后的内容）
  toolchain/platform/android-35/android.jar
也可以用环境变量 ZHAOXI_TOOLCHAIN 指向别的目录。

用法：
  python tools/build_apk.py
产物：
  apk/朝夕-v1.1.0.apk
"""
from __future__ import annotations

import hashlib
import glob as globmod
import locale
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

try:
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
except Exception:
    pass

LOCALE_ENCODING = locale.getpreferredencoding(False) or "utf-8"

PROJECT = Path(__file__).resolve().parents[1]
ANDROID_DIR = PROJECT / "android"
WORK = Path(tempfile.gettempdir()) / "zhaoxi-apk" / "work"
DEFAULT_TOOLCHAIN = Path(tempfile.gettempdir()) / "zhaoxi-apk" / "toolchain"
KEYSTORE = ANDROID_DIR / "keystore" / "zhaoxi.keystore"
KEY_ALIAS = "zhaoxi"
KEY_PASS = "zhaoxi2026"
APP_VERSION = "1.1.0"
APK_NAME = f"朝夕-v{APP_VERSION}.apk"
ASCII_APK_NAME = f"zhaoxi-v{APP_VERSION}.apk"
MIN_SDK = "23"
TARGET_SDK = "34"


def log(msg: str) -> None:
    print(msg, flush=True)


def run(cmd: list[str], cwd: Path | None = None, quiet: bool = False) -> str:
    if not quiet:
        log("  $ " + " ".join(str(x) for x in cmd))
    proc = subprocess.run(
        [str(x) for x in cmd],
        cwd=str(cwd) if cwd else None,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding=LOCALE_ENCODING,
        errors="replace",
    )
    if proc.returncode != 0:
        log(proc.stdout or "")
        raise SystemExit(f"命令失败（{proc.returncode}）：{cmd[0]}")
    if not quiet and proc.stdout.strip():
        log(proc.stdout.strip())
    return proc.stdout


def find_java_home() -> Path:
    candidates: list[Path] = []
    for env_name in ("ZHAOXI_JAVA_HOME", "JAVA_HOME"):
        value = os.environ.get(env_name)
        if value:
            candidates.append(Path(value))
    for pattern in (
        r"C:\Program Files\JetBrains\PyCharm*\jbr",
        r"C:\Program Files\Android\Android Studio\jbr",
        r"C:\Program Files\Java\jdk*",
        r"C:\Program Files\Eclipse Adoptium\jdk*",
        r"D:\develop\*\jbr",
    ):
        candidates.extend(Path(p) for p in sorted(globmod.glob(pattern)) if Path(p).is_dir())
    for home in candidates:
        if (home / "bin" / "javac.exe").exists() or (home / "bin" / "javac").exists():
            return home
    javac = shutil.which("javac")
    if javac:
        return Path(javac).resolve().parent.parent
    raise SystemExit(
        "没有找到 JDK。请安装 JDK 17+，或设置 ZHAOXI_JAVA_HOME / JAVA_HOME 环境变量。"
    )


def find_toolchain() -> tuple[Path, Path]:
    roots: list[Path] = []
    env = os.environ.get("ZHAOXI_TOOLCHAIN")
    if env:
        roots.append(Path(env))
    roots.append(DEFAULT_TOOLCHAIN)
    roots.append(ANDROID_DIR / "toolchain")

    build_tools_candidates: list[Path] = []
    android_jar_candidates: list[Path] = []

    for root in roots:
        if not root.exists():
            continue
        # build-tools/android-14 或者 build-tools/34.0.0
        for pattern in ("build-tools/*/aapt2.exe", "build-tools/*/aapt2", "build-tools/aapt2.exe"):
            for exe in root.glob(pattern):
                build_tools_candidates.append(exe.parent)
        for pattern in ("platform/*/android.jar", "platforms/android-*/android.jar", "android.jar"):
            android_jar_candidates.extend(root.glob(pattern))

    android_home = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    if android_home:
        sdk = Path(android_home)
        build_tools_candidates.extend(
            p.parent for p in sorted(sdk.glob("build-tools/*/aapt2.exe"))
        )
        android_jar_candidates.extend(sdk.glob("platforms/android-*/android.jar"))

    if not build_tools_candidates:
        raise SystemExit(
            "没有找到 Android build-tools（aapt2）。\n"
            "请下载 build-tools_r34-windows.zip 并解压到 "
            f"{DEFAULT_TOOLCHAIN / 'build-tools' / 'android-14'}，\n"
            "或设置 ZHAOXI_TOOLCHAIN 指向包含 build-tools/ 的目录。"
        )
    if not android_jar_candidates:
        raise SystemExit(
            "没有找到 android.jar。\n"
            f"请把 platform-35_r02.zip 解压到 {DEFAULT_TOOLCHAIN / 'platform'}，\n"
            "或设置 ZHAOXI_TOOLCHAIN。"
        )
    return build_tools_candidates[0], android_jar_candidates[0]


def make_apk_html() -> str:
    html = (PROJECT / "index.html").read_text(encoding="utf-8")
    css = (PROJECT / "styles.css").read_text(encoding="utf-8")
    js = (PROJECT / "app.js").read_text(encoding="utf-8")

    if "</script>" in js:
        raise SystemExit("app.js 中含 </script>，无法内联")

    html = re.sub(r'\s*<link rel="manifest"[^>]*>', "", html)
    html = re.sub(r'\s*<link rel="icon"[^>]*>', "", html)
    html = re.sub(r'\s*<link rel="apple-touch-icon"[^>]*>', "", html)
    html = html.replace(
        '<link rel="stylesheet" href="styles.css">',
        "<style>\n" + css + "\n</style>",
    )
    html = html.replace(
        '<script src="app.js"></script>',
        "<script>window.__ZHAOXI_APK__ = true;</script>\n<script>\n" + js + "\n</script>",
    )
    # APK 里不需要“添加到主屏幕”的提示
    html = html.replace(
        "手机浏览器菜单里可「添加到主屏幕」，像 App 一样打开",
        "数据保存在本机，可在「更多」里导出备份",
    )
    if "styles.css" in html or "app.js" in html:
        raise SystemExit("内联失败，仍残留外部资源引用")
    return html


def prepare_work() -> None:
    if WORK.exists():
        shutil.rmtree(WORK)
    WORK.mkdir(parents=True)
    shutil.copy2(ANDROID_DIR / "AndroidManifest.xml", WORK / "AndroidManifest.xml")
    shutil.copytree(ANDROID_DIR / "res", WORK / "res")
    shutil.copytree(ANDROID_DIR / "src", WORK / "src")
    assets_www = WORK / "assets" / "www"
    assets_www.mkdir(parents=True)
    (assets_www / "index.html").write_text(make_apk_html(), encoding="utf-8")
    log(f"  内联页面：{assets_www / 'index.html'}（{ (assets_www / 'index.html').stat().st_size } 字节）")


def ensure_keystore(java_home: Path) -> None:
    if KEYSTORE.exists():
        return
    KEYSTORE.parent.mkdir(parents=True, exist_ok=True)
    keytool = java_home / "bin" / ("keytool.exe" if os.name == "nt" else "keytool")
    log("  生成签名密钥（仅首次）…")
    run([
        keytool,
        "-genkeypair",
        "-v",
        "-keystore", KEYSTORE,
        "-storetype", "PKCS12",
        "-alias", KEY_ALIAS,
        "-keyalg", "RSA",
        "-keysize", "2048",
        "-validity", "10000",
        "-storepass", KEY_PASS,
        "-keypass", KEY_PASS,
        "-dname", "CN=Zhaoxi,OU=Mobile,O=Zhaoxi,L=Beijing,C=CN",
    ], quiet=True)


def build() -> Path:
    java_home = find_java_home()
    build_tools, android_jar = find_toolchain()
    java = java_home / "bin" / ("java.exe" if os.name == "nt" else "java")
    javac = java_home / "bin" / ("javac.exe" if os.name == "nt" else "javac")
    keytool = java_home / "bin" / ("keytool.exe" if os.name == "nt" else "keytool")
    aapt2 = build_tools / ("aapt2.exe" if os.name == "nt" else "aapt2")
    zipalign = build_tools / ("zipalign.exe" if os.name == "nt" else "zipalign")
    apksigner = build_tools / "lib" / "apksigner.jar"
    # 优先使用单独的 R8 jar（build-tools 34 自带的 d8 在个别 JDK 21 编译产物上会崩溃）
    d8_jar = build_tools / "lib" / "d8.jar"
    for candidate in (
        Path(os.environ["ZHAOXI_D8_JAR"]) if os.environ.get("ZHAOXI_D8_JAR") else None,
        build_tools.parent.parent / "r8.jar",
        DEFAULT_TOOLCHAIN / "r8.jar",
    ):
        if candidate and candidate.is_file():
            d8_jar = candidate
            break

    for path in (java, javac, keytool, aapt2, zipalign, d8_jar, apksigner, android_jar):
        if not path.exists():
            raise SystemExit(f"工具缺失：{path}")

    log("朝夕 APK 构建")
    log(f"  JDK：{java_home}")
    log(f"  build-tools：{build_tools}")
    log(f"  android.jar：{android_jar}")
    log(f"  工作目录：{WORK}")

    prepare_work()
    ensure_keystore(java_home)

    classes = WORK / "classes"
    dex_dir = WORK / "dex"
    classes.mkdir()
    dex_dir.mkdir()

    log("[1/6] 编译 Java…")
    run([
        javac, "-encoding", "UTF-8",
        "-source", "8", "-target", "8",
        "-bootclasspath", android_jar,
        "-classpath", android_jar,
        "-d", classes,
        WORK / "src" / "com" / "zhaoxi" / "app" / "MainActivity.java",
    ])

    log("[2/6] 转换为 classes.dex…")
    class_files = sorted(str(p) for p in classes.rglob("*.class"))
    if not class_files:
        raise SystemExit("javac 没有生成 class 文件")
    run([
        java, "-cp", d8_jar, "com.android.tools.r8.D8",
        "--release", "--min-api", MIN_SDK, "--lib", android_jar,
        "--output", dex_dir,
    ] + class_files)
    dex_file = dex_dir / "classes.dex"
    if not dex_file.exists():
        raise SystemExit("d8 没有生成 classes.dex")

    log("[3/6] 编译并链接资源…")
    res_zip = WORK / "res.zip"
    run([aapt2, "compile", "--dir", WORK / "res", "-o", res_zip])
    unsigned = WORK / "app-unsigned.apk"
    run([
        aapt2, "link",
        "-o", unsigned,
        "-I", android_jar,
        "--manifest", WORK / "AndroidManifest.xml",
        "-A", WORK / "assets",
        "--min-sdk-version", MIN_SDK,
        "--target-sdk-version", TARGET_SDK,
        res_zip,
    ])

    log("[4/6] 合并 dex 并对齐…")
    with_dex = WORK / "app-with-dex.apk"
    with zipfile.ZipFile(unsigned, "r") as zin, zipfile.ZipFile(
        with_dex, "w", zipfile.ZIP_DEFLATED
    ) as zout:
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        zout.write(dex_file, "classes.dex")
    aligned = WORK / "app-aligned.apk"
    run([zipalign, "-f", "4", with_dex, aligned])

    log("[5/6] 签名…")
    signed = WORK / "zhaoxi-signed.apk"
    run([
        java, "-jar", apksigner, "sign",
        "--ks", KEYSTORE,
        "--ks-key-alias", KEY_ALIAS,
        "--ks-pass", "pass:" + KEY_PASS,
        "--key-pass", "pass:" + KEY_PASS,
        "--min-sdk-version", MIN_SDK,
        "--out", signed,
        aligned,
    ])

    log("[6/6] 校验…")
    verify = run([
        java, "-jar", apksigner, "verify",
        "--verbose", "--print-certs", signed,
    ], quiet=True)
    for line in verify.splitlines():
        if any(key in line for key in ("Verifies", "v1 scheme", "v2 scheme", "v3 scheme", "Number of signers")):
            log("  " + line.strip())
    badging = run([aapt2, "dump", "badging", signed], quiet=True)
    for line in badging.splitlines():
        if line.startswith(("package:", "sdkVersion:", "targetSdkVersion:", "application-label")):
            log("  " + line.strip())

    out_dir = PROJECT / "apk"
    out_dir.mkdir(exist_ok=True)
    final = out_dir / APK_NAME
    shutil.copy2(signed, final)
    ascii_copy = out_dir / ASCII_APK_NAME
    shutil.copy2(signed, ascii_copy)
    digest = hashlib.sha256(final.read_bytes()).hexdigest()
    (out_dir / "SHA256.txt").write_text(
        f"{APK_NAME}: {digest}\n{ASCII_APK_NAME}: {digest}\n",
        encoding="utf-8",
    )
    log("")
    log(f"完成：{final}")
    log(f"  大小：{final.stat().st_size / 1024 / 1024:.2f} MB")
    log(f"  SHA-256：{digest}")
    log(f"  副本：{ascii_copy}")
    return final


if __name__ == "__main__":
    try:
        build()
    except SystemExit as exc:
        print(exc, file=sys.stderr)
        sys.exit(1)
