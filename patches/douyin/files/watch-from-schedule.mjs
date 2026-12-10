// 日程驱动的观看时段：日程生成完，观看窗口就跟着变，不用另外排一个定时任务。
//
// 做法：不写文件、不建调度，只在每次读视频设置时看一眼今天的日程文件（`~/.dsh/daily-schedule/days/<日期>.json`），
// 按日程的类型（上班 / 摸鱼 / 宅家 / 外出）算出今天该在哪些时段自己刷，顺手决定今天刷不刷。
// 日程文件不存在（没装日程插件、或这天没生成）就返回 null，原来的设置原样生效。
//
// 私聊分享进来的视频不受这里影响：那条线走 private-video-schedule.json 的 all-day。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PLANS = {
  workday: { probability: 0.35, windows: [['12:20', '13:20'], ['21:40', '22:40']] },
  slacking: { probability: 0.75, windows: [['10:00', '11:30'], ['14:00', '16:00'], ['20:30', '22:30']] },
  homebody: { probability: 0.8, windows: [['09:30', '11:30'], ['14:00', '17:00'], ['19:30', '22:00']] },
  outing: { probability: 0.25, windows: [['21:30', '23:00']] },
};
// 日程里 dayType 的 id 可能有别的写法，兜一层关键词
const ALIASES = [
  [/slack|摸鱼|划水/u, 'slacking'],
  [/home|宅/u, 'homebody'],
  [/out|外出|出门/u, 'outing'],
  [/work|上班|工作/u, 'workday'],
];

const cache = new Map();

function shanghaiDate(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(now));
  const pick = (type) => parts.find((item) => item.type === type)?.value;
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

function daysDir() {
  return process.env.DSH_DAILY_SCHEDULE_DIR || path.join(os.homedir(), '.dsh', 'daily-schedule', 'days');
}

/** 同一天永远是同一个结果：按日期做一次确定性抽签。 */
function roll(date) {
  let hash = 2166136261;
  for (let i = 0; i < date.length; i++) {
    hash ^= date.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

function kindOf(day) {
  const raw = String(day?.dayType?.id || day?.dayType?.name || '').trim();
  if (!raw) return '';
  if (PLANS[raw]) return raw;
  for (const [pattern, kind] of ALIASES) if (pattern.test(raw)) return kind;
  return '';
}

/**
 * 今天的观看计划。
 * @returns {{date:string,kind:string,probability:number,roll:number,enabled:boolean,windows:string[],title:string}|null}
 */
export function planFromSchedule(now = Date.now(), { dir = daysDir() } = {}) {
  let date;
  try { date = shanghaiDate(now); } catch { return null; }
  const file = path.join(dir, `${date}.json`);
  let stat;
  try { stat = fs.statSync(file); } catch { return null; }
  const key = `${file}:${stat.mtimeMs}`;
  if (cache.has(key)) return cache.get(key);
  let day;
  try { day = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, '')); } catch { return null; }
  const kind = kindOf(day);
  const plan = PLANS[kind];
  const result = plan
    ? {
      date,
      kind,
      title: String(day?.title || ''),
      probability: plan.probability,
      roll: roll(date),
      enabled: roll(date) < plan.probability,
      windows: plan.windows.map(([start, end]) => `${start}-${end}`),
    }
    : null;
  if (cache.size > 8) cache.clear();
  cache.set(key, result);
  return result;
}

/** 给状态接口/日志用的一行描述。 */
export function describePlan(plan) {
  if (!plan) return '日程还没生成，按视频设置里的时段来。';
  const state = plan.enabled ? '今天自己刷' : '今天不自己刷';
  return `${plan.date}（${plan.kind}）${state}：${plan.windows.join('、')}（概率 ${plan.probability}，抽到 ${plan.roll.toFixed(2)}）`;
}
