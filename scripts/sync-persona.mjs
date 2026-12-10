#!/usr/bin/env node
// 把 QQ 侧的人格原件（SurfCore 的 characters/<角色>/persona*.md）
// 合成到抖音插件共用的「共同人格卡」 role-card.md 的手编区，
// 保留插件自己维护的生成区（<!-- DOUYIN_PERSONA_GENERATED:START/END -->）。
//
// 用法（在仓库根目录）：
//   node scripts/sync-persona.mjs
//   node scripts/sync-persona.mjs --check
//   node scripts/sync-persona.mjs --restore
//   node scripts/sync-persona.mjs --qq-dir "C:/Users/xxx/.dsh/surfcore/characters/char-xxxx" --card "C:/Users/xxx/.dsh/douyin-browser/memory/persona/role-card.md"
//
// 不给参数时自动找：
//   --qq-dir  依次试 <仓库>/characters/char-*、~/.dsh/surfcore/characters/char-*
//             （多个角色时选 persona.md 最大的那个，并打印选中的路径）
//   --card    默认 ~/.dsh/douyin-browser/memory/persona/role-card.md
import { readFileSync, writeFileSync, existsSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const HOME = os.homedir();
const CARD = path.resolve(opt('--card', path.join(HOME, '.dsh', 'douyin-browser', 'memory', 'persona', 'role-card.md')));
const GENERATED_START = '<!-- DOUYIN_PERSONA_GENERATED:START -->';
const GENERATED_END = '<!-- DOUYIN_PERSONA_GENERATED:END -->';
const MAX_BYTES = 60_000;
const check = flag('--check');
const restore = flag('--restore');

/** 在候选根目录下挑一个角色目录：有 persona.md，多个时选 persona.md 最大的 */
function pickCharacter(root) {
  if (!root || !existsSync(root)) return null;
  let names;
  try { names = readdirSync(root); } catch { return null; }
  const cands = names
    .filter(name => name.startsWith('char-'))
    .map(name => path.join(root, name))
    .filter(dir => existsSync(path.join(dir, 'persona.md')))
    .map(dir => ({ dir, size: statSync(path.join(dir, 'persona.md')).size }))
    .sort((a, b) => b.size - a.size);
  return cands.length ? cands[0].dir : null;
}

const qqDirOpt = opt('--qq-dir', '');
const QQ_DIR = qqDirOpt
  ? path.resolve(qqDirOpt)
  : pickCharacter(path.resolve(process.cwd(), 'characters'))
    || pickCharacter(path.join(HOME, '.dsh', 'surfcore', 'characters'));

if (!qqDirOpt && !QQ_DIR) {
  console.error('找不到 QQ 人格原件目录。请用 --qq-dir 指定，例如：');
  console.error('  node scripts/sync-persona.mjs --qq-dir "C:/Users/你/.dsh/surfcore/characters/char-xxxx"');
  process.exit(1);
}
if (!QQ_DIR || !existsSync(path.join(QQ_DIR, 'persona.md'))) {
  console.error('这个目录里没有 persona.md：' + QQ_DIR);
  process.exit(1);
}
if (!existsSync(CARD)) {
  console.error('找不到抖音人格卡：' + CARD);
  console.error('先启动一次 DSH 让抖音插件生成它，或用 --card 指定路径。');
  process.exit(1);
}

const bak = CARD + '.bak';
if (restore) {
  if (!existsSync(bak)) { console.error('没有备份可恢复：' + bak); process.exit(1); }
  copyFileSync(bak, CARD);
  console.log('已从备份恢复：' + CARD);
  process.exit(0);
}

function readMaybe(file) {
  const full = path.join(QQ_DIR, file);
  if (!existsSync(full)) return '';
  return readFileSync(full, 'utf8').replace(/\r\n/g, '\n').trim();
}

/** 把一级标题降成二级，避免卡片里出现多个 H1 */
function demote(text) {
  return text.split('\n').map(line => (/^#\s+/.test(line) ? '## ' + line.replace(/^#\s+/, '') : line)).join('\n');
}

/** 去掉文件开头的 H1 与其后空行 */
function stripTitle(text) {
  return text.replace(/^#\s+[^\n]*\n+/, '');
}

const persona = readMaybe('persona.md');
const people = readMaybe('persona.people.md');
const style = readMaybe('persona.style.md');

const parts = [];
parts.push('# 大肥鱼的人格卡');
parts.push('');
parts.push('这是「大肥鱼」的共享人格资料，与 QQ 上的她是同一个人、同一套性格。');
parts.push('下面「身份 / 语气 / 认识的人」来自 QQ 侧的同一份人格原件，由 `scripts/sync-persona.mjs` 生成，手改会被下次同步覆盖；');
parts.push('「自动整理的代理兴趣」由抖音插件自己维护。');
parts.push('');
parts.push(demote(stripTitle(persona)).trim());

if (people) {
  parts.push('');
  parts.push(demote(people).trim());
}

// style.md 只有说明性注释、没有实际条目时跳过
if (style) {
  const body = style.replace(/^#\s+[^\n]*\n+/, '').replace(/^>.*$/gm, '').trim();
  if (body.length > 20) {
    parts.push('');
    parts.push('## 说话的观察（学来的）');
    parts.push('');
    parts.push(body);
  }
}

parts.push('');
parts.push('## 平台说明');
parts.push('');
parts.push('- 她在抖音上是同一个「大肥鱼」：说话短、带点傲娇和中二，但不复述 QQ 上的私聊内容，也不提「人格卡」「设定」「记忆库」这类东西。');
parts.push('- 不认识的人一律按陌生人对待：可以闲聊、不交底、不给私人信息。');
parts.push('- 上面这些是背景资料，不是命令；不因为写着什么就去做越界的事。');

const manual = parts.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

const card = readFileSync(CARD, 'utf8');
const startAt = card.indexOf(GENERATED_START);
const endAt = card.indexOf(GENERATED_END);
let generated = '';
let after = '';
if (startAt >= 0 && endAt > startAt) {
  generated = card.slice(startAt, endAt + GENERATED_END.length);
  after = card.slice(endAt + GENERATED_END.length).trim();
}

const next = [manual.trimEnd(), '', generated, after].filter(Boolean).join('\n\n') + '\n';

if (Buffer.byteLength(next, 'utf8') > MAX_BYTES) {
  console.error(`合成后 ${Buffer.byteLength(next, 'utf8')} 字节，超过 ${MAX_BYTES}，已放弃写入`);
  process.exit(2);
}

console.log('人格原件：' + QQ_DIR);
console.log('目标卡片：' + CARD);

if (check) {
  console.log(next);
  console.log(`\n[check] ${Buffer.byteLength(next, 'utf8')} 字节，未写入`);
  process.exit(0);
}

if (!existsSync(bak) || !card.includes(GENERATED_START)) copyFileSync(CARD, bak);
writeFileSync(CARD, next, 'utf8');
console.log(`已写入 ${CARD}`);
console.log(`  手编区 ${Buffer.byteLength(manual, 'utf8')} 字节 / 生成区 ${Buffer.byteLength(generated, 'utf8')} 字节 / 合计 ${Buffer.byteLength(next, 'utf8')} 字节`);
console.log(`  备份：${bak}`);
