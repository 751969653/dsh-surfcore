// 抖音自主观看被安全验证拦下时，给主人发一条提醒。
//
// 为什么在桥接这边做：抖音插件遇到验证只把状态写进它自己的
// state/watch-state.json（status='needs_user'、lastErrorCode='WATCH_VERIFICATION_REQUIRED'），
// 插件进程本身不通知任何人，设置页也没提示音；主人不在电脑前就白停了。
// 这里只读文件、按「这一次停下」（updatedAt + runId）去重，不碰插件进程。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VERIFY_CODE = 'WATCH_VERIFICATION_REQUIRED';
export const DEFAULT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// 插件自己的解析顺序：环境变量 DOUYIN_STATE_DIR → 运行位置记录 → 包内 state 目录。
// 这里只复现前两条，最后一条由调用方给 fallback（包内路径不该写死在桥接里）。
export function resolveStateDir({ env = process.env, home = os.homedir(), fallback = null } = {}) {
  const fromEnv = String(env.DOUYIN_STATE_DIR ?? '').trim();
  if (fromEnv && path.isAbsolute(fromEnv)) return path.normalize(fromEnv);
  const locationFile = String(env.DOUYIN_RUNTIME_LOCATION_FILE ?? '').trim()
    || path.join(home, '.dsh', 'douyin-browser', 'runtime-location.json');
  const stored = readJson(locationFile);
  if (stored?.version === 1 && typeof stored.stateDir === 'string' && path.isAbsolute(stored.stateDir)) {
    return path.normalize(stored.stateDir);
  }
  return fallback;
}

// 只认「刚刚停下的那一次」：太旧的状态（比如昨天挂着的）不提醒，免得开机一堆补发。
export function pendingVerification(state, { now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  if (!state || state.status !== 'needs_user' || state.lastErrorCode !== VERIFY_CODE) return null;
  const at = Date.parse(String(state.updatedAt ?? ''));
  if (!Number.isFinite(at) || now - at > maxAgeMs) return null;
  return { key: `${state.updatedAt}|${state.runId ?? ''}`, runId: state.runId ?? null, at };
}

export function noticeText() {
  return '抖音要验证一下——她刷到一半被拦下来了，你回来点一下窗口里的验证，点完我就接着看。';
}

export async function checkVerifyNotice({
  stateDir,
  seenFile = null,
  sendPrivate,
  now = Date.now(),
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  log = () => {}
} = {}) {
  if (!stateDir || typeof sendPrivate !== 'function') return { status: 'skipped', reason: 'NO_STATE_DIR_OR_SENDER' };
  const state = readJson(path.join(stateDir, 'watch-state.json'));
  const pending = pendingVerification(state, { now, maxAgeMs });
  if (!pending) return { status: 'idle' };
  const seen = seenFile ? readJson(seenFile) : null;
  if (seen?.key === pending.key) return { status: 'already-notified', key: pending.key };
  try {
    await sendPrivate(noticeText());
  } catch (error) {
    log(`[抖音] 验证提醒发送失败：${error?.message ?? error}`);
    return { status: 'send-failed', error: String(error?.message ?? error) };
  }
  if (seenFile) {
    try {
      fs.mkdirSync(path.dirname(seenFile), { recursive: true });
      fs.writeFileSync(
        seenFile,
        `${JSON.stringify({ key: pending.key, runId: pending.runId, notifiedAt: new Date(now).toISOString() }, null, 2)}\n`,
        'utf8'
      );
    } catch (error) {
      log(`[抖音] 提醒游标写入失败：${error?.message ?? error}`);
    }
  }
  log('[抖音] 已提醒主人处理安全验证');
  return { status: 'notified', key: pending.key };
}
