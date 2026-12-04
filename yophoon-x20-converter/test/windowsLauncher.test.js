import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const pwsh = process.env.PWSH_PATH;

test('Windows launcher runs its PowerShell control flow using mocked Windows tools', { skip: !pwsh || process.platform === 'win32' }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'windows-launcher-'));
  try {
    const tools = path.join(root, 'fake tools');
    await fs.mkdir(tools);
    const installed = path.join(root, 'node-installed');
    await fs.writeFile(path.join(tools, 'node.exe'), '#!/usr/bin/env bash\nif [ -f "$FAKE_NODE_INSTALLED" ]; then echo v22.0.0; else echo v16.0.0; fi\n', { mode: 0o755 });
    const { stdout } = await exec(pwsh, ['-NoLogo', '-NoProfile', '-File', new URL('./windows-launcher-check.ps1', import.meta.url).pathname,
      '-LauncherPath', new URL('../../scripts/start-windows.ps1', import.meta.url).pathname, '-FixtureRoot', root], {
      env: { ...process.env, POWERSHELL_TELEMETRY_OPTOUT: '1', XDG_CACHE_HOME: path.join(root, 'cache'),
        XDG_CONFIG_HOME: path.join(root, 'config'), XDG_DATA_HOME: path.join(root, 'data'), FAKE_NODE_INSTALLED: installed }
    });
    assert.match(stdout, /PASS: syntax/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
