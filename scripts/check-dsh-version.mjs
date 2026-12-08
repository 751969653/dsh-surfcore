#!/usr/bin/env node
// check-dsh-version.mjs — 查这台机器上 DSH 的版本，判断够不够装这套东西。
//
// 为什么要一个脚本：安装文档原来写「设置 → 关于 里能看到」，AI 没有眼睛，
// 也没法稳定地从界面里读版本；而版本不够时后面的步骤会以各种奇怪的方式失败
// （bundle 解析不到、MCP 挂不上），报错还都不指向版本。
//
// 用法：node scripts/check-dsh-version.mjs
//   退出码 0 = 满足最低要求
//   退出码 1 = 版本太低，或根本没找到 DSH
//
// 版本从哪来（按可信度）：
//   1. 跑 `<dsh> --version`（最准：就是当前这套 DSH 自报的）
//   2. 读安装目录里 package.json 的 version（跑不动 CLI 时的退路）
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 最低要求：0.2.1-rc.2。预发布版按「同段 rc 号」比，正式版 0.2.1 视为比 0.2.1-rc.N 高。
const MIN = { major: 0, minor: 2, patch: 1, prerelease: 2 };
const MIN_TEXT = '0.2.1-rc.2';

function parseVersion(text) {
  const m = /(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z]+)\.?(\d+))?/.exec(String(text ?? ''));
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    stage: m[4] ? m[4].toLowerCase() : '',
    stageNo: m[5] === undefined ? Number.POSITIVE_INFINITY : Number(m[5]),
  };
}

/** 比较两个版本；返回 -1 / 0 / 1。 */
export function compareVersions(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  // 有预发布标记 < 同号正式版
  if (!a.stage && b.stage) return 1;
  if (a.stage && !b.stage) return -1;
  if (a.stage !== b.stage) return a.stage < b.stage ? -1 : 1;
  if (a.stageNo !== b.stageNo) return a.stageNo < b.stageNo ? -1 : 1;
  return 0;
}

/** 从注册表卸载项里读版本（Windows，不需要 dsh 命令能跑）。 */
function versionFromRegistry() {
  if (process.platform !== 'win32') return '';
  const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  const regExe = path.join(systemRoot, 'System32', 'reg.exe');
  const roots = [
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  ];
  for (const root of roots) {
    const r = spawnSync(regExe, ['query', root, '/s', '/f', 'DeepSeek Harness', '/d'], {
      encoding: 'utf8',
      timeout: 15_000,
      windowsHide: true,
    });
    if (r.error || !r.stdout) continue;
    // 先确认这一段里确实是 DSH（DisplayName 精确匹配），再取 DisplayVersion
    const blocks = r.stdout.split(/\r?\n(?=HKEY_)/);
    for (const block of blocks) {
      const name = /^\s*DisplayName\s+REG_SZ\s+(.+?)\s*$/im.exec(block)?.[1];
      if (!name || name.trim() !== 'DeepSeek Harness') continue;
      const ver = /^\s*DisplayVersion\s+REG_SZ\s+(.+?)\s*$/im.exec(block)?.[1];
      if (ver) return ver.trim();
    }
  }
  return '';
}

/** 从安装目录里的 package.json 兜底读版本。 */
function versionFromInstall(installDir) {
  const candidates = [
    path.join(installDir, 'resources', 'app.asar', 'package.json'),
    path.join(installDir, 'resources', 'app', 'package.json'),
    path.join(installDir, 'resources', 'app.asar.unpacked', 'package.json'),
  ];
  for (const file of candidates) {
    try {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (pkg?.version) return String(pkg.version);
    } catch {}
  }
  return '';
}

async function main() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let cli = null;
  let dshCli = null;
  try {
    dshCli = await import(pathToFileURL(path.join(ROOT, 'scripts', 'dsh-cli.mjs')).href);
    cli = dshCli.resolveDshCli();
  } catch {}

  // 三条来源，按可信度依次试；前一条拿不到才走下一条。
  let raw = '';
  let from = '';

  // 1) 问 dsh 命令自己（最准）
  if (cli && cli.kind !== 'missing') {
    const r = dshCli.runDshCli(cli, ['--version'], { timeout: 30_000 });
    const out = String(r.stdout || '').trim();
    if (out && parseVersion(out)) {
      raw = out;
      from = cli.kind === 'node' ? cli.script : cli.file;
    }
  }

  // 2) 注册表 DisplayVersion（不需要 dsh 能跑，装了就一定在）
  if (!raw) {
    const v = versionFromRegistry();
    if (v) { raw = v; from = 'Windows 注册表卸载项（DisplayVersion）'; }
  }

  // 3) 安装目录里的 package.json
  if (!raw && cli && cli.source?.startsWith('install:')) {
    const installDir = cli.source.slice('install:'.length);
    const v = versionFromInstall(installDir);
    if (v) { raw = v; from = path.join(installDir, 'resources', 'app.asar', 'package.json'); }
  }

  if (!raw) {
    console.log('❌ 没找到 DSH，或读不到它的版本。');
    console.log('   如果你确定装了 DSH：设环境变量 DSH_CLI 指向 dsh 命令（Windows 通常在');
    console.log('   <DSH 安装目录>\\resources\\runtime\\cli\\bin\\dsh.cmd）后重跑这条命令。');
    console.log('   没装的话先去 https://github.com/deepseek-ai/dsh 装一个。');
    process.exit(1);
  }

  const actual = parseVersion(raw);
  if (!actual) {
    console.log(`❌ 读到 DSH 版本但认不出来：${JSON.stringify(raw.slice(0, 120))}`);
    process.exit(1);
  }
  const cmp = compareVersions(actual, MIN);
  if (cmp < 0) {
    console.log(`❌ DSH 版本太低：${raw}（来自 ${from}）`);
    console.log(`   这套东西要求 ${MIN_TEXT} 或更新。先升级 DSH 再装。`);
    process.exit(1);
  }
  console.log(`✅ DSH 版本满足要求：${raw}（要求 ${MIN_TEXT} 或更新，来自 ${from}）`);
}

// 只在被直接执行时跑 main()：测试脚本要 import 这里的 compareVersions，
// 不设这道门，import 就会顺带把「查版本」跑一遍、还可能提前 process.exit。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.log(`❌ 检查失败：${error?.message ?? error}`);
    process.exit(1);
  });
}
