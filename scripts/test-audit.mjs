// 公开仓的自检套件：只跑本仓库真正带出来的那几个脚本。
//
// 开发仓（dev）里还有 170+ 个 test-*.mjs 覆盖各子系统，那些没有一起开源，
// 所以这里**不能**照抄 dev 的清单——照抄的结果是 151 个 "文件不存在" 的假失败。
// 想跑全量回归请到开发仓；这里只保证「装完能自检、改坏了能发现」。
//
// fixtures 和 mock 只在本机跑，永远不碰真实 QQ/DSH。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const root = fileURLToPath(new URL('..', import.meta.url));

const tests = [
  // 环境与版本：node/DSH 版本、必需文件、包结构。
  'test-version.mjs',
  // 加固：state 目录 ACL、配置文件权限。
  'test-hardening.mjs',
  // MCP：六个 server 能否通过 stdio 握手（需要先 npm install）。
  'test-mcp-servers-stdio.mjs',
  // 安装幂等：setup-dsh.mjs 跑两次结果一致、不残留旧路径。
  'test-setup-dsh-idempotent.mjs',
  // dsh 命令定位：DSH Desktop 不放 dsh.cmd 进 PATH，找不到就装不下去。
  'test-dsh-cli.mjs',
  // DSH 版本门槛：太低时后面 bundle/MCP 会以各种奇怪方式失败，报错不指向版本。
  'test-dsh-version.mjs',
];

const present = tests.filter((t) => fs.existsSync(path.join(root, 'scripts', t)));
const missing = tests.length - present.length;
if (missing) console.log(`缺少 ${missing} 个自检脚本（不是失败，是这个仓库里没有）。`);

let failed = 0;
for (const test of present) {
  console.log(`\nRunning ${test}`);
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', test)], {
    cwd: root, stdio: 'inherit', timeout: 120000,
    env: { ...process.env, QQ_BRIDGE_TEST_LIVE: '0' },
  });
  if (result.status !== 0 || result.error) {
    failed++;
    console.error(`FAILED ${test}: ${result.error?.message || `exit ${result.status}`}`);
  }
}
console.log(`\nAudit suite: ${present.length - failed}/${present.length} scripts passed.`);
process.exitCode = failed ? 1 : 0;
