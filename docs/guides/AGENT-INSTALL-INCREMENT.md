# 增量安装：抖音插件（已经装过「大肥鱼」的人用这个）

> 状态：✅ 有效
> 适用：**已经装好 SurfCore + 那 11 个插件**、DSH 能正常跑 QQ 陪伴的人。
> 不适用：全新机器（那是 [AGENT-INSTALL-ALL.md](AGENT-INSTALL-ALL.md)）。
> 相关：[DOUYIN.md](DOUYIN.md)（抖音子系统细节）

---

## 怎么用

把下面**整段**贴给 DSH 里的 AI（就是平时帮你干活的对话框），它自己会跑完。

一次贴完，不要拆成几段。中途它问你「要不要继续」就说继续。

---

```text
帮我在这台已经装好「大肥鱼」的 Windows 机器上，增量加一个抖音插件（第 12 个插件）。

我已经有：
- 一个能正常跑的 SurfCore（QQ 陪伴那 11 个插件都在、DSH 能起来）
- Node ≥ 22.13、DSH ≥ 0.2.1-rc.2
现在要加的是「她自己刷抖音」那一条线：抖音插件 + 它的补丁 + SurfCore 侧的两处接缝。

【铁律】
1. 只做增量。不要重装 SurfCore、不要重跑 setup-dsh、不要动另外 11 个插件、不要动别的 profile。
2. 每一步先说「我现在做 X」，做完说「成功 / 失败 + 关键输出一行」。失败就停下来贴完整报错原文。
3. 不要 commit、不要 push。
4. 不许替我登录抖音、不许代扫码、不许读我的抖音账号密码或 Cookie（我本人做，你只提醒）。
5. 不许手写 state\chat-policy.json 的 allowlist（我在设置页里自己勾）。
6. 我标「跳过」的就是跳过，不要自己编替代值。
7. 任何删除/覆盖前先备份（.bak-<日期> 或 .orig），删东西前先问我。

【开工前，先问清 4 件事（用 ask_user_question，一次问完）】
A1. SurfCore 装在哪个目录？（默认 %USERPROFILE%\dsh-surfcore，按实际给）
A2. 这个目录是不是 git clone 来的？（是 → 走第 1 步的 git pull；否 → 走第 1 步的 B 方案）
A3. DSH 的 profile 是哪个？（默认 desktop；不确定就跑 node scripts/detect-profile.mjs）
A4. 耳朵（dsh-fish-ears）配好了吗？（配了 → 第 6 步可以开「听声音」；没配 → 第 6 步整段跳过）

==================== 第 1 步：把 SurfCore 更新到带抖音的版本 ====================

【A 方案：是 git clone 的】
  cd <A1 的目录>
  git status --porcelain
  · 有输出（本地有改动）→ 先告诉我改了什么，别直接 pull；
    我同意后 git stash 再 pull，或者你自己手工合并。
  · 干净 → git pull --ff-only
  看到 Fast-forward 或 Already up to date 就算过。

【B 方案：不是 git clone（zip 下载的）】
  不要删现有目录。做法：
  cd $env:TEMP
  git clone --depth 1 https://github.com/751969653/dsh-surfcore.git surfcore-new
  然后只把这几个「新增/改动」的文件复制到 <A1 的目录>（覆盖前先备份）：
    patches\douyin\                  （整个目录，新增）
    scripts\build-bridge-db.mjs      （新增）
    scripts\sync-persona.mjs         （新增）
    src\douyin-memory.js             （新增）
    src\douyin-verify-notice.js      （新增）
    src\bridge.js                    （改动）
  其它文件一个都不要动。复制完告诉我复制了哪几个。

【1.1】确认新文件都在（在 <A1 的目录> 下）：
  Test-Path patches\douyin\apply.mjs, scripts\build-bridge-db.mjs, scripts\sync-persona.mjs, src\douyin-memory.js, src\douyin-verify-notice.js
  必须 5 个都是 True。有一个 False 就停下来告诉我。

【1.2】不要跑 npm install（没改依赖）。如果 git pull 动了 package.json，先告诉我再决定。

==================== 第 2 步：装抖音插件（第 12 个） ====================

用 plugin_manager，action=install_bundle，
target = dsh-douyin-browser-local@github:LockyBee/dsh-douyin-agent#v1.5.0

- **必须 1.5.0 这个 tag**，补丁是按它写的，换版本打不上。
- 只能在 Windows 上跑，要本机装了 Microsoft Edge
  （检查：`Test-Path "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"`，
  注意 `(x86)` 要用 `${...}` 包起来，写成 `$env:ProgramFiles(x86)` 会拼错路径。
  不存在就告诉我先装 Edge）。
- 报「版本不满足 DSH 要求」就把报错原文贴给我，不要自己改版本号。
- 装完 list_bundles 确认 dsh-douyin-browser-local 在、enabled=true。
- **装完先不要打开、先不要登录。**

==================== 第 3 步：打抖音补丁 ====================

在 <A1 的目录> 下：

  node patches/douyin/apply.mjs --check

先看它打印的插件目录和版本，**版本必须是 1.5.0**。

  node patches/douyin/apply.mjs

成功判据（一字不差）：检查完成：已打 16 处，待打 0 处，异常 0 处。

- 有「（待打）」→ 再跑一次不带 --check 的，然后 --check 确认。
- 有「（对不上）」→ 插件版本不对，停下来贴给我，**不要自己改补丁脚本、不要用 --force**。
- 退出码 2 + 「✗ 插件版本是 X，补丁只支持 1.5.0」→ 装错版本，卸掉重装 1.5.0 再来。
- 脚本会自己扫 ~/.dsh/profiles/*/node_modules 找插件目录。
  找不到就用 node patches/douyin/apply.mjs --dir <插件目录>。

顺便把原来那 5 个通用补丁也确认一遍（没被 npm 冲掉就行）：

  node patches/apply-patches.mjs --check

必须「全部就绪」。有被冲掉的就 node patches/apply-patches.mjs 打回去，再 --check。

==================== 第 4 步：写抖音的策略文件（两份，第三份跳过） ====================

插件目录一般是 <A1 的目录> 之外，在
%USERPROFILE%\.dsh\profiles\<A3 的 profile>\node_modules\dsh-douyin-browser-local
（第 3 步第一行会打印出来，用那个路径）。改之前先备份。

【4.1】state\video-policy.json（不存在就新建，目录不存在就先建）
  {
    "version": 1,
    "timeZone": "Asia/Shanghai",
    "enabled": true,
    "windows": ["00:00-24:00"],
    "dailyMinutes": 60,
    "dailyRequests": 120,
    "scheduleDriven": true
  }

  · scheduleDriven: true = 每天刷不刷、几点刷，跟日程插件当天生成的日程走
    （上班日中午/晚上各一段、摸鱼和宅家多几段、外出只有晚上；按日期确定性抽签，
    同一天结果固定）。日程插件没装或这天没生成，就退回 windows。
  · dailyMinutes / dailyRequests 是每日上限，**别往大了调**：
    2026-12-09 实测 15 分钟、897 秒、61 次请求就触发了抖音的安全验证。
    要更保守就降到 10 / 30。

【4.2】state\share-policy.json
  {"version":1,"enabled":true,"dailyLimit":5}

  · dailyLimit 0–50，null = 不限（不建议）。两次分享强制隔 2 小时（补丁加的）。
  · 只发给许可名单里的人。

【4.3】state\chat-policy.json —— **不要写，跳过**
  这个文件的 allowlist 要带身份核对证据，编出来的会被拒绝。我在设置页里自己勾（第 8 步）。

==================== 第 5 步：把 QQ 的记忆和人格接给抖音 ====================

【5.1】QQ 记忆库
  cd <A1 的目录>
  node scripts/build-bridge-db.mjs

  它会自己找 SnowLuma 的 data\<QQ号>\messages.db，导出到
    %USERPROFILE%\.dsh\douyin-browser\qq-bridge\state\bridge.db
  并在同目录写 config.yaml。
  · 默认只导群聊；要连私聊加 --include-private；只要最近 N 天加 --since-days N。
  · 找不到 SnowLuma 消息库就跳过并告诉我「没找到，QQ 记忆库没导」，
    **不要自己去别的地方翻数据库**。

【5.2】人格同步
  cd <A1 的目录>
  node scripts/sync-persona.mjs

  把 QQ 人格卡的手编区（人设 + 认识的人 + 说话习惯）合进抖音的
    %USERPROFILE%\.dsh\douyin-browser\memory\persona\role-card.md
  生成区原样保留，不会覆盖插件自己写的部分。
  · 想先看 diff：node scripts/sync-persona.mjs --check
  · 想回滚：node scripts/sync-persona.mjs --restore
  · 报「找不到 QQ 人格原件目录」就跳过并告诉我，别自己编人格内容。

==================== 第 6 步：可选，让她听得见（A4 说没配就整段跳过） ====================

只有耳朵（dsh-fish-ears）真的配好了才做：

  · 插件目录 media\.env 里加一行（已有就改）：
      DOUYIN_MEDIA_WHISPER_URL=http://127.0.0.1:8771/v1/audio/transcriptions
  · media\settings.local.json：
      {"enabled":true,"backend":"local-whisper"}
  · 确认 %USERPROFILE%\.dsh\fish-ears\config.json 里
      serverEnabled 是 true、serverPort 是 8771

不配也能刷，只是她只能看画面不能听声音。

==================== 第 7 步：重启 DSH + 自检 ====================

【7.1】让 DSH 完全退出再打开（不是关窗口，是退出进程）。我不重启你就停下等我。

【7.2】重启后你自己跑只读检查，把结果一行一行报给我：
  douyin_video_limits_status   → 允许观看开关、时段、今日额度、scheduleDriven 生效没有
  douyin_status                → 当前页面、播放状态
  douyin_watch_status          → 自主观看总开关、今天已用
  douyin_media_status          → 音频能力（A4 没配就跳过这条）

  报错就贴工具返回的原文，不要改代码、不要重试到触发抖音安全验证。

==================== 第 8 步：登录 + 许可（只能我本人做，你负责提醒） ====================

提醒我做这三件事，然后**停下来等我**：

  1. 调 douyin_open（或我点 设置 → 抖音 → 打开抖音）会弹专用 Edge 窗口，
     我自己扫码 / 账号密码登录抖音网页版。
     你不许替我登录、不许代扫码、不许读我的账号或 Cookie。
  2. 我登录完告诉你，你再调 douyin_status 确认页面在抖音且已登录。
  3. 想开私信自动回复的话，我自己在 设置 → 抖音 → 好友互动 里
     点「读取会话」→ 逐条核对 → 勾许可好友 / 群聊（群聊还要填响应昵称）。
     你不许去改 state\chat-policy.json。

==================== 第 9 步：收尾 ====================

说一句「抖音这块加完了」，然后告诉我只剩这些是我自己做的：
  1. 抖音扫码登录（如果第 8 步还没做）
  2. 许可好友 / 群聊（想开私信自动回复才需要）
不要再列一堆可选项给我。

再补一句这次加了什么，一句话一条：
  · 抖音插件 1.5.0 + 16 处补丁
  · 观看跟着日程走（video-policy.json）
  · 分享限 5 条/天、间隔 2 小时（share-policy.json）
  · QQ 记忆库 + 人格已同步给抖音
  · （如果做了）她能听见抖音视频的声音

==================== 约束（再说一遍） ====================

- 不重装 SurfCore、不重跑 setup-dsh、不动其它 11 个插件、不动别的 profile
- 不 commit、不 push
- 不代登录、不代扫码、不读抖音账号
- 不手写 chat-policy.json 的 allowlist
- 改任何文件前先备份
- 我标「跳过」的就是跳过

==================== 如果失败，按这个格式回报 ====================

1. 卡在第几步
2. 完整报错原文（不要截断、不要改写）
3. node -v 的输出
4. node patches/douyin/apply.mjs --check 的完整输出
5. node scripts/detect-profile.mjs 的输出
6. %USERPROFILE%\.dsh\surfcore\plugin.log 的最后 10 行
```

---

## 这张图记住就行

```
贴整段 → 问 A1–A4 → 更新 SurfCore（git pull / 拷 6 项 8 个文件）
      → 装抖音插件 1.5.0 → 打抖音补丁（16 处）
      → 写 video-policy / share-policy
      → 导 QQ 记忆库 + 同步人格
      →（可选）开「听声音」
      → 重启 DSH → 只读自检
      → 你自己：抖音扫码 + 勾许可
```

## 增量清单（到底加了什么）

| 类型 | 文件 | 说明 |
| --- | --- | --- |
| 新增 | `patches/douyin/apply.mjs` | 抖音补丁脚本（16 处 + 1 个新文件） |
| 新增 | `patches/douyin/README.md` | 补丁说明 |
| 新增 | `patches/douyin/files/watch-from-schedule.mjs` | 按日程算观看窗口 |
| 新增 | `scripts/build-bridge-db.mjs` | QQ 记忆库 → 抖音 |
| 新增 | `scripts/sync-persona.mjs` | QQ 人格卡 → 抖音人格卡 |
| 新增 | `src/douyin-memory.js` | 抖音「最近看了什么」→ QQ 提示词 |
| 新增 | `src/douyin-verify-notice.js` | 抖音安全验证 → 私聊提醒主人 |
| 改动 | `src/bridge.js` | 三处注入抖音简报 + 60 秒轮询验证提醒 |
| 新增 | `docs/guides/DOUYIN.md` | 抖音子系统文档 |
| 改动 | `docs/guides/AGENT-INSTALL-ALL.md` | 11 → 12 个插件、第二遍加第 7 步抖音初始化 |
| 改动 | `docs/guides/AGENT-INSTALL-PROMPT.md` | 同上（精简版） |
| 改动 | `README.md` / `docs/README.md` / `docs/FOLDER_MAP.md` | 索引与数量 |

**没有改依赖**，所以不用 `npm install`。

## 常见问题

| 症状 | 怎么办 |
| --- | --- |
| `git pull` 冲突 | 先 `git status` 看改了什么，`git stash` 再 pull，或只拷增量清单里的那 6 项 8 个文件 |
| 抖音补丁「（对不上）」 | 插件不是 1.5.0，卸掉重装 |
| 重启后抖音功能没出现 | 确认 `list_bundles` 里 enabled=true；确认 DSH 是真退出重开的 |
| `douyin_open` 不弹窗 | 没装 Edge |
| QQ 里她不记得抖音看过什么 | 确认插件 `state/` 存在；桥接 60 秒才读一次，等一下 |
| 抖音里她不记得 QQ 聊过什么 | 重跑 `node scripts/build-bridge-db.mjs` |
| 刷着刷着要验证 | 当天先停，把 `dailyMinutes` 降到 10 |
