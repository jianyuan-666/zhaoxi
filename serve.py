"""朝夕 · 本机启动脚本

双击「启动.bat」或在命令行运行：python serve.py
会在 8123 端口启动静态服务，并打印手机可访问的局域网地址。
"""
import http.server
import os
import socket
import sys
import webbrowser

PORT = int(os.environ.get("PORT", "8123"))
ROOT = os.path.dirname(os.path.abspath(__file__))


def lan_ip() -> str:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("223.5.5.5", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):  # 保持终端干净
        pass


def main() -> None:
    os.chdir(ROOT)
    local = f"http://127.0.0.1:{PORT}/"
    lan = f"http://{lan_ip()}:{PORT}/"

    print()
    print("  朝夕 · 习惯 / 备忘 / 待办", flush=True)
    print("  ---------------------------------------------", flush=True)
    print(f"  电脑打开： {local}", flush=True)
    print(f"  手机打开： {lan}   （手机与电脑连同一个 Wi-Fi）", flush=True)
    print()
    print("  手机上打开后，可在浏览器菜单里选择「添加到主屏幕」，", flush=True)
    print("  就能像 App 一样使用。按 Ctrl+C 停止服务。", flush=True)
    print("  手机打不开时：确认两台设备在同一 Wi-Fi，", flush=True)
    print("  并在 Windows 防火墙提示时选择「允许访问」。", flush=True)
    print(flush=True)

    try:
        http.server.ThreadingHTTPServer.allow_reuse_address = True
        with http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler) as httpd:
            if os.environ.get("NO_OPEN") != "1":
                try:
                    webbrowser.open(local)
                except Exception:
                    pass
            httpd.serve_forever()
    except OSError as exc:
        print(f"端口 {PORT} 启动失败：{exc}")
        print("可以换一个端口再试，例如：set PORT=8124 && python serve.py")
        sys.exit(1)
    except KeyboardInterrupt:
        print("\n已停止。")


if __name__ == "__main__":
    main()
