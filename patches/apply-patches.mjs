#!/usr/bin/env node
// apply-patches.mjs — 把 patches/ 里对本机第三方插件的改动，打到 DSH profile 的 node_modules 上。
//
// 为什么需要它：这套东西里有 4 处改动是直接改 node_modules 的（不是在仓库里），
// 别人 clone 下来、`dsh plugin install` 一跑，这些包会从 GitHub 重新解出来，
// 改动就没了。所以改动存成补丁，装完之后跑一遍这个脚本补回去。
//
// 用法：
//   node patches/apply-patches.mjs            # 打补丁（幂等，已经打过的跳过）
//   node patches/apply-patches.mjs --check    # 只看会不会成功，不动文件
//   node patches/apply-patches.mjs --revert   # 撤销（把补丁反向打回去）
//
// 环境变量：
//   DSH_HOME     默认 ~/.dsh
//   DSH_PROFILE  默认 desktop（DSH Desktop 用的 profile 名）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const PROFILE = process.env.DSH_PROFILE || 'desktop';
const NODE_MODULES = path.join(DSH_HOME, 'profiles', PROFILE, 'node_modules');

const args = new Set(process.argv.slice(2));
const CHECK = args.has('--check');
const REVERT = args.has('--revert');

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
const manifest = readManifest();

console.log(`patches → ${NODE_MODULES}`);
if (!fs.existsSync(NODE_MODULES)) {
  console.error(c.bad(`找不到 profile 的 node_modules：${NODE_MODULES}`));
  console.error('先装好 DSH profile 并至少跑一次 `dsh plugin install`；或用 DSH_PROFILE 指定 profile 名。');
  process.exit(1);
}

for (const p of manifest.patches) {
  const pkgDir = path.join(NODE_MODULES, p.package);
  const target = path.join(pkgDir, p.file.split('/').join(path.sep));
  const label = `${p.package}/${p.file}`;

  if (!fs.existsSync(target)) {
    console.log(`${c.warn('跳过')} ${label} ${c.dim('（这个包没装）')}`);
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
    continue;
  }
  backupOnce(target);
  fs.writeFileSync(target, forward.text, 'utf8');
  console.log(`${c.ok('已打补丁')} ${label} ${c.dim(`（${p.why}）`)}`);
}

if (failed) {
  console.error(c.bad(`\n${failed} 个补丁没打上。`));
  process.exit(1);
}
console.log(c.ok('\n全部就绪。重启 DSH 生效。'));
