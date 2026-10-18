import subprocess
import urllib.request
import json
import time
import os
import zipfile
import shutil

REPO = "Whangvjfx/physics-typesetter"

def get_gh_token():
    p = subprocess.Popen(['git', 'credential', 'fill'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    stdout, stderr = p.communicate('protocol=https\nhost=github.com\n\n')
    for line in stdout.splitlines():
        if line.startswith('password='):
            return line.split('password=', 1)[1].strip()
    return os.environ.get('GITHUB_TOKEN', '')

def download_and_extract_artifact(token, run_id, artifact_name_pattern, output_ext, target_filename, dest_dirs):
    headers = {
        'Authorization': f'Bearer {token}',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'Antigravity-Agent'
    }
    art_url = f"https://api.github.com/repos/{REPO}/actions/runs/{run_id}/artifacts"
    art_req = urllib.request.Request(art_url, headers=headers)
    with urllib.request.urlopen(art_req) as resp:
        art_data = json.loads(resp.read().decode('utf-8'))

    artifacts = art_data.get('artifacts', [])
    target_art = None
    for a in artifacts:
        if artifact_name_pattern.lower() in a['name'].lower():
            target_art = a
            break
    if not target_art and artifacts:
        target_art = artifacts[0]

    if not target_art:
        print(f"No artifact matching {artifact_name_pattern} found for run {run_id}")
        return False

    artifact_id = target_art['id']
    zip_path = os.path.join(r"C:\Users\wb686\.gemini\antigravity\scratch", f"{target_filename}.zip")
    print(f"Downloading {target_art['name']} ({target_art['size_in_bytes']} bytes)...")

    curl_cmd = [
        'curl.exe', '-L',
        '-H', f'Authorization: Bearer {token}',
        '-H', 'Accept: application/vnd.github+json',
        '--proxy', 'http://127.0.0.1:7890',
        '-o', zip_path,
        f"https://api.github.com/repos/{REPO}/actions/artifacts/{artifact_id}/zip"
    ]
    subprocess.run(curl_cmd, check=True)

    extract_dir = os.path.join(r"C:\Users\wb686\.gemini\antigravity\scratch", f"extract_{target_filename}")
    if os.path.exists(extract_dir):
        shutil.rmtree(extract_dir)
    os.makedirs(extract_dir, exist_ok=True)

    with zipfile.ZipFile(zip_path, 'r') as zf:
        zf.extractall(extract_dir)

    target_file = None
    for root, dirs, files in os.walk(extract_dir):
        for f in files:
            if f.endswith(output_ext):
                target_file = os.path.join(root, f)
                break

    if not target_file:
        print(f"Error: No {output_ext} file found in extracted artifact!")
        return False

    print(f"Extracted: {target_file} ({os.path.getsize(target_file)} bytes)")
    for d in dest_dirs:
        os.makedirs(d, exist_ok=True)
        dest_path = os.path.join(d, target_filename)
        shutil.copy2(target_file, dest_path)
        print(f"Delivered: {dest_path} ({os.path.getsize(dest_path)} bytes)")

    return True

def main():
    token = get_gh_token()
    headers = {
        'Authorization': f'Bearer {token}',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'Antigravity-Agent'
    }

    dest_dirs = [
        r"C:\Users\wb686\Desktop\物理排版\03_非线性稳定版 (V4)"
    ]

    android_run_id = 38902792165
    ios_run_id = 38902791923

    android_done = False
    ios_done = False

    print(f"Monitoring Android ({android_run_id}) and iOS ({ios_run_id})...")

    while not (android_done and ios_done):
        # Check Android
        if not android_done:
            try:
                url = f"https://api.github.com/repos/{REPO}/actions/runs/{android_run_id}"
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req) as resp:
                    info = json.loads(resp.read().decode('utf-8'))
                    status = info.get('status')
                    conclusion = info.get('conclusion')
                    print(f"[{time.strftime('%H:%M:%S')}] Android Run: {status}, conclusion: {conclusion}")
                    if status == 'completed':
                        if conclusion == 'success':
                            print("Android build SUCCESS! Downloading...")
                            download_and_extract_artifact(token, android_run_id, 'Android-APK', '.apk', 'PhysicsTypesetter-Nonlinear.apk', dest_dirs)
                            android_done = True
                        else:
                            print(f"Android build FAILED: {conclusion}")
                            android_done = True
            except Exception as e:
                print(f"Error checking Android: {e}")

        # Check iOS
        if not ios_done:
            try:
                url = f"https://api.github.com/repos/{REPO}/actions/runs/{ios_run_id}"
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req) as resp:
                    info = json.loads(resp.read().decode('utf-8'))
                    status = info.get('status')
                    conclusion = info.get('conclusion')
                    print(f"[{time.strftime('%H:%M:%S')}] iOS Run: {status}, conclusion: {conclusion}")
                    if status == 'completed':
                        if conclusion == 'success':
                            print("iOS build SUCCESS! Downloading...")
                            download_and_extract_artifact(token, ios_run_id, 'iOS-IPA', '.ipa', 'PhysicsTypesetter-Nonlinear.ipa', dest_dirs)
                            ios_done = True
                        else:
                            print(f"iOS build FAILED: {conclusion}")
                            ios_done = True
            except Exception as e:
                print(f"Error checking iOS: {e}")

        if not (android_done and ios_done):
            time.sleep(15)

    print("All builds processed!")

if __name__ == '__main__':
    main()
