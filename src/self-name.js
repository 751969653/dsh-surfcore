/**
 * 「我是谁」的单一入口。
 *
 * 为什么要有这个文件（2026-12-08 用户要求）：
 *   以前「小肥鱼 / 大肥鱼 / 小鲸鱼」这套名字散落在十几处代码里当**默认值**——
 *   自拍功能去 image-studio 找一个叫「小肥鱼」的人物、必回关键词里写着「小鲸鱼」、
 *   设置页文案说「让小肥鱼在桌宠气泡里主动搭话」。对开发者本人没问题，
 *   但别人 clone 下来是**从零养鱼**，他的角色不叫这个名字：
 *     · 自拍会直接失败（找不到人物）；
 *     · 群里有人提「小鲸鱼」他才必回，提他自己角色的名字反而不理；
 *     · 界面上到处是别人的角色名。
 *
 * 现在这些地方一律走这里取名字，优先级：
 *   1. 角色系统的当前角色名（`~/.dsh/surfcore/characters/current.json` 的 name）
 *      —— 这是唯一真相，用户在设置页「角色」标签里改名就生效；
 *   2. `~/.dsh/surfcore/config.json` 的 `persona.name`（用户手填的兜底）；
 *   3. 调用方给的默认值（老配置 / 没装角色系统时保持旧行为）。
 *
 * 刻意**不**在这里读 QQ 昵称：昵称是网关给的、可能带符号和长度限制，
 * 而角色名是用户自己定的、能进提示词也能进 UI 文案。
 *
 * 零副作用：只读两个小 JSON，读不到就返回空，不抛异常、不写盘。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = process.env.USERPROFILE || os.homedir();
const DSH_HOME = process.env.DSH_HOME || path.join(HOME, '.dsh');
// 刻意不认 SURFCORE_HOME：那个变量在 mcp/qq-meme.js 里指的是「仓库根」、
// 在 mcp/self.js 里指的是「数据目录」，语义本身就不一致。角色数据固定在
// ~/.dsh/surfcore 下，只认 DSH_HOME 才不会有歧义。
const SURFCORE_DIR = path.join(DSH_HOME, 'surfcore');
const CURRENT_FILE = path.join(SURFCORE_DIR, 'characters', 'current.json');
const UNIFIED_FILE = path.join(SURFCORE_DIR, 'config.json');

/** 读 JSON，坏文件/不存在都返回 null（绝不抛）。 */
function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * 当前角色名。取不到返回空串。
 * 带 1 秒缓存：这个函数会被提示词拼装、UI 渲染、每条消息的唤醒判定反复调用，
 * 每次 stat 一遍文件没必要；角色切换是低频事件，1 秒延迟完全可接受。
 */
let cached = { at: 0, name: '' };
export function currentRoleName() {
  const now = Date.now();
  if (now - cached.at < 1000) return cached.name;

  let name = '';
  const cur = readJsonSafe(CURRENT_FILE);
  if (cur && typeof cur === 'object') {
    const id = String(cur.id ?? '').trim();
    // 角色目录存在才算数：current.json 指向一个已被删掉的目录时不能拿它当名字。
    if (id && fs.existsSync(path.join(SURFCORE_DIR, 'characters', id))) {
      name = String(cur.name ?? '').trim();
    }
  }
  if (!name) {
    const unified = readJsonSafe(UNIFIED_FILE);
    if (unified && typeof unified === 'object') {
      name = String(unified?.persona?.name ?? '').trim();
    }
  }
  cached = { at: now, name };
  return name;
}

/**
 * 角色名，取不到就用兜底。
 * @param {string} fallback 没配角色时用什么（调用方传自己领域的旧默认值）
 */
export function roleNameOr(fallback = '') {
  return currentRoleName() || String(fallback ?? '').trim();
}

/**
 * 角色的所有称呼（角色名 + 主人给的昵称/别名），用于「群里提到我就必回」这类判定。
 *
 * 只从角色系统里取，不猜：`character.json` 里若有 `aliases` 数组就用它，
 * 否则就是角色名本身。全部小写、去空、去重。
 */
export function roleAliases() {
  const out = new Set();
  const name = currentRoleName();
  if (name) out.add(name.toLowerCase());

  const cur = readJsonSafe(CURRENT_FILE);
  const id = String(cur?.id ?? '').trim();
  if (id) {
    const manifest = readJsonSafe(path.join(SURFCORE_DIR, 'characters', id, 'character.json'));
    const aliases = manifest?.aliases;
    if (Array.isArray(aliases)) {
      for (const a of aliases) {
        const s = String(a ?? '').trim().toLowerCase();
        if (s) out.add(s);
      }
    }
  }
  return [...out];
}

/** 测试/角色切换后清缓存用。 */
export function clearSelfNameCache() {
  cached = { at: 0, name: '' };
}

/** 正则转义：角色名里可能有 ( ) . * 这类字符。 */
function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 去掉模型回复开头的「角色名：」「我：」「她：」这类壳。
 *
 * 气泡、语音、QQ 消息都用得到；以前这几个地方各自把「小肥鱼」写死在正则里，
 * 用户改了角色名就剥不掉，气泡里会顶着「张三：」这种前缀。
 */
export function stripSelfPrefix(text) {
  const raw = String(text ?? '');
  const name = currentRoleName();
  const re = name ? new RegExp(`^(?:${escapeRe(name)}|我|她)\\s*[:：]\\s*`) : /^(?:我|她)\s*[:：]\s*/;
  return raw.replace(re, '').trim();
}
