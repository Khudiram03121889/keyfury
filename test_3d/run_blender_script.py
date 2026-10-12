import subprocess
import time
import sys
import os

blender_exe = r"C:\Users\Dell\AppData\Local\Microsoft\WindowsApps\blender-launcher.exe"
script_to_run = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else r"d:\Keyboard stickman warrior\test_3d\build_cyber_daggers.py"
blend_to_open = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else None


if blend_to_open:
    cmd = [blender_exe, "-b", blend_to_open, "-P", script_to_run]
else:
    cmd = [blender_exe, "-b", "-P", script_to_run]

print(f">>> Launching Blender with: {cmd}")
subprocess.Popen(cmd)

print(">>> Waiting for Blender process to start and complete...")
# Wait up to 10 seconds for blender.exe to appear
started = False
for _ in range(15):
    time.sleep(0.5)
    out = subprocess.check_output('tasklist /FI "IMAGENAME eq blender.exe"', shell=True, text=True)
    if "blender.exe" in out:
        started = True
        break

if started:
    print(">>> blender.exe detected, waiting for completion...")
    while True:
        time.sleep(1.0)
        out = subprocess.check_output('tasklist /FI "IMAGENAME eq blender.exe"', shell=True, text=True)
        if "blender.exe" not in out:
            break
else:
    print(">>> Warning: blender.exe was not detected in tasklist.")


print(">>> Blender finished execution!")
base_name = os.path.splitext(os.path.basename(script_to_run))[0]
script_dir = os.path.dirname(os.path.abspath(script_to_run))
log_candidates = [
    os.path.join(script_dir, f"{base_name}.log"),
    os.path.join(script_dir, f"{base_name}_run.log"),
    r"d:\Keyboard stickman warrior\test_3d\rebuild_valkyrie.log"
]
found_log = None
for cand in log_candidates:
    if os.path.exists(cand):
        found_log = cand
        break

if found_log:
    with open(found_log, "r", encoding="utf-8", errors="ignore") as f:
        print(f">>> Log content ({found_log}):")
        print(f.read())
else:
    print(">>> No matching log file found.")

