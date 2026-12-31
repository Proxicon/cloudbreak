"""Trusted host-side updater. No repository hooks run as root."""
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

BASE = Path('/opt/cloudbreak')
STATE = BASE / 'admin'
ACTIVE = BASE / 'active'
ROOT = Path('/var/lib/cloudbreak')
CONTROL = ROOT / 'control'
CLOSED = CONTROL / 'closed'
PENDING = CONTROL / 'pending'
RETRYING = CONTROL / 'retrying'
JOURNAL = STATE / 'switch.json'
LIVE = STATE / 'live.json'
# Git writes its negotiation to the SSH child's stdin. Disconnect stdin only
# for the two forced, read-only commands that never consume a request body.
SSH = ['ssh','-T','-F','/dev/null','-o','StrictHostKeyChecking=yes','-o','BatchMode=yes',
       '-o','IdentitiesOnly=yes','-o','ConnectTimeout=6','-o','UserKnownHostsFile=/etc/cloudbreak/hosts']
URL = 'ssh://git@git.example.invalid:2222/pxn/cloudbreak.git'
LIMIT = 96 << 20


def require(ok, why):
    if not ok:
        raise RuntimeError(why)


def command(*args, **options):
    return subprocess.check_output(args, timeout=100, **options)


def record(path, data):
    tmp = path.with_suffix('.tmp')
    with tmp.open('w') as f:
        json.dump(data, f)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)
    sync(path.parent)


def sync(folder):
    fd = os.open(folder, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def tip():
    out = command('git','ls-remote','--exit-code',URL,'refs/heads/main',
                  env={'PATH':'/usr/bin:/bin','GIT_SSH_COMMAND':' '.join(SSH+['-i','/etc/cloudbreak/main'])})
    sha, ref = out.decode().split()
    require(ref=='refs/heads/main' and re.fullmatch('[a-f0-9]{40}',sha), 'Invalid main reference')
    return sha


def approved():
    row = json.loads(command(*SSH,'-n','-i','/etc/cloudbreak/result','cb-result@198.51.100.114'))
    if not row:
        return
    require(re.fullmatch('[A-Z0-9]{26}',row['step']) and type(row['run']) is int and row['run']>0,
            'Invalid approval')
    if row['commit']==tip():
        return row


def package(step):
    body = command(*SSH,'-n','-i','/etc/cloudbreak/package','cb-pack@192.0.2.202',step)
    sha, sep, blob = body.partition(b'\n')
    require(sep and len(blob)<=LIMIT and sha.decode()==hashlib.sha256(blob).hexdigest(), 'Bad package digest')
    return blob,sha.decode()


def unpack(blob, dest, digest):
    require(hashlib.sha256(blob).hexdigest()==digest and len(blob)<=LIMIT, 'Damaged package')
    size = 0
    with tarfile.open(fileobj=io.BytesIO(blob),mode='r:gz') as tar:
        for idx,item in enumerate(tar):
            if item.isdir():
                continue
            p = Path(item.name)
            size += item.size
            require(item.isfile() and not p.is_absolute() and '..' not in p.parts and
                    p.parts[0] in ('dist','dist-server','node_modules','LICENSE','THIRD-PARTY-NOTICES.txt')
                    and size<384<<20 and idx<12000,'Invalid archive entry')
            file = dest/p
            file.parent.mkdir(parents=True,exist_ok=True)
            with file.open('xb') as fd:
                shutil.copyfileobj(tar.extractfile(item),fd)
            file.chmod(0o644)
    require((dest/'dist/crew.html').is_file() and (dest/'dist-server/index.mjs').is_file(), 'Incomplete package')


class StaleHeartbeat(RuntimeError):
    """A delayed status file cannot acknowledge a checkpoint."""


def status():
    value = json.loads((CONTROL/'status.json').read_text())
    age = time.time()*1000-value['at']
    require(not value['failed'], 'Server reported failure')
    require(age > -5000, 'Server status clock ahead')
    if age >= 5000:
        raise StaleHeartbeat('Server status stale')
    return value


def idle(s, now):
    return (not s['players'] and not s['busy'] and
            (not s['emptySince'] or now-s['emptySince']>=60000))


def inspect(app, data, target=None):
    args = ['--check']
    if target:
        target.mkdir(mode=0o700)
        shutil.chown(target,'cloudbreak','cloudbreak')
        args = ['--backup',target]
    return json.loads(command('runuser','-u','cloudbreak','--','env','CLOUDBREAK_DATA='+str(data),
                              '/usr/local/bin/node',app.resolve()/'dist-server/index.mjs',*args))


def switch(link):
    temp = BASE/'swap'
    temp.unlink(missing_ok=True)
    temp.symlink_to(link)
    temp.replace(ACTIVE)
    sync(BASE)


def available(version, world, frozen, minimum):
    for _ in range(50):
        time.sleep(.4)
        try:
            with urllib.request.urlopen('http://127.0.0.1:4190/health',timeout=1) as response:
                h = json.load(response)
            s = status()
            if h['version']!=version or s['version']!=version or s['world']!=world:
                continue
            if frozen and s.get('frozen') and s['saved']==s['tick']==minimum and not h['open']:
                return s
            if not frozen and h['open'] and s['tick']>minimum:
                return s
        except (OSError, ValueError, RuntimeError):
            continue
    raise RuntimeError('Server readiness failed')


def flag(path):
    os.close(os.open(path,os.O_CREAT|os.O_NOFOLLOW|os.O_WRONLY,0o644))
    sync(CONTROL)


def finish(tx):
    # Once committed, recovery must never replace newer progress with an earlier copy.
    if tx['phase']=='draining':
        CLOSED.unlink(missing_ok=True)
        JOURNAL.unlink()
        return
    committed = tx['phase']=='committed'
    if not committed:
        command('systemctl','stop','cloudbreak')
        switch(tx['old'])
        record(STATE/('failed-'+tx['release']['step']+'.json'),tx['release'])
    version = tx['release']['commit'] if committed else tx['previous']
    command('systemctl','start','cloudbreak')
    if CLOSED.exists():
        if tx['canFreeze'] or committed:
            # A recovered old writer may have completed one more save before freezing.
            last = inspect(ACTIVE/'app', ACTIVE/'data')
            require(last['world']==tx['world'] and last['tick']>=tx['tick'],'Wrong rollback save')
            available(version,tx['world'],True,last['tick'])
        else:
            available_legacy(version,tx['world'])
        CLOSED.unlink()
    available(version,tx['world'],False,tx['tick'])
    if committed:
        record(LIVE,tx['release'])
    PENDING.unlink(missing_ok=True)
    RETRYING.unlink(missing_ok=True)
    JOURNAL.unlink()
    sync(STATE)
    print('Live' if committed else 'Rolled back',version,flush=True)


def available_legacy(version,world):
    for _ in range(25):
        time.sleep(.5)
        try:
            s = status()
            if s['version']==version and s['world']==world and s['closed'] and not s['players']:
                return
        except (RuntimeError,OSError):
            pass
    raise RuntimeError('Initial service failed to recover')


def await_checkpoint(since, version, world):
    # The final synchronous SQLite flush can pause the heartbeat. Wait briefly
    # for a fresh report without counting a stale one as solver progress.
    started = progress = last_fresh = time.monotonic()
    last = None
    while time.monotonic() - started < 60:
        time.sleep(.2)
        try:
            s = status()
        except StaleHeartbeat:
            if time.monotonic() - last_fresh >= 10:
                raise
            require(time.monotonic() - progress < 30, 'No progress waiting for checkpoint')
            continue
        last_fresh = time.monotonic()
        require(s['version'] == version and s['world'] == world, 'Writer changed during drain')
        if s['at'] < since or not s['closed']:
            continue
        require(not s['players'] and (not s['emptySince'] or since-s['emptySince'] >= 60000),
                'New activity during drain')
        if s.get('frozen', True) and not s['busy']:
            require('frozen' not in s or s['saved'] == s['tick'], 'Checkpoint not durable')
            return s
        water = s.get('water', {})
        current = sum(w['completed'] for w in water.get('solvers', []))
        if current != last:
            last, progress = current, time.monotonic()
        require(time.monotonic() - progress < 30, 'No progress waiting for checkpoint')
    raise RuntimeError('Checkpoint deadline exceeded')


def apply(release, blob, rehearsal=False):
    step = release['step']
    require(re.fullmatch('[A-Z0-9]{26}',step) and re.fullmatch('[0-9a-f]{40}',release['commit']), 'Bad identity')
    require(not CLOSED.exists(),'Manual maintenance in progress')
    if (STATE/('failed-'+step+'.json')).exists():
        PENDING.unlink(missing_ok=True)
        return
    s = status()
    if s['version']==release['commit']:
        PENDING.unlink(missing_ok=True)
        return
    flag(PENDING)
    if not idle(s,time.time()*1000):
        return
    # Failed drains leave the game open. Back off instead of repeatedly
    # closing admissions every minute on a stuck worker.
    retry = STATE/'retry.json'
    if retry.exists() and not rehearsal:
        prior = json.loads(retry.read_text())
        if prior['step']==step and time.time()<prior['after']:
            return
    RETRYING.unlink(missing_ok=True)
    require(shutil.disk_usage(BASE).free>2<<30,'Insufficient rollback space')
    app = Path(tempfile.mkdtemp(dir=BASE/'releases',prefix=step+'-'))
    app.chmod(0o755)
    # Record intent before closing joins. A reboot during drain needs no rollback.
    try:
        unpack(blob,app,release['sha256'])
        if not rehearsal:
            require(tip()==release['commit'],'Superseded')
    except Exception:
        shutil.rmtree(app)
        raise
    record(JOURNAL,dict(phase='draining'))
    flag(CLOSED)
    try:
        # Never trust the previous sample after closing the join gate.
        since = time.time()*1000
        s = await_checkpoint(since, s['version'], s['world'])
        if not rehearsal:
            require(tip()==release['commit'],'Main changed during drain')
        tx = dict(phase='testing',old=str(ACTIVE.resolve()),previous=s['version'],world=s['world'],
                  tick=s['tick'],canFreeze='frozen' in s,release=release)
        record(JOURNAL,tx)
    except Exception:
        CLOSED.unlink(missing_ok=True)
        JOURNAL.unlink(missing_ok=True)
        if not rehearsal:
            flag(RETRYING)
            record(retry,dict(step=step,after=time.time()+300))
        shutil.rmtree(app)
        raise
    try:
        command('systemctl','stop','cloudbreak')
        result = command('systemctl','show','-p','Result','--value','cloudbreak').strip()
        require(result==b'success','Final save failed')
        data = ROOT/'worlds'/app.name
        checkpoint = inspect(ACTIVE/'app',ACTIVE/'data',data)
        require(checkpoint['world']==tx['world'] and checkpoint['tick']>=tx['tick'],'Backup mismatch')
        tx['tick'] = checkpoint['tick']
        require(inspect(app,data)==checkpoint,'Incompatible save')
        bundle = BASE/'bundles'/app.name
        bundle.mkdir()
        (bundle/'app').symlink_to(app)
        (bundle/'data').symlink_to(data)
        (bundle/'runtime.env').write_text('CLOUDBREAK_DATA=/opt/cloudbreak/active/data\nCLOUDBREAK_VERSION='+release['commit']+'\n')
        switch(bundle)
        command('systemctl','start','cloudbreak')
        available(release['commit'],tx['world'],True,tx['tick'])
        if not rehearsal:
            require(tip()==release['commit'],'Stale before activation')
        tx['phase']='committed'
        record(JOURNAL,tx)
    finally:
        finish(json.loads(JOURNAL.read_text()))


def main():
    os.umask(0o022)
    with (STATE/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if JOURNAL.exists():
            finish(json.loads(JOURNAL.read_text()))
            return
        if sys.argv[1:]==['backup']:
            target = ROOT/'backups'/time.strftime('%Y%m%d-%H%M%S',time.gmtime())
            result = inspect(ACTIVE/'app',ACTIVE/'data',target)
            require(inspect(ACTIVE/'app',target)==result,'Restore check failed')
            record(target/'verified.json',dict(**result,release=ACTIVE.resolve().name))
            print('Verified snapshot',target.name,result['tick'])
            return
        require(len(sys.argv)==1,'Unsupported action')
        row = approved()
        if not row or row['commit']==status()['version'] or (STATE/('failed-'+row['step']+'.json')).exists():
            PENDING.unlink(missing_ok=True)
            RETRYING.unlink(missing_ok=True)
            return
        if not idle(status(),time.time()*1000):
            flag(PENDING)
            return
        blob,digest = package(row['step'])
        row.update(sha256=digest,client=row['commit'],server=row['commit'],schema=1)
        record(STATE/'candidate.json',row)
        apply(row,blob)


if __name__=='__main__':
    main()
