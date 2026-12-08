#!/usr/bin/env node
// dsh-cli.mjs — 找到「怎么调用 DSH 自带的 dsh 命令」。
//
// 为什么单独一个模块：`setup-dsh.mjs` 的自动安装步骤（dsh plugin install）
// 依赖它，而 DSH Desktop 安装时**不会**把 dsh.cmd 放进 PATH。原先直接
// spawn `dsh.cmd`，PATH 里没有就 ENOENT，随后整个 profile 被回滚 ——
// 用户只看到一句「安装失败」，而真正的原因是「没找到命令」。
//
// 查找顺序（先准后糙）：
//   1. 环境变量 DSH_CLI（用户显式指定，可以是 .cmd/.exe，也可以是 cli 的 .js 入口）
//   2. 安装目录布局 <install>/resources/runtime/cli/bin/dsh[.cmd]
//      —— <install> 从当前进程 exe 所在目录、注册表 InstallLocation、常见路径依次试
//   3. PATH 里的 dsh / dsh.cmd（npm -g 装过，或用户自己配过）
//
// 找不到时返回 { kind: 'missing', tried, hint }，由调用方决定怎么报错。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const WINDOWS = process.platform === 'win32';

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** 从注册表卸载项里读 DSH 的安装目录（Windows）。读不到就返回空数组。 */
function installDirsFromRegistry() {
  if (!WINDOWS) return [];
  const roots = [
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  ];
  // 用绝对路径调 reg.exe：调用方可能已经把 PATH 清干净（测试/精简环境），
  // 靠 PATH 解析会让「明明装了 DSH」也探测不到。
  const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  const regExe = path.join(systemRoot, 'System32', 'reg.exe');
  const dirs = [];
  for (const root of roots) {
    const r = spawnSync(regExe, ['query', root, '/s', '/f', 'DeepSeek Harness', '/d'], {
      encoding: 'utf8',
      timeout: 15_000,
      windowsHide: true,
    });
    if (r.error || !r.stdout) continue;
    for (const line of r.stdout.split(/\r?\n/)) {
      // 形如：    InstallLocation    REG_SZ    D:\Program Files\Deepseek Harness
      const m = /^\s*InstallLocation\s+REG_SZ\s+(.+?)\s*$/i.exec(line);
      if (m?.[1]) dirs.push(m[1]);
    }
  }
  return dirs;
}

/** 可能的 DSH 安装根目录（去重、去空）。 */
export function dshInstallCandidates({ execPath = process.execPath, env = process.env, registryDirs = null } = {}) {
  const out = [];
  const push = (d) => {
    if (d && typeof d === 'string' && !out.includes(d)) out.push(d);
  };
  // 1) 当前进程就在安装目录里（Harness.exe 在根下；CLI 场景 execPath 是 node，会自然落空）
  push(path.dirname(String(execPath || '')));
  // 2) 注册表 InstallLocation（最可靠：安装器自己写的）
  for (const d of registryDirs ?? installDirsFromRegistry()) push(d);
  // 3) 常见安装位置
  const local = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  push(path.join(local, 'Programs', 'DeepSeek Harness'));
  push(path.join(local, 'DeepSeek Harness'));
  for (const pf of [env.ProgramFiles, env['ProgramFiles(x86)']]) {
    if (pf) push(path.join(pf, 'DeepSeek Harness'));
  }
  return out;
}

function shimIn(installDir) {
  return path.join(installDir, 'resources', 'runtime', 'cli', 'bin', WINDOWS ? 'dsh.cmd' : 'dsh');
}

/**
 * 解析出可用的 dsh CLI。
 * @returns {{kind:'shim',file:string,source:string}
 *          |{kind:'node',script:string,source:string}
 *          |{kind:'path',file:string,source:string}
 *          |{kind:'missing',tried:string[],hint:string}}
 */
export function resolveDshCli({ execPath = process.execPath, env = process.env, registryDirs = null } = {}) {
  const tried = [];

  // 1) 显式指定
  const explicit = String(env.DSH_CLI ?? '').trim();
  if (explicit) {
    tried.push(`DSH_CLI=${explicit}`);
    if (/\.(?:mjs|cjs|js)$/i.test(explicit) && isFile(explicit)) {
      return { kind: 'node', script: explicit, source: 'DSH_CLI' };
    }
    if (isFile(explicit)) return { kind: 'shim', file: explicit, source: 'DSH_CLI' };
  }

  // 2) 安装目录布局
  for (const dir of dshInstallCandidates({ execPath, env, registryDirs })) {
    const shim = shimIn(dir);
    tried.push(shim);
    if (isFile(shim)) return { kind: 'shim', file: shim, source: `install:${dir}` };
  }

  // 3) PATH（不实际执行，先按 PATH 目录拼出候选文件）
  const exts = WINDOWS
    ? (String(env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean))
    : [''];
  for (const dir of String(env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = path.join(dir, `dsh${ext.toLowerCase()}`);
      tried.push(candidate);
      if (isFile(candidate)) return { kind: 'shim', file: candidate, source: 'PATH' };
    }
  }

  return {
    kind: 'missing',
    tried,
    hint: WINDOWS
      ? '没找到 dsh.cmd。它通常在 <DSH 安装目录>\\resources\\runtime\\cli\\bin\\dsh.cmd；找到后设环境变量 DSH_CLI 指向它再重跑。'
      : '没找到 dsh。它通常由 DSH 安装到 PATH；找不到时设环境变量 DSH_CLI 指向它的绝对路径再重跑。',
  };
}

/** 一句话描述解析结果，给日志用。 */
export function describeDshCli(cli) {
  if (!cli || cli.kind === 'missing') return '未找到';
  if (cli.kind === 'node') return `${cli.script}（node 入口，来自 ${cli.source}）`;
  return `${cli.file}（来自 ${cli.source}）`;
}

/**
 * 跑一次 `dsh <args...>`。
 * 返回 spawnSync 的结果；找不到 CLI 时返回 { error: { code: 'DSH_CLI_NOT_FOUND', ... } }。
 */
export function runDshCli(cli, args, { env = process.env, timeout = 120_000 } = {}) {
  if (!cli || cli.kind === 'missing') {
    return { error: { code: 'DSH_CLI_NOT_FOUND', message: cli?.hint || '未找到 dsh CLI' }, status: null };
  }
  if (cli.kind === 'node') {
    return spawnSync(process.execPath, [cli.script, ...args], {
      encoding: 'utf8',
      timeout,
      windowsHide: true,
      env,
    });
  }
  if (!WINDOWS) {
    return spawnSync(cli.file, args, { encoding: 'utf8', timeout, windowsHide: true, env });
  }
  // Windows：Node 不能直接 spawn .cmd（EINVAL），必须过 cmd.exe。
  // /s 让 cmd 剥掉整条命令的首尾引号，所以命令串本身要再包一层引号 ——
  // 少这一层，路径里的空格（"D:\Program Files\..."）会把命令拆断。
  const cmdLine = `""${cli.file}" ${args.join(' ')}"`;
  return spawnSync(env.ComSpec || 'cmd.exe', ['/d', '/v:off', '/s', '/c', cmdLine], {
    encoding: 'utf8',
    timeout,
    windowsHide: true,
    windowsVerbatimArguments: true,
    env,
  });
}

/**
 * 跑一次 `dsh plugin --profile <profile> <args...>`。
 * 参数由调用方保证安全：profile 已校验（不含引号/控制字符/反斜杠），
 * args 只允许字母、数字、点和短横线。
 */
export function runDshPlugin(cli, profile, args, opts = {}) {
  const safeArgs = args.filter((a) => /^[A-Za-z0-9._@/-]+$/.test(String(a)));
  return runDshCli(cli, ['plugin', '--profile', String(profile), ...safeArgs], opts);
}
