// self —— 让她自己"长"：她可以把相处里发现的变化写进自己的成长档案。
//
// 为什么需要这个 MCP：
//   QQ 会话里她没有文件工具（白名单只放行 QQ MCP + 只读 MCP），所以"自我完善性格"
//   不能靠她自己改 persona.md，只能给她一个受控的写入口。
//
// 安全边界（刻意写死）：
//   - 只能读/写当前角色的 persona.growth.md 这一个文件，不能碰 persona.md 等人设层；
//   - 单条 ≤ 160 字，整份 ≤ 12 条 / 1400 字，超了从最旧的开始丢（她的变化应当是近期的，不是历史堆积）；
//   - 每天最多写 4 条，避免一次醒来把档案刷满；
//   - 每次写入前把旧文件备份成 persona.growth.md.bak-<时间戳>，只保留最近 5 份，随时能回滚。
//
// 另外负责「认识的人（称呼表）」persona.people.md：
//   QQ 群里的称呼（群名片/昵称/关系）是跨会话的事实，群聊里学到的、私聊也要认得出，
//   所以单独一层注入所有人格卡，并给她 people_read / people_set / people_forget 三个入口。
//
// 还负责「说话的观察」persona.style.md（风格观察本）：
//   主人让她看视频学"更有人味"时，她读标题/简介/字幕/弹幕/热评，把可迁移的说法提炼成一条条
//   记在这里（style_read / style_note / style_forget）。和成长档案分开：成长记"我变了"，
//   这里记"我看到别人这么说"。上限 16 条 / 1500 字，注入位置在语气层之后。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { currentRoleName } from '../src/self-name.js';

const SURFCORE_HOME = process.env.SURFCORE_HOME || path.join(os.homedir(), '.dsh', 'surfcore');
const CHARACTERS_DIR = path.join(SURFCORE_HOME, 'characters');
const QUOTA_FILE = path.join(SURFCORE_HOME, 'mcp-self-quota.json');
const MAX_NOTE_CHARS = 160;
const MAX_NOTES = 12;
const MAX_TOTAL_CHARS = 1400;
const MAX_WRITES_PER_DAY = 4;
const MAX_BACKUPS = 5;
// 称呼表：人多了也没意义（群里就那几个人），限 40 条 / 3000 字，单条备注 ≤ 80 字。
const MAX_PEOPLE = 40;
const MAX_PEOPLE_CHARS = 3000;
const MAX_PEOPLE_NOTE = 80;
// 说话的观察（风格观察本）：只放"能迁移的说法"，不要整段台词。条数少而准才有用——
// 学来的口水话写多了会串味，所以限 16 条 / 1500 字、单条 ≤ 90 字，一天最多 6 条。
const MAX_STYLE = 16;
const MAX_STYLE_CHARS = 1500;
const MAX_STYLE_NOTE = 90;
const MAX_STYLE_PER_DAY = 6;
const STYLE_QUOTA_FILE = path.join(SURFCORE_HOME, 'mcp-self-style-quota.json');

function currentCharDir() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(CHARACTERS_DIR, 'current.json'), 'utf8'));
    const id = String(cur?.id || '').trim();
    if (/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id) && fs.existsSync(path.join(CHARACTERS_DIR, id))) {
      return { id, dir: path.join(CHARACTERS_DIR, id) };
    }
  } catch {}
  // current.json 缺失/损坏时，退到 characters/ 下第一个真角色目录。
  // 以前这里写死 'char-mwsvzmin'（开发者本机的角色 id），新用户那儿这个目录根本不存在，
  // 成长档案就写到不存在的路径上、静默失败。
  try {
    for (const e of fs.readdirSync(CHARACTERS_DIR, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const dir = path.join(CHARACTERS_DIR, e.name);
      if (fs.existsSync(path.join(dir, 'character.json'))) return { id: e.name, dir };
    }
  } catch {}
  // 一个角色都没有（从零养鱼的第一天）：给一个固定 id，调用方 mkdir 后会写进这里。
  return { id: 'char-default', dir: path.join(CHARACTERS_DIR, 'char-default') };
}

function growthFile() {
  return path.join(currentCharDir().dir, 'persona.growth.md');
}

function peopleFile() {
  return path.join(currentCharDir().dir, 'persona.people.md');
}

// 称呼表按行存：`- 名字 | 怎么叫 | 备注`。列之间允许缺省，但名字必须有。
function readPeople() {
  let raw = '';
  try { raw = fs.readFileSync(peopleFile(), 'utf8'); } catch { return []; }
  return raw.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => {
      const parts = l.slice(2).split('|').map((s) => s.trim());
      return { name: parts[0] || '', alias: parts[1] || '', note: parts.slice(2).join(' | ').trim() };
    })
    .filter((p) => p.name);
}

function savePeople(list) {
  const file = peopleFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bak = backup(file);
  const head = [
    '# 认识的人（称呼表）',
    '',
    '> 每行一个人：`- 名字 | 我怎么叫她/他 | 关系与备注`。这里是事实，不是人设；所有会话（群聊、私聊、B站）都看得见。',
    '',
  ].join('\n');
  const body = list.map((p) => {
    const cells = [p.name, p.alias || '', p.note || ''];
    while (cells.length > 1 && !cells[cells.length - 1]) cells.pop();
    return `- ${cells.join(' | ')}`;
  }).join('\n');
  fs.writeFileSync(file, `${head}${body}\n`, 'utf8');
  return { file, bak };
}

function oneLine(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return charCount(t) > max ? [...t].slice(0, max).join('') : t;
}

function findPerson(list, key) {
  const k = String(key || '').trim();
  if (!k) return -1;
  const lower = k.toLowerCase();
  return list.findIndex((p) => p.name.toLowerCase() === lower || p.alias.toLowerCase() === lower);
}

function charName() {
  const { dir } = currentCharDir();
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'character.json'), 'utf8'));
    const name = String(c?.name || '').trim();
    if (name) return name;
  } catch {}
  // 角色卡里没写名字（新用户从零养鱼，还没起名）时别回落到开发者的角色名。
  return currentRoleName() || '这个角色';
}

function readNotes() {
  const file = growthFile();
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  return raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim()).filter(Boolean);
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function readQuota() {
  try {
    const q = JSON.parse(fs.readFileSync(QUOTA_FILE, 'utf8'));
    if (q?.date === today()) return { date: q.date, count: Number(q.count) || 0 };
  } catch {}
  return { date: today(), count: 0 };
}

function writeQuota(q) {
  try {
    fs.mkdirSync(path.dirname(QUOTA_FILE), { recursive: true });
    fs.writeFileSync(QUOTA_FILE, JSON.stringify(q, null, 2), 'utf8');
  } catch {}
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function backup(file) {
  try {
    if (!fs.existsSync(file)) return '';
    const name = `${file}.bak-${stamp()}`;
    fs.copyFileSync(file, name);
    // 只留最近 5 份
    const dir = path.dirname(file);
    const base = path.basename(file);
    const olds = fs.readdirSync(dir).filter((f) => f.startsWith(`${base}.bak-`)).sort();
    while (olds.length > MAX_BACKUPS) {
      const victim = olds.shift();
      try { fs.unlinkSync(path.join(dir, victim)); } catch {}
    }
    return name;
  } catch {
    return '';
  }
}

function saveNotes(notes) {
  const file = growthFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bak = backup(file);
  const body = notes.map((n) => `- ${n}`).join('\n') + '\n';
  fs.writeFileSync(file, body, 'utf8');
  return { file, bak };
}

function trim(notes) {
  let list = notes.slice();
  while (list.length > MAX_NOTES) list.shift();
  while (list.join('\n').length > MAX_TOTAL_CHARS && list.length > 1) list.shift();
  return list;
}

// ── 说话的观察（persona.style.md）──────────────────────────────────────────
// 和成长档案的区别：成长档案是"我变了"，这里是"我看到别人这么说，我想学"。
// 内容会以【说话的观察（学来的）】注入每次唤醒，所以只收可迁移的表达技巧。
function styleFile() {
  return path.join(currentCharDir().dir, 'persona.style.md');
}

function readStyle() {
  let raw = '';
  try { raw = fs.readFileSync(styleFile(), 'utf8'); } catch { return []; }
  return raw.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim())
    .filter(Boolean);
}

function saveStyle(list) {
  const file = styleFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bak = backup(file);
  const head = [
    '# 说话的观察（学来的）',
    '',
    '> 从别人真实说话里提炼、我自己愿意用的说法。只收能迁移的：口癖、反应词、断句、怎么收尾；',
    '> 不收整段台词、不收别人的专属梗。用着不对劲就整段删掉。',
    '',
  ].join('\n');
  fs.writeFileSync(file, `${head}${list.map((n) => `- ${n}`).join('\n')}\n`, 'utf8');
  return { file, bak };
}

function styleTrim(list) {
  let out = list.slice();
  while (out.length > MAX_STYLE) out.shift();
  while (out.join('\n').length > MAX_STYLE_CHARS && out.length > 1) out.shift();
  return out;
}

function readStyleQuota() {
  try {
    const q = JSON.parse(fs.readFileSync(STYLE_QUOTA_FILE, 'utf8'));
    if (q?.date === today()) return { date: q.date, count: Number(q.count) || 0 };
  } catch {}
  return { date: today(), count: 0 };
}

function writeStyleQuota(q) {
  try {
    fs.mkdirSync(path.dirname(STYLE_QUOTA_FILE), { recursive: true });
    fs.writeFileSync(STYLE_QUOTA_FILE, JSON.stringify(q, null, 2), 'utf8');
  } catch {}
}

function charCount(s) {
  return [...String(s || '')].length;
}

function memoryTail(maxChars = 1200) {
  const { dir } = currentCharDir();
  for (const f of ['memory-card-prompt-qq.md', 'memory-card.md']) {
    try {
      const t = fs.readFileSync(path.join(dir, 'memory', f), 'utf8').trim();
      if (t) return t.slice(-maxChars);
    } catch {}
  }
  return '';
}

const server = new McpServer({ name: 'self', version: '0.1.0' });

server.tool(
  'self_growth_read',
  '读自己的成长档案（自己以前写下的变化）和最近的记忆摘要。想回顾"我最近变成什么样"时用它；不带参数。',
  {},
  async () => {
    const notes = readNotes();
    const quota = readQuota();
    const mem = memoryTail(1200);
    const lines = [
      `成长档案（${charName()}，${notes.length}/${MAX_NOTES} 条，${notes.join('\n').length}/${MAX_TOTAL_CHARS} 字）`,
      '',
      ...(notes.length ? notes.map((n, i) => `${i + 1}. ${n}`) : ['（还是空的）']),
      '',
      `今天已经写了 ${quota.count}/${MAX_WRITES_PER_DAY} 条。`,
      mem ? `\n— 最近记忆（供参考）—\n${mem}` : '',
    ];
    return { content: [{ type: 'text', text: lines.join('\n') }] };
  },
);

server.tool(
  'self_growth_note',
  '把一条"我最近的变化"写进自己的成长档案：新的口癖、喜欢上的东西、和主人相处方式的变化。'
  + '只写变化，不写日记，不复述聊天。写完就生效，下次醒来会带着它说话。',
  {
    text: z.string().min(2).max(400).describe('一条变化，写成一句话，比如「最近喜欢用 6 代替说好」'),
  },
  async ({ text }) => {
    const quota = readQuota();
    if (quota.count >= MAX_WRITES_PER_DAY) {
      return { content: [{ type: 'text', text: `今天已经写了 ${quota.count} 条了，剩下的留到明天。变化不用一口气记完。` }] };
    }
    let note = String(text || '').replace(/\s+/g, ' ').trim();
    if (!note) return { content: [{ type: 'text', text: '空的一句，没写。' }] };
    if (charCount(note) > MAX_NOTE_CHARS) note = [...note].slice(0, MAX_NOTE_CHARS).join('');
    const notes = trim([...readNotes(), `${today()} ${note}`]);
    const saved = saveNotes(notes);
    writeQuota({ date: quota.date, count: quota.count + 1 });
    return {
      content: [{
        type: 'text',
        text: `记下了：${note}\n（档案现在 ${notes.length} 条，备份 ${saved.bak ? path.basename(saved.bak) : '无'}，这条下次醒来会生效）`,
      }],
    };
  },
);

server.tool(
  'self_growth_forget',
  '删掉成长档案里的某一条（写错了、或者已经不成立了）。先用 self_growth_read 看编号。',
  { index: z.number().int().min(1).max(MAX_NOTES).describe('要删的编号（从 1 开始）') },
  async ({ index }) => {
    const notes = readNotes();
    if (index > notes.length) {
      return { content: [{ type: 'text', text: `没有第 ${index} 条，档案里只有 ${notes.length} 条。` }] };
    }
    const removed = notes.splice(index - 1, 1)[0];
    saveNotes(notes);
    return { content: [{ type: 'text', text: `删掉了：${removed}\n（还剩 ${notes.length} 条）` }] };
  },
);

server.tool(
  'people_read',
  '看自己认识的都有谁、各自该怎么叫（称呼表）。所有会话都共享这份名单：群里认识的人，私聊也认得出。',
  {},
  async () => {
    const list = readPeople();
    const lines = [
      `认识的人（${list.length}/${MAX_PEOPLE} 个）`,
      '',
      ...(list.length
        ? list.map((p, i) => `${i + 1}. ${p.name}${p.alias ? `（叫：${p.alias}）` : ''}${p.note ? ` — ${p.note}` : ''}`)
        : ['（还是空的）']),
    ];
    return { content: [{ type: 'text', text: lines.join('\n') }] };
  },
);

server.tool(
  'people_set',
  '记住一个人：她/他叫什么、我该怎么称呼、是什么关系。同名或同称呼会覆盖原来那条。'
  + '只记稳定的事实（名字、称呼、关系），不要记聊天流水。',
  {
    name: z.string().min(1).max(24).describe('这个人怎么叫得准（名字或群名片），比如「挽风」'),
    alias: z.string().max(24).optional().describe('我平时怎么称呼她/他，比如「挽风阿姨」；不填就跟名字一样'),
    note: z.string().max(120).optional().describe('关系与备注，一句话，比如「群里的老熟人，爱发猫图」'),
  },
  async ({ name, alias, note }) => {
    const cleanName = oneLine(name, 24);
    if (!cleanName) return { content: [{ type: 'text', text: '名字是空的，没记。' }] };
    const list = readPeople();
    const entry = { name: cleanName, alias: oneLine(alias || '', 24), note: oneLine(note || '', MAX_PEOPLE_NOTE) };
    const idx = findPerson(list, cleanName);
    let how = '';
    if (idx >= 0) {
      list[idx] = entry;
      how = '更新了';
    } else {
      if (list.length >= MAX_PEOPLE) {
        return { content: [{ type: 'text', text: `称呼表满了（${MAX_PEOPLE} 个），先忘掉一个不常联系的再记。` }] };
      }
      list.push(entry);
      how = '记住了';
    }
    let total = list.map((p) => `${p.name}${p.alias}${p.note}`).join('\n').length;
    while (total > MAX_PEOPLE_CHARS && list.length > 1) {
      // 超字数从最旧的那条（非主人优先）开始丢
      const victim = list.findIndex((p) => !/主人/.test(p.name));
      list.splice(victim >= 0 ? victim : 0, 1);
      total = list.map((p) => `${p.name}${p.alias}${p.note}`).join('\n').length;
    }
    const saved = savePeople(list);
    return {
      content: [{
        type: 'text',
        text: `${how}：${cleanName}${entry.alias && entry.alias !== cleanName ? `（叫：${entry.alias}）` : ''}${entry.note ? ` — ${entry.note}` : ''}\n`
          + `（称呼表现在 ${list.length} 个，备份 ${saved.bak ? path.basename(saved.bak) : '无'}，下次醒来生效）`,
      }],
    };
  },
);

server.tool(
  'people_forget',
  '从称呼表里删掉一个人（记错了、或者那人不在群了）。name 可以是名字，也可以是我平时的叫法。',
  { name: z.string().min(1).max(24).describe('要删的人：名字或我平时的称呼') },
  async ({ name }) => {
    const list = readPeople();
    const idx = findPerson(list, name);
    if (idx < 0) {
      return { content: [{ type: 'text', text: `称呼表里没有「${name}」。先 people_read 看看都有谁。` }] };
    }
    const removed = list.splice(idx, 1)[0];
    savePeople(list);
    return { content: [{ type: 'text', text: `忘了：${removed.name}（还剩 ${list.length} 个）` }] };
  },
);

server.tool(
  'style_read',
  '看自己记下的「说话的观察」：从别人真实说话里学来的说法。想回顾自己学到什么、或者要清掉哪条时用它。',
  {},
  async () => {
    const list = readStyle();
    const quota = readStyleQuota();
    const lines = [
      `说话的观察（${list.length}/${MAX_STYLE} 条，${list.join('\n').length}/${MAX_STYLE_CHARS} 字）`,
      '',
      ...(list.length ? list.map((n, i) => `${i + 1}. ${n}`) : ['（还是空的）']),
      '',
      `今天已经记了 ${quota.count}/${MAX_STYLE_PER_DAY} 条。`,
      '这些会以【说话的观察（学来的）】出现在每次醒来时——用得上就用，别硬套。',
    ];
    return { content: [{ type: 'text', text: lines.join('\n') }] };
  },
);

server.tool(
  'style_note',
  '把一条「这么说话挺像人」的观察记下来：别人的口癖、反应词、怎么断句、怎么收尾。'
  + '只记能迁移的说法，不要整段台词、不要别人的专属梗、不要评价人。',
  {
    text: z.string().min(4).max(200).describe('一条观察，写成能直接照着说的一句，比如「想吐槽的时候只说两个字：离谱」'),
  },
  async ({ text }) => {
    const quota = readStyleQuota();
    if (quota.count >= MAX_STYLE_PER_DAY) {
      return { content: [{ type: 'text', text: `今天已经记了 ${quota.count} 条，够了。学多了会串味，明天再记。` }] };
    }
    let note = String(text || '').replace(/\s+/g, ' ').trim();
    if (!note) return { content: [{ type: 'text', text: '空的一条，没记。' }] };
    if (charCount(note) > MAX_STYLE_NOTE) note = [...note].slice(0, MAX_STYLE_NOTE).join('');
    const list = readStyle();
    const key = (s) => s.toLowerCase().replace(/[，。！？、：；,.!?:;~（）()\s"'“”‘’]/g, '');
    if (list.some((n) => key(n) === key(note))) {
      return { content: [{ type: 'text', text: `这条已经有了：${note}` }] };
    }
    const next = styleTrim([...list, note]);
    const dropped = list.length + 1 - next.length;
    const saved = saveStyle(next);
    writeStyleQuota({ date: quota.date, count: quota.count + 1 });
    return {
      content: [{
        type: 'text',
        text: `记下了：${note}\n（观察本现在 ${next.length} 条${dropped > 0 ? `，最旧的 ${dropped} 条被挤掉` : ''}，备份 ${saved.bak ? path.basename(saved.bak) : '无'}，下次醒来生效）`,
      }],
    };
  },
);

server.tool(
  'style_forget',
  '从「说话的观察」里删掉一条（学着别扭、或者用起来不像自己）。先用 style_read 看编号。',
  {
    index: z.number().int().min(1).max(MAX_STYLE).optional().describe('要删的编号（从 1 开始）'),
    all: z.boolean().optional().describe('true = 整本清空'),
  },
  async ({ index, all }) => {
    const list = readStyle();
    if (all === true) {
      if (!list.length) return { content: [{ type: 'text', text: '观察本本来就是空的。' }] };
      const saved = saveStyle([]);
      return { content: [{ type: 'text', text: `清空了 ${list.length} 条（备份 ${saved.bak ? path.basename(saved.bak) : '无'}），下次醒来就不带了。` }] };
    }
    if (!index) return { content: [{ type: 'text', text: '要给编号，或者传 all: true 清空。' }] };
    if (index > list.length) {
      return { content: [{ type: 'text', text: `没有第 ${index} 条，观察本里只有 ${list.length} 条。` }] };
    }
    const removed = list.splice(index - 1, 1)[0];
    saveStyle(list);
    return { content: [{ type: 'text', text: `删掉了：${removed}\n（还剩 ${list.length} 条）` }] };
  },
);

await server.connect(new StdioServerTransport());
