// qq-meme —— 让她自己上网找表情、存进 QQ 收藏表情的只读+受限写入工具。
//
// 为什么单独一个 MCP：
//   SnowLuma 自带的 qq_collect_sticker 只能收藏"当前会话里别人发的"图，
//   她没法自己找图。这里给她两条腿：meme_search（看图搜图）+ meme_save（下载并收藏）。
//
// 安全边界（刻意写死）：
//   - 只允许 http/https，且拒绝内网/本机地址（防 SSRF 打到 127.0.0.1 / 192.168.x / 元数据服务）；
//   - 单张 ≤ 4MB 下载、≤ 1.8MB 才入库（QQ 收藏表情的实际上限），超了直接拒绝而不是静默压缩；
//   - 每小时最多收藏 10 张（本地配额文件），避免一觉醒来把收藏夹塞爆；
//   - 不删表情、不改别人表情、不读聊天记录——写操作只有"新增收藏 + 打标签"。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { roleNameOr } from '../src/self-name.js';

// 路径全部按"装在哪就在哪"推出来，不写死任何人的用户名：
//   ROOT     = 本文件上一级（仓库根）；可用 SURFCORE_HOME 覆盖
//   DSH_HOME = ~/.dsh；可用 DSH_HOME 覆盖
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SURFCORE_HOME || path.resolve(HERE, '..');
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const STATE_DIR = path.join(ROOT, 'state');
const QUOTA_FILE = path.join(STATE_DIR, 'mcp', 'qq-meme-quota.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_HOUR = 10;

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
  } catch {
    return {};
  }
}

// ── 自拍白名单（主人批准谁能要到她的照片）─────────────────────────────────
const SELFIE_ALLOW_FILE = path.join(DSH_HOME, 'surfcore', 'selfie-allow.json');
let selfieAllowCache = { mtime: 0, data: null };

function readSelfieAllow() {
  try {
    const st = fs.statSync(SELFIE_ALLOW_FILE);
    if (selfieAllowCache.data && selfieAllowCache.mtime === st.mtimeMs) return selfieAllowCache.data;
    const data = JSON.parse(fs.readFileSync(SELFIE_ALLOW_FILE, 'utf8'));
    selfieAllowCache = { mtime: st.mtimeMs, data };
    return data;
  } catch {
    return { ownerQQ: '', groups: [], people: [], limits: {} };
  }
}

// 返回 'free'（不限次数）/ 'limited'（受每人每群频率限制）/ 'deny'（不批准）
function selfieTargetPolicy(allow, target, owner) {
  const t = String(target || '').trim();
  const ownerQQ = String(allow?.ownerQQ || owner || '').trim();
  const list = (v) => (Array.isArray(v) ? v : []).map(String);
  if (ownerQQ && t === `private:${ownerQQ}`) return 'free';
  if (t.startsWith('group:')) {
    const gid = t.slice(6).trim();
    if (list(allow?.groups).includes(gid)) return 'free';
    if (list(allow?.limitedGroups).includes(gid)) return 'limited';
    return 'deny';
  }
  if (t.startsWith('private:')) {
    const qq = t.slice(8).trim();
    // freePeople = 额外放行的个人，且不受每人频率限制（等同群白名单那档，只受全局每小时兜底）
    if (list(allow?.freePeople).includes(qq)) return 'free';
    if (list(allow?.people).includes(qq)) return 'limited';
    return 'deny';
  }
  return 'deny';
}

function sendEntryAt(entry) {
  return typeof entry === 'object' && entry ? Number(entry.at) : Number(entry);
}
function sendEntryTarget(entry) {
  return typeof entry === 'object' && entry ? String(entry.target || '') : '';
}

function snowluma() {
  const cfg = readConfig();
  const base = String(cfg?.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
  const token = String(cfg?.snowluma?.accessToken || '');
  return { base, token };
}

function bridge() {
  const cfg = readConfig();
  return { base: 'http://127.0.0.1:3100', token: String(cfg?.consoleToken || '') };
}

async function sl(action, body) {
  const { base, token } = snowluma();
  const res = await fetch(`${base}/${action}?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(20000),
  });
  return await res.json();
}

async function bridgePost(pathname, body) {
  const { base, token } = bridge();
  const res = await fetch(`${base}${pathname}?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(25000),
  });
  return await res.json();
}

async function bridgeGet(pathname) {
  const { base, token } = bridge();
  const res = await fetch(`${base}${pathname}${pathname.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`, {
    signal: AbortSignal.timeout(15000),
  });
  return await res.json();
}

// ---------- SSRF 防护 ----------
const PRIVATE_HOST = /^(localhost|127\.|0\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|::1)/i;

function assertPublicUrl(raw) {
  let u;
  try {
    u = new URL(String(raw));
  } catch {
    throw new Error(`不是合法 URL：${raw}`);
  }
  if (!/^https?:$/i.test(u.protocol)) throw new Error('只支持 http/https 图片链接');
  const host = u.hostname.toLowerCase();
  if (PRIVATE_HOST.test(host)) throw new Error('拒绝访问内网/本机地址');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)) {
      throw new Error('拒绝访问内网/本机地址');
    }
  }
  return u;
}

function sniffImage(buf) {
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  // 注意：必须用 latin1，'ascii' 会把 0x89 的高位抹掉导致 PNG 永远认不出来
  if (buf.length > 8 && buf.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (buf.length > 6 && buf.toString('latin1', 0, 3) === 'GIF') return 'image/gif';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

// ---------- 频率配额 ----------
function loadQuota() {
  try {
    const q = JSON.parse(fs.readFileSync(QUOTA_FILE, 'utf8'));
    const now = Date.now();
    const recent = (Array.isArray(q.saves) ? q.saves : []).filter((t) => now - Number(t) < 3600_000);
    const sends = (Array.isArray(q.sends) ? q.sends : []).filter((t) => now - Number(t) < 3600_000);
    const voices = (Array.isArray(q.voices) ? q.voices : []).filter((e) => now - sendEntryAt(e) < 3600_000);
    return { saves: recent, sends, voices };
  } catch {
    return { saves: [], sends: [], voices: [] };
  }
}

function saveQuota(q) {
  try {
    fs.mkdirSync(path.dirname(QUOTA_FILE), { recursive: true });
    fs.writeFileSync(QUOTA_FILE, JSON.stringify({ saves: q.saves ?? [], sends: q.sends ?? [], voices: q.voices ?? [] }, null, 2), 'utf8');
  } catch (error) {
    console.error('[qq-meme] 配额写入失败:', error?.message ?? error);
  }
}

// ---------- Bing 图搜解析 ----------
function decodeEntities(s) {
  return String(s)
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function bingImages(query, want) {
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2&first=1&tsc=ImageBasicHover`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    // data.error is sometimes an object (upstream gateway shape); JSON.stringify it
    // instead of leaking "[object Object]" into the QQ message.
    const detail = data?.error ?? data?.message ?? (text ? text.slice(0, 200) : '');
    const shown = typeof detail === 'string' ? detail : JSON.stringify(detail);
    throw new Error(`出图服务 HTTP ${res.status}：${shown || '（没有返回内容）'}`);
  }
  const html = await res.text();
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/m="(\{[^"]+\})"/g)) {
    let obj;
    try {
      obj = JSON.parse(decodeEntities(m[1]));
    } catch {
      continue;
    }
    const murl = String(obj?.murl || '');
    if (!murl || !/^https?:\/\//i.test(murl)) continue;
    if (!/\.(jpe?g|png|gif)(\?|#|$)/i.test(murl)) continue;
    if (seen.has(murl)) continue;
    seen.add(murl);
    out.push({ title: String(obj?.t || '').slice(0, 80), url: murl, thumb: String(obj?.turl || '') });
    if (out.length >= want) break;
  }
  return out;
}

const server = new McpServer({ name: 'qq-meme', version: '1.0.0' });

server.tool(
  'meme_search',
  '上网搜表情包图片（必应图片搜索，返回候选图直链）。搜到的只是候选，觉得合适再用 meme_save 存进 QQ 收藏表情。query 用中文关键词效果最好，比如「无语 猫」「摸鱼 表情包」「比心 可爱」。',
  {
    query: z.string().min(1).max(60).describe('搜索关键词，中文最好，比如「无语 猫」「摸鱼 表情包」'),
    count: z.number().int().min(1).max(12).optional().describe('要几个候选，默认 8'),
  },
  async ({ query, count }) => {
    try {
      const items = await bingImages(query, Math.max(1, Math.min(12, count ?? 8)));
      if (!items.length) {
        return { content: [{ type: 'text', text: `没搜到「${query}」的图片候选，换几个词再试（比如加「表情包」「gif」）。` }] };
      }
      const lines = items.map((it, i) => `${i + 1}. ${it.title || '(无标题)'}\n   ${it.url}`);
      return {
        content: [
          {
            type: 'text',
            text: `搜到 ${items.length} 张候选（若要存，把对应的 url 传给 meme_save）：\n\n${lines.join('\n')}`,
          },
        ],
      };
    } catch (error) {
      return { content: [{ type: 'text', text: `搜索失败：${error?.message ?? error}` }], isError: true };
    }
  }
);

server.tool(
  'meme_save',
  '把一张网络图片存进自己的 QQ 收藏表情，并顺手打好情绪/内容/关键词标签（之后斗图时能被检索到）。只在真的想用、且确实觉得有意思时才存；每小时最多 10 张。别存涉政、血腥、擦边或别人的隐私图。',
  {
    url: z.string().min(8).describe('图片直链（meme_search 返回的 url，或自己找到的 http(s) 图片地址）'),
    remark: z.string().max(20).optional().describe('QQ 收藏里的备注，≤20 字，比如「无语死鱼脸」'),
    emotion: z
      .string()
      .max(24)
      .optional()
      .describe('情绪分类：开心/搞笑/得意/嘲讽/傲娇/害羞/卖萌/委屈/难过/生气/无语/摆烂/安慰/赞同/惊讶/告别/馋饿/害怕/平淡'),
    content: z.string().max(120).optional().describe('图里是什么、什么时候用，比如「抱着碗眼泪汪汪，委屈要饭」'),
    keywords: z.array(z.string()).max(8).optional().describe('触发关键词，比如 ["抱碗","要饭","饿了"]'),
  },
  async ({ url, remark, emotion, content, keywords }) => {
    try {
      const quota = loadQuota();
      if (quota.saves.length >= MAX_HOUR) {
        return {
          content: [{ type: 'text', text: `一小时内的收藏配额已用完（${MAX_HOUR} 张），过一会儿再存。` }],
          isError: true,
        };
      }
      const u = assertPublicUrl(url);
      const res = await fetch(u, {
        headers: { 'user-agent': UA, accept: 'image/*,*/*;q=0.8', referer: `${u.protocol}//${u.hostname}/` },
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 4 * 1024 * 1024) throw new Error('图片超过 4MB，换张小点的');
      const mime = sniffImage(buf);
      if (!mime) throw new Error('这个链接不是 jpg/png/gif/webp 图片');
      if (mime === 'image/webp') throw new Error('webp 存不进 QQ 收藏，换 jpg/png/gif 的链接');
      if (buf.length > 1.8 * 1024 * 1024) throw new Error(`图片 ${(buf.length / 1048576).toFixed(1)}MB，超过 QQ 收藏表情 2MB 上限，换张小点的`);

      const add = await sl('add_custom_face', { file: 'base64://' + buf.toString('base64') });
      if (add?.retcode !== 0 || !add?.data?.emoji_id) {
        throw new Error(`收藏失败：${add?.wording ?? add?.retcode ?? 'unknown'}`);
      }
      const emojiId = String(add.data.emoji_id);

      const shortRemark = String(remark || content || '').trim().slice(0, 20);
      if (shortRemark) {
        const mod = await sl('modify_custom_face', { emoji_id: emojiId, desc: shortRemark });
        if (mod?.retcode !== 0) console.error('[qq-meme] 备注失败:', mod?.wording);
      }

      // 让桥接刷新本地库，然后把情绪/内容/关键词写进去（否则她检索不到这张）
      const synced = await bridgePost('/api/stickers/sync', {});
      let entry = null;
      if (emotion || content || (keywords && keywords.length)) {
        const noted = await bridgePost('/api/stickers/note', {
          stickerId: emojiId,
          emotion,
          content,
          keywords,
          note: content,
        });
        if (noted?.ok) entry = noted.sticker;
      }

      quota.saves.push(Date.now());
      saveQuota(quota);

      const no = entry?.no ? `#${String(entry.no).padStart(2, '0')}` : emojiId;
      const emo = entry?.emotionLabel || entry?.emotion || emotion || '未标';
      return {
        content: [
          {
            type: 'text',
            text: `已收进收藏：${no} · ${emo}${shortRemark ? ` · ${shortRemark}` : ''}\n库里现有 ${synced?.total ?? '?'} 张；这一小时已存 ${quota.saves.length}/${MAX_HOUR} 张。发图用 qq_send_sticker（stickerId 直接写 ${no}）。`,
          },
        ],
      };
    } catch (error) {
      return { content: [{ type: 'text', text: `收藏失败：${error?.message ?? error}` }], isError: true };
    }
  }
);

server.tool(
  'meme_remove',
  '把一张收藏表情从 QQ 收藏里删掉（比如存错了、或者觉得不好用了）。只删自己的收藏，不影响聊天记录。stickerId 用编号（"#25" / "25"）或 emoji_id。',
  {
    stickerId: z.string().min(1).max(80).describe('表情编号（"#25" / "25"）或 emoji_id'),
  },
  async ({ stickerId }) => {
    try {
      const raw = String(stickerId).trim();
      let emojiId = raw.replace(/^#/, '');
      if (/^\d+$/.test(emojiId)) {
        const data = await bridgeGet('/api/stickers');
        const list = Array.isArray(data?.stickers) ? data.stickers : [];
        const hit = list.find((s) => Number(s?.no) === Number(emojiId));
        if (!hit) return { content: [{ type: 'text', text: `库里找不到编号 #${emojiId} 的表情。` }], isError: true };
        emojiId = String(hit.id);
      }
      const res = await sl('delete_custom_face', { emoji_id: emojiId });
      if (res?.retcode !== 0) throw new Error(`删除失败：${res?.wording ?? res?.retcode ?? 'unknown'}`);
      const synced = await bridgePost('/api/stickers/sync', {});
      return {
        content: [{ type: 'text', text: `已删除 ${raw}；库里现有 ${synced?.total ?? '?'} 张。` }],
      };
    } catch (error) {
      return { content: [{ type: 'text', text: `删除失败：${error?.message ?? error}` }], isError: true };
    }
  }
);

server.tool(
  'image_send',
  '直接把一张图片（不是收藏表情，原图大小也不受限 2MB）发到 QQ：可以给 http(s) 图片直链，也可以给本机图片的绝对路径。适合「看到好东西随手甩一张」「发截图」「发表情包原图」。默认发给主人私聊；要发群里传 key="group:群号"。',
  {
    url: z.string().max(2000).optional().describe('http(s) 图片直链（和 file 二选一）'),
    file: z.string().max(400).optional().describe('本机图片绝对路径，比如 D:\\pics\\a.png（和 url 二选一）'),
    key: z.string().max(60).optional().describe('发给谁：private:QQ号 或 group:群号；不填就发主人私聊'),
    text: z.string().max(200).optional().describe('可选：同一口气泡里图片前面带一句话'),
  },
  async ({ url, file, key, text }) => {
    try {
      const cfg = readConfig();
      const owner = String(cfg?.ownerQQ || '').trim();
      const target = String(key || (owner ? `private:${owner}` : '')).trim();
      if (!target) throw new Error('不知道发给谁：配置里没有 ownerQQ，也没有传 key');

      const quota = loadQuota();
      const now = Date.now();
      const sends = (Array.isArray(quota.sends) ? quota.sends : []).filter((t) => now - Number(t) < 3600_000);
      if (sends.length >= 30) throw new Error('一小时已经发了 30 张图，先歇会儿');

      let buf;
      let source = '';
      if (file) {
        const p = String(file).trim().replace(/^"|"$/g, '');
        if (!/\.(jpe?g|png|gif|webp|bmp)$/i.test(p)) throw new Error('只支持 jpg/png/gif/webp/bmp 文件');
        buf = fs.readFileSync(p);
        source = p;
      } else if (url) {
        const u = assertPublicUrl(url);
        const res = await fetch(u, {
          headers: { 'user-agent': UA, accept: 'image/*,*/*;q=0.8', referer: `${u.protocol}//${u.hostname}/` },
          redirect: 'follow',
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
        buf = Buffer.from(await res.arrayBuffer());
        source = u.href;
      } else {
        throw new Error('url 和 file 至少给一个');
      }
      if (!buf?.length) throw new Error('图片是空的');
      if (buf.length > 5 * 1024 * 1024) throw new Error(`图片 ${(buf.length / 1048576).toFixed(1)}MB，超过 5MB 了，换张小点的`);
      const mime = sniffImage(buf);
      if (!mime) throw new Error('这不是能识别的图片（jpg/png/gif/webp）');

      // 白名单：发图与发自拍走同一份批准名单（群 = 该群所有人；people = 额外个人）
      const allowIs = readSelfieAllow();
      if (selfieTargetPolicy(allowIs, target, String(readConfig()?.ownerQQ || '')) === 'deny') {
        return { content: [{ type: 'text', text: `主人没批准我往这儿发图（${target}）。` }] };
      }

      const message = [];
      if (text && String(text).trim()) message.push({ type: 'text', data: { text: String(text).trim().slice(0, 200) } });
      message.push({ type: 'image', data: { file: `base64://${buf.toString('base64')}` } });

      let res;
      if (target.startsWith('group:')) {
        const groupId = target.slice(6).trim();
        if (!/^\d{5,15}$/.test(groupId)) throw new Error(`群号不对：${groupId}`);
        res = await sl('send_group_msg', { group_id: Number(groupId), message });
      } else if (target.startsWith('private:')) {
        const userId = target.slice(8).trim();
        if (!/^\d{5,15}$/.test(userId)) throw new Error(`QQ 号不对：${userId}`);
        res = await sl('send_private_msg', { user_id: Number(userId), message });
      } else {
        throw new Error('key 要写成 private:QQ号 或 group:群号');
      }
      if (res?.retcode !== 0) throw new Error(`发送失败：${res?.wording ?? res?.retcode ?? 'unknown'}`);

      sends.push(now);
      quota.sends = sends;
      saveQuota(quota);

      const size = `${(buf.length / 1024).toFixed(0)}KB`;
      return {
        content: [
          {
            type: 'text',
            text: `图已发出（${size}，${mime}）→ ${target}${text ? '，带了一句话' : ''}${res?.data?.message_id ? ` · message_id ${res.data.message_id}` : ''}`,
          },
        ],
      };
    } catch (error) {
      return { content: [{ type: 'text', text: `发图失败：${error?.message ?? error}` }], isError: true };
    }
  }
);

server.tool(
  'meme_library',
  '看自己 QQ 收藏表情的清单（编号/情绪/备注），可按关键词筛。刚存完想确认编号、或想找某类情绪图时用；平时也可以直接用 qq_list_stickers。',
  {
    query: z.string().max(40).optional().describe('按编号/情绪/备注筛，比如「委屈」「#03」'),
  },
  async ({ query }) => {
    try {
      const q = query ? `?query=${encodeURIComponent(query)}` : '';
      const data = await bridgeGet(`/api/stickers${q}`);
      if (data?.ok === false) throw new Error(data.error || '读取失败');
      const list = Array.isArray(data?.stickers) ? data.stickers : Array.isArray(data?.list) ? data.list : [];
      if (!list.length) return { content: [{ type: 'text', text: query ? `没有匹配「${query}」的表情。` : '收藏表情还是空的。' }] };
      const lines = list.slice(0, 40).map((s) => {
        const no = s?.no ? `#${String(s.no).padStart(2, '0')}` : String(s?.id || '').slice(-8);
        const emo = s?.emotionLabel || s?.emotion || '';
        const desc = s?.desc || s?.localNote || s?.content || '';
        return `${no} ${emo} ${desc}`.trim();
      });
      return { content: [{ type: 'text', text: `共 ${list.length} 张：\n${lines.join('\n')}` }] };
    } catch (error) {
      return { content: [{ type: 'text', text: `读取失败：${error?.message ?? error}` }], isError: true };
    }
  }
);

// ── selfie：生成一张「我此刻的样子」并发到 QQ ─────────────────────────────
// 为什么要有它：image_generate 是宿主侧工具，会被 QQ 桥接白名单挡掉；而且它出图只显示在
// DSH 会话里，不会到 QQ。这里一步做完：调 image-studio 的本地 HTTP 接口出图 → 取 outputs/
// 下的文件 → 用 SnowLuma 发图片段。人物固定是当前角色，服饰/场景按参数或当前穿着。
const IMAGE_STUDIO_ROOT = path.join(DSH_HOME, 'image-studio');

let cachedOrigin = '';

// DSH 每次启动都换端口，所以先让它自己的探测模块去找（netstat + tasklist），
// 找不到再退回 config.json 里的 dsh.baseUrl，最后兜底一个常见端口。
async function dshOrigin(retry) {
  if (cachedOrigin && !retry) return cachedOrigin;
  try {
    const { discoverDshBaseUrl } = await import(pathToFileURL(path.join(ROOT, 'src', 'dsh-port.js')).href);
    const found = await discoverDshBaseUrl();
    if (found) {
      cachedOrigin = found;
      return found;
    }
  } catch {
    /* 探测失败就往下走兜底 */
  }
  const cfg = readConfig();
  const raw = String(cfg?.dsh?.baseUrl || '').trim();
  try {
    cachedOrigin = new URL(raw).origin;
    return cachedOrigin;
  } catch {
    cachedOrigin = 'http://127.0.0.1:51443';
    return cachedOrigin;
  }
}

async function studio(pathname, init) {
  let res = await fetch((await dshOrigin()) + pathname, {
    method: init?.method || 'GET',
    headers: { 'content-type': 'application/json' },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  // DSH restarts on a new port every launch, and one DSH process listens on several
  // loopback ports; only the app port answers plugin APIs anonymously. If we cached a
  // wrong one, drop the cache and rediscover once instead of failing the whole request.
  if (res.status === 401 || res.status === 404) {
    await res.body?.cancel?.();
    cachedOrigin = '';
    res = await fetch((await dshOrigin(true)) + pathname, {
      method: init?.method || 'GET',
      headers: { 'content-type': 'application/json' },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
  }
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok) throw new Error(`出图服务 HTTP ${res.status}：${data?.error || data?.message || text.slice(0, 120)}`);
  return data;
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 插件自己的轮询偶尔会卡在 running（网关慢时取回结果失败就一直转），
// 所以这里留一条兜底：直接问网关要任务结果。
function studioCfg() {
  try {
    return JSON.parse(fs.readFileSync(path.join(IMAGE_STUDIO_ROOT, 'config.json'), 'utf8')) || {};
  } catch {
    return {};
  }
}

async function taskB64FromGateway(recordId) {
  const cfg = studioCfg();
  const api = cfg.api || {};
  const base = String(api.baseUrl || '').replace(/\/+$/, '');
  const key = String(api.apiKey || '');
  if (!base || !key) return null;
  const hist = await studio('/api/image-studio/history?limit=30').catch(() => null);
  const list = Array.isArray(hist) ? hist : hist?.items || hist?.records || [];
  const rec = list.find((r) => r && r.id === recordId);
  const taskId = rec?.taskId;
  if (!taskId) return null;
  const res = await fetch(`${base}/v1/tasks/${taskId}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  if (body?.status !== 'done') return null;
  const b64 = body?.result?.data?.[0]?.b64_json || body?.result?.data?.[0]?.b64 || '';
  if (!b64) return null;
  return Buffer.from(String(b64), 'base64');
}

// ── 陪她入镜的人：按场景与关系远近决定谁可能出现 ─────────────────────────────
// 主人 2026-11-26：出去玩时最铁的损友常出现、普通朋友概率低、同事只出现在工作时。
const SELF_CAST = {
  best: ['Claude娘', 'GPT娘', 'Gemini娘', 'Grok娘'],
  friend: ['Kimi娘', '通义千问娘', '智谱清言娘', 'MiniMax娘', '豆大妈', '混元娘'],
  mate: ['Git三姐妹', 'HuggingFace娘', 'Llama娘', 'MiMo娘', 'Mistral娘', 'NovelAI娘', 'OpenCode娘', 'Perplexity娘', 'RWKV娘', 'Stepfun娘', 'Zcode娘'],
};
const CAST_ALL = [...SELF_CAST.best, ...SELF_CAST.friend, ...SELF_CAST.mate];

function sceneKindOf(text) {
  const s = String(text || '');
  if (/工位|公司|办公室|茶水间|会议室|写字楼|加班/.test(s)) return 'work';
  if (/小吃街|商场|海边|沙滩|泳池|电影院|影院|健身|街道|地铁|公园|咖啡|便利店|逛街|奶茶|面馆/.test(s)) return 'out';
  if (/卧室|客厅|厨房|浴室|家|房间|沙发|床上/.test(s)) return 'home';
  return 'neutral';
}

// 每一类场景里，各档关系的「出现概率」与最多几个人
const CAST_ODDS = {
  work: { best: 0.1, friend: 0.3, mate: 0.55, max: 2 },
  out: { best: 0.65, friend: 0.45, mate: 0.05, max: 3 },
  home: { best: 0.18, friend: 0.08, mate: 0, max: 1 },
  neutral: { best: 0.3, friend: 0.2, mate: 0.1, max: 2 },
};

// 他们在画面里干什么（按场景 + 关系档）
const CAST_LINE = {
  work: { best: '在同一个公司，凑过来看屏幕、一起加班', friend: '在隔壁工位端着咖啡凑两句', mate: '在别的工位或者路过打个招呼' },
  out: { best: '是跟她一起出来玩的那几个，勾肩搭背、互相拆台，笑得很大声', friend: '是同行的朋友，边走边吃边聊', mate: '刚好也在这儿，寒暄两句' },
  home: { best: '来家里玩，一起瘫在沙发或地毯上', friend: '过来串门，坐一会儿就走', mate: '顺路过来拿东西，坐不久' },
  neutral: { best: '正好跟她在一起', friend: '顺路同行', mate: '刚好在场' },
};

function castTierOf(name) {
  if (SELF_CAST.best.includes(name)) return 'best';
  if (SELF_CAST.friend.includes(name)) return 'friend';
  return 'mate';
}

function pickOneFrom(list, used) {
  const free = list.filter((n) => !used.includes(n));
  if (!free.length) return '';
  return free[Math.floor(Math.random() * free.length)];
}

function pickCast(kind, promptText) {
  const s = String(promptText || '');
  // 睡觉、洗澡、刚醒、私密时刻这类画面默认只有她自己
  if (/睡|睡衣|浴|洗澡|洗完澡|泡澡|刚醒|赖床|床上|被窝|内衣|刷牙/.test(s)) return { names: [], kind };
  // 她自己在描述里点了名就照她说的来
  const named = [...new Set(CAST_ALL.filter((n) => s.includes(n)))];
  if (named.length) return { names: named.slice(0, 3), kind };
  const odds = CAST_ODDS[kind] || CAST_ODDS.neutral;
  const presence = Math.min(0.95, odds.best + odds.friend + odds.mate);
  if (Math.random() >= presence) return { names: [], kind };
  const total = odds.best + odds.friend + odds.mate || 1;
  const count = 1 + Math.floor(Math.random() * Math.max(1, odds.max));
  const names = [];
  for (let i = 0; i < count; i += 1) {
    const r = Math.random() * total;
    let name = '';
    if (r < odds.best) name = pickOneFrom(SELF_CAST.best, names);
    else if (r < odds.best + odds.friend) name = pickOneFrom(SELF_CAST.friend, names);
    else name = pickOneFrom(SELF_CAST.mate, names);
    if (!name) break;
    names.push(name);
  }
  return { names, kind };
}

// ── 自动选衣服（主人 2026-11-26：群里那张自拍没穿工作服）──────────────────
const LIB_OUTFITS_DIR = path.join(IMAGE_STUDIO_ROOT, 'library', 'outfits');
const OUTFIT_BY_KIND = {
  work: ['针织开衫便装', '衬衫牛仔', '宽松西装外套', '运动装（背心+短裤）'],
  out: ['逛街装', '针织连衣裙', '工装裤T恤', '夏日热裤装', '碎花吊带短裙', '周末卫衣'],
  home: ['居家装（T恤 背心）', '针织开衫便装', '周末卫衣'],
};
const OUTFIT_SLEEP = ['蓝鲸二次元睡衣', '浴袍']; // 睡觉/刚醒
const OUTFIT_BATH = ['浴袍', '居家装（T恤 背心）']; // 洗澡/泡澡
const OUTFIT_SWIM = ['泳装', '夏日热裤装'];

function libraryOutfitNames() {
  try {
    return fs.readdirSync(LIB_OUTFITS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
}

function pickExistingOutfit(cands, have) {
  for (const c of cands) if (have.includes(c)) return c;
  return '';
}

// 日程里此刻那一段（只读文件；读不到就返回 null）
function scheduleNowItem() {
  try {
    const tz = 'Asia/Shanghai';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const kv = Object.fromEntries(parts.map((x) => [x.type, x.value]));
    const date = `${kv.year}-${kv.month}-${kv.day}`;
    const minute = (Number(kv.hour) % 24) * 60 + Number(kv.minute);
    const file = path.join(DSH_HOME, 'daily-schedule', 'days', `${date}.json`);
    if (!fs.existsSync(file)) return null;
    const day = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(day?.items)) return null;
    const toMin = (v) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? '').trim());
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    return day.items.find((it) => {
      const a = toMin(it.start); const b = toMin(it.end);
      return a !== null && b !== null && a <= minute && minute < b;
    }) || null;
  } catch {
    return null;
  }
}

function autoOutfitName(sceneText, promptText) {
  const text = `${sceneText || ''} ${promptText || ''}`;
  const have = libraryOutfitNames();
  if (/泳装|游泳|泳池|海边|沙滩/.test(text)) return pickExistingOutfit(OUTFIT_SWIM, have);
  if (/浴|洗澡|泡澡|洗完/.test(text)) return pickExistingOutfit(OUTFIT_BATH, have);
  if (/睡|睡衣|刚醒|赖床|床上|被窝|刷牙/.test(text)) return pickExistingOutfit(OUTFIT_SLEEP, have);
  const cur = scheduleNowItem();
  const kind = sceneKindOf(text);
  // 日程说她此刻穿着什么，就以日程为准（2026-12-07：以前只在「场景刚好一致」时才用日程，
  // 结果中午在小面馆、电影院里都被场景推断带偏，穿成睡衣/卫衣）
  if (cur && cur.outfit) return String(cur.outfit);
  const byKind = pickExistingOutfit(OUTFIT_BY_KIND[kind] || [], have);
  if (byKind) return byKind;
  return pickExistingOutfit(OUTFIT_BY_KIND.home, have);
}

server.tool(
  'selfie',
  '生成一张「我此刻的样子」并直接发到 QQ 聊天里（自拍 / 生活照 / 随手拍）。用户说「发张自拍」「拍一张看看」「你现在什么样」时用它；工具会立刻返回，图要两三分钟才出来，出来会自动发过去，不用再调 image_send，也不用等。会按场景自动带上合拍的人：出去玩多半和最铁的损友一起，公司里才出现同事，睡觉洗澡这类只有她自己。发图时前面那口气泡里最好写清楚「在干什么」，没写的话工具会自动补一句图注（人少会点名是谁，人多就概括成「跟朋友们一起」）。',
  {
    prompt: z.string().min(2).max(600).describe('画面描述：在哪、在做什么、什么心情。比如「公司工位，低头改代码，午后阳光」'),
    outfit: z.string().max(40).optional().describe('服饰库条目名，比如「衬衫牛仔」；不填就用当前穿着'),
    scene: z.string().max(40).optional().describe('场景库条目名，比如「公司工位」「卧室」「夜晚街道」'),
    shot: z.string().max(20).optional().describe('镜头：自拍 / 特写 / 近景 / 半身 / 全身'),
    key: z.string().max(60).optional().describe('发给谁：private:QQ号 或 group:群号；不填就发主人私聊'),
    text: z.string().max(200).optional().describe('可选：同一口气泡里图片前面带一句话'),
  },
  async ({ prompt, outfit, scene, shot, key, text }) => {
    try {
      const cfg = readConfig();
      const owner = String(cfg?.ownerQQ || '').trim();
      const target = String(key || (owner ? `private:${owner}` : '')).trim();
      if (!target) throw new Error('不知道发给谁：配置里没有 ownerQQ，也没有传 key');

      const quota = loadQuota();
      const now = Date.now();
      // 全局兜底（不分目标）：默认每小时 40 张，可在 selfie-allow.json 的 limits.globalPerHourImages 调
      const allowLim = readSelfieAllow()?.limits || {};
      const globalImgPerHour = Number(allowLim.globalPerHourImages) > 0 ? Number(allowLim.globalPerHourImages) : 40;
      const sends = (Array.isArray(quota.sends) ? quota.sends : []).filter((t) => now - Number(t) < 3600_000);
      if (sends.length >= globalImgPerHour) throw new Error(`一小时已经发了 ${globalImgPerHour} 张图，先歇会儿再说`);

      const isGroup = target.startsWith('group:');
      const peerId = isGroup ? target.slice(6).trim() : target.slice(8).trim();
      if (!/^\d{5,15}$/.test(peerId)) throw new Error('key 要写成 private:QQ号 或 group:群号');

      // 白名单：只有主人认可的目标才允许发自拍（群白名单 = 该群所有人；people = 额外个人）
      const allow = readSelfieAllow();
      const policy = selfieTargetPolicy(allow, target, owner);
      if (policy === 'deny') {
        return {
          content: [
            {
              type: 'text',
              text: `主人没批准我在这儿发照片（${target}）。想在群里发，得他先把群号加进自拍白名单。`,
            },
          ],
        };
      }
      // 不限目标（policy === 'free'）直接跳过每人频率，只受全局每小时兜底（limits.globalPerHourImages）
      const lim = allow?.limits || {};
      const hourAgo = now - 3600_000;
      const dayAgo = now - 86_400_000;
      const mine = (Array.isArray(quota.sends) ? quota.sends : []).filter((e) => sendEntryTarget(e) === target);
      const mineHour = mine.filter((e) => sendEntryAt(e) > hourAgo).length;
      const mineDay = mine.filter((e) => sendEntryAt(e) > dayAgo).length;
      const maxHour = Number(lim.perTargetPerHour) > 0 ? Number(lim.perTargetPerHour) : 2;
      const maxDay = Number(lim.perTargetPerDay) > 0 ? Number(lim.perTargetPerDay) : 4;
      if (policy === 'limited' && mineHour >= maxHour) {
        return { content: [{ type: 'text', text: `这个位置一小时已经发过 ${mineHour} 张了，等会儿再说。` }] };
      }
      if (policy === 'limited' && mineDay >= maxDay) {
        return { content: [{ type: 'text', text: `今天在这儿已经发了 ${mineDay} 张照片，明天再给。` }] };
      }

      const sendMsg = (message) =>
        isGroup
          ? sl('send_group_msg', { group_id: Number(peerId), message })
          : sl('send_private_msg', { user_id: Number(peerId), message });

      const say = async (line) => {
        try {
          await sendMsg([{ type: 'text', data: { text: String(line).slice(0, 200) } }]);
        } catch {
          /* 连报错都发不出去就算了 */
        }
      };

      // 谁可能同框：按场景 + 关系远近，挚友常出现、同事只在公司出现（主人 2026-11-26 的要求）。
      const cast = pickCast(sceneKindOf(`${scene || ''} ${prompt}`), prompt);
      const castNames = cast.names;
      const castSentence = castNames.length
        ? `${castNames.join('、')}也在画面里，${CAST_LINE[cast.kind][castTierOf(castNames[0])]}`
        : '';

      // 人物结构硬约束：自拍必须有一只手举着手机拍；人越多越容易多长胳膊，所以按人数写。
      const people = 1 + castNames.length;
      const ANATOMY =
        people > 1
          ? `合照视角硬约束：画面里一共 ${people} 个人，每个人只有两只手，每只手腕都连着小臂、五指数量正常；其中一只手举着手机对着镜头拍（就是自拍的那只手，可以出画），不要出现第三只手、多余的手臂或额外的手指。`
          : '自拍视角硬约束：画面里总共只有两只手，其中一只手举着手机对着镜头拍自己（手臂伸向镜头，手在画面外或握着手机），另一只手自然出现在画面里；每只手腕都连着小臂、五指数量正常，不要出现第三只手、多余的手臂或额外的手指。';

      const body = {
        prompt: [shot, prompt, castSentence, ANATOMY].filter(Boolean).join('，'),
        // 主角是「当前角色」，不是写死的某个人：用户从零养鱼时他的角色不叫小肥鱼，
        // 写死会导致 image-studio 里查不到人物参考图（它只会记一条 unresolved 然后照画路人）。
        characters: [roleNameOr('小肥鱼'), ...castNames],
        aspect: '3:4',
      };
      const outfitName = String(outfit || '').trim() || autoOutfitName(scene, prompt);
      if (outfitName) body.outfits = [outfitName];
      if (scene) body.scene = scene;

      // 图注（主人 2026-11-26）：她自己写了前言就用她的；没写就自动补一句
      // 「在哪儿 + 跟谁 + 在干什么」——人少点明是谁，人多就概括成「跟朋友们一起」。
      const place = String(scene || '').trim();
      const act = String(prompt || '')
        .replace(/[。．.！!？?]/g, '，')
        .split(/[，,\n]/)
        .map((s) => s.trim())
        .filter(Boolean)[0] || '';
      const autoCaption = (() => {
        const bits = [];
        if (castNames.length >= 3) {
          // 人多的合照：她自己的描述里通常已经有地点和事，就用它 + 一句概括
          bits.push(act || (place ? `在${place}` : ''));
          bits.push('跟朋友们一起');
        } else {
          if (place) bits.push(`在${place}`);
          if (castNames.length) bits.push(`和${castNames.join('、')}一起`);
          if (act) bits.push(act);
        }
        return bits.filter(Boolean).join('，').slice(0, 60);
      })();
      const captionText = (text && String(text).trim()) || autoCaption;

      void (async () => {
        let jobId = '';
        // 提交这一步会卡在网络上：网关慢的时候 fetch 直接 failed，重试三次、间隔拉长。
        for (let attempt = 0; attempt < 3 && !jobId; attempt++) {
          try {
            const created = await studio('/api/image-studio/generate', { method: 'POST', body });
            jobId = created?.jobId || '';
          } catch (error) {
            if (attempt === 2) {
              await say(`自拍没画成：连不上出图服务（${error?.message ?? error}）`);
              return;
            }
            await sleepMs(8000 * (attempt + 1));
            cachedOrigin = '';
          }
        }
        if (!jobId) {
          await say('自拍没画成：出图服务没返回任务号');
          return;
        }

        const finish = async (buf, mime) => {
          const message = [];
          if (captionText) message.push({ type: 'text', data: { text: String(captionText).slice(0, 200) } });
          message.push({ type: 'image', data: { file: `base64://${buf.toString('base64')}` } });
          const res = await sendMsg(message);
          if (res?.retcode !== 0) throw new Error(`发送失败：${res?.wording ?? res?.retcode ?? 'unknown'}`);
          const q2 = loadQuota();
          const list = (Array.isArray(q2.sends) ? q2.sends : []).filter((t) => Date.now() - sendEntryAt(t) < 86_400_000);
          list.push({ at: Date.now(), target });
          q2.sends = list;
          saveQuota(q2);
        };

        const started = Date.now();
        const deadline = started + 1_200_000;
        let recordId = '';
        let triedGateway = false;
        while (Date.now() < deadline) {
          await sleepMs(6000);
          const j = await studio(`/api/image-studio/job?id=${encodeURIComponent(jobId)}`).catch(() => null);
          if (j?.record?.id) recordId = j.record.id;
          if (j?.status === 'failed') {
            await say(`自拍没画成：${j.error || '不知道为啥'}`);
            return;
          }
          if (j?.status === 'done') {
            const rel = Array.isArray(j.record?.files) ? j.record.files[0] : '';
            if (!rel) {
              await say('自拍没画成：出图完成但没拿到文件');
              return;
            }
            const file = path.join(IMAGE_STUDIO_ROOT, 'outputs', ...String(rel).split('/'));
            if (!fs.existsSync(file)) {
              await say(`自拍没画成：找不到文件 ${rel}`);
              return;
            }
            const buf = fs.readFileSync(file);
            try {
              await finish(buf, sniffImage(buf) || 'image/png');
            } catch (error) {
              await say(`自拍画好了但发不出去：${error?.message ?? error}`);
            }
            return;
          }
          // 插件轮询超过 4 分钟还没成，就直接问网关（它早就画完了插件却没取回）
          if (!triedGateway && recordId && Date.now() - started > 240_000) {
            triedGateway = true;
            const buf = await taskB64FromGateway(recordId).catch(() => null);
            if (buf && buf.length > 2048) {
              try {
                await finish(buf, sniffImage(buf) || 'image/png');
              } catch (error) {
                await say(`自拍画好了但发不出去：${error?.message ?? error}`);
              }
              return;
            }
          }
        }
        await say('自拍画得太久，先放弃了，等下再让我试');
      })();

      return {
        content: [{ type: 'text', text: '开始画了，画好我直接发过去，大概两三分钟，你先忙别的' }],
      };
    } catch (error) {
      return { content: [{ type: 'text', text: `发自拍失败：${error?.message ?? error}` }], isError: true };
    }
  }
);
// ---------- 语音条（带情绪）----------
// 主人 2026-11-26：情绪词表与 voxd 的 TAG_TABLE（voxd/engine/base.py:64-77）一致，
// 由 voxd 翻成中文描述塞进 instruct，再经适配器传给 Breeze 的 instructions。
const VOICE_TAGS = ['笑', '开心', '兴奋', '温柔', '小声', '敷衍', '不耐烦', '认真', '惊讶', '叹气', '难过', '平静'];
// 她（和用户）嘴里更爱说的是「傲娇」「撒娇」「吐槽」这类词，映射到最接近的官方标签，
// 免得因为一个不在词表里的情绪直接报错、白白浪费一次调用。
const VOICE_TAG_ALIAS = {
  傲娇: '不耐烦', 撒娇: '温柔', 生气: '不耐烦', 吐槽: '敷衍', 高兴: '开心', 激动: '兴奋',
  低落: '难过', 累: '叹气', 耳语: '小声', 轻笑: '笑', 严肃: '认真', 震惊: '惊讶',
  正常: '平静', 平静: '平静', 调皮: '开心', 得意: '开心', 无语: '敷衍', 委屈: '难过',
  害怕: '小声', 困: '叹气', 疲倦: '叹气', 亲昵: '温柔', 冷酷: '平静', 卖萌: '温柔',
};
function resolveVoiceTag(raw) {
  const name = String(raw ?? '').trim();
  if (!name) return '';
  if (VOICE_TAGS.includes(name)) return name;
  if (VOICE_TAG_ALIAS[name]) return VOICE_TAG_ALIAS[name];
  return '';
}
// 心情联动（2026-12-01）：没点名情绪时，按她此刻的心情挑一个最接近的声音。
// 账本是心情插件 dsh-feiyu-mood 的 state.json；读不到、或者心情都很淡，就当没传标签。
const MOOD_STATE_FILE = path.join(DSH_HOME, 'feiyu-mood', 'state.json');
const MOOD_DIM_TAG = [
  ['angry', '不耐烦'],
  ['sad', '难过'],
  ['worry', '小声'],
  ['heartache', '温柔'],
  ['jealous', '不耐烦'],
  ['sweet', '温柔'],
  ['happy', '开心'],
  ['calm', '平静'],
];
function moodVoiceTag() {
  try {
    const raw = JSON.parse(fs.readFileSync(MOOD_STATE_FILE, 'utf8').replace(/^\uFEFF/, ''));
    const moods = raw && typeof raw.moods === 'object' ? raw.moods : {};
    const first = Object.values(moods)[0] || {};
    const dims = first.dims && typeof first.dims === 'object' ? first.dims : {};
    let best = '';
    let bestVal = 0;
    for (const [dim, tag] of MOOD_DIM_TAG) {
      const v = Number(dims[dim]) || 0;
      if (v > bestVal) {
        bestVal = v;
        best = tag;
      }
    }
    if (bestVal < 2) return '';
    const mood = Number(first.mood);
    if (Number.isFinite(mood) && mood < 35) return '难过';
    return best;
  } catch {
    return '';
  }
}
const VOXD_SPEAK_URL = 'http://127.0.0.1:8767/v1/speak/file';
const VOICE_OUT_DIR = path.join(STATE_DIR, 'voice-out');
// 声带已经归 dsh-fish-mouth 插件管（2026-12-03）。SurfCore 不再自己 spawn start-voice.cjs，
// 只探一下 8767，没在听就请插件拉起（插件本机服务 8790 的 POST /stack）。
const MOUTH_STACK_URL = 'http://127.0.0.1:8790/stack';

// 语音链是独立进程（voxd 8767 + Breeze 适配器 8770），DSH 重启不会带着它们起，
// 之前她在群里发语音直接报 "fetch failed"，只能说"声带还没接上"。
function voiceProbe(port, timeoutMs = 800) {
  return fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(timeoutMs) })
    .then(() => true)
    .catch(() => false);
}
let voiceStackStarting = null;
async function ensureVoiceStack() {
  if (await voiceProbe(8767)) return true;
  if (!voiceStackStarting) {
    voiceStackStarting = (async () => {
      try {
        // 请插件拉起（它会自己 spawn voxd + 适配器，并等就绪）
        await fetch(MOUTH_STACK_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'start' }),
          signal: AbortSignal.timeout(90_000),
        });
      } catch {
        // 插件没在跑：不自己起，交给上层报错
      }
      for (let i = 0; i < 40; i++) {
        if (await voiceProbe(8767)) {
          await sleepMs(1500); // 适配器 8770 比 voxd 慢半拍，别抢在它前面合成
          return true;
        }
        await sleepMs(1000);
      }
      return false;
    })().finally(() => {
      setTimeout(() => { voiceStackStarting = null; }, 10_000);
    });
  }
  return voiceStackStarting;
}

// 给 wav 尾巴补一小段静音（2026-11-26）。
// Breeze 的音频末尾不留白，加上 QQ 转 silk/amr 会吃掉几十毫秒，听起来像被掐断。
// 放在这里而不是适配器里：voxd 有缓存，命中缓存时适配器的补白不会执行，会造成时有时无。
function padWavTail(buf, padMs = 300) {
  try {
    if (buf.length < 44 || buf.toString("latin1", 0, 4) !== "RIFF") return buf;
    let pos = 12;
    let byteRate = 0;
    let blockAlign = 0;
    let dataStart = -1;
    let dataSize = 0;
    while (pos + 8 <= buf.length) {
      const id = buf.toString("latin1", pos, pos + 4);
      const size = buf.readUInt32LE(pos + 4);
      if (id === "fmt " && pos + 24 <= buf.length) {
        blockAlign = buf.readUInt16LE(pos + 20);
        byteRate = buf.readUInt32LE(pos + 16);
      } else if (id === "data") {
        dataStart = pos + 8;
        dataSize = Math.min(size, buf.length - dataStart);
        break;
      }
      pos += 8 + size + (size % 2);
    }
    if (dataStart < 0 || !blockAlign || !byteRate) return buf;
    const frames = Math.max(1, Math.round((byteRate * padMs) / 1000 / blockAlign));
    const out = Buffer.concat([buf.subarray(0, dataStart + dataSize), Buffer.alloc(frames * blockAlign)]);
    out.writeUInt32LE(out.length - 8, 4);
    let q = 12;
    while (q + 8 <= out.length) {
      const id = out.toString("latin1", q, q + 4);
      const size = out.readUInt32LE(q + 4);
      if (id === "data") {
        out.writeUInt32LE(out.length - (q + 8), q + 4);
        break;
      }
      q += 8 + size + (size % 2);
    }
    return out;
  } catch {
    return buf;
  }
}


async function synthVoice(text, emotion) {
  const body = { text, voice: 'breeze', format: 'wav', sr: 24000 };
  if (emotion) body.style = { tags: [emotion], intensity: 0.7, rate: 1.0, pitch: 0.0 };
  if (!(await ensureVoiceStack())) {
    throw new Error('语音服务（voxd 8767）没起来，我试着拉起了但还是连不上——这次只能打字');
  }
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(VOXD_SPEAK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(150_000),
      });
      const buf = Buffer.from(await res.arrayBuffer());
      // 截断的 wav 也以 RIFF 开头，所以体积也要卡（正常 100 字≈200KB）
      if (res.ok && buf.length >= 60 * 1024 && buf.toString('latin1', 0, 4) === 'RIFF') return buf;
      lastErr = res.ok
        ? `语音只回来 ${(buf.length / 1024).toFixed(0)}KB，像是被截断了`
        : `语音服务返回 ${res.status}：${buf.toString('utf8').slice(0, 160)}`;
    } catch (error) {
      lastErr = String(error?.message ?? error);
    }
    await sleepMs(1500 * (attempt + 1));
  }
  throw new Error(/fetch failed|ECONNREFUSED|socket hang up/i.test(lastErr)
    ? `语音服务连不上（${lastErr}）——声带这次没接上，只能打字`
    : (lastErr || '语音合成失败'));
}

server.tool(
  'voice_say',
  '用她自己的声音（Breeze 机灵版音色）发一条会说话的语音条到 QQ。想发语音、读一句、用声音回应时用它；可以带情绪（笑/开心/兴奋/温柔/小声/敷衍/不耐烦/认真/惊讶/叹气/难过/平静），情绪会真的改变语气。语音 1~2 秒就能生成，直接发出去。',
  {
    text: z.string().min(2).max(200).describe('要说的话，口语一点，别太长（一两句最好）'),
    emotion: z.string().max(12).optional().describe('情绪词：笑/开心/兴奋/温柔/小声/敷衍/不耐烦/认真/惊讶/叹气/难过/平静（傲娇、撒娇这类会自动归到最接近的一个）；不加就是平时说话'),
    key: z.string().max(60).optional().describe('发给谁：private:QQ号 或 group:群号；不填就发主人私聊'),
  },
  async ({ text, emotion, key }) => {
    try {
      const cfg = readConfig();
      const owner = String(cfg?.ownerQQ || '').trim();
      const target = String(key || (owner ? `private:${owner}` : '')).trim();
      if (!target) throw new Error('不知道发给谁：配置里没有 ownerQQ，也没有传 key');

      const isGroup = target.startsWith('group:');
      const peerId = isGroup ? target.slice(6).trim() : target.slice(8).trim();
      if (!/^\d{5,15}$/.test(peerId)) throw new Error('key 要写成 private:QQ号 或 group:群号');

      // 与发照片同一套白名单：主人私聊与认可的群可以，其余拒绝
      const allow = readSelfieAllow();
      const policy = selfieTargetPolicy(allow, target, owner);
      if (policy === 'deny') {
        return { content: [{ type: 'text', text: `主人没批准我在这儿发语音（${target}）。` }] };
      }

      const quota = loadQuota();
      const now = Date.now();
      // 全局兜底：默认每小时 100 条，可在 selfie-allow.json 的 limits.globalPerHourVoices 调
      const globalVoicePerHour = Number(allow?.limits?.globalPerHourVoices) > 0 ? Number(allow.limits.globalPerHourVoices) : 100;
      const voices = Array.isArray(quota.voices) ? quota.voices : [];
      if (voices.length >= globalVoicePerHour) {
        return { content: [{ type: 'text', text: `一小时已经发了 ${globalVoicePerHour} 条语音，先歇会儿。` }] };
      }
      if (policy === 'limited') {
        const mine = voices.filter((e) => sendEntryTarget(e) === target).length;
        if (mine >= 2) return { content: [{ type: 'text', text: '这个位置一小时已经发过 2 条语音了，等会儿再说。' }] };
      }

      const asked = resolveVoiceTag(emotion);
      const moodSync = allow?.voice?.moodSync !== false;
      const tag = asked || (moodSync ? moodVoiceTag() : '');
      const fromMood = !asked && Boolean(tag);
      const raw = await synthVoice(String(text).trim(), tag);
      const wav = padWavTail(raw, 300);
      fs.mkdirSync(VOICE_OUT_DIR, { recursive: true });
      const file = path.join(VOICE_OUT_DIR, `voice-${now}.wav`);
      fs.writeFileSync(file, wav);

      const message = [{ type: 'record', data: { file: file.replace(/\\/g, '/') } }];
      const res = isGroup
        ? await sl('send_group_msg', { group_id: Number(peerId), message })
        : await sl('send_private_msg', { user_id: Number(peerId), message });
      if (res?.retcode !== 0) throw new Error(`发送失败：${res?.wording ?? res?.retcode ?? 'unknown'}`);

      const keep = [...voices, { at: now, target }];
      const q2 = loadQuota();
      q2.voices = keep;
      saveQuota(q2);
      // 只留最近 40 个音频文件
      try {
        const files = fs.readdirSync(VOICE_OUT_DIR).filter((n) => n.endsWith('.wav')).sort();
        for (const old of files.slice(0, Math.max(0, files.length - 40))) {
          fs.unlinkSync(path.join(VOICE_OUT_DIR, old));
        }
      } catch {
        /* 清理失败无所谓 */
      }

      return {
        content: [
          { type: 'text', text: `语音发出去了（${String(text).trim().length} 字${tag ? ` · ${tag}${fromMood ? '（跟着此刻的心情）' : ''}` : ''}）。` },
        ],
      };
    } catch (error) {
      return { content: [{ type: 'text', text: `发语音失败：${error?.message ?? error}` }], isError: true };
    }
  }
);

await server.connect(new StdioServerTransport());
