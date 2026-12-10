// 抖音那边的「最近看了什么」——做成 QQ 提示词里能注入的短简报。
//
// 为什么要有它：主战场在 QQ。主人在抖音私信里分享一个视频，再回 QQ 问「刚才那个
// 看到了吗」，如果 QQ 侧没有抖音的痕迹，她只能装傻。这里把抖音插件已经落盘的
// 事实读出来：看过的作品、主人分享过来的作品。
//
// 隐私与边界：
//   · 只读本机文件，不联网、不写任何东西。
//   · 只取作品的标题 / 作者 / 链接 / 观看时长，**不读私信正文**；
//     私信上下文文件里只挑 media.type === 'shared-work' 的那几条。
//   · 读不到就返回空串，调用方拼不进去即可，绝不抛错打断提示词组装。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const HOME = os.homedir();
const PLUGIN_NAME = 'dsh-douyin-browser-local';
const DAY_MS = 86400000;

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try { if (fs.existsSync(candidate)) return candidate; } catch { /* 忽略 */ }
  }
  return null;
}

/** 找抖音插件的状态目录：优先环境变量，其次扫本机 profile。 */
export function resolveDouyinStateDir() {
  const fromEnv = process.env.DOUYIN_STATE_DIR;
  if (fromEnv) return fromEnv;
  const profilesDir = path.join(HOME, '.dsh', 'profiles');
  const candidates = [];
  try {
    for (const name of fs.readdirSync(profilesDir)) {
      candidates.push(path.join(profilesDir, name, 'node_modules', PLUGIN_NAME, 'state'));
    }
  } catch { /* 没有 profiles 目录 */ }
  candidates.push(path.join(HOME, '.dsh', PLUGIN_NAME, 'state'));
  return firstExisting(candidates) || candidates[0];
}

function readJson(file, fallback = null) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function clamp(text, max) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** 作品标题常带「@作者· 日期… #话题 #话题」，清成一句能读的话。 */
export function cleanVideoTitle(title, author) {
  let text = String(title ?? '').trim();
  text = text.replace(/^@[^·\s]{1,24}\s*·\s*/u, '');
  if (author) {
    const escaped = String(author).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`^${escaped}\\s*·?\\s*`, 'u'), '');
  }
  text = text.replace(/\\/gu, ' ').replace(/#[^\s#]+/gu, ' ').replace(/\b展开$/u, ' ').replace(/\s+/g, ' ').trim();
  return clamp(text, 42);
}

function durationText(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 60) return `${Math.round(value)} 秒`;
  const minutes = Math.floor(value / 60);
  const rest = Math.round(value - minutes * 60);
  return rest ? `${minutes} 分 ${rest} 秒` : `${minutes} 分钟`;
}

export function createDouyinMemory({ stateDir = resolveDouyinStateDir(), now = () => Date.now(), log = () => {} } = {}) {
  const memoryDir = path.join(HOME, '.dsh', 'douyin-browser', 'memory');
  const dbPath = path.join(memoryDir, 'shared.sqlite');
  const watermarksFile = path.join(stateDir, 'chat-watermarks.json');
  let sqlite = null;

  function database() {
    if (sqlite !== null) return sqlite;
    try {
      // node:sqlite 在 22.5+ 才有；拿不到就当没有这条线
      const mod = require('node:sqlite');
      sqlite = new mod.DatabaseSync(dbPath, { readOnly: true });
    } catch (error) {
      log(`[douyin-memory] 打不开共享记忆库：${error?.message || error}`);
      sqlite = false;
    }
    return sqlite;
  }

  /** 最近看过的作品（按写入顺序取最近的）。 */
  function recentVideos(limit = 6) {
    const db = database();
    if (!db) return [];
    try {
      const rows = db.prepare(
        `select title, author, url, metadata_json, created_at from memory_entries
         where kind = 'video' order by id desc limit ?`,
      ).all(limit);
      return rows.map((row) => {
        let meta = {};
        try { meta = JSON.parse(row.metadata_json || '{}'); } catch { /* 忽略 */ }
        const watched = Number(meta.time);
        return {
          title: cleanVideoTitle(row.title, row.author),
          author: clamp(row.author || '', 18),
          url: row.url || '',
          watchedSeconds: Number.isFinite(watched) ? watched : 0,
          at: Number(row.created_at) || 0,
        };
      }).filter((item) => item.title);
    } catch (error) {
      log(`[douyin-memory] 读作品失败：${error?.message || error}`);
      return [];
    }
  }

  /** videoId → 标题，用来补私信里只留了作者、没留标题的作品。 */
  function titleIndex() {
    const db = database();
    const index = new Map();
    if (!db) return index;
    try {
      for (const row of db.prepare("select url, title, author from memory_entries where kind = 'video'").all()) {
        const match = /\/video\/(\d+)/u.exec(String(row.url || ''));
        if (match) index.set(match[1], cleanVideoTitle(row.title, row.author));
      }
    } catch { /* 忽略 */ }
    return index;
  }

  /** 私信里分享过的作品（她自己发出去的和主人发进来的都算，只看元数据）。 */
  function sharedVideos(hours = 48) {
    const data = readJson(watermarksFile, null);
    const contacts = data?.contacts;
    if (!contacts || typeof contacts !== 'object') return [];
    const since = now() - hours * 3600000;
    const titles = titleIndex();
    const found = new Map();
    for (const contact of Object.values(contacts)) {
      const context = Array.isArray(contact?.context) ? contact.context : [];
      for (const item of context) {
        const media = item?.media;
        if (!media || media.type !== 'shared-work') continue;
        const at = Date.parse(item.timestamp || '');
        if (Number.isFinite(at) && at < since) continue;
        const videoId = media.videoId || '';
        const key = videoId || media.url || `${at}`;
        if (found.has(key)) continue;
        found.set(key, {
          videoId,
          url: media.url || (videoId ? `https://www.douyin.com/video/${videoId}` : ''),
          author: clamp(media.author || '', 18),
          title: cleanVideoTitle(media.title, media.author) || titles.get(videoId) || '',
          direction: item.direction === 'outgoing' ? 'outgoing' : 'incoming',
          at: Number.isFinite(at) ? at : 0,
        });
      }
    }
    return [...found.values()].sort((a, b) => b.at - a.at);
  }

  function todayReport() {
    const date = new Date(now() + 8 * 3600000).toISOString().slice(0, 10);
    const file = path.join(memoryDir, 'reports', 'videos', `${date}.md`);
    try {
      const text = fs.readFileSync(file, 'utf8');
      const headings = [...text.matchAll(/^###\s+(.+)$/gmu)].map((match) => cleanVideoTitle(match[1], ''));
      return { date, count: headings.length, headings: headings.slice(0, 3) };
    } catch {
      return null;
    }
  }

  /** 给提示词用的短简报；没东西就返回空串。 */
  function briefBlock({ maxChars = 900 } = {}) {
    try {
      const videos = recentVideos(6);
      const shared = sharedVideos(48);
      if (!videos.length && !shared.length) return '';
      const lines = [];
      const incoming = shared.filter((item) => item.direction === 'incoming');
      const outgoing = shared.filter((item) => item.direction === 'outgoing');

      if (incoming.length) {
        lines.push('【抖音】主人最近在抖音分享给我的作品（这些是在抖音私信里发过来的）：');
        for (const item of incoming.slice(0, 3)) {
          const who = item.author ? `@${item.author}` : '某个作者';
          lines.push(`· ${who} ${item.title || '（标题没取到）'}`);
        }
      }
      if (outgoing.length) {
        if (lines.length) lines.push('');
        lines.push('【抖音】我在抖音分享出去的作品：');
        for (const item of outgoing.slice(0, 2)) {
          const who = item.author ? `@${item.author}` : '某个作者';
          lines.push(`· ${who} ${item.title || '（标题没取到）'}`);
        }
      }
      if (videos.length) {
        if (lines.length) lines.push('');
        lines.push('【抖音】我最近在抖音刷到的：');
        for (const item of videos.slice(0, 5)) {
          const watched = durationText(item.watchedSeconds);
          const who = item.author ? `@${item.author}` : '某个作者';
          lines.push(`· ${who} ${item.title}${watched ? `（看了 ${watched}）` : ''}`);
        }
      }
      const report = todayReport();
      if (report?.count) {
        lines.push('', `今天抖音那边一共留下 ${report.count} 条作品记录，这些都可以当成我自己看过的说。`);
      }
      const text = lines.join('\n').trim();
      return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
    } catch (error) {
      log(`[douyin-memory] 组装简报失败：${error?.message || error}`);
      return '';
    }
  }

  function state() {
    const videos = recentVideos(20);
    const shared = sharedVideos(48);
    return {
      stateDir,
      dbPath,
      dbExists: fs.existsSync(dbPath),
      watermarksExists: fs.existsSync(watermarksFile),
      videos: videos.length,
      sharedIncoming: shared.filter((item) => item.direction === 'incoming').length,
      sharedOutgoing: shared.filter((item) => item.direction === 'outgoing').length,
      briefChars: briefBlock().length,
      report: todayReport(),
    };
  }

  return { briefBlock, recentVideos, sharedVideos, todayReport, state };
}
