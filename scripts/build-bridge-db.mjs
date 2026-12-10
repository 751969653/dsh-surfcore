#!/usr/bin/env node
// 把 SnowLuma 网关的 QQ 消息库导出成抖音插件认的「QQ 记忆库」结构：
//   <out>/state/bridge.db   ← conversations / memories / messages 三张表
//   <out>/config.yaml       ← ownerQQ + memory.shared + deny
//
// 用法（在仓库根目录）：
//   node scripts/build-bridge-db.mjs
//   node scripts/build-bridge-db.mjs --include-private
//   node scripts/build-bridge-db.mjs --since-days 30
//   node scripts/build-bridge-db.mjs --source "D:/SnowLuma/data/123456/messages.db" --out "C:/Users/你/.dsh/douyin-browser/qq-bridge" --owner 123456
//
// 不给 --source 时自动找：环境变量 SNOWLUMA_DATA_DIR → 各盘符根下 SnowLuma* 目录里的
//   data/<机器人QQ>/messages.db（多个时取最近修改的）。
// 不给 --owner 时读 ~/.dsh/surfcore/config.json 的 ownerQQ。
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const HOME = os.homedir();
const INCLUDE_PRIVATE = flag('--include-private');
const SINCE_DAYS = Number(opt('--since-days', '0'));

/** 在 SnowLuma 目录的 data/<qq>/messages.db 里挑最近修改的一个 */
function pickMessagesDb(snowlumaDir) {
  const dataDir = path.join(snowlumaDir, 'data');
  if (!existsSync(dataDir)) return null;
  let names;
  try { names = readdirSync(dataDir); } catch { return null; }
  const cands = names
    .map(name => path.join(dataDir, name, 'messages.db'))
    .filter(file => existsSync(file))
    .map(file => ({ file, mtime: statSync(file).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return cands.length ? cands[0].file : null;
}

const SKIP_DIRS = new Set([
  'windows', 'program files', 'program files (x86)', 'programdata', '$recycle.bin',
  'system volume information', 'node_modules', 'appdata', '.git', 'recovery',
  'perflogs', 'msocache', 'config.msi'
]);

/**
 * 在盘符根目录往下最多扫 2 层，找名字以 SnowLuma 开头的目录。
 * （SnowLuma 常被解压到某个子目录里，比如 D:/开源项目/SnowLuma-v2.4.2-win-x64）
 */
function findSnowlumaDir() {
  const envDir = process.env.SNOWLUMA_DATA_DIR || process.env.SNOWLUMA_DIR;
  if (envDir && existsSync(envDir)) return envDir;

  const roots = [];
  if (process.platform === 'win32') {
    for (const letter of 'CDEFGH') roots.push(`${letter}:/`);
  } else {
    roots.push(HOME, '/opt', '/usr/local');
  }

  const listDirs = dir => {
    let names;
    try { names = readdirSync(dir); } catch { return []; }
    return names
      .filter(name => !SKIP_DIRS.has(name.toLowerCase()) && !name.startsWith('.'))
      .map(name => path.join(dir, name))
      .filter(full => { try { return statSync(full).isDirectory(); } catch { return false; } });
  };

  // 第 1 层：盘符根
  const firstLevel = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const dir of listDirs(root)) {
      if (/^snowluma/i.test(path.basename(dir))) return dir;
      firstLevel.push(dir);
    }
  }
  // 第 2 层：常见安装位置（桌面/下载/项目目录）下再找一层
  for (const dir of firstLevel) {
    for (const child of listDirs(dir)) {
      if (/^snowluma/i.test(path.basename(child))) return child;
    }
  }
  return null;
}

function findSource() {
  const explicit = opt('--source', '');
  if (explicit) return path.resolve(explicit);
  const dir = findSnowlumaDir();
  if (!dir) return '';
  return pickMessagesDb(dir) || '';
}

function findOwner() {
  const explicit = opt('--owner', '');
  if (explicit) return String(explicit);
  const cfgFile = path.join(HOME, '.dsh', 'surfcore', 'config.json');
  try {
    const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
    const qq = cfg?.ownerQQ ?? cfg?.admin?.qq ?? '';
    if (qq) return String(qq);
  } catch { /* 没有就下面报错 */ }
  return '';
}

const SOURCE = findSource();
const OWNER = findOwner();
const OUT = path.resolve(opt('--out', path.join(HOME, '.dsh', 'douyin-browser', 'qq-bridge')));

if (!SOURCE || !existsSync(SOURCE)) {
  console.error('找不到 QQ 消息库。请用 --source 指定，例如：');
  console.error('  node scripts/build-bridge-db.mjs --source "D:/SnowLuma/data/123456/messages.db"');
  console.error('（SnowLuma 目录名或盘符不同的话，把实际路径填进去；也可以设环境变量 SNOWLUMA_DATA_DIR）');
  process.exit(1);
}
if (!OWNER) {
  console.error('不知道主人 QQ 号。请用 --owner 指定，或先把 ownerQQ 写进 ~/.dsh/surfcore/config.json：');
  console.error('  node scripts/build-bridge-db.mjs --owner 123456');
  process.exit(1);
}

const dbFile = path.join(OUT, 'state', 'bridge.db');
const cfgFile = path.join(OUT, 'config.yaml');
mkdirSync(path.dirname(dbFile), { recursive: true });

function textOf(item) {
  const segs = Array.isArray(item.message) ? item.message : [];
  const out = [];
  for (const seg of segs) {
    const type = seg?.type;
    if (type === 'text') out.push(String(seg?.data?.text ?? ''));
    else if (type === 'face') out.push('[表情]');
    else if (type === 'image') out.push('[图片]');
    else if (type === 'record') out.push('[语音]');
    else if (type === 'video') out.push('[视频]');
  }
  const text = out.join('').trim();
  if (text) return text;
  const raw = String(item.raw_message ?? '').replace(/\[CQ:[^\]]*\]/g, '').trim();
  return raw;
}

console.log('QQ 消息库：' + SOURCE);
console.log('导出到：  ' + OUT);
console.log('主人 QQ： ' + OWNER);

const src = new DatabaseSync(SOURCE, { readOnly: true });
const cutoff = SINCE_DAYS > 0 ? Math.floor(Date.now() / 1000) - SINCE_DAYS * 86400 : 0;
const rows = src.prepare('SELECT rowid AS rid, message_hash, is_group, session_id, timestamp, data FROM messages WHERE timestamp >= ? ORDER BY rowid').all(cutoff);

const dest = new DatabaseSync(dbFile);
dest.exec(`
  PRAGMA journal_mode = WAL;
  DROP TABLE IF EXISTS messages;
  DROP TABLE IF EXISTS memories;
  DROP TABLE IF EXISTS conversations;
  CREATE TABLE conversations (key TEXT PRIMARY KEY, last_at INTEGER);
  CREATE TABLE memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_key TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL, confidence REAL NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active'
  );
  CREATE TABLE messages (
    id INTEGER PRIMARY KEY,
    conversation_key TEXT NOT NULL,
    sender_id TEXT NOT NULL DEFAULT '',
    sender_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL,
    content_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX messages_key_id ON messages(conversation_key, id);
`);
const insMsg = dest.prepare('INSERT OR REPLACE INTO messages(id,conversation_key,sender_id,sender_name,role,content_json,created_at) VALUES (?,?,?,?,?,?,?)');
const insConv = dest.prepare('INSERT INTO conversations(key,last_at) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET last_at=MAX(last_at,excluded.last_at)');

let kept = 0, skippedPrivate = 0, skippedEmpty = 0;
const seen = new Set();
const stats = new Map();

dest.exec('BEGIN');
for (const row of rows) {
  if (row.message_hash && seen.has(row.message_hash)) continue;
  let item;
  try { item = JSON.parse(row.data); } catch { continue; }
  const postType = item.post_type;
  if (postType !== 'message' && postType !== 'message_sent') continue;

  const isGroup = Boolean(row.is_group);
  if (!isGroup && !INCLUDE_PRIVATE) { skippedPrivate += 1; continue; }

  const text = textOf(item);
  if (!text) { skippedEmpty += 1; continue; }

  const sender = item.sender || {};
  const senderId = String(sender.user_id ?? item.user_id ?? '');
  const senderName = String(sender.card || sender.nickname || senderId);
  const role = postType === 'message_sent' ? 'assistant' : 'user';
  const key = isGroup ? `group:${row.session_id}` : `private:${row.session_id}`;
  const content = isGroup ? `群聊旁听消息，发送者 ${senderName}（QQ ${senderId}）：${text}` : text;

  if (row.message_hash) seen.add(row.message_hash);
  insMsg.run(Number(row.rid), key, senderId, senderName, role, JSON.stringify({ role, content }), Number(row.timestamp) * 1000);
  insConv.run(key, Number(row.timestamp) * 1000);
  kept += 1;
  stats.set(key, (stats.get(key) || 0) + 1);
}
dest.exec('COMMIT');

const cfg = [
  '# 抖音插件读的 QQ 共享范围配置（由 scripts/build-bridge-db.mjs 生成）',
  `ownerQQ: ${OWNER}`,
  'memory:',
  '  shared: true',
  'deny:',
  '  groups: []',
  '  private: []',
  ''
].join('\n');
writeFileSync(cfgFile, cfg, 'utf8');

const total = dest.prepare('SELECT COUNT(*) n FROM messages').get().n;
dest.close(); src.close();

console.log(`导出完成：${dbFile}`);
console.log(`  写入 ${kept} 条（跳过私聊 ${skippedPrivate} 条、无文本 ${skippedEmpty} 条），库内共 ${total} 条`);
for (const [key, n] of [...stats].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${key}  ${n} 条`);
console.log(`  配置：${cfgFile}`);
