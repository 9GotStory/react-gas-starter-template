import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveClaspEntrypoint, resolveNpmInvocation, runGasDeployGuard } from './gas-deploy.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const scriptPath = resolve(scriptDir, 'gas-deploy.mjs');
const repoRoot = resolve(scriptDir, '..');

const VALID_CODE = [
  'function doGet(e) { return { action: e?.parameter?.action }; }',
  'function doPost(e) { return { body: e?.postData?.contents }; }',
].join('\n');

const VALID_MANIFEST = JSON.stringify(
  {
    timeZone: 'Asia/Bangkok',
    dependencies: {},
    exceptionLogging: 'STACKDRIVER',
    runtimeVersion: 'V8',
    oauthScopes: ['https://www.googleapis.com/auth/spreadsheets'],
    webapp: {
      executeAs: 'USER_DEPLOYING',
      access: 'MYSELF',
    },
  },
  null,
  2,
);

const VALID_DUAL_ENV_OPTIONS = {
  stagingClasp: { scriptId: 'script-staging-001', srcDir: 'dist' },
  prodClasp: { scriptId: 'script-prod-001', srcDir: 'dist' },
  stagingEnv: 'GAS_DEPLOYMENT_ID=deploy-staging-001\nSPREADSHEET_ID=sheet-staging-001\n',
  prodEnv: 'GAS_DEPLOYMENT_ID=deploy-prod-001\nSPREADSHEET_ID=sheet-prod-001\n',
};

const tempDirs = [];

function createWorkspaceFixture({
  stagingClasp = { scriptId: 'script-staging-001', srcDir: 'dist' },
  prodClasp = null,
  stagingEnv = 'GAS_DEPLOYMENT_ID=AKfycbStagingDeploy001\nSPREADSHEET_ID=sheet-staging-001\n',
  prodEnv = null,
  distFiles = { 'Code.js': VALID_CODE, 'appsscript.json': VALID_MANIFEST },
} = {}) {
  const rootDir = mkdtempSync(join(tmpdir(), 'gas-deploy-test-'));
  tempDirs.push(rootDir);

  const backendDir = join(rootDir, 'backend');
  mkdirSync(backendDir, { recursive: true });

  if (stagingClasp !== null) {
    writeFileSync(
      join(backendDir, '.clasp.staging.json'),
      typeof stagingClasp === 'string' ? stagingClasp : JSON.stringify(stagingClasp, null, 2),
      'utf8',
    );
  }
  if (prodClasp !== null) {
    writeFileSync(
      join(backendDir, '.clasp.prod.json'),
      typeof prodClasp === 'string' ? prodClasp : JSON.stringify(prodClasp, null, 2),
      'utf8',
    );
  }
  if (stagingEnv !== null) {
    writeFileSync(join(backendDir, '.env.staging'), stagingEnv, 'utf8');
  }
  if (prodEnv !== null) {
    writeFileSync(join(backendDir, '.env.prod'), prodEnv, 'utf8');
  }
  if (distFiles !== null) {
    const distDir = join(backendDir, 'dist');
    mkdirSync(distDir, { recursive: true });
    for (const [name, content] of Object.entries(distFiles)) {
      writeFileSync(join(distDir, name), content, 'utf8');
    }
  }

  return rootDir;
}

function initGitRepo(rootDir) {
  const run = (args) => {
    const res = spawnSync('git', args, { cwd: rootDir, encoding: 'utf8' });
    if (res.status !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
    }
  };
  writeFileSync(
    join(rootDir, '.gitignore'),
    '.clasp*.json\n!.clasp.json.example\n.env*\n!.env.example\ndist/\n',
    'utf8',
  );
  writeFileSync(join(rootDir, 'README.md'), '# fixture\n', 'utf8');
  run(['init']);
  run(['config', 'user.email', 'test@example.com']);
  run(['config', 'user.name', 'Test User']);
  run(['add', '.gitignore', 'README.md']);
  run(['commit', '-m', 'chore: initial commit']);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('runGasDeployGuard — Slice 1: Staging build, bundle verification & clasp -P', () => {
  it('enforces build and GAS bundle verification before invoking clasp -P push -f on staging push', async () => {
    const rootDir = createWorkspaceFixture({
      stagingEnv: 'GAS_DEPLOYMENT_ID=\nSPREADSHEET_ID=sheet-staging-001\n',
    });
    const calls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'push',
      runBuild: () => {
        calls.push(['build']);
        return { ok: true, stdout: '', stderr: '' };
      },
      runClasp: (args) => {
        calls.push(['clasp', ...args]);
        return { ok: true, stdout: 'Pushed 2 files.', stderr: '' };
      },
    });

    expect(result.ok).toBe(true);
    expect(calls).toEqual([['build'], ['clasp', '-P', '.clasp.staging.json', 'push', '-f']]);
  });

  it('aborts without invoking clasp when production build fails', async () => {
    const rootDir = createWorkspaceFixture();
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'push',
      runBuild: () => ({ ok: false, stdout: '', stderr: 'tsc failed' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/build failed/i);
    expect(claspCalls).toEqual([]);
  });

  it('aborts without invoking clasp when GAS bundle verification fails', async () => {
    const rootDir = createWorkspaceFixture({
      distFiles: {
        'Code.js': 'function doGet() { return {}; }',
        'appsscript.json': VALID_MANIFEST,
      },
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'push',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/doPost/);
    expect(claspCalls).toEqual([]);
  });

  it('runs immutable versioned deployment (push -f -> create-version -> update-deployment) using clasp -P on staging deploy', async () => {
    const rootDir = createWorkspaceFixture();
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      version: 'v1.0.0-rc.1',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runGit: (args) => {
        if (args[0] === 'rev-parse') return { ok: true, stdout: 'abc1234\n', stderr: '' };
        return { ok: true, stdout: '', stderr: '' };
      },
      runClasp: (args) => {
        claspCalls.push(args);
        if (args.includes('create-version')) {
          return { ok: true, stdout: JSON.stringify({ versionNumber: 12 }), stderr: '' };
        }
        return { ok: true, stdout: 'ok', stderr: '' };
      },
    });

    expect(result.ok).toBe(true);
    expect(result.versionNumber).toBe(12);
    expect(claspCalls).toEqual([
      ['-P', '.clasp.staging.json', 'push', '-f'],
      ['-P', '.clasp.staging.json', '--json', 'create-version', 'v1.0.0-rc.1 (abc1234)'],
      [
        '-P',
        '.clasp.staging.json',
        'update-deployment',
        'AKfycbStagingDeploy001',
        '-V',
        '12',
        '-d',
        'v1.0.0-rc.1 (abc1234)',
      ],
    ]);
  });

  it.each([
    { failingStep: 'push', expectedCalls: ['push'] },
    { failingStep: 'create-version', expectedCalls: ['push', 'create-version'] },
    {
      failingStep: 'update-deployment',
      expectedCalls: ['push', 'create-version', 'update-deployment'],
    },
  ])(
    'stops the deploy sequence and reports the failure when clasp $failingStep fails',
    async ({ failingStep, expectedCalls }) => {
      const rootDir = createWorkspaceFixture();
      const claspSteps = [];
      const stepOf = (args) =>
        ['push', 'create-version', 'update-deployment'].find((step) => args.includes(step));

      const result = await runGasDeployGuard({
        rootDir,
        env: 'staging',
        action: 'deploy',
        version: 'v1.0.0-rc.1',
        runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
        runGit: () => ({ ok: true, stdout: 'abc1234\n', stderr: '' }),
        runClasp: (args) => {
          const step = stepOf(args);
          claspSteps.push(step);
          if (step === failingStep) {
            return { ok: false, stdout: '', stderr: `simulated ${step} outage` };
          }
          if (step === 'create-version') {
            return { ok: true, stdout: JSON.stringify({ versionNumber: 7 }), stderr: '' };
          }
          return { ok: true, stdout: 'ok', stderr: '' };
        },
      });

      expect(result.ok).toBe(false);
      expect(result.errors.join('\n')).toContain(
        `clasp ${failingStep} failed: simulated ${failingStep} outage`,
      );
      expect(claspSteps).toEqual(expectedCalls);
    },
  );

  it('never updates the deployment when clasp create-version output has no version number', async () => {
    const rootDir = createWorkspaceFixture();
    const claspSteps = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      version: 'v1.0.0-rc.1',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runGit: () => ({ ok: true, stdout: 'abc1234\n', stderr: '' }),
      runClasp: (args) => {
        claspSteps.push(args.find((arg) => !arg.startsWith('-') && !arg.endsWith('.json')));
        return { ok: true, stdout: 'unexpected clasp output', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/could not parse GAS versionNumber/i);
    expect(claspSteps).toEqual(['push', 'create-version']);
  });

  it('ignores inline comments and quotes in env files so IDs reach clasp exactly as written', async () => {
    const rootDir = createWorkspaceFixture({
      stagingEnv:
        'GAS_DEPLOYMENT_ID=AKfycbStagingDeploy001 # staging web app\nSPREADSHEET_ID="sheet-staging-001" # staging data\n',
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      version: 'v1.0.0-rc.1',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runGit: () => ({ ok: true, stdout: 'abc1234\n', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: JSON.stringify({ versionNumber: 3 }), stderr: '' };
      },
    });

    expect(result.ok).toBe(true);
    expect(claspCalls[2]).toEqual([
      '-P',
      '.clasp.staging.json',
      'update-deployment',
      'AKfycbStagingDeploy001',
      '-V',
      '3',
      '-d',
      'v1.0.0-rc.1 (abc1234)',
    ]);
  });

  it('rejects missing or placeholder staging config and invalid srcDir', async () => {
    const placeholderRoot = createWorkspaceFixture({
      stagingClasp: { scriptId: 'YOUR_APPS_SCRIPT_ID', srcDir: 'src' },
      stagingEnv: 'GAS_DEPLOYMENT_ID=\nSPREADSHEET_ID=YOUR_GOOGLE_SPREADSHEET_ID\n',
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir: placeholderRoot,
      env: 'staging',
      action: 'deploy',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    const joined = result.errors.join('\n');
    expect(joined).toMatch(/scriptId/i);
    expect(joined).toMatch(/srcDir|rootDir/i);
    expect(joined).toMatch(/deploymentId/i);
    expect(joined).toMatch(/SPREADSHEET_ID/);
    expect(claspCalls).toEqual([]);
  });
});

describe('runGasDeployGuard — Slice 2: Staging vs Production isolation', () => {
  it('rejects identical scriptId between Staging and Production', async () => {
    const rootDir = createWorkspaceFixture({
      stagingClasp: { scriptId: 'shared-script-id', srcDir: 'dist' },
      prodClasp: { scriptId: 'shared-script-id', srcDir: 'dist' },
      stagingEnv: 'GAS_DEPLOYMENT_ID=deploy-staging-001\nSPREADSHEET_ID=sheet-staging-001\n',
      prodEnv: 'GAS_DEPLOYMENT_ID=deploy-prod-001\nSPREADSHEET_ID=sheet-prod-001\n',
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/scriptId.*distinct|same scriptId/i);
    expect(claspCalls).toEqual([]);
  });

  it('rejects identical deploymentId between Staging and Production', async () => {
    const rootDir = createWorkspaceFixture({
      stagingClasp: { scriptId: 'script-staging-001', srcDir: 'dist' },
      prodClasp: { scriptId: 'script-prod-001', srcDir: 'dist' },
      stagingEnv: 'GAS_DEPLOYMENT_ID=AKfycbSharedDeploy\nSPREADSHEET_ID=sheet-staging-001\n',
      prodEnv: 'GAS_DEPLOYMENT_ID=AKfycbSharedDeploy\nSPREADSHEET_ID=sheet-prod-001\n',
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/deploymentId.*distinct|same deploymentId/i);
    expect(claspCalls).toEqual([]);
  });

  it('rejects identical SPREADSHEET_ID between Staging and Production without printing raw IDs', async () => {
    const secretSheetId = '1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210';
    const rootDir = createWorkspaceFixture({
      stagingClasp: { scriptId: 'script-staging-001', srcDir: 'dist' },
      prodClasp: { scriptId: 'script-prod-001', srcDir: 'dist' },
      stagingEnv: `GAS_DEPLOYMENT_ID=deploy-staging-001\nSPREADSHEET_ID=${secretSheetId}\n`,
      prodEnv: `GAS_DEPLOYMENT_ID=deploy-prod-001\nSPREADSHEET_ID=${secretSheetId}\n`,
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    const joined = result.errors.join('\n');
    expect(joined).toMatch(/SPREADSHEET_ID.*distinct|same SPREADSHEET_ID/i);
    expect(joined).not.toContain(secretSheetId);
    expect(claspCalls).toEqual([]);
  });

  it.each([
    {
      name: 'an inline comment',
      stagingValue: '1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210 # staging',
      prodValue: '1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210',
    },
    {
      name: 'quotes followed by a comment',
      stagingValue: '"1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210" # staging',
      prodValue: "'1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210'",
    },
    {
      name: 'a full Google Sheets URL',
      stagingValue:
        'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210/edit#gid=0',
      prodValue: '1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210',
    },
  ])(
    'still rejects the same SPREADSHEET_ID when one environment writes it with $name',
    async ({ stagingValue, prodValue }) => {
      const rootDir = createWorkspaceFixture({
        stagingClasp: { scriptId: 'script-staging-001', srcDir: 'dist' },
        prodClasp: { scriptId: 'script-prod-001', srcDir: 'dist' },
        stagingEnv: `GAS_DEPLOYMENT_ID=deploy-staging-001\nSPREADSHEET_ID=${stagingValue}\n`,
        prodEnv: `GAS_DEPLOYMENT_ID=deploy-prod-001\nSPREADSHEET_ID=${prodValue}\n`,
      });
      const claspCalls = [];

      const result = await runGasDeployGuard({
        rootDir,
        env: 'staging',
        action: 'deploy',
        runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
        runClasp: (args) => {
          claspCalls.push(args);
          return { ok: true, stdout: '', stderr: '' };
        },
      });

      expect(result.ok).toBe(false);
      expect(result.errors.join('\n')).toMatch(/SPREADSHEET_ID must be distinct/);
      expect(result.errors.join('\n')).not.toContain('1AbCdEfGhIjKlMnOpQrStUvWxYz9876543210');
      expect(claspCalls).toEqual([]);
    },
  );

  it('rejects Production deployment when Staging config is missing so isolation cannot be bypassed', async () => {
    const rootDir = createWorkspaceFixture({
      stagingClasp: null,
      stagingEnv: null,
      prodClasp: { scriptId: 'script-prod-001', srcDir: 'dist' },
      prodEnv: 'GAS_DEPLOYMENT_ID=deploy-prod-001\nSPREADSHEET_ID=sheet-prod-001\n',
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      version: 'v1.0.0',
      confirm: 'DEPLOY PROD v1.0.0',
      envVars: {},
      runGit: () => ({ ok: true, stdout: '', stderr: '' }),
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/Staging/i);
    expect(claspCalls).toEqual([]);
  });
});

describe('runGasDeployGuard — Slice 3: Production safety gates', () => {
  it('blocks Production deployment inside CI so merging to main never auto-deploys Production', async () => {
    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    initGitRepo(rootDir);
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      version: 'v1.0.0',
      confirm: 'DEPLOY PROD v1.0.0',
      envVars: { CI: 'true' },
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/CI|auto-deploy/i);
    expect(claspCalls).toEqual([]);
  });

  it('rejects Production deployment when the Git working tree is dirty', async () => {
    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    initGitRepo(rootDir);
    writeFileSync(join(rootDir, 'README.md'), '# modified uncommitted change\n', 'utf8');
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      version: 'v1.0.0',
      confirm: 'DEPLOY PROD v1.0.0',
      envVars: {},
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/clean Git working tree/i);
    expect(claspCalls).toEqual([]);
  });

  it('requires a valid SemVer --version for Production deploy', async () => {
    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    initGitRepo(rootDir);
    const claspCalls = [];

    const missingVersion = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      confirm: 'DEPLOY PROD v1.0.0',
      envVars: {},
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(missingVersion.ok).toBe(false);
    expect(missingVersion.errors.join('\n')).toMatch(/SemVer|--version/i);
    expect(claspCalls).toEqual([]);
  });

  it('rejects Production deploy and push when explicit confirmation is missing or wrong', async () => {
    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    initGitRepo(rootDir);
    const claspCalls = [];

    const missingConfirm = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      version: 'v1.0.0',
      envVars: {},
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(missingConfirm.ok).toBe(false);
    expect(missingConfirm.errors.join('\n')).toMatch(/DEPLOY PROD v1\.0\.0/);

    const wrongConfirm = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'push',
      confirm: 'yes',
      envVars: {},
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(wrongConfirm.ok).toBe(false);
    expect(wrongConfirm.errors.join('\n')).toMatch(/PUSH PROD/);
    expect(claspCalls).toEqual([]);
  });

  it('deploys Production with clasp -P when Git tree is clean, environments are isolated, SemVer is valid, and confirmation matches', async () => {
    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    initGitRepo(rootDir);
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      version: 'v1.2.0',
      confirmPrompt: async (expectedPhrase) => expectedPhrase,
      envVars: {},
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        if (args.includes('create-version')) {
          return { ok: true, stdout: JSON.stringify({ versionNumber: 7 }), stderr: '' };
        }
        return { ok: true, stdout: 'ok', stderr: '' };
      },
    });

    expect(result.ok).toBe(true);
    expect(result.versionNumber).toBe(7);
    expect(claspCalls[0]).toEqual(['-P', '.clasp.prod.json', 'push', '-f']);
    expect(claspCalls[1].slice(0, 4)).toEqual([
      '-P',
      '.clasp.prod.json',
      '--json',
      'create-version',
    ]);
    expect(claspCalls[1][4]).toMatch(/^v1\.2\.0 \([0-9a-f]+\)$/);
    expect(claspCalls[2].slice(0, 6)).toEqual([
      '-P',
      '.clasp.prod.json',
      'update-deployment',
      'deploy-prod-001',
      '-V',
      '7',
    ]);
  });
});

const PUBLIC_MANIFEST = VALID_MANIFEST.replace('"MYSELF"', '"ANYONE_ANONYMOUS"');

describe('runGasDeployGuard — Slice 5: Web App access approval (ADR-0003)', () => {
  it('refuses to push or deploy a manifest opened beyond MYSELF until that environment approves it', async () => {
    const rootDir = createWorkspaceFixture({
      distFiles: { 'Code.js': VALID_CODE, 'appsscript.json': PUBLIC_MANIFEST },
    });
    const claspCalls = [];

    for (const action of ['push', 'deploy']) {
      const result = await runGasDeployGuard({
        rootDir,
        env: 'staging',
        action,
        runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
        runClasp: (args) => {
          claspCalls.push(args);
          return { ok: true, stdout: '', stderr: '' };
        },
      });

      expect(result.ok).toBe(false);
      const joined = result.errors.join('\n');
      expect(joined).toMatch(/ANYONE_ANONYMOUS/);
      expect(joined).toMatch(/Security Review/i);
      expect(joined).toMatch(/GAS_APPROVED_WEBAPP_ACCESS/);
      expect(joined).toMatch(/\.env\.staging/);
    }

    expect(claspCalls).toEqual([]);
  });

  it('deploys an opened manifest once the target environment approves that exact access level', async () => {
    const rootDir = createWorkspaceFixture({
      stagingEnv:
        'GAS_DEPLOYMENT_ID=AKfycbStagingDeploy001\nSPREADSHEET_ID=sheet-staging-001\nGAS_APPROVED_WEBAPP_ACCESS=ANYONE_ANONYMOUS\n',
      distFiles: { 'Code.js': VALID_CODE, 'appsscript.json': PUBLIC_MANIFEST },
    });
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'deploy',
      version: 'v1.0.0-rc.1',
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
      runGit: () => ({ ok: true, stdout: 'abc1234\n', stderr: '' }),
      runClasp: (args) => {
        claspCalls.push(args);
        if (args.includes('create-version')) {
          return { ok: true, stdout: JSON.stringify({ versionNumber: 3 }), stderr: '' };
        }
        return { ok: true, stdout: 'ok', stderr: '' };
      },
    });

    expect(result.ok).toBe(true);
    expect(
      claspCalls.map((args) => args.find((arg) => !arg.startsWith('-') && !arg.startsWith('.'))),
    ).toEqual(['push', 'create-version', 'update-deployment']);
  });

  it('never lets a Staging approval or a different approved level open Production, even on --dry-run', async () => {
    const stagingApprovedOnly = createWorkspaceFixture({
      ...VALID_DUAL_ENV_OPTIONS,
      stagingEnv: `${VALID_DUAL_ENV_OPTIONS.stagingEnv}GAS_APPROVED_WEBAPP_ACCESS=ANYONE_ANONYMOUS\n`,
      distFiles: { 'Code.js': VALID_CODE, 'appsscript.json': PUBLIC_MANIFEST },
    });
    const narrowerProdApproval = createWorkspaceFixture({
      ...VALID_DUAL_ENV_OPTIONS,
      prodEnv: `${VALID_DUAL_ENV_OPTIONS.prodEnv}GAS_APPROVED_WEBAPP_ACCESS=ANYONE\n`,
      distFiles: { 'Code.js': VALID_CODE, 'appsscript.json': PUBLIC_MANIFEST },
    });
    const claspCalls = [];

    for (const rootDir of [stagingApprovedOnly, narrowerProdApproval]) {
      const result = await runGasDeployGuard({
        rootDir,
        env: 'prod',
        action: 'deploy',
        version: 'v1.0.0',
        confirm: 'DEPLOY PROD v1.0.0',
        dryRun: true,
        envVars: {},
        runGit: () => ({ ok: true, stdout: '', stderr: '' }),
        runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
        runClasp: (args) => {
          claspCalls.push(args);
          return { ok: true, stdout: '', stderr: '' };
        },
      });

      expect(result.ok).toBe(false);
      const joined = result.errors.join('\n');
      expect(joined).toMatch(/ANYONE_ANONYMOUS/);
      expect(joined).toMatch(/Production/);
      expect(joined).toMatch(/\.env\.prod/);
    }

    expect(claspCalls).toEqual([]);
  });
});

describe('runGasDeployGuard — Slice 6: OAuth scopes and Execution API approval (ADR-0003)', () => {
  const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
  const MAIL_SCOPE = 'https://mail.google.com/';

  function pushToStaging(manifestOverrides, approvals = '') {
    const rootDir = createWorkspaceFixture({
      stagingEnv: `GAS_DEPLOYMENT_ID=\nSPREADSHEET_ID=sheet-staging-001\n${approvals}`,
      distFiles: {
        'Code.js': VALID_CODE,
        'appsscript.json': JSON.stringify({ ...JSON.parse(VALID_MANIFEST), ...manifestOverrides }),
      },
    });
    return runGasDeployGuard({
      rootDir,
      env: 'staging',
      action: 'push',
      dryRun: true,
      runBuild: () => ({ ok: true, stdout: '', stderr: '' }),
    });
  }

  it('refuses scopes beyond Sheets until every one of them is approved', async () => {
    const manifest = { oauthScopes: [SHEETS_SCOPE, DRIVE_SCOPE, MAIL_SCOPE] };

    for (const approvals of ['', `GAS_APPROVED_OAUTH_SCOPES=${DRIVE_SCOPE}\n`]) {
      const result = await pushToStaging(manifest, approvals);
      expect(result.ok).toBe(false);
      const joined = result.errors.join('\n');
      expect(joined).toContain(MAIL_SCOPE);
      expect(joined).toMatch(/GAS_APPROVED_OAUTH_SCOPES/);
      expect(joined).toMatch(/Security Review/);
    }

    const approved = await pushToStaging(
      manifest,
      `GAS_APPROVED_OAUTH_SCOPES="${DRIVE_SCOPE}, ${MAIL_SCOPE}"\n`,
    );
    expect(approved.ok).toBe(true);
  });

  it('refuses a manifest without oauthScopes, which would let Apps Script choose them', async () => {
    const result = await pushToStaging({ oauthScopes: undefined });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/list oauthScopes explicitly/);
  });

  it('refuses an Execution API opened beyond MYSELF, which a Web App approval does not cover', async () => {
    const manifest = { executionApi: { access: 'ANYONE' } };

    const refused = await pushToStaging(manifest, 'GAS_APPROVED_WEBAPP_ACCESS=ANYONE\n');
    expect(refused.ok).toBe(false);
    expect(refused.errors.join('\n')).toMatch(/GAS_APPROVED_EXECUTION_API_ACCESS=ANYONE/);

    const approved = await pushToStaging(manifest, 'GAS_APPROVED_EXECUTION_API_ACCESS=ANYONE\n');
    expect(approved.ok).toBe(true);
    expect((await pushToStaging({ executionApi: { access: 'MYSELF' } })).ok).toBe(true);
  });
});

describe('npm scripts', () => {
  it('never push or deploy to Apps Script without going through the deploy guard', () => {
    for (const packageJson of ['package.json', 'backend/package.json']) {
      const { scripts } = JSON.parse(readFileSync(join(repoRoot, packageJson), 'utf8'));
      for (const [name, command] of Object.entries(scripts)) {
        expect(command, `${packageJson} "${name}"`).not.toMatch(
          /clasp\b.*\b(?:push|create-deployment|update-deployment|deploy|redeploy)\b/,
        );
      }
    }
  });
});

describe('runGasDeployGuard — Slice 4: Dry-run, CLI seam & gitignore verification', () => {
  it('supports --dry-run by running all checks, build, and bundle verification without invoking clasp', async () => {
    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    initGitRepo(rootDir);
    let buildCount = 0;
    const claspCalls = [];

    const result = await runGasDeployGuard({
      rootDir,
      env: 'prod',
      action: 'deploy',
      version: 'v1.0.0',
      confirm: 'DEPLOY PROD v1.0.0',
      dryRun: true,
      envVars: {},
      runBuild: () => {
        buildCount += 1;
        return { ok: true, stdout: '', stderr: '' };
      },
      runClasp: (args) => {
        claspCalls.push(args);
        return { ok: true, stdout: '', stderr: '' };
      },
    });

    expect(result.ok).toBe(true);
    expect(result.dryRun).toBe(true);
    expect(buildCount).toBe(1);
    expect(claspCalls).toEqual([]);
    expect(result.plannedCommands).toHaveLength(3);
    expect(result.plannedCommands[0]).toEqual(['-P', '.clasp.prod.json', 'push', '-f']);
    expect(result.plannedCommands[1].slice(0, 4)).toEqual([
      '-P',
      '.clasp.prod.json',
      '--json',
      'create-version',
    ]);
    expect(result.plannedCommands[2].slice(0, 4)).toEqual([
      '-P',
      '.clasp.prod.json',
      'update-deployment',
      'deploy-prod-001',
    ]);
  });

  it('runs via CLI subprocess: exits 0 on --help and valid --dry-run, exits 1 on guard violations', () => {
    const helpRun = spawnSync(process.execPath, [scriptPath, '--help'], { encoding: 'utf8' });
    expect(helpRun.status).toBe(0);
    expect(helpRun.stdout).toMatch(/Usage:/);

    const rootDir = createWorkspaceFixture(VALID_DUAL_ENV_OPTIONS);
    writeFileSync(
      join(rootDir, 'package.json'),
      JSON.stringify({ name: 'fixture', scripts: { build: 'node -e "process.exit(0)"' } }),
      'utf8',
    );
    initGitRepo(rootDir);
    spawnSync('git', ['add', 'package.json'], { cwd: rootDir, encoding: 'utf8' });
    spawnSync('git', ['commit', '-m', 'chore: add build script'], {
      cwd: rootDir,
      encoding: 'utf8',
    });

    const cleanEnv = { ...process.env };
    delete cleanEnv.CI;
    delete cleanEnv.GITHUB_ACTIONS;

    const passRun = spawnSync(
      process.execPath,
      [
        scriptPath,
        '--root',
        rootDir,
        '--env',
        'prod',
        '--action',
        'deploy',
        '--version',
        'v1.0.0',
        '--confirm',
        'DEPLOY PROD v1.0.0',
        '--dry-run',
      ],
      { encoding: 'utf8', env: cleanEnv },
    );
    expect(passRun.status).toBe(0);
    expect(passRun.stdout).toMatch(/dry-run/i);
    expect(passRun.stdout).toMatch(/clasp -P \.clasp\.prod\.json push -f/);
    expect(passRun.stdout).not.toContain('sheet-prod-001');

    const unconfirmedRun = spawnSync(
      process.execPath,
      [scriptPath, '--root', rootDir, '--env', 'prod', '--action', 'deploy', '--version', 'v1.0.0'],
      { encoding: 'utf8', env: cleanEnv },
    );
    expect(unconfirmedRun.status).toBe(1);
    expect(unconfirmedRun.stderr).toMatch(/DEPLOY PROD v1\.0\.0/);
  });

  it('ignores all environment-specific clasp configs in repo .gitignore while preserving examples', () => {
    const shouldIgnore = [
      '.clasp.json',
      'backend/.clasp.json',
      'backend/.clasp.staging.json',
      'backend/.clasp.prod.json',
      'backend/.clasp-uat.json',
      'backend/.env.staging',
      'backend/.env.prod',
    ];

    for (const filePath of shouldIgnore) {
      const res = spawnSync('git', ['check-ignore', filePath], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      expect(res.status, `Expected ${filePath} to be gitignored`).toBe(0);
    }

    const shouldTrack = ['backend/.clasp.json.example', 'backend/.env.example'];
    for (const filePath of shouldTrack) {
      const res = spawnSync('git', ['check-ignore', filePath], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      expect(res.status, `Expected ${filePath} NOT to be gitignored`).toBe(1);
    }
  });
});

describe('default npm and clasp process resolution (no Windows .cmd shims, no shell)', () => {
  it('starts npm through its JavaScript entrypoint with the current Node binary when npm provides one', () => {
    const npmCli = join(mkdtempSync(join(tmpdir(), 'gas-deploy-npm-')), 'npm-cli.js');
    tempDirs.push(dirname(npmCli));
    writeFileSync(npmCli, '// fixture\n', 'utf8');

    expect(resolveNpmInvocation({ npm_execpath: npmCli }, '/opt/node/bin/node')).toEqual({
      command: '/opt/node/bin/node',
      prefixArgs: [npmCli],
    });
  });

  it('never resolves npm to a .cmd shim and ignores a non-JavaScript or missing npm_execpath', () => {
    for (const npmExecpath of [undefined, '', 'C:\\nodejs\\npm.cmd', '/missing/npm-cli.js']) {
      const invocation = resolveNpmInvocation({ npm_execpath: npmExecpath }, '/nonexistent/node');
      expect(invocation).toEqual({ command: 'npm', prefixArgs: [] });
    }
  });

  it('resolves the installed @google/clasp CLI script instead of an npx shim', () => {
    const entrypoint = resolveClaspEntrypoint(repoRoot);

    expect(entrypoint).toMatch(/@google[\\/]clasp[\\/].+\.js$/);
    expect(existsSync(entrypoint)).toBe(true);
  });

  it("falls back to the repository's own clasp when a local install is broken, never downloading one", () => {
    const emptyRoot = mkdtempSync(join(tmpdir(), 'gas-deploy-noclasp-'));
    tempDirs.push(emptyRoot);
    mkdirSync(join(emptyRoot, 'node_modules', '@google', 'clasp'), { recursive: true });
    writeFileSync(
      join(emptyRoot, 'node_modules', '@google', 'clasp', 'package.json'),
      JSON.stringify({ bin: { clasp: 'build/missing.js' } }),
      'utf8',
    );

    // A broken local install falls back to the repository's own clasp, never to a download
    expect(resolveClaspEntrypoint(emptyRoot)).toBe(resolveClaspEntrypoint(repoRoot));
  });
});
