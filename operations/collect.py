"""Run on the dedicated Docker host, outside Woodpecker job workspaces."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time

OUT = Path('/var/lib/cloudbreak-packages')
LIMIT = 96 << 20


def docker(*args):
    return subprocess.check_output(['docker', *args], timeout=8, text=True).strip()


def collect(cid):
    if not re.fullmatch(r'[0-9a-f]{12,64}', cid):
        return
    metadata = docker('inspect', '-f', '{{.Name}} {{index .Config.Labels "wp_uuid"}} {{index .Config.Labels "wp_step"}}', cid)
    match = re.fullmatch(r'/wp_([A-Z0-9]{26}) \1 package', metadata)
    if not match:
        return
    step = match[1]
    final = OUT / step
    if final.exists():
        return
    mounts = json.loads(docker('inspect', '-f', '{{json .Mounts}}', cid))
    mount, = (m for m in mounts if m['Type']=='volume' and m['Destination']=='/woodpecker')
    if not re.fullmatch('wp_[a-z0-9]+_0_default', mount['Name']):
        return
    # Only the host chooses the storage path. No symlinks from job to host.
    folder = os.open(mount['Source'], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for part in ('src','git.example.invalid','pxn','cloudbreak'):
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=folder)
            os.close(folder)
            folder = child
        for _ in range(120):
            try:
                fd = os.open('cloudbreak.tar.gz', os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=folder)
                break
            except FileNotFoundError:
                time.sleep(.25)
        else:
            return
        with os.fdopen(fd,'rb') as source:
            import stat
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or not 1 <= info.st_size <= LIMIT:
                return
            blob = source.read(LIMIT+1)
            if len(blob) != info.st_size:
                return
    finally:
        os.close(folder)
    tmp = OUT / (step+'.tmp')
    tmp.write_bytes(hashlib.sha256(blob).hexdigest().encode()+b'\n'+blob)
    tmp.rename(final)
    print('Collected step', step, len(blob), flush=True)
    # Keep up to eight private artifacts. Only completed step IDs are eligible.
    files = sorted(p for p in OUT.iterdir() if re.fullmatch('[A-Z0-9]{26}',p.name))
    for old in files[:-8]:
        old.unlink()


if __name__ == '__main__':
    os.umask(0o027)
    with subprocess.Popen(['docker','events','--since','1m','--filter','type=container',
                           '--filter','event=start','--filter','label=wp_step=package',
                           '--format','{{.Actor.ID}}'],stdout=subprocess.PIPE,text=True) as events:
        for line in events.stdout:
            try:
                collect(line.strip())
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                print('Could not collect step', type(exc).__name__, flush=True)
