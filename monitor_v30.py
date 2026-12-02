import subprocess
import time
import os
import sys

TAG = "v3.0"
URL = f"https://github.com/Srijaisuryaa007/SLM/releases/download/{TAG}/BrightPath-Qwen-Offline.apk"
APK_OUT = "BrightPath-v3.0.apk"

def check_url_ready():
    res = subprocess.run(["curl.exe", "-sI", f"https://github.com/Srijaisuryaa007/SLM/releases/tag/{TAG}"], capture_output=True, text=True)
    return "HTTP/1.1 200" in res.stdout or "HTTP/2 200" in res.stdout

def download_and_install():
    start = time.time()
    print("=" * 65)
    print("Monitoring GitHub Actions CI Build for v3.0 (Full Vector RAG)...")
    print("=" * 65)

    while True:
        if check_url_ready():
            print(f"\nGitHub Release {TAG} is published! Downloading APK...")
            dl_res = subprocess.run(["curl.exe", "-L", "-o", APK_OUT, URL])
            if dl_res.returncode == 0 and os.path.exists(APK_OUT) and os.path.getsize(APK_OUT) > 500 * 1024 * 1024:
                file_mb = os.path.getsize(APK_OUT) / (1024 * 1024)
                print(f"\nDownloaded {APK_OUT} ({file_mb:.1f} MB) successfully!")
                dev_res = subprocess.run(["adb", "devices"], capture_output=True, text=True)
                lines = [l.strip() for l in dev_res.stdout.splitlines() if "\tdevice" in l]
                if not lines:
                    print("No USB ADB device detected right now. APK is saved at:", os.path.abspath(APK_OUT))
                    return True
                print("Installing on connected phone via USB ADB...")
                inst_res = subprocess.run(["adb", "install", "-r", "-d", "-g", APK_OUT], capture_output=True, text=True)
                print(inst_res.stdout)
                if "Success" in inst_res.stdout:
                    subprocess.run(["adb", "shell", "am", "force-stop", "com.brightpathapp"])
                    subprocess.run(["adb", "shell", "am", "start", "-n", "com.brightpathapp/.MainActivity"])
                    print("v3.0 APK installed and launched on phone!")
                    return True
                return False
        elapsed = int(time.time() - start)
        print(f"[{elapsed}s] Waiting for {TAG} release...", end="\r")
        sys.stdout.flush()
        time.sleep(20)

if __name__ == "__main__":
    download_and_install()
