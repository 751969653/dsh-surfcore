// B站 收件箱 只读 MCP server（stdio）——由 DSH 的 MCP 客户端 spawn。
//
// 为什么要有它：
//   QQ 侧那条 agent 会话**没有任何 B站 工具**（她的工具只有 QQ 的 MCP + 浏览器），
//   于是在 QQ 里被问「你能看到我 @ 你吗」只能诚实地说看不到，尽管 B站 侧会话一清二楚。
//   这里把 B站 的三类只读信息做成工具，QQ / B站 / 桌宠任何会话都能自己来查：
//     · bili_inbox       —— 「@我的」+「回复我的」收件箱（谁、什么时候、说了什么、在哪个视频）
//     · bili_dm_list     —— 私信会话列表（未读数、最后一句、是不是她最后说的）
//     · bili_dm_history  —— 某个会话最近几条私信（默认主人）
//     · bili_whoami      —— 当前登录的 B站 账号是谁（她自己）
//     · bili_memory      —— 她自己在 B站 的真实足迹：看过哪些视频、发过哪些评论
//                           （读 characters/<current>/bili/ 下的 watch-history.jsonl 与 quota.json）
//
// 安全设计（和 mcp-web-search-safe 一致的口径）：
// - 全部只读：不评论、不点赞、不发私信、不写任何本地文件、不执行命令。
// - 凭据只读本地 credentials.json（她扫码登录时落盘的），不外传、不回显。
// - 输出里的 @/私信正文来自外部，最长截断，避免把超长内容灌进上下文。
// - 只请求 api.bilibili.com / api.vc.bilibili.com 两个域。

import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const HOME = process.env.USERPROFILE || process.env.HOME || '';
const STATE_ROOT = path.join(HOME, '.dsh', 'surfcore');
const CRED_FILE = path.join(STATE_ROOT, 'bili', 'credentials.json');
const CFG_FILE = path.join(STATE_ROOT, 'bili.config.json');

function readCred() {
  const c = JSON.parse(fs.readFileSync(CRED_FILE, 'utf8'));
  if (!c?.sessdata) throw new Error('B站 凭据缺失：先在设置页扫码登录');
  return c;
}

function readCfg() {
  try { return JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch { return {}; }
}

function headers(cred) {
  return {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    referer: 'https://www.bilibili.com/',
    cookie: `SESSDATA=${cred.sessdata}; bili_jct=${cred.bili_jct}; buvid3=${cred.buvid3}`,
  };
}

function clip(text, max = 200) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function when(ts) {
  const n = Number(ts) || 0;
  if (!n) return '时间未知';
  return new Date(n * 1000).toLocaleString('zh-CN', { hour12: false });
}

function parseContent(raw) {
  if (raw == null) return '';
  const s = String(raw);
  try {
    const j = JSON.parse(s);
    return String(j.content ?? j.text ?? s);
  } catch {
    return s;
  }
}

function videoUrl(uri, oid) {
  const u = String(uri ?? '');
  const m = /bilibili\.com\/video\/(BV[0-9A-Za-z]+)/.exec(u);
  if (m) return `https://www.bilibili.com/video/${m[1]}`;
  if (u.startsWith('http')) return u;
  return oid ? `oid=${oid}` : '';
}

// 视频标题缓存（同一个进程内有效）：@/回复 只给 BV 号时，模型不知道"这是哪个视频"，
// 所以顺手查一次 view 接口补上标题/UP主/时长。失败不影响整条结果。
const videoCache = new Map();

function bvidOf(link) {
  const m = /\/video\/(BV[0-9A-Za-z]+)/.exec(String(link ?? ''));
  return m ? m[1] : '';
}

function durText(sec) {
  const n = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(n / 60);
  const s = n % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function videoInfo(bvid, cred) {
  if (!bvid) return null;
  if (videoCache.has(bvid)) return videoCache.get(bvid);
  let info = null;
  try {
    const res = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, {
      headers: headers(cred),
      signal: AbortSignal.timeout(6000),
    });
    const j = await res.json().catch(() => ({}));
    if (j.code === 0 && j.data) {
      info = {
        title: String(j.data.title ?? ''),
        owner: String(j.data.owner?.name ?? ''),
        duration: Number(j.data.duration) || 0,
        view: Number(j.data.stat?.view) || 0,
        desc: clip(String(j.data.desc ?? ''), 120),
      };
    }
  } catch {
    info = null;
  }
  videoCache.set(bvid, info);
  return info;
}

async function pullFeed(kind, cred) {
  const url = `https://api.bilibili.com/x/msgfeed/${kind}?platform=web&build=0&mobi_app=web`;
  const res = await fetch(url, { headers: headers(cred) });
  const j = await res.json().catch(() => ({}));
  if (j.code !== 0) throw new Error(`${kind} 收件箱读取失败：code=${j.code} ${j.message ?? ''}`);
  return (j.data?.items ?? []).map((it) => ({
    kind,
    at: Number(it.reply_time ?? it.at_time ?? 0),
    who: String(it.user?.nickname ?? '?'),
    mid: String(it.user?.mid ?? ''),
    text: clip(parseContent(it.item?.source_content ?? it.item?.title ?? ''), 180),
    context: clip(String(it.item?.title ?? ''), 80),
    link: videoUrl(it.item?.uri, it.item?.subject_id),
  }));
}

const server = new McpServer({ name: 'bili-inbox', version: '1.0.0' });

server.tool(
  'bili_inbox',
  '只读查看 B站「@我的」和「回复我的」收件箱：谁在什么时候 @ 了你 / 回复了你、说了什么、在哪个视频下面。只读，不会回复任何内容。被主人问「你看到我 @ 你了吗」时先用它查，再回答。',
  {
    hours: z.number().int().min(1).max(240).optional().describe('只看最近多少小时内的（默认 48）'),
    kind: z.enum(['all', 'at', 'reply']).optional().describe('只看 @我的 / 只看回复我的 / 都看（默认 all）'),
    limit: z.number().int().min(1).max(30).optional().describe('最多返回几条（默认 10）'),
  },
  async ({ hours = 48, kind = 'all', limit = 10 }) => {
    try {
      const cred = readCred();
      const cfg = readCfg();
      const ownerMid = String(cfg?.owner?.mid ?? '');
      const since = Math.floor(Date.now() / 1000) - hours * 3600;
      const kinds = kind === 'all' ? ['at', 'reply'] : [kind];
      const items = [];
      const errors = [];
      for (const k of kinds) {
        try { items.push(...(await pullFeed(k, cred))); } catch (e) { errors.push(String(e?.message ?? e)); }
      }
      const fresh = items
        .filter((it) => it.at >= since)
        .sort((a, b) => b.at - a.at)
        .slice(0, limit);
      if (!fresh.length) {
        const tail = errors.length ? `\n（部分读取失败：${errors.join('；')}）` : '';
        return { content: [{ type: 'text', text: `最近 ${hours} 小时没人 @ 你、也没人回复你。${tail}` }] };
      }
      const infos = new Map();
      const bvids = [...new Set(fresh.map((it) => bvidOf(it.link)).filter(Boolean))].slice(0, 10);
      await Promise.all(bvids.map(async (bv) => { infos.set(bv, await videoInfo(bv, cred)); }));
      const lines = fresh.map((it, i) => {
        const who = it.mid && it.mid === ownerMid ? `主人 ${it.who}` : it.who;
        const tag = it.kind === 'at' ? '@你' : '回复你';
        const v = infos.get(bvidOf(it.link));
        const videoLine = v
          ? `\n   📺 ${v.title} · UP主 ${v.owner} · ${durText(v.duration)} · 播放 ${v.view}${it.context && it.context !== v.title ? `\n   原条目：${it.context}` : ''}`
          : '';
        return `${i + 1}. ${when(it.at)} · ${who}（${it.mid || '未知 mid'}）${tag}\n   「${it.text}」${it.link ? `\n   ${it.link}` : ''}${videoLine}`;
      });
      const head = `最近 ${hours} 小时：共 ${fresh.length} 条（回复 ${fresh.filter((x) => x.kind === 'reply').length} · @ ${fresh.filter((x) => x.kind === 'at').length}）`;
      return { content: [{ type: 'text', text: `${head}\n\n${lines.join('\n')}` }] };
    } catch (e) {
      return { content: [{ type: 'text', text: `读取收件箱失败：${String(e?.message ?? e)}` }], isError: true };
    }
  },
);

server.tool(
  'bili_dm_list',
  '只读查看 B站 私信会话列表：谁给你发过私信、有几条未读、最后一句是谁说的。只读，不会回复。',
  {
    limit: z.number().int().min(1).max(30).optional().describe('最多返回几个会话（默认 10）'),
  },
  async ({ limit = 10 }) => {
    try {
      const cred = readCred();
      const cfg = readCfg();
      const selfMid = String(cfg?.self?.mid ?? cred.mid ?? '');
      const ownerMid = String(cfg?.owner?.mid ?? '');
      const url = 'https://api.vc.bilibili.com/session_svr/v1/session_svr/get_sessions?session_type=1&group_id=0&count=50&mobi_app=web';
      const j = await (await fetch(url, { headers: headers(cred) })).json();
      if (j.code !== 0) throw new Error(`get_sessions code=${j.code} ${j.message ?? ''}`);
      const list = (j.data?.session_list ?? [])
        .filter((s) => Number(s.talker_id) >= 1000)
        .sort((a, b) => Number(b.session_ts ?? 0) - Number(a.session_ts ?? 0))
        .slice(0, limit);
      if (!list.length) return { content: [{ type: 'text', text: 'B站 私信列表是空的。' }] };
      const lines = list.map((s, i) => {
        const talker = String(s.talker_id ?? '');
        const sender = String(s.last_msg?.sender_uid ?? '');
        const who = talker === ownerMid ? `主人（${talker}）` : talker;
        const byMe = sender && sender === selfMid;
        const unread = Number(s.unread_count ?? 0);
        return `${i + 1}. ${who}${unread ? ` · 未读 ${unread}` : ''}${byMe ? ' · 最后一句是你说的' : ' · 等你回'}\n   「${clip(parseContent(s.last_msg?.content), 120)}」`;
      });
      return { content: [{ type: 'text', text: `B站 私信会话 ${list.length} 个：\n\n${lines.join('\n')}` }] };
    } catch (e) {
      return { content: [{ type: 'text', text: `读取私信列表失败：${String(e?.message ?? e)}` }], isError: true };
    }
  },
);

server.tool(
  'bili_dm_history',
  '只读查看和某个人的 B站 私信最近几条（不传 talker 就看和主人的）。用来回答「刚才私信说了什么」。只读，不会回复。',
  {
    talker: z.string().optional().describe('对方 B站 UID（不传 = 主人）'),
    size: z.number().int().min(1).max(30).optional().describe('最近几条（默认 10）'),
  },
  async ({ talker, size = 10 }) => {
    try {
      const cred = readCred();
      const cfg = readCfg();
      const selfMid = String(cfg?.self?.mid ?? cred.mid ?? '');
      const target = String(talker || cfg?.owner?.mid || '');
      if (!target) throw new Error('没给 talker，配置里也没有 owner.mid');
      const url = `https://api.vc.bilibili.com/svr_sync/v1/svr_sync/fetch_session_msgs?talker_id=${encodeURIComponent(target)}&session_type=1&size=${size}`;
      const j = await (await fetch(url, { headers: headers(cred) })).json();
      if (j.code !== 0) throw new Error(`fetch_session_msgs code=${j.code} ${j.message ?? ''}`);
      const msgs = (j.data?.messages ?? []).slice(0, size);
      if (!msgs.length) return { content: [{ type: 'text', text: `和 ${target} 还没有私信记录。` }] };
      const lines = msgs.map((m) => {
        const who = String(m.sender_uid) === selfMid ? '你' : (String(m.sender_uid) === String(cfg?.owner?.mid) ? '主人' : `对方(${m.sender_uid})`);
        return `${when(m.timestamp)} ${who}：${clip(parseContent(m.content), 200)}`;
      });
      return { content: [{ type: 'text', text: `和 ${target} 的最近 ${msgs.length} 条私信：\n\n${lines.join('\n')}` }] };
    } catch (e) {
      return { content: [{ type: 'text', text: `读取私信记录失败：${String(e?.message ?? e)}` }], isError: true };
    }
  },
);

server.tool(
  'bili_whoami',
  '只读查看当前登录的 B站 账号是谁（昵称 / UID / 等级 / 头像）。用来确认「B站 上的我就是这个号」。',
  {},
  async () => {
    try {
      const cred = readCred();
      const j = await (await fetch('https://api.bilibili.com/x/web-interface/nav', { headers: headers(cred) })).json();
      if (j.code !== 0 || !j.data?.isLogin) {
        return { content: [{ type: 'text', text: 'B站 当前未登录（凭据可能已过期，需要重新扫码）。' }], isError: true };
      }
      const d = j.data;
      const lv = d.level_info?.current_level ?? d.level;
      const text = [
        `昵称：${d.uname}`,
        `UID：${d.mid}`,
        `等级：Lv${lv ?? '?'}`,
        `主页：https://space.bilibili.com/${d.mid}`,
        `头像：${d.face}`,
        `硬币：${d.money ?? '?'}`,
      ].join('\n');
      return { content: [{ type: 'text', text }] };
    } catch (e) {
      return { content: [{ type: 'text', text: `读取账号信息失败：${String(e?.message ?? e)}` }], isError: true };
    }
  },
);

// ── 她自己的 B站 足迹（本地状态文件，只读）──────────────────────────────────
// 为什么需要：QQ 与 B站 是两条独立会话，上下文不共享。她在 B站 看过什么、评过什么，
// 只落在 characters/<角色>/bili/ 这几个文件里；没有这个工具，她在 QQ 里就是"失忆"。

function charBiliDir() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(STATE_ROOT, 'characters', 'current.json'), 'utf8'));
    if (cur?.dir) return path.join(String(cur.dir), 'bili');
  } catch {}
  return path.join(STATE_ROOT, 'characters', 'char-mwsvzmin', 'bili');
}

function readJsonl(file) {
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const rows = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try { rows.push(JSON.parse(line)); } catch {}
  }
  return rows;
}

function dayText(iso) {
  const t = Date.parse(String(iso ?? ''));
  if (!Number.isFinite(t)) return '时间未知';
  return new Date(t).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function readTitleCache() {
  const map = new Map();
  try {
    const j = JSON.parse(fs.readFileSync(path.join(charBiliDir(), 'bili-video-titles.json'), 'utf8'));
    for (const [bvid, v] of Object.entries(j?.items ?? {})) map.set(bvid, String(v?.title ?? ''));
  } catch {}
  return map;
}

server.tool(
  'bili_memory',
  '只读查看「我自己」在 B站 的真实足迹：最近看过哪些视频、发过哪些评论。用来回答「我是不是看过这个/我说过什么」，避免在 QQ 里失忆或编造。只读，不会发任何内容。',
  {
    kind: z.enum(['all', 'watch', 'comment']).optional().describe('看过的 / 发过的评论 / 两者都要（默认 all）'),
    limit: z.number().int().min(1).max(30).optional().describe('每类最多几条（默认 8）'),
  },
  async ({ kind = 'all', limit = 8 }) => {
    try {
      const dir = charBiliDir();
      const cred = readCred();
      const titles = readTitleCache();
      const wants = kind === 'all' ? ['watch', 'comment'] : [kind];
      const blocks = [];

      if (wants.includes('watch')) {
        const rows = readJsonl(path.join(dir, 'watch-history.jsonl'));
        const pick = rows.filter((r) => r?.title || r?.bvid).slice(-limit).reverse();
        for (const r of rows) if (r?.bvid && r?.title) titles.set(String(r.bvid), String(r.title));
        if (!pick.length) blocks.push('我在 B站 还没有观看记录。');
        else {
          const lines = pick.map((r, i) => {
            const bits = [dayText(r.at), clip(r.title, 60), `UP主 ${r.up || '?'}`, durText(r.duration)];
            if (r.score != null && r.score !== '') bits.push(`我给的评分 ${r.score}`);
            return `${i + 1}. ${bits.join(' · ')}\n   https://www.bilibili.com/video/${r.bvid}`;
          });
          blocks.push(`我在 B站 最近看过的（${pick.length} 条，最新在前）：\n${lines.join('\n')}`);
        }
      }

      if (wants.includes('comment')) {
        const quota = (() => {
          try { return JSON.parse(fs.readFileSync(path.join(dir, 'quota.json'), 'utf8')); } catch { return {}; }
        })();
        const rows = (Array.isArray(quota?.log) ? quota.log : []).filter((r) => r?.type === 'comment' && r?.note);
        const pick = rows.slice(-limit).reverse();
        if (!pick.length) blocks.push('我最近没在 B站 发过评论。');
        else {
          const missing = [];
          for (const r of pick) {
            const bv = String(r.target ?? '').replace(/^BV:/, '').trim();
            if (bv && !titles.get(bv)) missing.push(bv);
          }
          await Promise.all([...new Set(missing)].slice(0, 5).map(async (bv) => {
            const info = await videoInfo(bv, cred);
            if (info?.title) titles.set(bv, info.title);
          }));
          const lines = pick.map((r, i) => {
            const bv = String(r.target ?? '').replace(/^BV:/, '').trim();
            const title = titles.get(bv) || '(标题未知)';
            const when = dayText(r.at);
            const kindNote = r.ta ? '回的评论' : r.reply ? '回复' : '评论';
            return `${i + 1}. ${when} · 《${clip(title, 46)}》${bv ? `（${bv}）` : ''} · ${kindNote}\n   「${clip(r.note, 120)}」`;
          });
          blocks.push(`我最近在 B站 发过的评论（${pick.length} 条，最新在前）：\n${lines.join('\n')}`);
        }
      }

      const text = `这些是我自己在 B站 真实做过的事（读本地记录，不是别人告诉我的），回答时以此为准，不要编：\n\n${blocks.join('\n\n')}`;
      return { content: [{ type: 'text', text: text.slice(0, 4000) }] };
    } catch (e) {
      return { content: [{ type: 'text', text: `读取 B站 足迹失败：${String(e?.message ?? e)}` }], isError: true };
    }
  },
);

// ── bili_video：读一条 B站 视频的「文字信息」（简介 / 标签 / 热评）────────────
// 为什么需要它：她在 QQ 里收到视频链接时看不了画面，只能靠文字。插件名、工具名
// 这类东西通常写在简介或热评里，所以她需要一个「读简介」的手。
const UA_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  referer: 'https://www.bilibili.com/',
};

function bvOrAvOf(text) {
  const s = String(text ?? '').trim();
  const bv = /(BV[0-9A-Za-z]{8,12})/.exec(s);
  if (bv) return { bvid: bv[1] };
  if (/BV/i.test(s)) return null;
  const av = /(?:^|[/?=]|av)(\d{5,})/i.exec(s);
  if (av) return { aid: Number(av[1]) };
  return null;
}

// b23.tv / bili2233.cn 短链：跟一次跳转拿到真实地址。失败就把原串还回去。
async function expandShortLink(url) {
  try {
    const res = await fetch(url, {
      headers: UA_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    return res.url || url;
  } catch {
    return url;
  }
}

async function apiJson(url, cred) {
  const res = await fetch(url, {
    headers: { ...UA_HEADERS, ...headers(cred) },
    signal: AbortSignal.timeout(8000),
  });
  return res.json().catch(() => ({}));
}

server.tool(
  'bili_video',
  '只读看一条 B站 视频的文字信息：标题、UP主、简介、标签、热门评论。有人发你视频链接、要你说出里面提到的插件/工具/软件名时用它（你看不了画面，只能读这些字）。只读，不会发任何内容。',
  {
    target: z.string().describe('视频链接（含 b23.tv 短链）或 BV 号 / av 号'),
    comments: z.number().int().min(0).max(20).optional().describe('要几条热门评论（默认 8，0 = 不要）'),
    descChars: z.number().int().min(0).max(1500).optional().describe('简介最多显示多少字（默认 800）'),
  },
  async ({ target, comments = 8, descChars = 800 }) => {
    try {
      const cred = readCred();
      let s = String(target ?? '').trim();
      if (/^https?:\/\//i.test(s) && !/bilibili\.com/i.test(s)) s = await expandShortLink(s);
      const id = bvOrAvOf(s);
      if (!id) {
        return {
          content: [{ type: 'text', text: `没从「${clip(s, 80)}」里认出 BV 号或 av 号。` }],
          isError: true,
        };
      }
      const q = id.bvid ? `bvid=${id.bvid}` : `aid=${id.aid}`;
      const view = await apiJson(`https://api.bilibili.com/x/web-interface/view?${q}`, cred);
      if (view.code !== 0 || !view.data) {
        return {
          content: [
            {
              type: 'text',
              text: `读视频信息失败：code=${view.code} ${view.message ?? ''}（可能是已删除、或在「仅登录可见」的视频）`,
            },
          ],
          isError: true,
        };
      }
      const d = view.data;
      const bvid = String(d.bvid ?? '');
      const aid = Number(d.aid) || 0;
      const stat = d.stat || {};
      const head = [
        `《${d.title || '(无标题)'}》`,
        `UP主 ${d.owner?.name ?? '?'} · ${durText(d.duration)} · 播放 ${stat.view ?? 0} · 点赞 ${stat.like ?? 0} · 投币 ${stat.coin ?? 0} · 收藏 ${stat.favorite ?? 0} · 弹幕 ${stat.danmaku ?? 0}`,
        `分区 ${d.tname || d.tname_v2 || '未分区'} · 发布 ${dayText(new Date((Number(d.pubdate) || 0) * 1000).toISOString())}`,
        `https://www.bilibili.com/video/${bvid}`,
      ].join('\n');

      let tags = '';
      try {
        const t = await apiJson(`https://api.bilibili.com/x/tag/archive/tags?bvid=${bvid}`, cred);
        if (t.code === 0 && Array.isArray(t.data) && t.data.length) {
          tags = t.data.map((x) => x.tag_name).filter(Boolean).join(' / ');
        }
      } catch {
        tags = '';
      }

      const desc = String(d.desc ?? '').trim();
      const descBlock = desc ? `简介（共 ${desc.length} 字）：\n${clip(desc, descChars)}` : '简介：（空）';

      let hot = '';
      if (comments > 0) {
        try {
          const c = await apiJson(
            `https://api.bilibili.com/x/v2/reply?type=1&oid=${aid}&sort=2&ps=${comments}&pn=1`,
            cred,
          );
          const rows = Array.isArray(c.data?.replies) ? c.data.replies.slice(0, comments) : [];
          hot = rows.length
            ? `热评（前 ${rows.length} 条）：\n` +
              rows
                .map(
                  (r, i) =>
                    `${i + 1}. ${clip(String(r.content?.message ?? '').replace(/\s+/g, ' '), 90)}（赞 ${r.like ?? 0}）`,
                )
                .join('\n')
            : '热评：没读到（可能关了评论、或这条视频太新）';
        } catch {
          hot = '热评：读取失败';
        }
      }

      const text = [
        '这是一条 B站 视频的文字资料（你看不了画面，只能读这些字）。',
        '如果简介或评论里提到某个插件/工具/软件的名字，就把名字连同出处记下来告诉主人；没提到就直说没提到，别猜一个出来。',
        '',
        head,
        tags ? `标签：${tags}` : '标签：（无）',
        '',
        descBlock,
        hot ? `\n${hot}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return { content: [{ type: 'text', text: text.slice(0, 4000) }] };
    } catch (e) {
      return { content: [{ type: 'text', text: `读视频失败：${String(e?.message ?? e)}` }], isError: true };
    }
  },
);

await server.connect(new StdioServerTransport());