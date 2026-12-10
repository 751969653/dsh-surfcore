# 给 DSH 的安装指令（复制整段）

> 用法：**分两遍贴**，中间要你自己动手重启一次 DSH。
>
> | | 贴什么 | 之后 |
> | --- | --- | --- |
> | 第一遍 | 下面「第一遍」代码块 | AI 装完会给你一张**「需要你填的东西」清单**，再提一句可选增强，然后停住 |
> | 中间 | 不用贴 | **你自己完全退出 DSH 再打开**，顺手把清单里空着的几项填上 |
> | 第二遍 | **同一个对话**里贴「第二遍」代码块 + 填好的清单 | 写配置、装运行时、验证 |
>
> 为什么要断一次：装完必须重启 DSH，而重启会把正在跑的那个对话打断；重启之后
> 新插件和新 MCP 才真正加载，配置写进去才有东西可读。
>
> 为什么要一张清单：有些东西只有你知道（QQ 号、key、群号），AI 拿不到。
> 与其一条条挤牙膏地问，不如装完一次性列出来，你在重启那几分钟顺手填完。

> 想要**带每一步说明、失败对照表、选路线的完整版**，看
> [`AGENT-INSTALL-ALL.md`](AGENT-INSTALL-ALL.md)。这一份是精简版。

---

## 第一遍：只装 + 出清单

```
帮我在这台 Windows 机器上装一整套 QQ 陪伴 AI（代号「大肥鱼」）。
这是 12 个第三方插件 + 1 个主程序 SurfCore 的组合（第 12 个是抖音，可选但默认装）。

【这一遍只做「装」和「列清单」，最后再提一句可选增强。装完把清单给我、提完那 3 条，然后停，不要往下配任何东西。】

规则：
- 动手之前先用 ask_user_question 弹窗把「开工前」那 4 条问完，没答完不许开始。
- 严格按下面的顺序做，一步做完再下一步。
- 每步结束把结果说给我听（成功/失败 + 关键输出一行）。
- 任何一步失败就停下来，把完整报错原文贴给我，不要自己猜着改、不要换方案硬试。
- 不要 commit / push。
- 不要替我安装、自动登录或代扫码 SnowLuma（第三方专有程序，EULA §5.4 禁止）。
- 不要动 %USERPROFILE%\.dsh 里其它 profile 的任何东西。
- 除了下面明确要求改的 config.json 字段，不要覆盖我已有的配置。

==================== 开工前：弹窗问清楚 4 条 ====================

**这一步在动任何文件之前做。** 用 ask_user_question 一次把 4 条问完
（别一条一条问），答案记下来，后面直接用。问完复述一遍让我核对，
我确认了才开始第 0 步。

  A1. 装到哪个目录？
      默认 %USERPROFILE%\dsh-surfcore（即 C:\Users\<我的用户名>\dsh-surfcore），
      也可以让我填别的盘，比如 D:\dsh-surfcore。
      说清楚：路径里有空格、有中文都没问题（命令里加引号）；
      **不要装到 C:\Program Files 下面**，那里要管理员权限，后面每步都得提权。

  A2. 我的 QQ 号是多少？（纯数字，写进 ownerQQ）
      这是「主人」的号，她的消息只认这个号。

  A3. 要放行哪些群？（群号，可以多个，也可以一个都不填）
      必须说清楚：**白名单为空 = 谁都不响应，不是全放行。**

  A4. 语音（说话和听写）要跑在哪？三个选项，让我选一个：
      A 全云端：说话 Breeze 云端 + 听写火山方舟云端
                下载 ~280MB，要 2 个 key，**不要显卡**
      B 全本地：说话 GPT-SoVITS + 听写 sherpa 本地
                下载 ~1.8GB、装完占盘 ~7.6GB，**要 NVIDIA 显卡 6G+**，一个 key 都不要
      C 混合：  说话 Breeze 云端 + 听写 sherpa 本地
                下载 ~510MB，要 1 个 key，不要显卡
      必须说清楚：没有 NVIDIA 显卡（6G 显存以上）就不能选 B；
      听写是纯 CPU 的，跟显卡无关；选 B 的话说话和听写都一个 key 不用。

  A1–A4 任何一条没答，就停在那里等，不许拿默认值自己编。
  （工具列表里没有 ask_user_question 的话，就用文字把这 4 条一次列出来问我，
    效果一样，不要跳过这一步。）

==================== 第 0 步：检查环境 ====================

  node -v           需要 >= 22.13，低于就停下让我升级
  git --version     没有的话改用 zip 方案（见最后「没有 git 怎么办」）
  npx --version
  nvidia-smi --query-gpu=name,memory.total --format=csv
                    A4 选了 B 才必须；报「不是内部或外部命令」或显存 < 6G
                    就停下来让我改 A 或 C，不要硬装

再确认 DSH 版本是 0.2.1-rc.2 或更新（设置 → 关于）。
（不查 SnowLuma，它属于第二遍。）

==================== 第 1 步：装 12 个第三方插件 ====================

用 plugin_manager，action=install_bundle，target 依次用下面这 12 个。
**顺序不要改**（第 3、7、8、11 个后面要打补丁，补丁按这些版本写；
第 12 个抖音插件后面要单独打它自己的一套补丁）：

  1.  dsh-meme@0.1.86
  2.  dsh-memewiki@github:thawline/dsh-memewiki#588ec315a3c231e38e59ee00a79316d8eea2b3cb
  3.  dsh-feiyu-mood@0.9.6
  4.  dsh-breeze-claim@github:mi-tuan/dsh-breeze-claim
  5.  dsh-pet@0.4.13
  6.  billion-context@0.1.218
  7.  dsh-image-studio@github:aa1355721445-lgtm/dsh-image-studio#fbd8f662f29546c2574a21f8c17ae1bc68c9498a
  8.  dsh-daily-schedule@github:aa1355721445-lgtm/dsh-daily-schedule#eb6335a7e621add197c355ca4a48ea8231e3dcd3
  9.  dsh-fish-ears@github:751969653/dsh-fish-ears
  10. dsh-fish-mouth@github:751969653/dsh-fish-mouth
  11. universal-body-clock@github:zxhahhhh/universal-body-clock
  12. dsh-douyin-browser-local@github:LockyBee/dsh-douyin-agent#v1.5.0

- 版本是 pin 死的，不要顺手升到最新（后面补丁按这些版本写）。
- 第 12 个抖音插件**必须 1.5.0 这个 tag**，它的补丁按 1.5.0 写。
  它只能在 Windows 上跑，要本机装了 Microsoft Edge（它驱动 Edge 开抖音网页版）。
- 报「版本不满足 DSH 要求」就把报错原文贴给我，不要自己改版本号。
- plugin_manager 不在工具列表里的话，改用界面装（设置 → 插件 → 添加插件），
  做完告诉我你用了哪种方式。
- 装完 list_bundles 确认这 12 个都在且 enabled=true。
- 抖音装完**先不要打开、先不要登录**，等我第二遍说。

==================== 第 2 步：装主程序 SurfCore ====================

  cd <A1 的父目录>
  git clone --depth 1 https://github.com/751969653/dsh-surfcore.git <A1 的目录名>
  cd <A1 的目录>

默认路径时就是：
  cd $env:USERPROFILE
  git clone --depth 1 https://github.com/751969653/dsh-surfcore.git dsh-surfcore
  cd dsh-surfcore

然后：
  npm install

- 目录已存在就 git pull --ff-only，不要删了重来。
- 网络失败就先 npm config set registry https://registry.npmmirror.com 再重试一次。
- 输出里出现 "[patch-snowluma] ... 合计 N 个文件" 是正常的（postinstall 在修
  @snowluma/sdk 的 ESM 打包 bug）。
- **必须在这个仓库根目录做**，不要只把 plugins/surfcore 拷出去单独装 ——
  里面 27 处 ../../../src/*.js 相对引用，离开仓库根就找不到模块。
- 记住这个绝对路径，后面所有 node scripts/... 都在它下面跑。

==================== 第 3 步：接进 DSH ====================

  node scripts/setup-dsh.mjs

不要加参数，它自己判断 profile。它会：装 qq-chat / qq-chat-v2 两套 preset、
往 cordis.patch.yml 写 6 个 MCP、把 surfcore 接进 profile、尝试 dsh plugin install。
最后出现 "Done. Restart DSH" 就算成功。

==================== 第 4 步：打补丁（5 个通用 + 抖音 1 套） ====================

先跑一次只检查不改文件：
  node patches/apply-patches.mjs --check

必须 5 行全「已打补丁」或「已就绪」，最后一行「全部就绪」。
有「对不上」或「目标文件不存在」就贴给我 —— 说明那个包没装上或版本不对。
要打就打：node patches/apply-patches.mjs

抖音那套是单独脚本，会自己找插件目录，不用给路径：

  node patches/douyin/apply.mjs --check     （只查）
  node patches/douyin/apply.mjs             （打）

成功判据：「检查完成：已打 16 处，待打 0 处，异常 0 处。」
有「（对不上）」= 抖音插件不是 1.5.0，停下来贴给我，别自己改补丁脚本。
（补丁是打在 profile 的 node_modules 上的，以后每次重装依赖两套都要重跑。）

==================== 第 5 步：写基础配置（只填 A 类答案） ====================

在仓库根目录：
  copy config.example.json config.json

然后编辑 config.json，**只改这 3 处**，其它键一律不动：

  a) ownerQQ        → A2 的 QQ 号（纯数字，不加引号）
  b) allow.private  → [A2 的 QQ 号]
     allow.groups   → A3 的群号数组；我说不放行任何群就填 []
  c) consoleToken   → 留空字符串 ""，第一次启动会自动生成到 state/console-token

snowluma 那一段保持 config.example.json 的默认值不动 —— 属于第二遍。
填错反而连不上。改完把 ownerQQ 和 allow 两段贴给我核对。

**不要填任何我没给你的号码**，尤其不要照抄文档示例里的数字。
**白名单为空 = 谁都不响应，不是全放行。**

==================== 第 6 步：自检 ====================

  node scripts/test-version.mjs
  node scripts/detect-profile.mjs

再读 %USERPROFILE%\.dsh\profiles\<第3步的 profile>\package.json，
确认 dsh.profile.bundles 里有 "surfcore"，且 dependencies 里有
"surfcore": "link:..."。

==================== 第 7 步：输出「需要你填的东西」，然后结束 ====================

装的部分到此为止，**不要再往下做任何配置。**

把**你拿不到、只有我知道**的东西列成清单。

**格式硬要求（最重要）：**
- **整张清单不要放进代码块、不要用 ``` 包起来**，用普通列表 / 引用块输出。
  代码块里的链接点不了，我要的是**能直接点开去生成 key**。
- 每个 key 都写成 markdown 链接，格式 `[打开 xxx 生成页](https://...)`，
  **必须是完整 https 地址，不要只写「去某某控制台」**。
- 每个 key 下面写清三行：**点哪去拿 / 长什么样 / 填不了怎么办**。
- 三处地址固定，直接用，不要自己编：
  · Breeze（说话）：https://breezeblue.ai/
  · 火山方舟（听写）：https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey
  · 生图 65535：https://my.65535.space/
- 不许留空、不许编造，也不许替我填默认值（除了最后 6 项标了默认的）。

按下面结构输出，**照抄字段名，但把代码块换成普通列表**：

> **需要你填的东西**
> 下面已经填好的不用动；空着的 ______ 是我要填的。填完把整张表贴回来，第二遍直接用。
>
> **已经替你填好，不用管**
> - 安装路径：<A1 的绝对路径>
> - profile：<第3步输出里的 profile 名>
> - QQ 号：<A2 的数字>
> - 放行私聊：<[A2]>
> - 放行群：<A3 的数组，空就是 []>
> - 语音路线：<A / B / C>
> - Node 版本：<node -v 的输出>
>
> **要你填**
> （按 A4 选的路线，只列需要的那些；不需要的整段删掉）
>
> - **Breeze API Key**（说话用，`brz_` 开头）：______
>   - 点这里拿 → [打开 Breeze 生成页](https://breezeblue.ai/)（登录后在 API Keys 里新建）
>   - 长这样：`brz_` + 一长串字母数字
>   - 填不了就写「跳过」，第二遍只配听写、不出声
>   - 提示：Breeze 的接口在境外，配的时候需要本机代理（第二遍会自己探）
>
> - **火山方舟 API Key**（听写用，`ark-` 开头）：______
>   - 点这里拿 → [打开火山方舟 API Key 页](https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey)
>     （登录 → 选「API Key 管理」→ 新建；没有账号要先注册火山引擎）
>   - 长这样：`ark-` + 一长串 uuid 样式的字符
>   - 填不了就写「跳过」，第二遍退本地听写
>
> - **生图 API Key**（`sk-` 开头）：______
>   - 点这里拿 → [打开 65535 控制台](https://my.65535.space/)（注册后进「令牌」页新建，
>     建议用「任务专用分组」的 Key；它只按成功出图扣费）
>   - 长这样：`sk-` + 一长串字符
>   - 填不了就写「跳过」，第二遍不配生图，其它功能不受影响
>   - 不用 65535、想接别的 OpenAI 兼容接口的话，把那个接口的 Base URL 也写在下面
>
> **不填就用默认，不用特意回我**
> - 生图 API 地址：`https://task-api-1-cn.65535.space`（大陆优化线路，不用代理）
> - 生图模型名：`gpt-image-2`
> - 她叫什么：小鱼
> - 你怎么称呼：主人
> - 人设：内置鲸鱼娘
> - 作息：默认模板

规则：
- 按 A4 决定列哪几项：
  · A 全云端 → Breeze Key + 火山方舟 Key + 生图 Key
  · B 全本地 → **一个 key 都不列**，只列生图 Key
  · C 混合   → Breeze Key + 生图 Key，**不列火山方舟**
- 列完再补一句：「上面列出来的链接点开就能生成；拿不到的直接写「跳过」，不影响其它功能。」

【清单之后：顺便提一句（正文，不要做成勾选项）】
**这一段要在下面「收尾三件事」之前说完**，不要跳过。
这一遍的 12 个插件之外还有几个通用增强，跟「大肥鱼」没关系，装不装都行。
在清单之后用一段正文提一下，不要弹窗、不要做成勾选项、不要等我回答。
只提这 3 件事：
  · dsh-cost-meter —— 花多少钱：本会话成本、当日费用、历史记录、
    170+ 模型价格同步，还能查各家 Coding Plan 额度。
  · dshmarket（插件市场）—— 可视化逛、搜、一键装社区插件。实际是**两个包**
    （dshmarket + @deepseek-ai/dsh-experimental-plugin-market-bundle），
    装的时候两个都装，但只当成**一个**「插件市场」讲。
  · dsh-game —— 陪玩，内置狼人杀（九位 AI 娘）和心跳文学部。**但 npm 上叫
    dsh-game 的那个是别人占位的空壳，装了没有任何作用，不要装它。**真东西是
    github.com/luckui/dsh-game，得 clone 下来用 pnpm 构建，一条命令装不上。
    所以这条只提一句「想玩的话我另外帮你从源码装」，不要让我现在装。
**其它任何插件都不要提**，包括浏览器、远程访问、画图、余额挂件、豆包反代、
免费额度渠道 —— 我没问就不要推荐，我想装会自己说。

【收尾：明确告诉我这三件事，这一遍结束】
1. 「第一遍装完了。现在你要做两件事，顺序随意：
   a) **完全退出 DSH 再重新打开**（关掉进程重开，不是刷新页面）；
   b) 把上面那张表里空着的几项填上。」
2. 「填完把整张表贴回来，再贴一段《第二遍》的说明，我接着配。
   **不用新开对话，就在这个对话里继续。**」
3. 「这一遍到此为止，我不再往下做。」

不要在这一遍里：重启 DSH、点设置页、配 SnowLuma、下载语音包/模型、
问我要清单以外的东西。

【约束】
- 不要把 SnowLuma 打包、安装、自动登录或代扫码（EULA §5.4 禁止）
- 不要改任何已存在的 config.json 字段，不要覆盖我的配置
- 不要 commit / push，只做安装
- 不要动 %USERPROFILE%\.dsh 里其它 profile
- 不要照抄文档示例里的任何号码，只用我亲口给你的

【如果失败，按这个格式回报】
1. 卡在第几步
2. 完整报错原文（不要截断、不要改写）
3. node -v 的输出
4. node scripts/detect-profile.mjs 的输出
5. %USERPROFILE%\.dsh\surfcore\plugin.log 的最后 10 行
```

**然后你自己做两件事：完全退出 DSH 再重新打开；把清单里空着的几项填上。**

---

## 第二遍：写配置 + 装运行时

**就在第一遍那个对话里继续**（不用新开），贴下面这段，
并把第一遍吐出来的整张表（填好的）放在最上面。

```
这是第二遍。第一遍已经装好了，DSH 也已经重启过。

我把填好的清单贴给你：

<在这里粘贴第一遍吐出来的整张表，把 ______ 换成真实值>

【1. 核对】
先核对清单里的值跟我机器对得上，对不上就停下来问我，别猜。
特别确认：安装路径真的存在且有 config.json；DSH 真的重启过了
（看 profile 的 package.json mtime 是不是刚刚）；我标了「跳过」的项就是真跳过，
不要自己找替代值填上。

读 %USERPROFILE%\.dsh\profiles\<清单里的 profile>\cordis.patch.yml，
确认这 6 个 MCP 都在：
  mcp-snowluma / mcp-snowluma-host / mcp-web-search-safe
  mcp-bili-inbox / mcp-qq-meme / mcp-self
缺哪个就列出来告诉我，不要自己补、不要重跑 setup-dsh 覆盖。

【2. 确认补丁还在】
在安装路径下：node patches/apply-patches.mjs --check
必须「全部就绪」。被重启或重装冲掉了就跑一次不带 --check 的，再 --check 确认。
抖音那套单独查：node patches/douyin/apply.mjs --check
必须「已打 16 处，待打 0 处，异常 0 处」。

【3. 写四个配置文件】（每个改之前先备份成 .bak-<日期>）
  · <安装路径>\config.json            —— 这步只补 SnowLuma 段，等第 6 步再填
  · %USERPROFILE%\.dsh\fish-mouth\config.json   —— 嘴（TTS）
      清单里 Breeze Key 是「跳过」就跳过整个文件。
      否则填 breezeApiKey，autoStartStack=true，serverEnabled=true；
      代理自己探（读注册表 Internet Settings\ProxyServer，拿不到就依次试
      127.0.0.1:7897 / 7890 / 10808 / 10809，全不通就留空直连），不要问我。
  · %USERPROFILE%\.dsh\fish-ears\config.json    —— 耳朵（ASR），按路线写：
      A 全云端：mode "cloud"、cloudBaseUrl "https://ark.cn-beijing.volces.com/api/v3"、
                cloudApiKey <清单里的>、cloudModel "doubao-seed-2-1-lite-260915"、
                cloudAllowUpload true、quotaEnabled true、quotaDailyCalls 100、
                quotaOnExceed "local"
      B 全本地：mode "local"、tier "mid"、autoDownload true，一个 key 都不写
      C 混合：  mode "local"、tier "mid"、autoDownload true、cloudApiKey ""、
                cloudFallbackLocal true
      方舟的 baseUrl 和模型名是固定的，不用问我要。
  · %USERPROFILE%\.dsh\image-studio\config.json —— 生图
      清单里生图 Key 是「跳过」就跳过。否则填 api.apiKey / api.baseUrl / api.model
      （没填就用默认 https://task-api-1-cn.65535.space 和 gpt-image-2），
      api.provider "65535-tasks"、api.resolution "2k"、api.defaultAspect "3:4"、
      vision.source "dsh"、vision.dshModel 读 DSH 当前默认多模态模型（别硬编码）。
  名字/称呼/人设/作息如果清单里都是默认值，这步跳过，不改任何文件。

【4. 装运行时】（装之前报一句「要装 X，约 Y MB，装在 Z」，然后直接装，不用等我点头）
  4.1 ffmpeg —— 耳朵硬依赖。ffmpeg -version 没有就 winget install --id Gyan.FFmpeg -e
  4.2 Python 3.10+ —— 只有 A 或 C 要（voxd 是 Python 服务）。
      python --version 没有就 winget install --id Python.Python.3.12 -e
  4.3 语音包 —— 只有 A 或 C 要。用 设置 → SurfCore → 诊断 → 一键安装（全部），
      这一步要我自己点，你提醒我点，我点完告诉你。
      （选 B 的话换成 voice-local，~1.8GB 下载、占盘 ~7.6GB，要 6G+ 显存。）
  4.4 本地 ASR 模型 —— 只有 B 或 C 要。用 ears_model 工具：
      action=download tier=mid（228MB），下完 action=status 确认，再 action=use tier=mid。
      选 A 跳过。
  4.5 Playwright —— **不需要**，别装。

【5. 拉起语音链 + 自检】
  mouth_stack action=status（voxd 8767 + 适配器 8770），不在就 action=start，等 10 秒再 status。
  再 mouth_diagnose 和 ears_diagnose。有问题把诊断输出原文贴给我，不要改代码。

【6. SnowLuma 连接（不配收不到任何 QQ 消息）】
先跑：netstat -ano | findstr "3000 3001"
- 没输出 → 告诉我「SnowLuma 没在监听」，然后停下等我。我自己装、自己扫码，
  **你不许替我装、不许代扫码**（EULA §5.4 禁止）。
- 有输出 → 你自己去摸 token 写进配置，不要问我：
  扫 %USERPROFILE% 下的 onebot_*.json，读 http 端口、ws 端口、access_token，
  写进 <安装路径>\config.json 的 snowluma 段（wsUrl / httpUrl / accessToken，
  并确认 followDiscoveredEndpoint 是 true），
  同时写进 %USERPROFILE%\.dsh\fish-mouth\config.json 的 snowlumaToken。
  写完告诉我「连接信息已自动写入」，把 wsUrl/httpUrl 给我看一眼（token 不要贴）。

【7. 抖音插件初始化（可选，但默认做）】
抖音是「她自己刷抖音」那条线，不配也能用，配了才有。
  7.1 补丁确认见上面【2】。
  7.2 写 <抖音插件目录>\state\video-policy.json（目录不存在就建）：
      {"version":1,"timeZone":"Asia/Shanghai","enabled":true,
       "windows":["00:00-24:00"],"dailyMinutes":60,"dailyRequests":120,
       "scheduleDriven":true}
      scheduleDriven=true = 跟日程插件当天生成的日程走（确定性抽签，同一天固定）。
      dailyMinutes/dailyRequests 是每日上限，别调大：实测 15 分钟 61 次请求就触发抖音安全验证。
  7.3 同目录 state\share-policy.json：
      {"version":1,"enabled":true,"dailyLimit":5}
      （0–50，两次分享强制隔 2 小时，只发给许可名单里的人。）
  7.4 在安装路径跑 node scripts/build-bridge-db.mjs
      把 SnowLuma 的 QQ 消息导进 ~/.dsh/douyin-browser/qq-bridge（默认只导群聊，
      要私聊加 --include-private，只要最近 N 天加 --since-days N）。
      找不到 SnowLuma 消息库就跳过并告诉我，别自己去别处翻数据库。
  7.5 在安装路径跑 node scripts/sync-persona.mjs
      把 QQ 人格卡的手编区合进抖音的 role-card.md（生成区不动）。
      --check 只看不写，--restore 回滚。报「找不到 QQ 人格原件」就跳过并告诉我。
  7.6 可选（只有耳朵配好了才做）：抖音插件目录 media\.env 写
      DOUYIN_MEDIA_WHISPER_URL=http://127.0.0.1:8771/v1/audio/transcriptions
      media\settings.local.json 写 {"enabled":true,"backend":"local-whisper"}
      并确认 ~/.dsh/fish-ears/config.json 的 serverEnabled=true、serverPort=8771。
  7.7 登录只能我本人做：你调 douyin_open，会弹专用 Edge 窗口，我自己扫码。
      不许替我登录、不许代扫码、不许读我的抖音账号或 Cookie。
      我登录完你调 douyin_status 确认页面在抖音且已登录。
  7.8 许可好友只能我在 设置 → 抖音 → 好友互动 里自己勾，
      你不许去改 state\chat-policy.json 的 allowlist（条目要身份核对证据，编的会被拒）。
  7.9 只读验证：douyin_video_limits_status / douyin_status / douyin_watch_status。
      报错就贴原文，不要改代码、不要重试到触发安全验证。

【8. 验证】
让我去群里 @ 她，或者私聊发一句。有反应进第 9 步；
没反应先看 设置 → SurfCore → 控制台 有没有「未连接」，把报错原文贴给我。
语音也验一下：让我发一条语音，看耳朵能不能转写；再让她回一条，看嘴能不能出声。

【9. 收尾】
说一句「全部配完了」，然后**明确告诉我只剩这三件事要我自己做**：
  1. QQ 扫码（如果第 6 步 SnowLuma 还没登录）：在 SnowLuma 界面里扫码登录。
  2. B站扫码：DSH → 设置 → SurfCore → B站 → 扫码登录。
     不接 B站 也没有 B站 相关功能，其它照常。
  3. 抖音扫码 + 许可好友（第 7.7 / 7.8 步）：Edge 窗口里登录抖音；
     要开私信自动回复再自己去设置里勾许可。
除了这三件，其它都配好了。不要再列一堆可选项给我。

【约束】
- 不要把 SnowLuma 打包、安装、自动登录或代扫码（EULA §5.4 禁止）
- 不要覆盖我已存在的 config.json 字段，只填我明确给过的值；改前先备份
- 不要 commit / push，不要动其它 profile
- 我标了「跳过」的就是跳过，不要自己编替代值
- 不要照抄文档示例里的任何号码，只用我亲口给你的
```

---

## 一行命令版（如果不想分步执行）

```
powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/751969653/dsh-surfcore/main/scripts/bootstrap.ps1 | iex"
```

跑完同样要走上面的流程：**重启 DSH → 把清单贴回来 → 第二遍**。

## 这张图记住就行

```
第一遍：问 A1–A4 → 装 12 个插件 → clone SurfCore → npm install
        → setup-dsh → 打两套补丁 → 写 config.json → 吐「需要你填的东西」→ 停
                              ↓
        你自己：完全退出 DSH 再打开 + 把清单里空着的填上
                              ↓
第二遍：贴清单 → 核 MCP/补丁 → 写 4 个配置 → 装 ffmpeg/Python/语音包/模型
        → 拉起语音链 → 摸 SnowLuma token → 抖音初始化 → 群里 @ 她验证
                              ↓
        你自己：QQ 扫码（如需）+ B站 扫码（可选）+ 抖音扫码（可选）
```

## 没有 git 怎么办

第 2 步改成下载 zip：

```
https://github.com/751969653/dsh-surfcore/archive/refs/heads/main.zip
```

解压到 A1 给的目录，从 `npm install` 继续。（zip 里没有 `.git`，
以后没法 `git pull` 升级，只能重新下 zip 覆盖。）

## 常见失败对照

| 症状 | 原因 | 怎么办 |
| --- | --- | --- |
| `Cannot find module '@deepseek-ai/schemastery'` | 先跑 `setup-dsh.mjs` 后跑 `npm install`，顺序反了 | 重跑 `npm install`，再重跑 `setup-dsh.mjs`，再重启 DSH |
| `cannot resolve profile bundle` | bundle 接进去了但没装依赖 | 跑一次 `npm install`，再重启 DSH |
| 插件装上了但设置里没有对应页面 | 没重启 DSH，或 bundle 的 `enabled=false` | 重启 DSH；用 `list_bundles` 看 enabled |
| 补丁打不上（对不上） | 那个包的版本变了 | 回第 1 步确认版本号是 pin 死的那串 |
| 白名单填了还是不理我 | 填的是昵称不是 QQ 号，或群里没勾 | 私聊用 QQ 号；群要填群号 |
| 连不上 QQ，控制台显示「未连接」 | SnowLuma 没开，或 wsUrl/token 填错 | 确认 3000/3001 在监听；再核对 设置 → SurfCore → 连接 |
| 重启后设置页白屏 | 端口变了，Cookie 绑的是旧 host:port | 关掉 DSH 重开；或用 `start-with-dsh-port.bat` 启动 |
| `npm install` 报 EPERM / 拒绝访问 | 装到了 `C:\Program Files` 下面 | 换个普通目录重来（见 A1），别用管理员权限硬装 |
| 第二遍里「6 个 MCP 缺了几个」 | 重启前 setup-dsh 没跑成功，或没真正退出进程 | 回第一遍第 3 步重跑，再彻底重启一次 |
| 嘴不出声 | voxd 没起、Breeze key 错、或代理不通 | `mouth_stack action=status` → `action=start`；`mouth_diagnose` |
| 耳朵转写失败 | 没装 ffmpeg，或本地模型没下 | `ffmpeg -version`；`ears_model action=status`；`ears_diagnose` |
| 选了 B 但本地 TTS 跑不动 | 显存不够 6G，或没装 Python | 改回 A 或 C；`nvidia-smi` 确认显存 |
