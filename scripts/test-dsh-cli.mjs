// dsh-cli.mjs 的解析测试：不依赖本机真的装了 DSH。
//
// 为什么需要：`setup-dsh.mjs` 的自动安装依赖「找到 dsh 命令」。DSH Desktop
// 安装时**不放** dsh.cmd 进 PATH，靠 PATH 找必然失败；这个模块改成先按安装目录
// 布局找。逻辑一改坏，用户装到一半会看到「安装失败，已回滚」，很难查。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { resolveDshCli, describeDshCli, dshInstallCandidates, runDshPlugin } = await import(
  pathToFileURL(path.join(ROOT, 'scripts', 'dsh-cli.mjs')).href
);

let failed = 0;
function check(ok, label, extra = '') {
  console.log(`${ok ? '✅' : '❌'} ${label}${extra ? ` — ${extra}` : ''}`);
  if (!ok) failed += 1;
}

// 造一个假的 DSH 安装目录，模拟 <install>/resources/runtime/cli/bin/dsh[.cmd]
const fakeHome = path.join(os.tmpdir(), `dsh-cli-test-${process.pid}`);
const fakeInstall = path.join(fakeHome, 'DeepSeek Harness');
const binDir = path.join(fakeInstall, 'resources', 'runtime', 'cli', 'bin');
fs.mkdirSync(binDir, { recursive: true });
const shimName = process.platform === 'win32' ? 'dsh.cmd' : 'dsh';
const fakeShim = path.join(binDir, shimName);
fs.writeFileSync(fakeShim, '@echo off\n', 'utf8');

const cleanEnv = { ...process.env, DSH_CLI: '', PATH: '' };

// 1) 按安装目录布局找到（不靠 PATH、不靠注册表）
const fromLayout = resolveDshCli({ execPath: path.join(fakeInstall, 'DeepSeek Harness.exe'), env: cleanEnv, registryDirs: [] });
check(fromLayout.kind === 'shim' && fromLayout.file === fakeShim, '按安装目录布局找到 dsh', describeDshCli(fromLayout));
check(/^install:/.test(fromLayout.source ?? ''), '来源标为 install:<目录>', fromLayout.source);

// 2) 显式 DSH_CLI 优先于一切
const fromEnv = resolveDshCli({
  execPath: path.join(fakeInstall, 'DeepSeek Harness.exe'),
  env: { ...cleanEnv, DSH_CLI: fakeShim },
  registryDirs: [],
});
check(fromEnv.kind === 'shim' && fromEnv.source === 'DSH_CLI', 'DSH_CLI 环境变量优先', fromEnv.source);

// 3) PATH 兜底（没有安装目录、没有 DSH_CLI 时）
const pathOnly = resolveDshCli({ execPath: '/nope/node', env: { ...cleanEnv, PATH: binDir }, registryDirs: [] });
check(pathOnly.kind === 'shim' && pathOnly.source === 'PATH', 'PATH 兜底能找到', pathOnly.source);

// 4) 全断时给出可操作的 missing（带 hint + 试过的路径）
const missing = resolveDshCli({
  execPath: '/nope/node',
  env: { ...cleanEnv, LOCALAPPDATA: '/nope', ProgramFiles: '/nope2', 'ProgramFiles(x86)': '/nope3' },
  registryDirs: [],
});
check(missing.kind === 'missing', '全断时返回 missing');
check(typeof missing.hint === 'string' && missing.hint.length > 10, 'missing 带可操作 hint', missing.hint?.slice(0, 40));
check(Array.isArray(missing.tried) && missing.tried.length > 0, 'missing 列出试过的路径', `${missing.tried?.length} 条`);

// 5) missing 时调用不会抛异常，而是给结构化错误
const callMissing = runDshPlugin(missing, 'web', ['install']);
check(callMissing.status === null && callMissing.error?.code === 'DSH_CLI_NOT_FOUND', 'missing 调用返回 DSH_CLI_NOT_FOUND');

// 6) 安装目录候选去重、不返回空串
const cands = dshInstallCandidates({ execPath: path.join(fakeInstall, 'x.exe'), env: cleanEnv, registryDirs: [fakeInstall, fakeInstall] });
check(cands.every((d) => typeof d === 'string' && d.length > 0), '候选目录无空值');
check(new Set(cands).size === cands.length, '候选目录已去重', `${cands.length} 条`);

fs.rmSync(fakeHome, { recursive: true, force: true });
console.log(failed === 0 ? '\n✅ dsh-cli 解析测试通过' : `\n❌ ${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);
