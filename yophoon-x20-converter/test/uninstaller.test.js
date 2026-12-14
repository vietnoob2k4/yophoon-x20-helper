import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const ubuntu = new URL('../../uninstaller/uninstall-ubuntu.sh', import.meta.url).pathname;

test('Ubuntu uninstaller cancels without changes, removes only named tools and refuses APT cascades', { skip: process.platform === 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uninstall tools '));
  const script = `source "$UNINSTALL_SCRIPT"
ROOT="$FIXTURE_ROOT"
command() {
  if [[ "$1" == -v ]]; then
    case "$2" in warp-cli|gallery-dl|yt-dlp|rclone|ffmpeg|ffprobe) return 1;; esac
  fi
  builtin command "$@"
}
sudo() { "$@"; }
dpkg-query() { printf 'install ok installed'; }
pipx() {
  if [[ "$1" == list ]]; then printf 'gallery-dl 1.0\\nyt-dlp 1.0\\n'; else echo "pipx $*" >> "$MOCK_LOG"; fi
}
python3() {
  if [[ "$3" != show ]]; then echo "python $*" >> "$MOCK_LOG"; fi
}
apt-get() {
  if [[ "$1" == -s ]]; then
    printf 'Remv ffmpeg [1.0]\\n'
    if [[ "\${CASCADE:-}" == 1 ]]; then printf 'Remv nodejs [22]\\n'; fi
  else echo "apt $*" >> "$MOCK_LOG"; fi
}
main
`;
  try {
    const env = { ...process.env, UNINSTALL_SCRIPT: ubuntu, FIXTURE_ROOT: root, MOCK_LOG: path.join(root, 'log') };
    // Pipe confirmations through bash stdin: never run a real system package manager.
    await exec('bash', ['-c', `printf 'NO\\n' | bash -c "$MOCK_SCRIPT"`], { env: { ...env, MOCK_SCRIPT: script } });
    await assert.rejects(fs.access(path.join(root, '.optional-tools-disabled')));
    await assert.rejects(fs.access(env.MOCK_LOG));
    await exec('bash', ['-c', `printf 'GO\\n' | bash -c "$MOCK_SCRIPT"`], { env: { ...env, MOCK_SCRIPT: script } });
    await fs.access(path.join(root, '.optional-tools-disabled'));
    const log = await fs.readFile(env.MOCK_LOG, 'utf8');
    assert.match(log, /apt remove --no-auto-remove -y cloudflare-warp gallery-dl yt-dlp rclone ffmpeg/);
    assert.match(log, /pipx uninstall gallery-dl/);
    assert.match(log, /python -m pip uninstall -y yt-dlp/);
    assert.doesNotMatch(log, /nodejs|npm|autoremove|pysocks/);
    await fs.writeFile(env.MOCK_LOG, '');
    await assert.rejects(exec('bash', ['-c', `printf 'GO\\n' | bash -c "$MOCK_SCRIPT"`], { env: { ...env, CASCADE: '1', MOCK_SCRIPT: script } }));
    assert.doesNotMatch(await fs.readFile(env.MOCK_LOG, 'utf8'), /apt remove/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Windows uninstaller parses and runs removal flow using mocked package managers', { skip: !process.env.PWSH_PATH || process.platform === 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'windows-uninstall '));
  try {
    const winget = path.join(root, 'winget.exe');
    await fs.writeFile(winget, '#!/usr/bin/env bash\nif [[ "$1" == uninstall ]]; then echo "$*" >> "$MOCK_LOG"; [[ "${MOCK_FAIL:-}" != 1 ]] || exit 1; fi\nexit 0\n', { mode: 0o755 });
    const { stdout } = await exec(process.env.PWSH_PATH, ['-NoLogo', '-NoProfile', '-File', new URL('./uninstaller-windows-check.ps1', import.meta.url).pathname,
      '-UninstallerPath', new URL('../../uninstaller/uninstall-windows.ps1', import.meta.url).pathname, '-FixtureRoot', root], {
      env: { ...process.env, MOCK_WINGET: winget, MOCK_LOG: path.join(root, 'log'), POWERSHELL_TELEMETRY_OPTOUT: '1',
        XDG_CACHE_HOME: path.join(root, 'cache'), XDG_CONFIG_HOME: path.join(root, 'config'), XDG_DATA_HOME: path.join(root, 'data') }
    });
    assert.match(stdout, /PASS: cancel/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Ubuntu launcher keeps web running without reinstalling optional tools after removal', { skip: process.platform === 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'web only '));
  try {
    await fs.mkdir(path.join(root, 'scripts'));
    await fs.mkdir(path.join(root, 'tools'));
    await fs.mkdir(path.join(root, 'yophoon-x20-converter/node_modules/mupdf'), { recursive: true });
    await fs.mkdir(path.join(root, 'yophoon-x20-converter/node_modules/teleproto'), { recursive: true });
    await fs.copyFile(new URL('../../start.sh', import.meta.url), path.join(root, 'start.sh'));
    await fs.copyFile(new URL('../../scripts/warp-setup.sh', import.meta.url), path.join(root, 'scripts/warp-setup.sh'));
    await fs.writeFile(path.join(root, '.optional-tools-disabled'), '');
    await fs.writeFile(path.join(root, 'tools/node'), '#!/usr/bin/env bash\ncase "$1" in -p) echo 22;; -v) echo v22.0.0;; *) echo "node $*" >> "$MOCK_LOG";; esac\n', { mode: 0o755 });
    for (const tool of ['npm', 'sudo', 'apt-get', 'pipx', 'pip', 'warp-cli', 'ffmpeg', 'ffprobe', 'gallery-dl', 'yt-dlp', 'rclone']) {
      await fs.writeFile(path.join(root, 'tools', tool), '#!/usr/bin/env bash\necho "UNEXPECTED $0 $*" >> "$MOCK_LOG"\nexit 1\n', { mode: 0o755 });
    }
    const log = path.join(root, 'log');
    const { stdout } = await exec('bash', [path.join(root, 'start.sh')], { env: { ...process.env, PATH: `${path.join(root, 'tools')}:${process.env.PATH}`, MOCK_LOG: log } });
    assert.match(stdout, /Che do chi mo web/);
    assert.equal((await fs.readFile(log, 'utf8')).trim(), 'node src/server.js');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
