# 抖音子系统（DOUYIN）

> 状态：✅ 有效（对应抖音插件 `dsh-douyin-browser-local` 1.5.0 + `patches/douyin/`）
> 相关：[AGENT-INSTALL-ALL.md](AGENT-INSTALL-ALL.md) 第二遍第 7 步 · [ARCHITECTURE.md](ARCHITECTURE.md) · [PRIVACY.md](PRIVACY.md)

抖音是「她自己刷抖音」的那条线，跟 QQ 陪伴**并行但独立**：

- 插件本体是第三方包 `dsh-douyin-browser-local`（上游 `LockyBee/dsh-douyin-agent`，tag `v1.5.0`），
  **不在本仓库里**，本仓库只提供补丁和 SurfCore 侧的接缝。
- 不装 / 不配 = 只是没有抖音功能，QQ 陪伴照常。
- 它驱动 **Microsoft Edge** 打开抖音网页版，所以只能在 Windows 上跑。

---

## 1. 它怎么运作（三个进程/三层）

```
DSH ──(douyin_* 工具)──> 抖音插件（DSH 插件进程）
                             │  驱动 Edge（专用 profile）
                             ▼
                       抖音网页版
                             │  状态落盘
                             ▼
              <插件目录>\state\*.json      ← 插件自己的设置与账本
              %USERPROFILE%\.dsh\douyin-browser\   ← 用户侧数据（登录态/记忆/人格/日报）
                             │
                             ▼
   SurfCore 桥接（src/bridge.js）只读这些文件，把「最近看了什么」拼进 QQ 提示词
```

关键点：**SurfCore 不驱动抖音**，只读插件已经落盘的事实。所以抖音插件挂了不会拖垮 QQ 桥接，
反过来 SurfCore 没起也不影响插件自己刷。

---

## 2. 补丁（`patches/douyin/`）

上游 1.5.0 有几处在本机场景下不好用，所以用补丁脚本改，不维护 fork。

```powershell
node patches/douyin/apply.mjs --check   # 只看状态（不改文件）
node patches/douyin/apply.mjs           # 打（幂等，重复跑不叠加）
node patches/douyin/apply.mjs --restore # 用 *.orig 还原（补丁新增的文件也一并收回）
```

脚本会自己扫 `~/.dsh/profiles/*/node_modules/` 找插件目录，也可以用 `--dir <目录>` 或
环境变量 `DOUYIN_PLUGIN_DIR` 指定。**版本必须是 1.5.0**：脚本会先读 `package.json` 的版本，不是 1.5.0 就直接退出（退出码 2，提示「补丁只支持 1.5.0」），不会硬打。目录写错也是退出码 2 + 一行中文提示。

成功判据：`检查完成：已打 16 处，待打 0 处，异常 0 处。`（16 处 + 1 个新增文件）

| # | 文件 | 改了什么 | 为什么 |
| --- | --- | --- | --- |
| 1 | `lib/autonomous-share.mjs`（7 处） | 每日分享条数可配（0–50，`null` = 不限）；两次分享至少隔 2 小时 | 上游把次数写死成不限，短时间会连发 |
| 2 | `lib/media/index.mjs`（2 处） | 配了 `DOUYIN_MEDIA_WHISPER_URL` 时 `local-whisper` 报可用 | 让耳朵转写接外部 whisper 服务 |
| 3 | `lib/memory.mjs`（1 处） | 优先认 `~/.dsh/douyin-browser/qq-bridge/state/bridge.db` | 不用设环境变量、不用重启 DSH |
| 4 | `lib/qq-sync.mjs`（1 处） | 共享库默认路径从上游作者的绝对路径改到 `~/.dsh/douyin-browser/memory/shared.sqlite`（`DEEPSEEK_SHARED_MEMORY_DB` 仍优先） | 上游写的是他自己机器的路径 |
| 5 | `lib/video-limits.mjs`（3 处）+ 新增 `watch-from-schedule.mjs` | 观看时段跟着日程插件当天生成的日程走 | 见下 |

### 2.1 观看时段跟着日程走

`state/video-policy.json` 里 `"scheduleDriven": true` 时，每次读设置都按**当天**日程算窗口和「今天刷不刷」：

| 日程类型 | 时段 | 今天刷的概率 |
| --- | --- | --- |
| 上班日（workday） | 12:20–13:20、21:40–22:40 | 35% |
| 摸鱼（slacking） | 10:00–11:30、14:00–16:00、20:30–22:30 | 75% |
| 宅家（homebody） | 09:30–11:30、14:00–17:00、19:30–22:00 | 80% |
| 外出（outing） | 21:30–23:00 | 25% |

- 抽签按日期确定性算（FNV-1a），**同一天结果不变**，不会一天一个样。
- 日程插件生成完就生效，不需要另外排定时任务；日程被 `schedule_adjust` 改过也跟着变。
- 关掉这层：`"scheduleDriven": false`，退回 `windows` 里手写的固定时段。
- 日程插件没装 / 这天没生成 → 自动退回 `windows`。
- 主人私聊分享进来的视频不受影响（走 `private-video-schedule.json` 的 all-day）。

---

## 3. 配置（都在**插件目录**的 `state/` 下）

插件目录一般是 `%USERPROFILE%\.dsh\profiles\<profile>\node_modules\dsh-douyin-browser-local`。

### 3.1 `state/video-policy.json` —— 看什么、看多久

```json
{
  "version": 1,
  "timeZone": "Asia/Shanghai",
  "enabled": true,
  "windows": ["00:00-24:00"],
  "dailyMinutes": 60,
  "dailyRequests": 120,
  "scheduleDriven": true
}
```

| 键 | 说明 |
| --- | --- |
| `enabled` | 总开关。默认 `false`（插件出厂值），要显式打开 |
| `windows` | 固定时段 `"HH:MM-HH:MM"`，`scheduleDriven: true` 时只作兜底 |
| `dailyMinutes` | 每日观看**上限**（分钟）。旧名 `sessionMinutes` |
| `dailyRequests` | 每日模型请求**上限** |
| `scheduleDriven` | 见 2.1。补丁新增 |

> ⚠️ **别把上限往大了调。** 2026-12-09 实测：15 分钟、897 秒、61 次请求就触发了抖音的安全验证
> （`WATCH_VERIFICATION_REQUIRED`），当天直接停。默认 10 分钟 / 30 次是安全区，60 / 120 已经是偏上限的用法。

### 3.2 `state/share-policy.json` —— 自主分享

```json
{ "version": 1, "enabled": true, "dailyLimit": 5 }
```

- `dailyLimit`：0–50，`null` = 不限（不建议）。补丁加了「两次分享至少隔 2 小时」。
- 只有她「觉得这条值得转给谁」才分享，且只发给许可名单里的人。

### 3.3 `state/chat-policy.json` —— 私信自动回复的许可名单

**这个文件不要手写。** 条目要带身份核对证据（`identityVerified`、`authorizationKind`），
编出来的会被插件拒绝，还可能让她认错人。只能在 设置 → 抖音 → 好友互动 里点「读取会话」后逐条勾。

- 默认**谁都不回**；群聊还要填响应昵称（@ 到她才回）。
- `groupMentionNames` 里是她会应的名字（默认 `["大肥鱼"]`）。

### 3.4 其他状态文件（插件自己写，别手改）

`watch-mode.json`（静默模式）、`native-model.json`（用哪个模型看画面）、
`chat-watermarks.json`（已读水位）、`share-ledger.json` / `outbound-receipts.json`（发送账本）、
`video-usage.json` / `watch-budget.json`（额度账本）、`watch-state.json`（运行状态）、
`chat-events.jsonl`（事件流）。

---

## 4. 用户侧目录 `%USERPROFILE%\.dsh\douyin-browser\`

| 路径 | 是什么 | 重装插件会不会丢 |
| --- | --- | --- |
| `cli-profile\` | Edge 登录态（抖音账号） | 不会（在用户目录） |
| `control\` | `browser.json` / `browser-mode.json` / `browser-host.log` | 不会 |
| `memory\shared.sqlite` | 共享记忆库（`qq-sync.mjs` 写） | 不会 |
| `memory\persona\role-card.md` | 抖音侧人格卡（`sync-persona.mjs` 合） | 不会 |
| `memory\reports\videos\` | 每日视频日报 | 不会 |
| `qq-bridge\` | `state\bridge.db` + `config.yaml`（QQ 记忆库） | 不会 |

**相反，插件目录里的这些重装会被覆盖，升级前先备份**：
`state\`（21 项）、`media\.env`、`media\settings.local.json`。

---

## 5. 和 QQ 侧的两条接缝

### 5.1 抖音记忆 → QQ 提示词（`src/douyin-memory.js`）

桥接读插件落盘的「最近看了什么 / 主人分享过什么」，生成一段 ≤900 字的短简报，
注入 QQ 提示词的 `【抖音记忆】` 段（`src/bridge.js:12768`、`14079`、`15280` 三处）。

- 只读，不联网、不写任何东西。
- 只取作品标题 / 作者 / 链接 / 观看时长，**不读私信正文**；私信里只挑 `media.type === 'shared-work'`。
- 读不到就返回空串，绝不抛错打断提示词组装。
- 60 秒缓存，避免每条消息都读盘。
- 状态目录解析顺序：`DOUYIN_STATE_DIR` → 扫 `~/.dsh/profiles/*/node_modules/dsh-douyin-browser-local/state`。

### 5.2 安全验证 → 私聊提醒主人（`src/douyin-verify-notice.js`）

插件遇到抖音安全验证只把状态写进自己的 `state/watch-state.json`
（`status='needs_user'`、`lastErrorCode='WATCH_VERIFICATION_REQUIRED'`），
**不通知任何人**。桥接这边 60 秒轮询一次（`src/bridge.js:18087` 起）：

- 只认「刚刚停下的那一次」（`updatedAt` + `runId` 去重，6 小时内有效），避免开机一堆补发。
- 命中就私聊主人发一条提醒（`VERIFY_CODE = 'WATCH_VERIFICATION_REQUIRED'`）。
- 去重记录在 `<platform state dir>\douyin-verify-notice.json`。

---

## 6. 配套脚本（仓库根 `scripts/`）

### 6.1 `build-bridge-db.mjs` —— 把 QQ 记忆导给抖音

```powershell
node scripts/build-bridge-db.mjs                       # 默认只导群聊
node scripts/build-bridge-db.mjs --include-private     # 连私聊一起
node scripts/build-bridge-db.mjs --since-days 30       # 只导最近 30 天
```

- 源：SnowLuma 的 `data\<QQ号>\messages.db`（自动找 mtime 最新的那个）。
- 目标：`~/.dsh/douyin-browser/qq-bridge/state/bridge.db`，导出 `conversations` / `memories` / `messages` 三表，
  并写同目录 `config.yaml`（`memory.shared: true`）。
- 参数：`--source` / `--out` / `--owner` 可覆盖自动探测。
- 默认**不导私聊**（隐私优先）。

### 6.2 `sync-persona.mjs` —— 人格对齐

```powershell
node scripts/sync-persona.mjs            # 合进去
node scripts/sync-persona.mjs --check    # 只看 diff
node scripts/sync-persona.mjs --restore  # 用 .bak 回滚
```

- 源：QQ 侧人格卡的「手编区」（人设 + 认识的人 + 说话习惯）。
- 目标：`~/.dsh/douyin-browser/memory/persona/role-card.md`。
- 生成区原样保留，只动手编区；`MAX_BYTES = 60_000`。
- 参数：`--qq-dir` / `--card` 可覆盖默认路径。

---

## 7. 可选：让她「听」得见

默认她只能看画面。想让她听见声音，需要耳朵（`dsh-fish-ears`）已经配好：

1. 插件目录 `media\.env` 写一行：
   `DOUYIN_MEDIA_WHISPER_URL=http://127.0.0.1:8771/v1/audio/transcriptions`
2. `media\settings.local.json`：
   `{"enabled":true,"backend":"local-whisper"}`
3. `%USERPROFILE%\.dsh\fish-ears\config.json` 里 `serverEnabled` 是 `true`、`serverPort` 是 `8771`。

不配也能刷，只是没声音。

---

## 8. 登录与许可（只能人做）

| 事 | 谁做 | 怎么做 |
| --- | --- | --- |
| 登录抖音 | **本人** | `douyin_open` → 弹专用 Edge 窗口 → 自己扫码 / 账号密码 |
| 许可好友 / 群聊 | **本人** | 设置 → 抖音 → 好友互动 → 读取会话 → 逐条核对后勾 |
| 代扫码 / 代登录 / 读账号密码 | **禁止** | 任何 AI 都不许做 |

登录态存在 `~/.dsh/douyin-browser/cli-profile`，以后不用重复登录。

---

## 9. 只读诊断工具

| 工具 | 看什么 |
| --- | --- |
| `douyin_video_limits_status` | 允许观看开关、自定义时段、当天已用时间、请求额度 |
| `douyin_watch_status` | 自主观看总开关、今日观看时间、请求次数、停止原因 |
| `douyin_status` | 当前页面、可见文字、播放状态 |
| `douyin_media_status` | 音频能力开关、后端、依赖状态 |
| `douyin_chat_status` | 私信自动回复的许可名单、运行状态、预算、暂停原因 |
| `douyin_diagnostics` | 本机自检（错误码 / 步骤 / 静默窗口），设置页通信失败时也能用 |

这些都不会开始观看、不会调模型、不会发送。

---

## 10. 常见问题

| 症状 | 原因 | 怎么办 |
| --- | --- | --- |
| `apply.mjs --check` 报「（对不上）」 | 插件不是 1.5.0 | 卸掉重装 `dsh-douyin-browser-local@github:LockyBee/dsh-douyin-agent#v1.5.0` |
| 刷着刷着要验证 | 触发抖音风控 | 当天先停；把 `dailyMinutes` 降到 10 左右 |
| `douyin_open` 不弹窗 | 没装 Edge | 装 Microsoft Edge；它只驱动 Edge，不支持 Chrome |
| 设置页改完不生效 | 插件缓存了 policy | 重启 DSH；或 `douyin_video_limits_status` 看实际值 |
| QQ 里她不记得抖音看过什么 | 桥接没读到状态目录 | 确认插件 `state/` 存在；`DOUYIN_STATE_DIR` 指对了没 |
| 抖音里她不记得 QQ 聊过什么 | 没导记忆库 | 跑 `node scripts/build-bridge-db.mjs` |
| 抖音里的她说话不像 | 没同步人格 | 跑 `node scripts/sync-persona.mjs` |
| 重装插件后补丁没了 | `node_modules` 被覆盖 | 重跑 `node patches/douyin/apply.mjs`，并恢复备份的 `state/` |

---

## 11. 重装 / 升级清单

插件升级会覆盖整个 `node_modules` 目录，所以：

1. **先备份** 插件目录下的 `state\`、`media\.env`、`media\settings.local.json`
2. 重装插件（必须是 1.5.0）
3. `node patches/douyin/apply.mjs`（补丁重打）
4. 恢复备份的 `state\` / `media\` 文件
5. `node patches/douyin/apply.mjs --check` 确认 16 处都在
6. 重启 DSH，`douyin_video_limits_status` 确认设置生效
