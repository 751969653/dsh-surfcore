#!/usr/bin/env node
// apply-patches.mjs — 把 patches/ 里对本机第三方插件的改动，打到 DSH profile 的 node_modules 上。
//
// 为什么需要它：这套东西里有 5 处改动是直接改 node_modules 的（不是在仓库里），
// 别人 clone 下来、`dsh plugin install` 一跑，这些包会从 GitHub 重新解出来，
// 改动就没了。所以改动存成补丁，装完之后跑一遍这个脚本补回去。
//
// 用法：
//   node patches/apply-patches.mjs                  # 打补丁（幂等，已经打过的跳过）
//   node patches/apply-patches.mjs --check          # 只看会不会成功，不动文件
//   node patches/apply-patches.mjs --revert         # 撤销（把补丁反向打回去）
//   node patches/apply-patches.mjs --profile web    # 手动指定 profile
//
// 环境变量：
//   DSH_HOME     默认 ~/.dsh
//   DSH_PROFILE  不设就自动判断（与 scripts/setup-dsh.mjs 用同一套逻辑：
//                环境变量 → 正在运行的 DSH 进程 → 最近改过的 profile → 只有一个就用它）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');

const argv = process.argv.slice(2);
const args = new Set(argv);
const CHECK = args.has('--check');
const REVERT = args.has('--revert');

/** 取 --profile <名字> 或 --profile=<名字>。 */
function profileFromArgv() {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--profile' && argv[i + 1]) return String(argv[i + 1]).trim();
    if (argv[i].startsWith('--profile=')) return argv[i].slice('--profile='.length).trim();
  }
  return '';
}

/**
 * 判断该给哪个 profile 打补丁。
 *
 * 为什么不能写死 desktop：对方机器上 DSH 的 profile 名可能是 web / desktop / 自定义，
 * 写死会让补丁打到不存在的目录、或打到错的 profile 上而用户毫无察觉。
 * 这里复用 scripts/detect-profile.mjs，保证与 setup-dsh.mjs 选的是同一个 profile。
 */
async function resolveProfile() {
  const explicit = profileFromArgv();
  if (explicit) return { name: explicit, from: '命令行 --profile' };

  const env = String(process.env.DSH_PROFILE ?? '').trim();
  if (env) return { name: env, from: '环境变量 DSH_PROFILE' };

  try {
    const mod = await import(new URL('../scripts/detect-profile.mjs', import.meta.url).href);
    const name = mod.detectProfile();
    if (name) return { name, from: '自动判断（与 setup-dsh.mjs 同一套逻辑）' };
  } catch {
    // detect-profile.mjs 不在（比如只拷了 patches 目录）就走下面的兜底
  }

  // 兜底：profile 目录里只有一个就直接用，否则优先 desktop、再 web。
  const root = path.join(DSH_HOME, 'profiles');
  const listProfiles = () => {
    try {
      return fs.readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.includes('.') && d.name !== 'node_modules')
        .map((d) => d.name)
        .filter((n) => fs.existsSync(path.join(root, n, 'package.json')));
    } catch {
      return [];
    }
  };
  const names = listProfiles();
  if (names.length === 1) return { name: names[0], from: '只有一个 profile' };
  if (names.includes('desktop')) return { name: 'desktop', from: '兜底（存在 desktop）' };
  if (names.includes('web')) return { name: 'web', from: '兜底（存在 web）' };
  return { name: 'desktop', from: '兜底默认' };
}

const RESOLVED = await resolveProfile();
const PROFILE = RESOLVED.name;
const NODE_MODULES = path.join(DSH_HOME, 'profiles', PROFILE, 'node_modules');

const c = {
  ok: (s) => `\x1b[32m${s}\x1b[0m`,
  warn: (s) => `\x1b[33m${s}\x1b[0m`,
  bad: (s) => `\x1b[31m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
};

/** 把 unified diff 文本解析成 hunk 列表。 */
function parsePatch(text) {
  const lines = text.replace(/^\uFEFF/, '').split('\n');
  const hunks = [];
  let cur = null;
  for (const raw of lines) {
    if (raw.startsWith('diff --git') || raw.startsWith('--- ') || raw.startsWith('+++ ')
        || raw.startsWith('index ') || raw.startsWith('new file') || raw === '') {
      continue;
    }
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
    if (m) {
      cur = {
        oldStart: Number(m[1]),
        oldCount: m[2] === undefined ? 1 : Number(m[2]),
        newStart: Number(m[3]),
        newCount: m[4] === undefined ? 1 : Number(m[4]),
        lines: [],
      };
      hunks.push(cur);
      continue;
    }
    if (!cur) continue;
    const tag = raw[0];
    if (tag === ' ' || tag === '+' || tag === '-') cur.lines.push({ tag, text: raw.slice(1) });
    else if (raw === '\\ No newline at end of file') { /* 忽略 */ }
  }
  return hunks;
}

/** 在 orig 里找 hunk 的落点：从期望位置开始上下试探，返回最佳偏移。 */
function locate(lines, hunk, expectAt) {
  const want = hunk.lines.filter((l) => l.tag !== '+').map((l) => l.text);
  if (!want.length) return expectAt;
  const fits = (at) => {
    if (at < 0 || at + want.length > lines.length) return false;
    for (let i = 0; i < want.length; i++) if (lines[at + i] !== want[i]) return false;
    return true;
  };
  if (fits(expectAt)) return expectAt;
  // 行号可能因前面的改动漂移：向两侧找最近的落点，最多 200 行。
  for (let d = 1; d <= 200; d++) {
    if (fits(expectAt - d)) return expectAt - d;
    if (fits(expectAt + d)) return expectAt + d;
  }
  return -1;
}

/** 正向或反向应用一个 hunk，成功返回新行数组。 */
function applyHunk(lines, hunk, reverse) {
  const oldLines = hunk.lines.filter((l) => l.tag !== '+').map((l) => l.text);
  const newLines = hunk.lines.filter((l) => l.tag !== '-').map((l) => l.text);
  const from = reverse ? newLines : oldLines;
  const to = reverse ? oldLines : newLines;
  const expectAt = (reverse ? hunk.newStart : hunk.oldStart) - 1;
  const at = locate(lines, { lines: from.map((t) => ({ tag: ' ', text: t })) }, expectAt);
  if (at < 0) return null;
  return [...lines.slice(0, at), ...to, ...lines.slice(at + from.length)];
}

function applyPatchToText(text, patchText, reverse) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const trailingNewline = lines.length && lines[lines.length - 1] === '';
  if (trailingNewline) lines.pop();

  let applied = 0;
  for (const hunk of parsePatch(patchText)) {
    const next = applyHunk(lines, hunk, reverse);
    if (next === null) continue;
    lines = next;
    applied += 1;
  }
  const out = lines.join(eol) + (trailingNewline ? eol : '');
  return { text: out, applied };
}

function readManifest() {
  return JSON.parse(fs.readFileSync(path.join(HERE, 'manifest.json'), 'utf8'));
}

function backupOnce(file) {
  const bak = `${file}.bak-before-patches`;
  if (!fs.existsSync(bak)) fs.copyFileSync(file, bak);
  return bak;
}

let failed = 0;
let pending = 0; // --check 模式下「能打但还没打」的个数
let skipped = 0; // 目标包没装，补丁无从下手
const manifest = readManifest();

console.log(`patches → ${NODE_MODULES}`);
console.log(c.dim(`  profile: ${PROFILE}（${RESOLVED.from}）`));
if (!fs.existsSync(NODE_MODULES)) {
  console.error(c.bad(`找不到 profile 的 node_modules：${NODE_MODULES}`));
  console.error('先装好 DSH profile 并至少跑一次 `dsh plugin install`；或用 --profile <名字> 指定。');
  const root = path.join(DSH_HOME, 'profiles');
  try {
    const names = fs.readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.includes('.') && d.name !== 'node_modules')
      .map((d) => d.name);
    if (names.length) console.error(c.dim(`这台机器上现有的 profile：${names.join('、')}`));
  } catch {}
  process.exit(1);
}

for (const p of manifest.patches) {
  const pkgDir = path.join(NODE_MODULES, p.package);
  const target = path.join(pkgDir, p.file.split('/').join(path.sep));
  const label = `${p.package}/${p.file}`;

  if (!fs.existsSync(target)) {
    console.log(`${c.warn('跳过')} ${label} ${c.dim('（这个包没装）')}`);
    skipped += 1;
    continue;
  }
  const original = fs.readFileSync(target, 'utf8');

  // stub 型补丁（直接覆盖成一小段注释）：没有 diff，只有目标内容。
  if (p.stub) {
    const stub = fs.readFileSync(path.join(HERE, p.stub), 'utf8');
    const wantStub = !REVERT;
    const isStub = original.trim() === stub.trim();
    if (isStub === wantStub) {
      console.log(`${c.dim('已就绪')} ${label}`);
      continue;
    }
    if (CHECK) {
      console.log(`${c.warn('待处理')} ${label} ${c.dim('（--check，未改动）')}`);
      pending += 1;
      continue;
    }
    if (wantStub) {
      backupOnce(target);
      fs.writeFileSync(target, stub, 'utf8');
      console.log(`${c.ok('已打补丁')} ${label} ${c.dim('（原文件存为 widget.js.bak-disabled）')}`);
      const bak = `${target}.bak-disabled`;
      if (!fs.existsSync(bak)) fs.copyFileSync(`${target}.bak-before-patches`, bak);
    } else {
      const bak = `${target}.bak-disabled`;
      if (!fs.existsSync(bak)) {
        console.log(`${c.bad('无法撤销')} ${label} ${c.dim('（找不到 .bak-disabled）')}`);
        failed += 1;
        continue;
      }
      fs.copyFileSync(bak, target);
      console.log(`${c.ok('已撤销')} ${label}`);
    }
    continue;
  }

  const patchText = fs.readFileSync(path.join(HERE, p.patch), 'utf8');
  // 先试正向；已经打过就跳过；要撤销就反向。
  const forward = applyPatchToText(original, patchText, false);
  const backward = applyPatchToText(original, patchText, true);
  const alreadyApplied = backward.applied > 0 && forward.applied === 0;

  if (REVERT) {
    if (backward.applied === 0) {
      console.log(`${c.dim('无需撤销')} ${label}`);
      continue;
    }
    if (CHECK) {
      console.log(`${c.warn('可撤销')} ${label} ${c.dim('（--check，未改动）')}`);
      continue;
    }
    backupOnce(target);
    fs.writeFileSync(target, backward.text, 'utf8');
    console.log(`${c.ok('已撤销')} ${label}`);
    continue;
  }

  if (alreadyApplied) {
    console.log(`${c.dim('已就绪')} ${label}`);
    continue;
  }
  if (forward.applied === 0) {
    console.log(`${c.bad('失败')} ${label} ${c.dim('（上下文对不上：这个包可能升级过，补丁要重做）')}`);
    failed += 1;
    continue;
  }
  if (CHECK) {
    console.log(`${c.warn('可打补丁')} ${label} ${c.dim('（--check，未改动）')}`);
    pending += 1;
    continue;
  }
  backupOnce(target);
  fs.writeFileSync(target, forward.text, 'utf8');
  console.log(`${c.ok('已打补丁')} ${label} ${c.dim(`（${p.why}）`)}`);
}

if (failed) {
  console.error(c.bad(`\n${failed} 个补丁没打上（上下文对不上）。`));
  process.exit(1);
}
if (CHECK && pending) {
  // --check 是「只看不改」，这里必须报未完成，否则调用方会把「还没打」当成「已经打好」。
  console.error(c.warn(`\n${pending} 个补丁还没打上（--check 未改动）。跑一次不带 --check 的把它打上去。`));
  process.exit(1);
}
if (skipped) {
  // 目标包不在 = 那个插件没装上，补丁自然没落盘。不能报「全部就绪」。
  console.error(c.warn(`\n${skipped} 个补丁的目标包没装，无法判断。先确认这些插件已安装：`));
  console.error(c.dim('  plugin_manager action=list_bundles 看一遍，缺的回第 1 步补装。'));
  process.exit(1);
}
console.log(c.ok('\n全部就绪。重启 DSH 生效。'));
