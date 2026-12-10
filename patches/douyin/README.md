# 抖音插件本机补丁

给上游原版 `dsh-douyin-browser-local`（`LockyBee/dsh-douyin-agent` tag `v1.5.0`）打几处小改动，不维护 fork。

## 改了什么

1. **自主分享**：每日条数可配（0–50，`null` = 不限）、两次分享之间至少隔 2 小时。
   上游 1.5.0 把次数写死成不限，短时间会连发。
2. **耳朵转写**：配了 `DOUYIN_MEDIA_WHISPER_URL` 时，`local-whisper` 后端报可用，note 改成「转写交给外部 whisper 服务」。
3. **QQ 记忆库路径**（`memory.mjs`）：优先认 `~/.dsh/douyin-browser/qq-bridge/state/bridge.db`，不用设环境变量也不用重启 DSH。
4. **共享库默认路径**（`qq-sync.mjs`）：从上游作者写的 `D:/codex分局/大肥鱼/memory/shared.sqlite` 改到 `~/.dsh/douyin-browser/memory/shared.sqlite`（`DEEPSEEK_SHARED_MEMORY_DB` 仍然优先）。
5. **观看时段跟着日程走**：新增 `watch-from-schedule.mjs`（仓库 `files/` 里那份），`video-limits.mjs` 的 `policy()` 每次读设置时按当天日程算窗口和「今天刷不刷」——上班日 12:20–13:20、21:40–22:40（35%）；摸鱼 10:00–11:30、14:00–16:00、20:30–22:30（75%）；宅家 09:30–11:30、14:00–17:00、19:30–22:00（80%）；外出 21:30–23:00（25%）。抽签按日期确定性算，同一天结果不变。
   - 日程插件生成完就生效，**不需要另外排定时任务**；日程被 `schedule_adjust` 改过也跟着变。
   - 想关掉这层：在 `state/video-policy.json` 里写 `"scheduleDriven": false`。
   - 私聊分享进来的视频不受影响（走 `private-video-schedule.json` 的 all-day）。

## 配套脚本（不在这个目录，在**仓库根**的 `scripts/`）

- `sync-persona.mjs`：把 QQ 侧 `persona.md` + `persona.people.md` + `persona.style.md` 合成进抖音 `role-card.md` 的手编区，生成区原样保留；`--check` 预览、`--restore` 回滚（用 `.bak`）。
- `build-bridge-db.mjs`：从 SnowLuma 的 `data\<QQ号>\messages.db` 导出 `conversations`/`memories`/`messages` 三表到 `~/.dsh/douyin-browser/qq-bridge/state/bridge.db`，并写同目录 `config.yaml`（`memory.shared: true`）。默认只导群聊，`--include-private` 才带私聊，`--since-days N` 限时间窗。

## 用法

```powershell
node apply.mjs              # 打补丁（幂等，重复跑不会叠加）
node apply.mjs --check      # 只看状态
node apply.mjs --restore    # 用 *.orig 还原成原版
node apply.mjs --dir <插件目录>   # 一般不用给：默认自动扫 ~/.dsh/profiles/*/node_modules 里的抖音插件
node apply.mjs --force      # 新增文件已存在但内容不同时才覆盖（默认只提示不动）
```

补丁前后要把原文件备份成 `*.orig`，所以 `--restore` 一定回得去（新增的 `watch-from-schedule.mjs` 也会一起删掉，除非本机改过它）。

版本守门：脚本先读插件 `package.json`，不是 **1.5.0** 就直接退出（退出码 2），不打任何补丁。
目录写错、或指到的目录里没有 `package.json`，也是一行中文提示 + 退出码 2，不会抛 Node 堆栈。

## 注意

- 插件重新安装/升级会覆盖 `node_modules`，升级后重跑一次 `apply.mjs`；如果报「找不到锚点」，说明上游改了那几行，按上面的「改了什么」逐条手工重做并更新本脚本锚点。
- `state/`、`media/.env`、`media/settings.local.json` 都在包目录里，重装前先备份。
- 详细说明见 `docs/guides/DOUYIN.md`。
