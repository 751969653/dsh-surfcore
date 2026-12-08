// check-dsh-version.mjs 的版本比较测试：不依赖本机装了什么。
//
// 为什么需要：最低版本判断写错，会出现两种坏结果 ——
// 版本够却报「太低」（用户白升级）、版本不够却放行（后面 bundle/MCP 挂不上，
// 报错完全指向别处）。预发布版（rc.N）的比较最容易写错，所以单独测。
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(pathToFileURL(path.join(ROOT, 'scripts', 'check-dsh-version.mjs')).href);

// check-dsh-version.mjs 的 main() 会在 import 时执行，所以这里只测它导出的比较函数。
// 如果将来它不再导出 compareVersions，这个测试会直接报错 —— 这正是想要的。
const { compareVersions } = mod;

function parse(text) {
  const m = /(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z]+)\.?(\d+))?/.exec(text);
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    stage: m[4] ? m[4].toLowerCase() : '',
    stageNo: m[5] === undefined ? Number.POSITIVE_INFINITY : Number(m[5]),
  };
}

const MIN = parse('0.2.1-rc.2');
let failed = 0;
function check(text, expect, label) {
  const got = compareVersions(parse(text), MIN);
  const ok = got === expect;
  console.log(`${ok ? '✅' : '❌'} ${text.padEnd(14)} ${label} → ${got}（期望 ${expect}）`);
  if (!ok) failed += 1;
}

// 低于最低要求
check('0.2.0', -1, '主版本同、补丁低');
check('0.1.9', -1, '更低');
check('0.2.1-rc.1', -1, '同版本 rc 号更小');
check('0.2.1-rc.0', -1, '同版本 rc.0');

// 满足
check('0.2.1-rc.2', 0, '正好是最低要求');
check('0.2.1-rc.3', 1, '同版本 rc 号更大');
check('0.2.1', 1, '同号正式版高于 rc');
check('0.2.2-rc.5', 1, '本机实际版本');
check('0.3.0', 1, '更高小版本');
check('1.0.0', 1, '更高主版本');

console.log(failed === 0 ? '\n✅ DSH 版本比较测试通过' : `\n❌ ${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);
