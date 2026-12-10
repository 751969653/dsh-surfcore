# 仓库目录地图（FOLDER_MAP）

> 一句话说明每个顶层目录干什么、`scripts/` 里的脚本各是什么。
> 本文**只描述现状**，不构成改动指令。文档索引见 [README.md](README.md)。

---

## 一、顶层布局

```
surfcore/
├── src/          桥接内核与共享引擎（主程序 bridge.js 在这里）
├── plugins/      DSH 插件（surfcore 合体插件：QQ 设置 + B站 + 桌宠 + 记忆）
├── dsh/          要装进 DSH 的 agent preset 权威源（qq-chat / qq-chat-v2）
├── mcp/          三个自研 MCP server（bili-inbox / qq-meme / self）
├── patches/      对第三方插件包的本地补丁（5 个）+ 打补丁脚本
├── scripts/      安装、运维、测试脚本
├── public/       桥接自带控制台页面（console.html）
├── roles/        人格卡示例（旧布局，启动时自动迁移到 ~/.dsh/surfcore/characters/）
├── assets/       仓库用图片资源
├── examples/     角色包 / 记忆卡 的格式示例
├── docs/         全部文档
├── state/        运行时数据（.gitignore 排除，不入库）
└── config.json   运行配置（.gitignore 排除；模板是 config.example.json）
```

### 各目录说明

| 目录 | 作用 | 能不能删/动 |
| --- | --- | --- |
| `src/` | **桥接内核与共享引擎**：主程序 `bridge.js`、DSH 客户端、三个 MCP server（`mcp-snowluma-safe.js` / `mcp-host-server.js` / `mcp-web-search-safe.js`）、黑话/表情/语音共享库、鱼群保护（`fish-guard.js`）、记忆卡引擎（`memory-card.js`）、目的机制纯逻辑（`purpose-engine.js`）、对话收尾判断（`conversation-closure.js`）、每日 token 额度纯逻辑（`token-budget.js`）+ 账本（`token-ledger.js`）、状态目录 ACL 收紧（`state-acl.mjs`）、安全抓取（`safe-fetch.js`）、上线补历史（`history-catchup.js`）、价目表（`model-prices.js`）、发送语音内核（`voice-core.js` / `voice-packs.js` / `voice-tts.js`） | 不能动。`bridge.js` 是主程序（约 15,000 行，控制台 126 条路由写在同一条 if 链里）；`voice-core.js` 与 `snowluma-conn.js` 是**独立工具也在用的单一实现**；`memory-card.js` 同时被桥接/插件/单测引用，改评分权重必须跑 `npm run test:memory-card`；`purpose-engine.js` / `token-budget.js` 是纯逻辑，改它们要跑 `npm run test:audit`。**目录里只应有 `.js`/`.mjs`** |
| `plugins/surfcore/` | **DSH 合体插件**：QQ 设置窗口 + B站养鱼 + 双向记忆 + 身份对齐 + 鱼群保护 + 目的载体（QQ / 桌宠）+ 桌宠对话/语音 + token 额度 + 扩展/平台接口。含 `qq-mode` 命名空间、设置页 UI（`lib/client.js`）、两代 preset 行与 `qq-tool-restrict` 权威实现（在 `presets/` 里） | 改了要重装/重启 DSH。⚠️ 插件通过 `../../../src/*.js` **相对路径直接引用同仓库核心模块**（27 个文件），其中 `src/memory-card.js` 带 `?rev=` 缓存破坏后缀——热重载前要 bump |
| `dsh/agent-presets/` | preset 的**权威源**（`qq-chat` / `qq-chat-v2`，各含 `agent.cordis.yml` + `preset.yml` + `qq-tool-restrict.mjs` 壳）。DSH 0.1.7 起 preset 以 bundle patch 形式安装，patch 由 `scripts/build-agent-preset-patches.mjs` 从这里生成到 `plugins/surfcore/presets/` | 改 preset 会影响所有人设行为；改完必须重新生成 patch（`npm run test:preset-patches` 会查） |
| `mcp/` | **三个自研 MCP server**：`bili-inbox.js`（B站 @我/回复我 收件箱、私信、足迹、视频信息）、`qq-meme.js`（表情包搜图/收藏/发图/自拍/语音）、`self.js`（称呼表、成长档案、说话观察）。由 `scripts/setup-dsh.mjs` 挂进 DSH 的 `mcp-snowluma` / `mcp-bili-inbox` / `mcp-qq-meme` / `mcp-self` 等条目 | 只依赖 `@modelcontextprotocol/sdk` + `zod`；路径全部基于 `os.homedir()` 与仓库位置推导，**不含硬编码绝对路径** |
| `patches/` | 对**第三方插件包**的本地改动（5 个）：`dsh-image-studio` 的 compose.js（指定服饰时不照搬参考图里的原有衣服）与 library.js（中文单字名判定）、`dsh-daily-schedule` 的 generate.js（模型超时/丢弃 reasoning/补穿搭）、`dsh-feiyu-mood` 的 widget.js（关掉右下角挂饰，用 stub 顶替）、`universal-body-clock` 的 index.js（会话作用域 + 热重载容错）。附 `manifest.json` 与 `apply-patches.mjs`（支持 `--check` / `--revert`，幂等） | 目标包升级后补丁可能对不上，先跑 `node patches/apply-patches.mjs --check` |
| `scripts/` | 安装 / 运维 / 测试脚本（见第二节） | 见第二节 |
| `public/` | 浏览器静态资源：`console.html`（桥接自带控制台，默认 127.0.0.1:3100） | 目录里只应有这一个文件 |
| `roles/` | 人格卡示例（`roles/*.md`）。角色人格系统启动时会自动迁移到 `~/.dsh/surfcore/characters/<id>/persona.md`；设置页「角色」页仍可查看/编辑当前人格卡 | 用户内容，别乱动 |
| `assets/` | 仓库用图片资源（`deepseek娘.png`） | 别加体积大的二进制 |
| `examples/` | 角色包 / 记忆卡 / 人格卡 的格式示例（`character.json`、`persona.md`、`memory-card.json`、`memory-inbox.jsonl`） | 只读参考 |
| `state/` | **只放运行时数据**（会话映射、模式、角色、黑话库、日志、锁、令牌）。`.gitignore` 排除 | **用户数据，绝不删除/移动** |
| `docs/` | 全部文档（见第三节） | 见第三节 |
| `node_modules/` `.npm-cache/` | 依赖与 npm 缓存 | 忽略 |
| `config.json` | 运行配置（真实配置**不入库**）；模板是 `config.example.json` | 值属于用户，别改 |

---

## 二、`scripts/` 里的脚本

| 脚本 | 作用 | 备注 |
| --- | --- | --- |
| `setup-dsh.mjs` | **把本仓库装进 DSH**（幂等）：① 装两套 agent preset（`qq-chat` / `qq-chat-v2`，作为 surfcore bundle 的 patch 层）② 在 profile 的 `cordis.patch.yml` 挂 6 个 MCP server ③ 在 profile `package.json` 注册 surfcore bundle ④ 建立 `~/.dsh/plugins/surfcore` → 仓库 `plugins/surfcore` 的 junction。用法 `node scripts/setup-dsh.mjs [profile]`，默认自动探测 profile | 核心安装脚本；覆盖前自动备份（保留最近 5 份） |
| `build-agent-preset-patches.mjs` | 从 `dsh/agent-presets/` 生成 `plugins/surfcore/presets/*.patch.yml` | 被 `setup-dsh.mjs` 调用 |
| `detect-profile.mjs` | 探测当前该装进哪个 DSH profile（环境变量 → 运行中进程 → 最近使用 → 兜底 `web`） | 被 `setup-dsh.mjs` / `uninstall.mjs` 调用 |
| `uninstall.mjs` | 反向卸载：摘掉 MCP、bundle 注册与 junction | — |
| `patch-snowluma-sdk.mjs` | 修 `@snowluma/sdk` 的 ESM 打包 bug | **`postinstall` 依赖，删了 `npm install` 就坏** |
| `harden-state-acl.mjs` | 收紧 `state/` 目录权限（Windows 上 `mode 0o600` 是空操作，必须动 ACL）。失败提权重试 → 仍失败则打印可复制命令；**任何路径都以 0 退出，绝不阻断启动** | 被 `start.bat` 调用 |
| `diagnose-acl.mjs` | 只读盘点：列出所有被**切断 ACL 继承**的路径，分「有意收紧」与「非预期收紧」两类。**必须在无沙箱终端跑** | `npm run diagnose:acl` |
| `sync-dsh-port.mjs` | 探 DSH 当前端口并写回 `config.json`（DSH 每次启动换端口，Cookie 绑 host:port，端口错就 401） | 被 `start-with-dsh-port.bat` 调用 |
| `stop-qq-bot.ps1` | 停桥接进程（`-All` 连 SnowLuma 一起关） | 被两个「停止QQ机器人」bat 调用 |
| `install-session-guard.mjs` / `patch-dsh-session-guard.mjs` / `check-session-integrity.mjs` | DSH `app.asar` 的会话护栏补丁（坏会话文件只跳过不炸服务） | `npm run guard:check` / `guard:install`；**DSH 一升级补丁就消失** |
| `dsh-modules.mjs` | 小工具：按路径加载 DSH 安装内的模块 | 被测试引用 |
| `version.mjs` / `test-version.mjs` | 版本号读写、自检 | `npm run version:show` |
| `privacy-scan.mjs` + `privacy-rules-lib.mjs` | 隐私闸：扫本机绝对路径、真实 QQ 号/群号、疑似凭据 | `npm run privacy-scan` |
| `test-audit.mjs` | 离线回归门禁（不发真 QQ 消息、不用生产凭据） | `npm run test:audit` |
| `test-hardening.mjs` | 加固相关回归 | `npm run test:hardening` |
| `test-mcp-servers-stdio.mjs` | 逐个 MCP server 走一遍 stdio 握手 | `npm run test:mcp-servers` |
| `test-setup-dsh-idempotent.mjs` | `setup-dsh.mjs` 幂等性回归 | `npm run test:setup-idempotent`（需 `QQ_BRIDGE_SKIP_DSH_INSTALL=1`） |
| `bootstrap.ps1` | 一行命令安装入口 | 见 README |

`plugins/surfcore/scripts/` 下还有 42 个插件侧测试（`test-*.mjs`）与 UI 截图脚本，`plugins/surfcore/tools/` 下是 B站 CLI（`bili.mjs` + `commands/` 35 个命令）。

---

## 三、`docs/` 结构

```
docs/
├── README.md                  # 文档索引（每篇一句话 + 是否仍然有效）← 先看这个
├── FOLDER_MAP.md              # 本文件
├── RELEASE.md                 # 发布流程与交接块格式
├── RISK_REGISTER.md           # 风险台账
├── VOICE-PACKS.md             # 语音包格式与安装
├── ARCHITECTURE-DELTA-TOKEN.md
└── guides/                    # 安装、架构、子系统、功能、安全规范（37 篇）
```

`guides/` 里最该先读的几篇：

| 文档 | 内容 |
| --- | --- |
| `INSTALL.md` | 从零安装全流程 |
| `DSH_SETUP.md` | preset 与 MCP 怎么挂进 DSH |
| `AGENT-INSTALL-PROMPT.md` | 把安装工作交给 AI 的指令块 |
| `AGENT-INSTALL-INCREMENT.md` | 已装过的人增量加抖音插件 |
| `ARCHITECTURE.md` | 总纲：进程/分层/数据流/重启矩阵 |
| `DATA-AND-CONFIG.md` | 三份配置 + 状态文件全表 |
| `MODULE-BRIDGE.md` / `MODULE-CORE-A.md` / `MODULE-CORE-B.md` / `MODULE-PLUGIN.md` | 逐段读代码的分册（带 `文件:行号`） |
| `SUBSYSTEM-BILI.md` / `SUBSYSTEM-VOICE.md` / `SUBSYSTEM-PET.md` / `DOUYIN.md` | 四个子系统 |
| `SECURITY_BASELINE.md` / `PRIVACY.md` / `PERMISSIONS.md` / `BOUNDARIES.md` | 安全与边界 |

规则：**根目录只留 `README.md` / `README.en.md` / `RULES.md` / `AGENTS.md` 四个文档**，其余一律进 `docs/` 对应子目录，并在 [README.md](README.md) 索引里登记一行。
