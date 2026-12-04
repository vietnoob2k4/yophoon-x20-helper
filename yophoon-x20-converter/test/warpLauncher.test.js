import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const setup = new URL('../../scripts/warp-setup.sh', import.meta.url).pathname;
const launcher = new URL('../../start.sh', import.meta.url).pathname;
const shell = (script, env = {}) => exec('bash', ['-euo', 'pipefail', '-c', 'source "$WARP_SETUP_SCRIPT"\n' + script], { env: { ...process.env, WARP_SETUP_SCRIPT: setup, ...env } });

test('launcher and WARP installer parse correctly', async () => {
  await exec('bash', ['-n', launcher]);
  await exec('bash', ['-n', setup]);
});

test('existing WARP is not reinstalled or reconfigured', async () => {
  const { stdout } = await shell(`
    OS_TYPE=linux
    warp_find_cli() { printf '%s\\n' '/existing/warp-cli'; }
    warp_install_linux() { echo UNEXPECTED_INSTALL; return 1; }
    warp_configure_fresh_install() { echo UNEXPECTED_CONFIG; return 1; }
    ensure_warp
  `);
  assert.match(stdout, /giu nguyen cau hinh/);
  assert.doesNotMatch(stdout, /UNEXPECTED/);
});

test('Windows installer invokes the official package without accepting agreements automatically', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'warp-launcher-'));
  try {
    const marker = path.join(dir, 'installed');
    const log = path.join(dir, 'args');
    await fs.writeFile(path.join(dir, 'winget.exe'), '#!/usr/bin/env bash\nprintf "%s\\n" "$@" > "$WARP_TEST_LOG"\ntouch "$WARP_TEST_MARKER"\n', { mode: 0o755 });
    const { stdout } = await shell(`
      OS_TYPE=windows
      warp_find_cli() { if [ -f "$WARP_TEST_MARKER" ]; then echo '/fake/warp-cli'; else return 1; fi; }
      warp_configure_fresh_install() { echo CONFIGURE_FRESH; }
      ensure_warp
    `, { PATH: `${dir}:${process.env.PATH}`, WARP_TEST_LOG: log, WARP_TEST_MARKER: marker });
    const args = await fs.readFile(log, 'utf8');
    assert.match(args, /Cloudflare.Warp/);
    assert.doesNotMatch(args, /accept.*agreements/);
    assert.match(stdout, /CONFIGURE_FRESH/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('installation failure leaves application launch available, and WSL is not reconfigured', async () => {
  const { stdout } = await shell(`
    OS_TYPE=linux
    warp_find_cli() { return 1; }
    warp_install_linux() { echo INSTALL_ATTEMPT; return 1; }
    ensure_warp || echo WARP_NOT_READY
    echo APP_CAN_START
    OS_TYPE=wsl
    ensure_warp || echo WSL_SKIPPED
  `);
  assert.match(stdout, /INSTALL_ATTEMPT/);
  assert.match(stdout, /WARP_NOT_READY\nAPP_CAN_START/);
  assert.match(stdout, /WSL_SKIPPED/);
});

test('first-run setup without an interactive terminal does not accept terms or connect silently', async () => {
  const { stdout } = await shell(`
    fake_warp_cli() { echo UNEXPECTED_COMMAND; return 1; }
    warp_configure_fresh_install fake_warp_cli
  `);
  assert.match(stdout, /xac nhan dieu khoan/);
  assert.doesNotMatch(stdout, /UNEXPECTED_COMMAND/);
});
