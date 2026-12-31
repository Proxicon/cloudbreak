"""Export one non-sensitive, successful main build record from Woodpecker 3.14."""
import json
import os
import sqlite3
from pathlib import Path

DB = 'file:/opt/woodpecker/server-data/woodpecker.sqlite?mode=ro'
OUT = Path('/run/cloudbreak-result/approved.json')


def approved(db):
    # The step UUID comes from Woodpecker. Repository code cannot choose it.
    row = db.execute("""
        SELECT p.number, p."commit", pkg.uuid
        FROM pipelines p
        JOIN steps pkg ON pkg.pipeline_id=p.id AND pkg.name='package'
        JOIN steps test ON test.pipeline_id=p.id AND test.name='verify'
        JOIN steps src ON src.pipeline_id=p.id AND src.name='clone'
        WHERE p.repo_id=3 AND p.event='push' AND p.ref='refs/heads/main'
          AND p.branch='main' AND p.status='success' AND p.from_fork=0
          AND pkg.state='success' AND test.state='success' AND src.state='success'
          AND pkg.exit_code=0 AND test.exit_code=0 AND src.exit_code=0
          AND test.finished<=pkg.started AND p.finished>=pkg.finished
        ORDER BY p.number DESC LIMIT 1
    """).fetchone()
    return dict(run=row[0], commit=row[1], step=row[2]) if row else {}


if __name__ == '__main__':
    db = sqlite3.connect(DB, uri=True, timeout=3)
    db.execute('PRAGMA query_only=1')
    tmp = OUT.with_suffix('.new')
    tmp.write_text(json.dumps(approved(db))+'\n')
    os.replace(tmp, OUT)
