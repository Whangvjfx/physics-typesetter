import subprocess
import urllib.request
import json
import time
import os
import zipfile
import shutil
from monitor_and_download_both import get_gh_token, download_and_extract_artifact, REPO

def main():
    token = get_gh_token()
    headers = {
        'Authorization': f'Bearer {token}',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'Antigravity-Agent'
    }

    dest_dirs = [
        r"C:\Users\wb686\Desktop",
        r"C:\Users\wb686\Desktop\非线性",
        r"C:\Users\wb686\Desktop\非线性_V4_Pro"
    ]

    head_sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    print(f"Querying GitHub Actions runs for branch feature/ios-formula-variants (HEAD={head_sha[:7]})...")
    run_id = None
    for _ in range(24):
        url = f"https://api.github.com/repos/{REPO}/actions/runs?branch=feature/ios-formula-variants&per_page=10"
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode('utf-8'))
        runs = data.get('workflow_runs', [])
        for r in runs:
            if 'Android' in r.get('name', '') and r.get('head_sha') == head_sha:
                run_id = r['id']
                print(f"Found Android run id={run_id} for {head_sha[:7]}, status={r['status']}, conclusion={r['conclusion']}", flush=True)
                break
        if run_id:
            break
        time.sleep(5)

    if not run_id:
        raise RuntimeError(f"Could not find Android workflow run for feature/ios-formula-variants @ {head_sha[:7]}")

    while True:
        url = f"https://api.github.com/repos/{REPO}/actions/runs/{run_id}"
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req) as resp:
            r = json.loads(resp.read().decode('utf-8'))
        status = r['status']
        conclusion = r['conclusion']
        print(f"[Android Run {run_id}] status={status}, conclusion={conclusion}", flush=True)
        if status == 'completed':
            if conclusion == 'success':
                download_and_extract_artifact(
                    token,
                    run_id,
                    "PhysicsTypesetter-FormulaVariants-Android-APK",
                    ".apk",
                    "PhysicsTypesetter-FormulaVariants.apk",
                    dest_dirs
                )
                return
            else:
                raise RuntimeError(f"Android workflow run {run_id} failed with conclusion={conclusion}")
        time.sleep(10)

if __name__ == "__main__":
    main()
