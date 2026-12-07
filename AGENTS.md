# AGENTS.md — 给在本仓库干活的 AI

> DSH 会把本文件自动注入本工作区的每个会话。这里只写**怎么在这个仓库干活而不把东西干坏**。
> 业务规则见 [`RULES.md`](RULES.md)；文档索引见 [`docs/README.md`](docs/README.md)；目录说明见 [`docs/FOLDER_MAP.md`](docs/FOLDER_MAP.md)。
>
> 如果你只是**想装这个项目**（不是要改它），去看 [`docs/guides/INSTALL.md`](docs/guides/INSTALL.md) 或把
> [`docs/guides/AGENT-INSTALL-PROMPT.md`](docs/guides/AGENT-INSTALL-PROMPT.md) 整段交给 AI 执行。

## 0. 开工前

1. `git status --porcelain` —— 工作区有别人的脏文件就停手，别覆盖。
2. 读 [`docs/guides/ARCHITECTURE.md`](docs/guides/ARCHITECTURE.md) 搞清楚你改的东西在哪个进程、谁读它。
3. 改之前先 `grep` 一遍「还有谁引用这个文件/接口」——别凭记忆。
4. **别相信会话记忆，相信文件。**

## 1. 铁律

1. **先分析，再动手**：写清「现象 → 根因 → 影响面 → 修法 → 怎么验证」。分析没到能预判失败点，就只做只读排查。
2. **不补屎山**：宁可回退重写 30 行，也不在错地基上叠 300 行补丁。判断标准：新代码让「下一次改动」更容易了吗？
3. **改完必测**：至少 `npm run test:audit`；碰插件跑对应 `plugins/surfcore/scripts/test-*.mjs`；碰 MCP 跑 `npm run test:mcp-servers`。
4. **删改必隔离**：任何删除/覆盖前先备份或 rename 到 `~/.dsh/_quarantine/`、`_backups/`。**禁止**对配置/会话/工作区做不可逆删除。
5. **密钥红线**：`config.json`、`state/`、`~/.dsh` 里的 token 不进代码、不进日志、不进回复；输出前脱敏。
6. **小步提交**：一次一件事；提交信息写「现象 + 修法」，别写 update/fix。
7. **不确定就问**：涉及删除、发布、对外发送、改用户数据时停下来问，不要「先做了再说」。

## 2. 这个仓库的几个硬结构（改之前必须知道）

- **`plugins/surfcore/` 用 `../../../src/*.js` 相对路径引用同仓库核心模块**（27 个文件）。所以插件**必须留在 `plugins/surfcore` 这个位置**、且仓库根有 `src/`；单独把这个目录抠出去装会报模块找不到。
- **安装顺序不能乱**：`npm install` → `node scripts/setup-dsh.mjs` → 重启 DSH。反了会报 `Cannot find module '@deepseek-ai/schemastery'`。
- **DSH 每次启动换端口**（见过 3080 / 48994 / 57981）。用 `discoverDshBaseUrl()` 或 `state/dsh-port.json`，**别硬编码**。
- **DSH 升级会覆盖 `app.asar`**，本地补丁（会话护栏）一起消失。升级后第一件事 `npm run guard:check`，再跑一次 `node scripts/setup-dsh.mjs` 恢复 bundle 与 MCP。
- **SnowLuma 是第三方专有运行时，不随仓库分发、不打包**（EULA §5.4）。本程序只探测已安装 + 一键打开 + 连接状态，**不许**替用户安装/自动登录/代扫码。
- **`state/` 是用户数据**：会话记录、角色卡、B站凭据、语音包都在这。绝不入库、绝不删除。

## 3. 环境事实

- 目标 DSH：**0.2.1-rc.2 或更新**（rc.3 已能安装，功能未完整回归）。
- Node：**≥ 22.13**。
- 用户数据根：`~/.dsh`（`DSH_HOME` 可覆盖）；本仓库数据根：`<仓库>/state`。
- 桥接控制台：`http://127.0.0.1:3100`（需要 `consoleToken`）。
- 会话日志：`~/.dsh/sessions/<项目目录>/session-<id>/session.v4.jsonl.zstd`，zstd 压缩，别当文本读。

## 4. 交付定义（Done 的标准）

代码 + 测试通过 + 文档更新 + 回滚路径 + 一句话「怎么验证」+ 失败路径的可见报错（`ok:false` 必须带 `code`/`error`/`hint`）。缺一项都不算完成。

## 5. 改代码时最容易踩的三个坑

1. **改了热重载不生效**：插件引用 `src/*.js` 时带 `?rev=` 缓存破坏后缀，三处必须一起 bump。跑 `npm run test:core-rev-sync` 查。
2. **preset 漂移**：`plugins/surfcore/presets/*.patch.yml` 必须与 `dsh/agent-presets/` 逐字一致。改了源要重新 `node scripts/build-agent-preset-patches.mjs`，然后 `npm run test:preset-patches`。
3. **打了补丁但没生效**：`patches/` 里的补丁是打在 `~/.dsh/profiles/<profile>/node_modules/<包>` 上的，重装依赖会覆盖。装完依赖后跑一次 `node patches/apply-patches.mjs`。
