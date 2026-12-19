import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// Full scripts require bash, python3, SQLite and GNU coreutils; Linux (CI) only.
const BACKUP = resolve('ops/host/hermes-tenant-backup.sh');
const INSTANCE = '33333333-3333-4333-8333-333333333333';
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function filesUnder(root: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(root)) {
    const p = join(root, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else out.push(p);
  }
  return out;
}

function makeSqlite(path: string) {
  const r = spawnSync('python3', ['-c', 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.execute("create table t(x)"); c.commit(); c.close()', path], { encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
}

describe.skipIf(process.platform === 'win32' || spawnSync('bash', ['--version']).status !== 0)('hermes-tenant-backup SQLite detection', () => {
  it('copies non-SQLite .db files as ordinary files and never follows a symlink outside the volume', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tenant-backup-'));
    dirs.push(dir);
    const bin = join(dir, 'bin');
    const volumes = join(dir, 'volumes');
    const capture = join(dir, 'capture');
    const data = join(volumes, INSTANCE, '_data');
    const outside = join(dir, 'outside.txt');
    mkdirSync(bin); mkdirSync(data, { recursive: true }); mkdirSync(capture);
    mkdirSync(join(data, 'home', '.platformio', '.cache', 'downloads'), { recursive: true });
    makeSqlite(join(data, 'state.db'));
    writeFileSync(join(data, 'home', '.platformio', '.cache', 'downloads', 'usage.db'), '{"cache": true}\n');
    writeFileSync(outside, 'OUTSIDE_SECRET_SHOULD_NOT_BE_COPIED\n');
    spawnSync('ln', ['-s', outside, join(data, 'escape.db')]);

    writeFileSync(join(dir, 'env'), `RESTIC_REPOSITORY=fake\nRESTIC_PASSWORD_FILE=${join(dir, 'pw')}\n`);
    writeFileSync(join(bin, 'docker'), `#!/usr/bin/env bash
if [ "$1" = volume ] && [ "$2" = ls ]; then printf 'hermes-data-%s\\n' "$FAKE_INSTANCE"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = inspect ]; then printf '%s/%s/_data\\n' "$FAKE_VOLUMES_ROOT" "$FAKE_INSTANCE"; exit 0; fi
exit 1
`);
    writeFileSync(join(bin, 'restic'), `#!/usr/bin/env python3
import os, shutil, sys
a = sys.argv[1:]
if a[0] == 'backup':
    stage = a[2]
    tag = next(x for x in a if x.startswith('inst-'))
    dest = os.path.join(os.environ['FAKE_CAPTURE'], tag)
    shutil.copytree(stage, dest, dirs_exist_ok=True)
    with open(dest + '.listing', 'w') as out:
        for root, _dirs, files in os.walk(stage):
            for name in files:
                out.write(os.path.join(root, name) + '\\n')
elif a[0] == 'ls':
    tag = next(x for x in a if x.startswith('inst-'))
    listing = os.path.join(os.environ['FAKE_CAPTURE'], tag + '.listing')
    if os.path.exists(listing):
        sys.stdout.write(open(listing).read())
elif a[0] == 'snapshots':
    print('[]')
elif a[0] not in ('forget', 'prune'):
    sys.exit(1)
`);
    chmodSync(join(bin, 'docker'), 0o755);
    chmodSync(join(bin, 'restic'), 0o755);

    const r = spawnSync('bash', [BACKUP], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        RESTIC_ENV_FILE: join(dir, 'env'),
        STAGE_ROOT: join(dir, 'staging'),
        LOG_FILE: join(dir, 'backup.log'),
        BACKUP_METADATA_DIR: join(dir, 'meta'),
        FAKE_INSTANCE: INSTANCE,
        FAKE_VOLUMES_ROOT: volumes,
        FAKE_CAPTURE: capture,
      },
    });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const captured = join(capture, `inst-${INSTANCE}`);
    const files = filesUnder(captured).map((p) => p.slice(captured.length + 1).replaceAll('\\', '/'));
    expect(files).toEqual(expect.arrayContaining(['state.db', 'home/.platformio/.cache/downloads/usage.db']));
    expect(files).not.toContain('escape.db');
    expect(readFileSync(join(captured, 'home/.platformio/.cache/downloads/usage.db'), 'utf8')).toBe('{"cache": true}\n');
    expect(filesUnder(captured).some((p) => existsSync(p) && readFileSync(p).includes('OUTSIDE_SECRET'))).toBe(false);
    expect(readFileSync(join(dir, 'backup.log'), 'utf8')).toContain(`OK ${INSTANCE} (2 db files)`);
  });

  it('--verify skips a non-SQLite .db file in a restored snapshot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tenant-verify-'));
    dirs.push(dir);
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(join(dir, 'env'), `RESTIC_REPOSITORY=fake\nRESTIC_PASSWORD_FILE=${join(dir, 'pw')}\n`);
    writeFileSync(join(bin, 'docker'), `#!/usr/bin/env bash\nprintf 'hermes-data-%s\\n' "$FAKE_INSTANCE"\n`);
    writeFileSync(join(bin, 'restic'), `#!/usr/bin/env python3
import json, os, pathlib, sqlite3, sys
a = sys.argv[1:]
if a[0] == 'snapshots':
    print(json.dumps([{ 'short_id': 'aaaa0001', 'tags': ['tenant-vol', 'inst-' + os.environ['FAKE_INSTANCE']], 'time': '2026-12-19T00:00:00Z' }]))
elif a[0] == 'restore':
    target = a[a.index('--target') + 1]
    stage = pathlib.Path(target) / os.environ['STAGE_ROOT'].lstrip('/') / os.environ['FAKE_INSTANCE']
    stage.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(stage / 'state.db'); c.execute('create table t(x)'); c.commit(); c.close()
    (stage / 'usage.db').write_text('{"cache": true}\\n')
else:
    sys.exit(1)
`);
    chmodSync(join(bin, 'docker'), 0o755);
    chmodSync(join(bin, 'restic'), 0o755);
    const r = spawnSync('bash', [BACKUP, '--verify'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        RESTIC_ENV_FILE: join(dir, 'env'),
        STAGE_ROOT: join(dir, 'stage'),
        LOG_FILE: join(dir, 'verify.log'),
        BACKUP_METADATA_DIR: join(dir, 'meta'),
        FAKE_INSTANCE: INSTANCE,
      },
    });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toContain('verify OK');
  });
});
