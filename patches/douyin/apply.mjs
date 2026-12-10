#!/usr/bin/env node
// 抖音插件本机补丁：在「原版插件」上打几处小改动，不维护 fork。
//   1) 自主分享：每日条数可配（0-50，null = 不限）、两次分享至少间隔 2 小时
//   2) 语音转写：配了 DOUYIN_MEDIA_WHISPER_URL（小耳朵）时，local-whisper 报可用
//   3) 观看时段跟着日程走：新文件 watch-from-schedule.mjs + video-limits.mjs 读它，
//      日程生成完就生效，不用另外排定时任务；video-policy.json 里写 scheduleDriven:false 可关掉
//
// 用法：
//   node apply.mjs                 # 打补丁（幂等，重复跑不会叠加）
//   node apply.mjs --check         # 只检查当前状态
//   node apply.mjs --restore       # 从 .orig 还原
//   node apply.mjs --dir <插件目录>  # 指定插件目录
// 插件升级后（pnpm/npm 重新拉包）重跑一次即可。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = os.homedir();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIRS = [
  path.join(HOME, '.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-douyin-browser-local'),
  path.join(HOME, '.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-douyin-browser'),
];

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const dirArg = args.indexOf('--dir') >= 0 ? args[args.indexOf('--dir') + 1] : process.env.DOUYIN_PLUGIN_DIR;

function findDir() {
  if (dirArg) return dirArg;
  for (const dir of DEFAULT_DIRS) if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
  const profiles = path.join(HOME, '.dsh', 'profiles');
  if (fs.existsSync(profiles)) {
    for (const name of fs.readdirSync(profiles)) {
      const base = path.join(profiles, name, 'node_modules');
      if (!fs.existsSync(base)) continue;
      for (const entry of fs.readdirSync(base)) {
        if (/^dsh-douyin-browser/.test(entry) && fs.existsSync(path.join(base, entry, 'package.json'))) return path.join(base, entry);
      }
    }
  }
  throw new Error('找不到抖音插件目录，请用 --dir 指定（形如 .../node_modules/dsh-douyin-browser-local）。');
}

// 每条替换：[文件, 说明, 已打过补丁的判定, 原串, 新串]
const PATCHES = [
  ['autonomous-share.mjs', '分享·每日条数常量', 'const SHARE_MIN_GAP_MS = 2 * 60 * 60 * 1000;',
    "const processedStatuses = new Set(['confirmed', 'not-sent', 'resolved-confirmed', 'resolved-not-sent']);",
    "const processedStatuses = new Set(['confirmed', 'not-sent', 'resolved-confirmed', 'resolved-not-sent']);\n// 本机补丁：每日条数可配（null = 不限），两次分享之间至少间隔 2 小时。\nconst dailyLimitOf = value => (Number.isSafeInteger(value) && value >= 0 && value <= 50 ? value : null);\nconst SHARE_MIN_GAP_MS = 2 * 60 * 60 * 1000;"],

  ['autonomous-share.mjs', '分享·读取策略', 'dailyLimitOf(value.dailyLimit)',
    '    return {...value,dailyLimit:null};',
    '    return {...value,dailyLimit:dailyLimitOf(value.dailyLimit)};'],

  ['autonomous-share.mjs', '分享·状态里的条数', 'dailyLimit: policy.dailyLimit, timeZone',
    'enabled: policy.enabled, dailyLimit: null, timeZone:',
    'enabled: policy.enabled, dailyLimit: policy.dailyLimit, timeZone:'],

  ['autonomous-share.mjs', '分享·今日已用与剩余', 'limit: policy.dailyLimit, remaining:',
    'daily: { date, attempts: ledger.days[date] || 0, limit: null, remaining: null }',
    'daily: { date, attempts: ledger.days[date] || 0, limit: policy.dailyLimit, remaining: policy.dailyLimit === null ? null : Math.max(0, policy.dailyLimit - (ledger.days[date] || 0)) }'],

  ['autonomous-share.mjs', '分享·context 剩余', 'dailyRemaining: state.daily.remaining',
    'dailyRemaining: null,',
    'dailyRemaining: state.daily.remaining,'],

  ['autonomous-share.mjs', '分享·配置校验文案与取值', '0-50，null 为不限',
    "    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['enabled', 'dailyLimit'].includes(key)) || typeof input.enabled !== 'boolean') throw fail('自主分享只接受开关；旧版每日上限参数不再限制次数。', 400);",
    "    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['enabled', 'dailyLimit'].includes(key)) || typeof input.enabled !== 'boolean') throw fail('自主分享只接受开关与每日条数（0-50，null 为不限）。', 400);\n    if (input.dailyLimit !== undefined && input.dailyLimit !== null && (!Number.isSafeInteger(input.dailyLimit) || input.dailyLimit < 0 || input.dailyLimit > 50)) throw fail('自主分享每日条数只接受 0-50，或 null 表示不限。', 400);"],

  ['autonomous-share.mjs', '分享·写入策略', 'input.dailyLimit === undefined ? policy.dailyLimit',
    '      write(this.files.policy, { ...policy, enabled: input.enabled, dailyLimit: null });',
    '      write(this.files.policy, { ...policy, enabled: input.enabled, dailyLimit: input.dailyLimit === undefined ? policy.dailyLimit : dailyLimitOf(input.dailyLimit) });'],

  ['autonomous-share.mjs', '分享·发送前两道闸', 'SHARE_MIN_GAP_MS)',
    "    if (own && own.day !== day(this.now())) throw fail('已跨过上海日期，本次预留不转移到新一天，未继续分享。');",
    "    if (own && own.day !== day(this.now())) throw fail('已跨过上海日期，本次预留不转移到新一天，未继续分享。');\n    if (!own) {\n      const limit = policy.dailyLimit;\n      const used = ledger.days[day(this.now())] || 0;\n      if (limit !== null && used >= limit) throw fail(`今天的分享已经到 ${limit} 条了，明天再接着分享。`);\n      const last = ledger.operations.filter(item => ['reserved', 'clicking', 'confirmed', 'resolved-confirmed'].includes(item.status)).reduce((latest, item) => Math.max(latest, Date.parse(item.startedAt) || 0), 0);\n      if (last && this.now() - last < SHARE_MIN_GAP_MS) throw fail(`距上一次分享不到 2 小时，还有约 ${Math.ceil((SHARE_MIN_GAP_MS - (this.now() - last)) / 60000)} 分钟。`);\n    }"],

  ['media/index.mjs', '转写·外部服务判定', 'remoteWhisper',
    "'--models-dir',runtime.modelsDir],{timeoutMs:10_000,maxOutputBytes:4096})); } catch {}",
    "'--models-dir',runtime.modelsDir],{timeoutMs:10_000,maxOutputBytes:4096})); } catch {}\n    const remoteWhisper = Boolean(runtime.config.DOUYIN_MEDIA_WHISPER_URL);\n    const localNote = remoteWhisper ? '转写交给外部 whisper 服务（DOUYIN_MEDIA_WHISPER_URL），不依赖本机模型。' : '依赖检查不等于模型已下载或转写已通过；真实验收另记录。';\n    if (remoteWhisper) local = { available: true, dependencyAvailable: true, modelCached: true, note: localNote };"],

  ['media/index.mjs', '转写·状态文案', 'note: localNote } }',
    "note: '依赖检查不等于模型已下载或转写已通过；真实验收另记录。' } }",
    'note: localNote } }'],

  ['memory.mjs', 'QQ 记忆库·本机路径', 'const localBridge = path.join(process.env.USERPROFILE',
    "    return path.normalize(explicit);\n  }\n  const roots = [sourceRoot];",
    "    return path.normalize(explicit);\n  }\n  // [本机补丁] 优先用 ~/.dsh/douyin-browser/qq-bridge/state/bridge.db（由 scripts/build-bridge-db.mjs 生成）\n  const localBridge = path.join(process.env.USERPROFILE || '', '.dsh', 'douyin-browser', 'qq-bridge', 'state', 'bridge.db');\n  try { if (process.env.USERPROFILE && lstatSync(localBridge).isFile()) return path.normalize(localBridge); } catch {}\n  const roots = [sourceRoot];"],

  ['qq-sync.mjs', '共享库·本机默认路径', "'.dsh', 'douyin-browser', 'memory', 'shared.sqlite'",
    "export function sharedMemoryPath() { return process.env.DEEPSEEK_SHARED_MEMORY_DB || DEFAULT_SHARED_MEMORY_PATH; }",
    "export function sharedMemoryPath() { return process.env.DEEPSEEK_SHARED_MEMORY_DB || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, '.dsh', 'douyin-browser', 'memory', 'shared.sqlite') : DEFAULT_SHARED_MEMORY_PATH); }"],

  ['video-limits.mjs', '日程·引入模块', "import { planFromSchedule } from './watch-from-schedule.mjs';",
    "import {atomicJsonWrite, withJsonControlGuard} from './atomic-file.mjs';",
    "import {atomicJsonWrite, withJsonControlGuard} from './atomic-file.mjs';\nimport { planFromSchedule } from './watch-from-schedule.mjs';"],

  ['video-limits.mjs', '日程·窗口跟随日程', 'planFromSchedule(this.now())',
    "    if(schedule)input.enabled=schedule.enabled;\n    return validateVideoPolicy(input);",
    "    if(schedule)input.enabled=schedule.enabled;\n    // 日程生成完就在这里生效：窗口和「今天刷不刷」都以日程为准；scheduleDriven:false 可关掉这层\n    const driven = raw.scheduleDriven !== false;\n    delete input.scheduleDriven;\n    if (driven) { const planned = planFromSchedule(this.now()); if (planned) { input.windows = planned.windows; delete input.weekendWindows; input.enabled = planned.enabled; } }\n    return validateVideoPolicy(input);"],

  ['video-limits.mjs', '日程·允许 scheduleDriven 键', "'scheduleDriven'",
    "['version','timeZone','enabled','windows','weekendWindows','sessionMinutes','dailyMinutes','dailyRequests']",
    "['version','timeZone','enabled','windows','weekendWindows','sessionMinutes','dailyMinutes','dailyRequests','scheduleDriven']"],
];

// 新增文件（不是替换，是整份放进去）：仓库 files/<名字> → 插件目录/<名字>
const NEW_FILES = ['watch-from-schedule.mjs'];
// 补丁是按这个版本的源码写的，对不上就别硬打。
const EXPECT_VERSION = '1.5.0';

function main() {
  let dir;
  try {
    dir = findDir();
  } catch (error) {
    console.log(`\n✗ ${error.message}`);
    process.exitCode = 2;
    return;
  }
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    console.log(`\n✗ ${dir} 下面没有 package.json，这不像是抖音插件的安装目录。`);
    console.log('  用 --dir 指到 .../node_modules/dsh-douyin-browser-local 再试。');
    process.exitCode = 2;
    return;
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, ''));
  console.log(`插件目录：${dir}`);
  console.log(`版本：${pkg.name} ${pkg.version}`);

  // 补丁是按 1.5.0 的源码写的：版本不对就明确停下，别让用户对着一堆「找不到锚点」猜。
  if (EXPECT_VERSION && pkg.version !== EXPECT_VERSION && !flag('--restore')) {
    console.log(`\n✗ 插件版本是 ${pkg.version}，补丁只支持 ${EXPECT_VERSION}。`);
    console.log('  先卸掉抖音插件，按文档重装 1.5.0 再跑本脚本。不要用 --force 硬打。');
    process.exitCode = 2;
    return;
  }

  if (flag('--restore')) {
    for (const [file] of new Map(PATCHES.map(p => [p[0], p])).values()) {
      const target = path.join(dir, file), backup = `${target}.orig`;
      if (fs.existsSync(backup)) { fs.copyFileSync(backup, target); console.log(`已还原 ${file}`); }
      else console.log(`跳过 ${file}（没有 .orig）`);
    }
    // 新增文件也要收回：否则回滚后插件里留着一个没人引用的孤儿文件，
    // 再跑 --check 会显示「已存在且一致」，看起来像没回滚干净。
    for (const name of NEW_FILES) {
      const target = path.join(dir, name), src = path.join(HERE, 'files', name);
      if (!fs.existsSync(target)) continue;
      const have = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
      const want = fs.existsSync(src) ? fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n') : null;
      if (want !== null && have !== want) { console.log(`保留 ${name}（内容与仓库不同，像是本机改过，没删）`); continue; }
      fs.rmSync(target);
      console.log(`已删除 ${name}（补丁新增的文件）`);
    }
    return;
  }

  const sources = new Map();
  for (const [file] of PATCHES) {
    const full = path.join(dir, file);
    if (!sources.has(file)) sources.set(file, fs.existsSync(full) ? fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n') : null);
  }

  let applied = 0, already = 0, missing = 0;
  const writes = new Map(sources);

  for (const [file, label, marker, from, to] of PATCHES) {
    const text = writes.get(file);
    if (text === null) { console.log(`✗ ${file} 不存在`); missing++; continue; }
    const done = marker ? text.includes(marker) : false;
    if (done) { console.log(`= ${label}（已打过）`); already++; continue; }
    if (!text.includes(from)) { console.log(`✗ ${label}：找不到锚点，可能上游改过了`); missing++; continue; }
    writes.set(file, text.replace(from, to));
    console.log(`+ ${label}`);
    applied++;
  }

  // 新增文件：缺就放进去；内容不同时只有 --force 才覆盖（免得盖掉本机又改过的东西）
  for (const name of NEW_FILES) {
    const src = path.join(HERE, 'files', name), dst = path.join(dir, name);
    if (!fs.existsSync(src)) { console.log(`✗ 新增文件在仓库里缺失：files/${name}`); missing++; continue; }
    const want = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
    if (!fs.existsSync(dst)) {
      if (flag('--check')) { console.log(`- ${name}（缺，待新增）`); applied++; continue; }
      fs.writeFileSync(dst, want);
      console.log(`+ ${name}（新增）`);
      applied++;
      continue;
    }
    const have = fs.readFileSync(dst, 'utf8').replace(/\r\n/g, '\n');
    if (have === want) { console.log(`= ${name}（已存在且一致）`); already++; continue; }
    if (flag('--force')) {
      if (flag('--check')) { console.log(`- ${name}（内容不同，待覆盖）`); applied++; continue; }
      fs.writeFileSync(dst, want);
      console.log(`~ ${name}（已覆盖）`);
      applied++;
      continue;
    }
    console.log(`! ${name} 已存在但内容不同（要覆盖就加 --force）`);
  }

  if (flag('--check')) { console.log(`\n检查完成：已打 ${already} 处，待打 ${applied} 处，异常 ${missing} 处。`); return; }
  if (!applied) { console.log(`\n没有需要改的地方（已打 ${already} 处，异常 ${missing} 处）。`); return; }

  for (const [file, text] of writes) {
    const target = path.join(dir, file), backup = `${target}.orig`;
    if (!fs.existsSync(backup)) fs.copyFileSync(target, backup);
    fs.writeFileSync(target, text);
  }
  console.log(`\n完成：新打 ${applied} 处，原本已有 ${already} 处，异常 ${missing} 处。原文件已备份为 *.orig。`);
}

main();
