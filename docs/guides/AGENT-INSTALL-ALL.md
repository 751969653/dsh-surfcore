# 装一整套「大肥鱼」（给 AI 执行的清单）

> **这份文档是给 AI 看的，不是给人看的。**
> 分**两遍**做，中间要重启一次 DSH：

| | 做什么 | 谁动手 |
| --- | --- | --- |
| **第一遍** | 问 A 类 4 条 → 装 12 个插件（含抖音）+ SurfCore + 补丁 → 写基础配置 → **输出一张「需要你填的东西」清单** → **提一句可选增强（3 条，正文，不装）** → 停 | 把「第一遍」整段贴给 AI |
| **中间** | 完全退出 DSH 再打开；同时把清单里空着的几项填上 | 你自己 |
| **第二遍** | 把填好的清单贴回去 → 写配置 → 装运行时 → 验证 → 剩下去设置里扫码 | 同一个对话继续，贴「第二遍」+ 填好的清单 |

## 怎么用这份文档

**最省事的用法**：不用整段复制，直接把这一句发给 DSH：

> 读一下 https://raw.githubusercontent.com/751969653/dsh-surfcore/main/docs/guides/AGENT-INSTALL-ALL.md ，按里面「第一遍」那段帮我装。

它会自己去读、自己按步骤做。装完给你清单，你重启 DSH、填完清单，
再让它读同一份文档的「第二遍」那段继续。

**为什么是 `raw.githubusercontent.com` 不是 `github.com/.../blob/...`**：
后者是 GitHub 的 HTML 页面，AI 抓下来是一整页网页（导航、侧栏、按钮文字全混在正文里），
容易抓残、也浪费上下文；前者就是这份 markdown 的原文，干净、短、能直接照做。
两个地址是同一份文件。

**如果 AI 抓不动那个链接**（网络不通、或者工具限制）：用浏览器打开它，
`Ctrl+A` 全选、复制，把整段贴进对话，效果完全一样。

**如果你想自己动手、不让 AI 代劳**：下面每一节都写清了命令和预期输出，
照着敲就行，跳过「弹窗问 4 条」那一节，自己回答那 4 个问题即可。

**为什么不一遍做完**：装完必须重启 DSH，而重启会把正在跑的那个对话打断；
重启之后新插件和新 MCP 才真正加载，配置写进去才有东西可读。
硬塞进一个对话里，AI 只能对着还没生效的环境瞎配，配完还得重来。

**为什么要输出一张清单**：有些东西只有你知道（QQ 号、key、群号），AI 拿不到。
与其一条一条挤牙膏地问，不如装完一次性把**它拿不到的全部列出来**，
你在重启的那几分钟里顺手填完，第二遍贴回去就齐了。

---

## 第一遍：只装 + 出清单（把下面整段贴给 AI）

```
帮我在这台 Windows 机器上装一整套 QQ 陪伴 AI（代号「大肥鱼」）。
这是 12 个第三方插件 + 1 个主程序 SurfCore 的组合（第 12 个是抖音插件，可选但默认装）。

【这一遍只做「装」和「列清单」，最后再提一句可选增强。装完把清单给我、提完那 3 条，然后停，不要往下配任何东西。】

规则：
- **动手之前先用 ask_user_question 弹窗把「开工前」那一节的 4 条问完。
  没答完不许开始装。**
- 严格按下面的顺序做，一步做完再下一步。
- 每步结束把结果说给我听（成功/失败 + 关键输出一行）。
- 任何一步失败就停下来，把完整报错原文贴给我，不要自己猜着改、不要换方案硬试。
- 不要执行 git commit / git push。
- 不要替我安装、自动登录或代扫码 SnowLuma（第三方专有程序，EULA §5.4 禁止代装）。
- 不要动 %USERPROFILE%\.dsh 里其它 profile 的任何东西。
- 除了下面明确要求改的 config.json 字段，不要覆盖我已有的配置。

==================== 开工前：弹窗问清楚 4 条 ====================

**这一步在动任何文件之前做。** 用 ask_user_question 工具问，一次把 4 条问完
（别挤牙膏、别一条一条问），把答案记下来，后面几步直接用。
问完把答案复述一遍让我核对，我确认了才开始第 0 步。
（如果你的工具列表里没有 ask_user_question，就直接用文字把这 4 条一次列出来问我，
效果一样，不要跳过。）

必须问、不答不动手的：

  A1. 装到哪个目录？
      默认：%USERPROFILE%\dsh-surfcore（即 C:\Users\<我的用户名>\dsh-surfcore）
      也可以让我填别的盘，比如 D:\dsh-surfcore
      说清楚两点：
        · 路径里有空格、有中文都没问题，程序都按引号处理了；
        · **不要装到 C:\Program Files 下面** —— 那里要管理员权限，
          DSH 升级时还可能动到，后面每一步都得提权，很麻烦。

  A2. 我的 QQ 号是多少？（纯数字）
      这是「主人」的号，写进 config.json 的 ownerQQ。
      她的消息只认这个号，填错了她不认我。

  A3. 要放行哪些群？（群号，可以多个，也可以一个都不填）
      必须说清楚：**白名单为空 = 谁都不响应，不是全放行。**

  A4. 语音（说话和听写）要跑在哪？
      给三个选项，让我选一个：

      ┌──────┬──────────────────────────┬──────────────┬─────────────────────────┐
      │ 选项 │ 说话（TTS）              │ 听写（ASR）  │ 代价                    │
      ├──────┼──────────────────────────┼──────────────┼─────────────────────────┤
      │ A    │ Breeze 云端              │ 火山方舟云端 │ 下载 ~280MB，要 2 个 key │
      │ 全云端│                          │              │ **不要显卡**            │
      ├──────┼──────────────────────────┼──────────────┼─────────────────────────┤
      │ B    │ GPT-SoVITS 本地          │ sherpa 本地  │ 下载 ~1.8GB、占盘 ~7.6GB │
      │ 全本地│                          │              │ **要 NVIDIA 显卡 6G+**   │
      │      │                          │              │ 一个 key 都不要          │
      ├──────┼──────────────────────────┼──────────────┼─────────────────────────┤
      │ C    │ Breeze 云端              │ sherpa 本地  │ 下载 ~510MB，要 1 个 key │
      │ 混合  │                          │              │ 不要显卡                │
      └──────┴──────────────────────────┴──────────────┴─────────────────────────┘

      必须说清楚：
        · **没有 NVIDIA 显卡（6G 显存以上）就不能选 B**，本地 TTS 跑不动；
          听写是纯 CPU 的，跟显卡无关。
        · 选 B 的话，说话和听写都一个 key 都不用，全在本机算。
        · 选 A 或 C 才需要 Breeze key（`brz_` 开头，说话用）。
        · 选 A 才需要火山方舟 key（`ark-` 开头，听写用）；选 C 的听写在本机，不要它。
        · 语音包和模型都是第二遍才下载，现在只是定路线。

A1–A4 任何一条没答，就停在那里等，**不许拿默认值自己编**。

==================== 第 0 步：先检查环境 ====================

跑这几条，把结果贴给我：

  node -v
  git --version
  npx --version

再查 DSH 的版本（**这一条必须查，别跳过**）。二选一，用哪个都行：

  A) 还没 clone 仓库时，用这条（不依赖仓库，直接读 Windows 注册表）：
     (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq 'DeepSeek Harness' } | Select-Object -First 1).DisplayVersion

  B) 已经 clone 了仓库，用这个脚本（它还会自己比对最低版本）：
     node scripts/check-dsh-version.mjs

（B 找不到 DSH 时会明确说「没找到」，不会瞎猜；退出码 0 就是版本够。）

再查一下有没有 NVIDIA 显卡（A4 选 B 的话必须有）：

  nvidia-smi --query-gpu=name,memory.total --format=csv

要求：
- Node 必须 >= 22.13。低于这个版本就停下，告诉我先升级 Node。
- git 没有的话告诉我，我改用 zip 方案（见最后一节「没有 git 怎么办」）。
- DSH 版本要在 0.2.1-rc.2 或更新。用 A 的话你自己比一下；
  用 B 的话退出码 0 就是满足，非 0 就停下告诉我，把它的输出贴给我。
- 如果 A4 选了 B 但 nvidia-smi 报「不是内部或外部命令」或显存 < 6G，
  **停下来告诉我选不了 B，让我改 A 或 C**，不要硬装。

（这里**不查 SnowLuma**。它属于第二遍的事。）

==================== 第 1 步：装 12 个第三方插件 ====================

用你的 plugin_manager 工具，action=install_bundle，target 依次用下面这 12 个值。
**顺序不要改**（第 3、7、8、11 个后面要打补丁，补丁是按这些版本写的；
第 12 个抖音插件后面要单独打它自己的一套补丁）。

  1.  dsh-meme@0.1.86
  2.  dsh-memewiki@github:thawline/dsh-memewiki#588ec315a3c231e38e59ee00a79316d8eea2b3cb
  3.  dsh-feiyu-mood@0.9.6
  4.  dsh-breeze-claim@github:mi-tuan/dsh-breeze-claim#0180c8bc60af538965e7e842587884881d24e0a2
  5.  dsh-pet@0.4.13
  6.  billion-context@0.1.218
  7.  dsh-image-studio@github:aa1355721445-lgtm/dsh-image-studio#fbd8f662f29546c2574a21f8c17ae1bc68c9498a
  8.  dsh-daily-schedule@github:aa1355721445-lgtm/dsh-daily-schedule#eb6335a7e621add197c355ca4a48ea8231e3dcd3
  9.  dsh-fish-ears@github:751969653/dsh-fish-ears#e72312eab7db632cb488ad2cb1ca284ae7d34a2f
  10. dsh-fish-mouth@github:751969653/dsh-fish-mouth#f14c147510c535ed6c9f3332614e2250748412ec
  11. universal-body-clock@github:zxhahhhh/universal-body-clock#0d95a46bebee68840a2d01327b8948d3a211b6d8
  12. dsh-douyin-browser-local@github:LockyBee/dsh-douyin-agent#v1.5.0

注意事项：
- 12 个全部 pin 死在具体的版本号或 commit 上，不要「顺手升到最新」。
  第 3、7、8、11 个后面要打补丁，补丁是按这些版本写的，换版本会打不上。
  第 12 个抖音插件也一样，**必须 1.5.0 这个 tag**，它的补丁是按 1.5.0 写的。
- 如果某个包报「版本不满足 DSH 要求」，把报错原文贴给我，不要自己改版本号。
- 如果 plugin_manager 工具不在你的工具列表里：改成用 DSH 界面装（设置 → 插件 → 添加插件），
  或者让我手动装。做完告诉我你用了哪种方式。
- **如果 target 里带 `github:` 的那几个报「无法解析」/「unsupported spec」**：
  把 `包名@github:owner/repo#sha` 拆成不带别名再试一次，即 `github:owner/repo#sha`；
  还不行就试 `git+https://github.com/owner/repo.git#sha`。
  两种都失败就停下告诉我，别自己换版本。
- 装完用 plugin_manager action=list_bundles 确认这 12 个都在、且 enabled=true。
  有哪个 enabled=false，用 plugin_manager action=set_plugin target=<那个包名> enabled=true 打开它，
  再 list_bundles 确认。**不要靠重装来「修」enabled**，也不要往下走之前跳过这一步。
- **第 12 个抖音插件额外两条**（不满足就先别往下走）：
  · 它只能在 Windows 上跑，而且要本机装了 **Microsoft Edge**（它会驱动 Edge 打开抖音网页版）。
    先确认 `Test-Path "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"` 是 True
    （`(x86)` 必须用 `${...}` 包起来，写成 `$env:ProgramFiles(x86)` 会拼错路径）。
  · 装完先不要打开它、也不要启动任何自动观看/自动回复。它的设置和许可都在第 4 步之后的
    「抖音那一节」统一初始化，现在只要它在 list_bundles 里 enabled=true 就行。

==================== 第 2 步：装主程序 SurfCore ====================

用 A1 里我给的目录。如果那个目录不存在，先建父目录再 clone：

  cd <A1 的父目录>
  git clone --depth 1 https://github.com/751969653/dsh-surfcore.git <A1 的目录名>
  cd <A1 的目录>

举例（默认路径时）：
  cd $env:USERPROFILE
  git clone --depth 1 https://github.com/751969653/dsh-surfcore.git dsh-surfcore
  cd dsh-surfcore

然后装依赖：

  npm install

说明：
- 如果目录已经存在，用 git pull --ff-only，不要删了重来。
- npm install 如果因为网络失败，先执行
      npm config set registry https://registry.npmmirror.com
  再重试一次。
- npm install 会自动跑 postinstall（修补 @snowluma/sdk 的 ESM 打包 bug）。
  输出里出现 "[patch-snowluma] ... 合计 N 个文件" 就是正常的。
- **必须在这个仓库根目录做**，不要只把 plugins/surfcore 拷出去单独装 ——
  那个插件里有 27 处 ../../../src/*.js 的相对引用，离开仓库根就找不到模块。
- 装好之后**记住这个绝对路径**（后面所有 node scripts/... 都要在它下面跑）。

==================== 第 3 步：把它接进 DSH ====================

  node scripts/setup-dsh.mjs

它自己判断用哪个 profile，不要给它加参数。
它会做四件事：
  a) 把仓库里的 qq-chat / qq-chat-v2 两套 agent preset 装进去
  b) 往 profile 的 cordis.patch.yml 写 6 个 MCP server
  c) 把 surfcore 这个 bundle 接进 profile
  d) 尝试跑 dsh plugin install（**会自动去找 dsh 命令，不要求它在 PATH 里**）

**怎么算成功：退出码 0，且最后一行出现 "Done. Restart DSH"。**
两个都要满足。只有 "Done" 没有退出码 0，或者退出码 0 但没打出 "Done"，都算失败。

**关于第 d 步**：它自己会按「安装目录布局 → 注册表 InstallLocation → PATH」
依次找 dsh 命令，正常情况下你什么都不用配。三种走向：
  - 打出 `使用 dsh CLI: ...` 并 `OK` → 正常。
  - 打出 `未找到 dsh 命令，跳过自动安装（不视为失败）` → **这不是失败**，
    退出码仍然是 0，继续往下走。DSH 首次启动时会自己装。
  - 打出 `dsh plugin install 返回退出码 N` 并回滚 → 这才是真失败，
    把完整输出贴给我。

如果脚本确实找不到 dsh 命令、而你知道它装在哪（Windows 通常在
`<DSH 安装目录>\resources\runtime\cli\bin\dsh.cmd`），可以设环境变量 DSH_CLI 指过去再跑：
  $env:DSH_CLI = 'D:\Program Files\Deepseek Harness\resources\runtime\cli\bin\dsh.cmd'

**profile 名字记下来**：脚本输出里有一行
  profile: <名字>
直接就是 profile 名。下一行 `profile package.json ensured: ...\profiles\<名字>\package.json` 里也有。
把它记住，第 6 步和第 7 步要用。
（也可以单独跑 `node scripts/detect-profile.mjs`，它直接打印这个名字。）

==================== 第 4 步：打补丁（5 个通用 + 抖音 1 套） ====================

这是把对第三方插件包的本地改动补回去（因为 npm/dsh 重新解包会覆盖掉）。

【4A】通用 5 个补丁

**直接打，不要先 --check：**

  node patches/apply-patches.mjs

**怎么算成功：只看退出码。退出码 0 = 成功；非 0 = 失败。**
（不要只看最后一行，也不要把「可打补丁」「待处理」「跳过」当成通过。）
打完之后再跑一次确认：

  node patches/apply-patches.mjs --check

退出码 0 才算这步过了。如果退出码非 0，把**完整输出**贴给我，别自己改补丁。

输出里这几个词的意思（看词判断卡在哪）：
  - 「已打补丁」= 刚打上，成功
  - 「已就绪」  = 之前已经打过，正常
  - 「可打补丁」/「待处理」= 还没打。说明你刚才没跑不带 --check 的那次，
    或者补丁被重装依赖冲掉了。跑一次不带 --check 的。
  - 「跳过（这个包没装）」= 那个插件没装上。回第 1 步查，别往下走。
  - 「失败（上下文对不上）」= 那个包版本变了。停下来告诉我，不要自己改补丁。

补丁清单（给你理解用，不用你手动改）：
  - dsh-image-studio/lib/compose.js      指定服饰时，参考图里人物自带的衣服不许照搬
  - dsh-image-studio/lib/library.js      中文单字名判定收紧（防「锅」误命中「大锅」）
  - dsh-daily-schedule/lib/generate.js   日程生成重写（模型超时/丢 reasoning/补穿搭）
  - dsh-feiyu-mood/assets/widget.js      关掉右下角心情挂饰（原文件存为 .bak-disabled）
  - universal-body-clock/index.js        会话作用域 + 热重载容错

【4B】抖音插件的补丁（16 处 + 1 个新文件）

抖音那套补丁是单独一个脚本，**它自己会去找插件目录**，你不用给路径：

  node patches/douyin/apply.mjs

**怎么算成功：只看退出码 0，且最后一行是
「检查完成：已打 16 处，待打 0 处，异常 0 处。」**
（第一行会打印它找到的插件目录和版本，**版本必须是 1.5.0**；
如果打印的目录不是你第 1 步装的那个 profile，或者版本不是 1.5.0，停下来告诉我。）

打完后核对一次：

  node patches/douyin/apply.mjs --check

退出码 0 = 全都在。三种情况分别怎么办：
  - 「（已打过）」= 正常
  - 「（待打）」= 还没打，跑一次不带 --check 的
  - 「（对不上）」= 插件版本变了，停下来告诉我，**不要自己改补丁**
  - 退出码 2 + 「✗ 插件版本是 X，补丁只支持 1.5.0」= 装错版本了，卸掉重装 1.5.0，**不要用 --force**

它的参数（一般用不到，只在自动找不到时用）：
  --dir <插件目录>   手动指定插件目录（也可以用环境变量 DOUYIN_PLUGIN_DIR）
  --restore          把打过补丁的文件还原成 .orig 备份
  --force            版本对不上也硬打（**不要用**，会把文件改坏）

这套补丁补的是什么（给你理解用）：
  - 自主分享每日条数原来写死不能改，改成 0–50 可配，并加 2 小时最小间隔
  - 媒体转写支持指向外部服务（比如本机的耳朵），不再只能走它自带的云端
  - QQ 记忆库改成本机路径，和 SurfCore 用同一份
  - 共享记忆库默认路径改到 %USERPROFILE%\.dsh\douyin-browser\memory
  - 「允许观看」的时段可以跟着日程走（新增 watch-from-schedule.mjs）

注意：补丁是打在 profile 的 node_modules 上的。
以后每次重装依赖（npm install / dsh plugin install / 重装抖音插件）之后，
**这两套补丁都要重跑一次**。

==================== 第 5 步：写基础配置（只填 A 类答案） ====================

在仓库根目录：

  copy config.example.json config.json

然后用你打开文件的能力编辑 config.json，**只改下面 3 处**，其它键一律不要动：

  a) ownerQQ             → A2 里问到的我的 QQ 号（纯数字，不加引号）

  b) allow.private       → 允许她响应的私聊 QQ 号数组，先填 [A2 的 QQ 号]
     allow.groups        → A3 里我问到的群号数组；我说不放行任何群就填 []

  c) consoleToken        → 留空字符串 ""，第一次启动会自动生成到 state/console-token

snowluma 那一段**先保持 config.example.json 里的默认值不动**——
SnowLuma 的地址和令牌属于第二遍，现在不用问我也别猜。填错了反而连不上。

改完把 config.json 里 ownerQQ 和 allow 两段贴给我核对（其它字段不要贴）。
**不要在这里填任何我没给你的号码**，尤其是不要照抄文档示例里的数字。
**注意：白名单为空 = 谁都不响应，不是全放行。**

==================== 第 6 步：自检 ====================

  node scripts/test-version.mjs
  node scripts/detect-profile.mjs
  node scripts/check-dsh-version.mjs
  node patches/apply-patches.mjs --check
  node patches/douyin/apply.mjs --check

五条**退出码都是 0** 才算这一步过；任何一条非 0，把完整输出贴给我，别自己改。

然后读取 %USERPROFILE%\.dsh\profiles\<第3步的 profile>\package.json，
确认 dsh.profile.bundles 数组里有 "surfcore"。
再确认同一个文件里 dependencies 有 "surfcore" 且值是 link: 开头。

最后跑一遍仓库自带的自检套件（它会把上面这些再覆盖一遍，多花十几秒）：

   node scripts/test-audit.mjs

最后一行出现 `Audit suite: N/N scripts passed.` 才算过。

==================== 第 7 步：输出「需要你填的东西」+ 顺带提一句推荐 ====================

装的部分到此为止。**不要再往下做任何配置。**

这一步有两段，**两段都要做完**：先输出清单，再提一句推荐，最后才收尾。

现在把**你拿不到、只有我知道**的东西列成一张清单给我。

**格式硬要求（这一条最重要）：**
- **整张清单不要放进代码块、不要用 ``` 包起来**，用普通列表 / 引用块输出。
  代码块里的链接点不了，我要的是**能直接点开去生成 key**。
- 每个 key 都要写成 markdown 链接，格式 `[打开 xxx 生成页](https://...)`，
  **链接必须是完整的 https 地址，不要只写「去某某控制台」**。
- 每个 key 下面都要写清三行：**点哪去拿 / 长什么样 / 填不了怎么办**。
- 三处地址是固定的，直接用，不要自己编：
  · Breeze（说话）：https://breezeblue.ai/
  · 火山方舟（听写）：https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey
  · 生图 65535：https://my.65535.space/
- 不许留空、不许编造，也不许替我填默认值（除了最后那 6 项标了默认的）。
- 清单里**不要出现**我给你的 QQ 号以外的任何号码。

按下面的结构输出，**照抄字段名，但把代码块换成普通列表**：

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
>   - 填不了就写「跳过」，第二遍就只配听写、不出声
>   - 提示：Breeze 的接口在境外，配的时候需要本机代理（第二遍会自己探）
>
> - **火山方舟 API Key**（听写用，`ark-` 开头）：______
>   - 点这里拿 → [打开火山方舟 API Key 页](https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey)
>     （登录 → 选「API Key 管理」→ 新建；没有账号要先注册火山引擎）
>   - 长这样：`ark-` + 一长串 uuid 样式的字符
>   - 填不了就写「跳过」，第二遍就只听写不走云端、退本地
>
> - **生图 API Key**（`sk-` 开头）：______
>   - 点这里拿 → [打开 65535 控制台](https://my.65535.space/)（注册后进「令牌」页新建，
>     建议用「任务专用分组」的 Key；它只按成功出图扣费）
>   - 长这样：`sk-` + 一长串字符
>   - 填不了就写「跳过」，第二遍不配生图，其它功能不受影响
>   - 如果你不用 65535、想接别的 OpenAI 兼容生图接口，把那个接口的
>     Base URL 一起写在下面，第二遍按你给的填
>
> **不填就用默认，不用特意回我**
> - 生图 API 地址：`https://task-api-1-cn.65535.space`（大陆优化线路，不用代理）
> - 生图模型名：`gpt-image-2`
> - 她叫什么：小鱼
> - 你怎么称呼：主人
> - 人设：内置鲸鱼娘
> - 作息：默认模板

**规则：**
- 按 A4 的答案决定列哪几项：
  · 选 A（全云端）→ Breeze Key + 火山方舟 Key + 生图 Key
  · 选 B（全本地）→ **一个 key 都不列**，只列生图 Key
  · 选 C（混合）  → Breeze Key + 生图 Key，**不列火山方舟**
- 列完之后**再补一句**：「上面列出来的链接点开就能生成；拿不到的直接写「跳过」，不影响其它功能。」

==================== 清单之后：顺便提一句（正文，不要做成勾选项） ====================

**这一步在下面「收尾三件事」之前做完**，不要跳过。

这一遍的 12 个插件之外，还有几个是**通用增强**，跟「大肥鱼」没关系，
装不装都行。在清单之后用**一段正文**提一下，不要弹窗、不要做成勾选项、
不要等我回答就往下走。只提这 3 件事：

  · dsh-cost-meter —— 花多少钱。本会话成本、当日费用、历史记录、
    170+ 模型价格同步，还能查各家 Coding Plan 额度。接第三方 API 的人建议装。
  · dshmarket（插件市场）—— 可视化逛、搜、一键装社区插件。它实际是**两个包**
    （dshmarket + @deepseek-ai/dsh-experimental-plugin-market-bundle），
    装的时候两个都装，但只当成**一个**「插件市场」讲给我听。
  · dsh-game —— 陪玩，内置狼人杀（九位 AI 娘）和心跳文学部。**但要注意：npm 上
    叫 dsh-game 的那个是别人占位的空壳，装了没有任何作用，不要装它。**真东西是
    github.com/luckui/dsh-game，得 clone 下来用 pnpm 构建，一条命令装不上。
    所以这条**只提一句**「想玩的话我另外帮你从源码装」，**不要让我现在装**。

**其它任何插件都不要提**，包括但不限于浏览器、远程访问、画图、余额挂件、
豆包反代、免费额度渠道 —— 我没问就不要推荐。我想装会自己说。

==================== 收尾：明确告诉我这三件事 ====================

推荐说完之后，**明确告诉我这三件事，这一遍就结束**：

  1. 「第一遍装完了。现在你要做两件事，顺序随意：
     a) **完全退出 DSH 再重新打开**（关掉进程重开，不是刷新页面）；
     b) 把上面那张表里空着的几项填上。」
  2. 「填完把整张表贴回来，再贴一段《第二遍》的说明，我接着配。
     **不用新开对话，就在这个对话里继续。**」
  3. 「这一遍到此为止，我不再往下做。」

**不要在这一遍里**：重启 DSH（你重启不了，也别尝试）、点设置页、
配 SnowLuma、下载语音包/模型、问我要清单以外的东西。
```

---

## 中间：你自己做的两件事

1. **完全退出 DSH，再重新打开。**
   是关掉进程重开，不是刷新浏览器页面 —— 刷新不会重新加载 bundle 和 MCP。
   （任务栏图标也要退出；Windows 下托盘里可能还有残留。）

2. **把「需要你填的东西」那张表里空着的几项填上。**
   填不了的就写「跳过」，不影响其它功能。

---

## 第二遍：填配置 + 装运行时（同一个对话继续，贴填好的清单 + 下面整段）

```
这是第二遍。第一遍已经把 12 个插件和 SurfCore 装好了，DSH 也已经重启过。

我把填好的清单贴给你：

<在这里粘贴第一遍吐出来的整张表，把 ______ 换成真实值>

==================== 第 1 步：核对 ====================

先核对清单里的值跟我实际机器对得上，对不上就停下来问我，别猜。
特别确认：
- 安装路径那个目录真的存在，且下面有 config.json
- DSH 真的重启过了。**最可靠的判断：看你自己的工具列表**——
  如果里面有 `mcp__snowluma__`、`mcp__web-search-safe__` 这类开头的工具，
  说明 MCP 已经加载，重启成功。一个都没有就是没重启（或者重启失败），
  停下来让我重启，别自己去翻进程或文件时间。
- 再顺手看一眼 cordis.patch.yml 里这 6 个 MCP 都在（这是配置写对了的证据）
- 我标了「跳过」的项，就是真跳过，不要自己找替代值填上

6 个 MCP 是：
  mcp-snowluma / mcp-snowluma-host / mcp-web-search-safe
  mcp-bili-inbox / mcp-qq-meme / mcp-self

缺哪个就列出来告诉我缺什么，**不要自己补、不要重跑 setup-dsh 覆盖**。

==================== 第 2 步：确认补丁还在 ====================

在清单的安装路径下：

  node patches/apply-patches.mjs --check

看**最后一行**和**退出码**，不是看有没有「已就绪」：
- 退出码 0 + 最后一行「全部就绪」= 5 个补丁都在。这才是通过。
- 退出码 1 + 最后一行「N 个补丁还没打上」= 有补丁被冲掉了，
  跑一次不带 --check 的把它打回去，再 --check 一遍确认。
- 某行写「对不上」或「目标文件不存在」= 那个包没装上或版本不对，
  停下来告诉我，别自己改补丁。

（注意：「可打补丁」= 还没打，「已就绪」= 已经打好了。别把前者当成功。）

抖音那套补丁是另一个脚本，同一个路径下单独查一遍：

  node patches/douyin/apply.mjs --check

- 退出码 0 + 「检查完成：已打 16 处，待打 0 处，异常 0 处。」= 通过。
- 有「（待打）」→ 跑一次不带 --check 的，再 --check 确认。
- 有「（对不上）」→ 抖音插件版本不是 1.5.0，停下来告诉我，别自己改补丁脚本。
- 退出码 2 +「✗ 插件版本是 X，补丁只支持 1.5.0」→ 装错版本，卸掉重装 1.5.0。

==================== 第 3 步：写四个配置文件 ====================

用清单里的值，直接改文件。**每个文件改之前先备份成 .bak-<日期>。**

【3.1】<安装路径>\config.json —— 桥接层（QQ）
  这个第一遍已经填了 ownerQQ / allow，这步只补 SnowLuma 一段，
  等第 6 步我装好 SnowLuma 再填。现在跳过。

【3.2】%USERPROFILE%\.dsh\fish-mouth\config.json —— 嘴（TTS）
  如果清单里 Breeze Key 是「跳过」，跳过整个 3.2。
  否则把这几项改成：

    breezeApiKey : <清单里的 Breeze Key>
    breezeProxy  : <本机代理，见下面「自己探测」>
    voxdDir      : <第二遍第 4 步装完语音包后的实际目录>
    autoStartStack: true
    serverEnabled: true

  代理怎么探（不要问我）：读注册表
    HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings\ProxyServer
  拿不到就依次探 127.0.0.1:7897 / 7890 / 10808 / 10809，哪个通填哪个；
  全不通就留空（直连）。

【3.3】%USERPROFILE%\.dsh\fish-ears\config.json —— 耳朵（ASR）
  按清单里的语音路线写：

    · 选 A（全云端）：
        mode         : "cloud"
        cloudBaseUrl : "https://ark.cn-beijing.volces.com/api/v3"
        cloudApiKey  : <清单里的火山方舟 Key>
        cloudModel   : "doubao-seed-2-1-lite-260915"
        cloudAllowUpload: true
        quotaEnabled : true
        quotaDailyCalls: 100
        quotaOnExceed: "local"

    · 选 B（全本地）：
        mode         : "local"
        tier         : "mid"
        autoDownload : true
        （一个 key 都不写）

    · 选 C（混合）：
        mode         : "local"
        tier         : "mid"
        autoDownload : true
        cloudBaseUrl : "https://ark.cn-beijing.volces.com/api/v3"
        cloudApiKey  : ""      ← 不填，本机转写为主
        cloudFallbackLocal: true

  火山方舟的 baseUrl 和模型名是**固定的**，不用问我要。

【3.4】%USERPROFILE%\.dsh\image-studio\config.json —— 生图
  如果清单里生图 Key 是「跳过」，跳过整个 3.4。
  否则：

    api.provider : "65535-tasks"
    api.baseUrl  : <清单里的生图 API 地址，没填就用默认>
    api.apiKey   : <清单里的生图 Key>
    api.model    : <清单里的模型名，没填就用 gpt-image-2>
    api.resolution: "2k"
    api.defaultAspect: "3:4"
    vision.source: "dsh"
    vision.dshModel: <读 DSH 当前默认的多模态模型，别硬编码>

【3.5】她叫什么 / 称呼 / 人设 / 作息
  如果清单里这 4 项都是默认值，**这一步跳过**，不用改任何文件。
  如果改了：
    · 名字 → 写 %USERPROFILE%\.dsh\surfcore\characters\current.json 的 name
      （这个文件可能还不存在，存在才改；不存在就写 config.json 的 persona.name）
    · 称呼 → 写 persona 里的 ownerTitle 类字段（先 grep 确认字段名，别猜）
    · 人设 → 写 persona 的卡片文件（先读现有结构再改）
    · 作息 → 写 %USERPROFILE%\.dsh\daily-schedule\config.json
  改任何一个之前先备份，改完把 diff 给我看。

==================== 第 4 步：装运行时（缺什么装什么） ====================

**装之前先报一句「要装 X，约 Y MB，装在 Z」，然后直接装，不用等我点头。**
装完把结果说给我听。

【4.1】ffmpeg —— 耳朵的硬依赖，必须要
  先查：ffmpeg -version
  没有的话告诉我「需要你装 ffmpeg」，或者按下面的方式装：
    winget install --id Gyan.FFmpeg -e
  装完让 PATH 生效（可能要重开终端），再 ffmpeg -version 确认。

【4.2】Python 3.10+ —— 只有选了 A 或 C 才要（voxd 是 Python 服务）
  先查：python --version
  没有的话：winget install --id Python.Python.3.12 -e
  装完确认 python 和 pip 都在 PATH 里。

【4.3】语音包（voxd）—— 只有选了 A 或 C 才要
  用 SurfCore 自带的一键安装：
    设置 → SurfCore → 诊断 → 一键安装（全部）
  这一步要**我点**（是界面按钮），你提醒我点，我点完告诉你。
  它会下 voice-cloud 语音包（~280MB）到
    <A1 的安装路径>\state\voice-packs\voice-cloud
  （默认安装路径下就是 %USERPROFILE%\dsh-surfcore\state\voice-packs\voice-cloud）
  装完那个目录下应该有 .venv 和 config.toml。

  · 选 B（全本地）的话，这里换成下 voice-local（~1.8GB 下载、装完占盘 ~7.6GB），
    并确认显卡 ≥ 6G 显存。下完首次跑要 20~40 分钟。

【4.4】本地 ASR 模型 —— 只有选了 B 或 C 才要
  用耳朵自己的工具下，别手动下：
    调用 ears_model 工具，action=download，tier=mid（228MB）
    装完 action=status 确认已就绪，再 action=use tier=mid
  选 A 的话跳过这一步。

【4.5】Playwright —— 不需要
  这套东西的运行时**不用** Playwright，别装。

==================== 第 5 步：拉起语音链 + 自检 ====================

  调用 mouth_stack 工具，action=status
  · 两个进程都在（voxd 8767 + 适配器 8770）→ 好
  · 不在 → action=start，等 10 秒再 status

  然后 mouth_diagnose，确认 breeze key 认到了、能发 QQ。
  再 ears_diagnose，确认 ffmpeg 和模型都就绪。

  有问题就把诊断输出原文贴给我，不要自己改代码。

==================== 第 6 步：SnowLuma 连接（不配收不到任何 QQ 消息） ====================

先跑这条看它在不在：

  netstat -ano | findstr "3000 3001"

- **没有任何输出** → 告诉我「SnowLuma 没在监听」。
  然后停下来等我：我自己去装、自己去扫码登录。
  **你不许替我装 SnowLuma、不许代我扫码**（第三方专有程序，EULA §5.4 禁止）。
  我装好登录完告诉你，你再往下。
- **有输出（在监听）** → 你自己去摸 token 写进配置，不要问我：
    · 扫 %USERPROFILE% 下的 onebot_*.json（SnowLuma 的 OneBot 配置文件），
      读里面的 http 端口、ws 端口、access_token
    · 写进 <安装路径>\config.json 的 snowluma 段：
        wsUrl / httpUrl / accessToken
      再确认 followDiscoveredEndpoint 是 true
    · 同时写进 %USERPROFILE%\.dsh\fish-mouth\config.json 的 snowlumaToken
  写完告诉我「连接信息已自动写入」，把 wsUrl/httpUrl 给我看一眼（token 不要贴）。

==================== 第 7 步：抖音插件初始化（可选，但默认做） ====================

抖音插件是「她自己刷抖音、看得进去、记得住」的那一块，跟 QQ 陪伴是两条独立的线。
**不配也能用**（不装/不配就只是没有抖音功能），配了才需要下面这些。

【7.1】先确认第一遍打的抖音补丁还在
  在安装路径下：

    node patches/douyin/apply.mjs --check

  退出码 0、且每行都是「（已打过）」才算过。第一行会打印它找到的插件目录和版本
  （**版本必须是 1.5.0**）。有「（待打）」就跑一次不带 --check 的再检查。

【7.2】写视频策略（不用问我，直接用下面这套默认值）
  文件：<7.1 打印出来的插件目录>\state\video-policy.json
  （目录不存在就先建。这个文件是插件自己的设置，不属于我给你的清单。）

  {
    "version": 1,
    "timeZone": "Asia/Shanghai",
    "enabled": true,
    "windows": ["00:00-24:00"],
    "dailyMinutes": 60,
    "dailyRequests": 120,
    "scheduleDriven": true
  }

  · scheduleDriven: true —— 每天刷不刷、几点刷，跟着日程插件当天生成的日程走
    （上班日中午/晚上各一段、摸鱼和宅家多几段、外出只有晚上；按日期确定性抽签，
    同一天结果固定，不会一天一个样）。日程插件没装或这天没生成，就退回上面 windows。
  · 想固定时段：把 scheduleDriven 改成 false，再自己填 windows（"HH:MM-HH:MM"）。
  · dailyMinutes / dailyRequests 是**每日上限**，别往大了调：
    2026-12-09 实测 15 分钟、897 秒、61 次请求就触发了抖音的安全验证。

【7.3】写自主分享策略
  同目录 state\share-policy.json：

  {"version":1,"enabled":true,"dailyLimit":5}

  · dailyLimit 0–50，null = 不限（不建议）。两次分享之间强制隔 2 小时（补丁加的）。
  · 只有她「觉得这条值得转给谁」才会分享，且只发给许可名单里的人。

【7.4】QQ 记忆库（让她在抖音里记得 QQ 里聊过什么）
  在安装路径下：

    node scripts/build-bridge-db.mjs

  它会自己找 SnowLuma 的 data\<QQ号>\messages.db，导出到
    %USERPROFILE%\.dsh\douyin-browser\qq-bridge\state\bridge.db
  并在同目录写 config.yaml（memory.shared: true）。
  · 默认**只导群聊**；要连私聊一起导加 --include-private；只要最近 N 天加 --since-days N。
  · 找不到 SnowLuma 消息库就跳过这一步，告诉我「没找到 SnowLuma 消息库，QQ 记忆库没导」，
    **不要自己去别的地方翻数据库**。

【7.5】人格同步（让抖音里的她和 QQ 里是同一个人）
  在安装路径下：

    node scripts/sync-persona.mjs

  它把 QQ 侧人格卡的「手编区」（人设 + 认识的人 + 说话习惯）合进抖音的
    %USERPROFILE%\.dsh\douyin-browser\memory\persona\role-card.md
  生成区原样保留，不会覆盖插件自己写的部分。
  · --check 只预览不写；--restore 用 .bak 回滚。
  · 报「找不到 QQ 人格原件目录」就先跳过，告诉我，别自己编人格内容。

【7.6】可选：让她「听」得见抖音视频里的声音
  **只有第 3.3 步真的配好耳朵了才做**，没配就整段跳过。
  · 在插件目录 media\.env 里写一行：
      DOUYIN_MEDIA_WHISPER_URL=http://127.0.0.1:8771/v1/audio/transcriptions
  · 在 media\settings.local.json 里写：
      {"enabled":true,"backend":"local-whisper"}
  · 确认 %USERPROFILE%\.dsh\fish-ears\config.json 里 serverEnabled 是 true、serverPort 是 8771
  不配也能刷，只是她只能「看画面」不能「听声音」。

【7.7】登录抖音（这一步只能我本人做，你负责提醒）
  你调用 douyin_open 工具（等价于让我点 设置 → 抖音 → 「打开抖音」）。
  会弹出一个**专用的 Edge 窗口**，我在里面自己扫码 / 账号密码登录抖音网页版。
  · 登录态存在 %USERPROFILE%\.dsh\douyin-browser\cli-profile，以后不用重复登录。
  · **你不许替我登录、不许代扫码、不许去读我的抖音账号密码或 Cookie。**
  我登录完告诉你，你再调 douyin_status 确认页面已经在抖音且已登录。

【7.8】许可好友 / 群聊（只能我在设置页里勾，你不许自己写）
  抖音插件的私信自动回复默认**谁都不回**。要开的话我在 设置 → 抖音 → 好友互动 里：
    · 点「读取会话」拿到当前会话列表
    · 逐条核对「稳定身份」之后再勾许可的好友 / 群聊
    · 群聊还要填响应昵称（@ 到她才回）
  **不要直接去改 state\chat-policy.json 的 allowlist**：那些条目要带身份核对证据，
  编出来的条目会被插件拒绝，还可能让她认错人。

【7.9】验证（只读，不改任何东西）
    douyin_video_limits_status   → 今日额度、时段、scheduleDriven 生效没有
    douyin_status                → 当前页面、播放状态
    douyin_watch_status          → 自主观看总开关和今天已用
  都正常就告诉我「抖音这块配好了，登录和许可你自己点一下就行」。
  哪一项报错就把工具返回的原文贴给我，不要自己改代码、不要重试到触发安全验证。

==================== 第 8 步：验证 ====================

让我去群里 @ 她，或者私聊发一句。

- 有反应 → 进第 9 步。
- 没反应 → 先看 设置 → SurfCore → 控制台 有没有「未连接」，
  再核对接线里的地址和令牌，把控制台的报错原文贴给我。

语音也验一下：让我发一条语音给她，看耳朵能不能转写；
再让她回一条语音，看嘴能不能出声。哪边不行就把对应的 diagnose 输出贴给我。

==================== 第 9 步：收尾，告诉我只剩什么 ====================

配完说一句「全部配完了」，然后**明确告诉我只剩这三件事要我自己做**：

  1. **QQ 扫码**（如果第 6 步 SnowLuma 还没登录）：在 SnowLuma 界面里扫码登录。
  2. **B站扫码**：DSH → 设置 → SurfCore → B站 → 扫码登录。
     不接 B站 也没有 B站 相关功能，其它照常。
  3. **抖音扫码 + 许可好友**（第 7.7 / 7.8 步）：在弹出来的 Edge 窗口里登录抖音；
     想开私信自动回复的话，再在 设置 → 抖音 → 好友互动 里自己勾许可。

除了这三件，其它都配好了。不要再列一堆可选项给我。

==================== 约束（两遍通用） ====================

- 不要把 SnowLuma 打包、安装、自动登录或代扫码（EULA §5.4 禁止）
- 不要覆盖我已存在的 config.json 字段，只填我明确给过的值；改前先备份
- 不要 commit / push 任何东西，只做安装和配置
- 不要动 %USERPROFILE%\.dsh 里其它 profile
- 不要照抄文档示例里的任何号码，只用我亲口给你的
- 我标了「跳过」的，就是跳过，不要自己编替代值

==================== 如果失败，按这个格式回报 ====================

1. 卡在第几步
2. 完整报错原文（不要截断、不要改写）
3. node -v 的输出
4. node scripts/detect-profile.mjs 的输出
5. %USERPROFILE%\.dsh\surfcore\plugin.log 的最后 10 行

不要自己猜原因、不要换别的方案硬试。把上面的信息给我，我来判断。
```

---

## 关于「她叫什么名字」

这套东西不绑死任何名字。代码里所有需要「角色名」的地方（群里提到她就必回、
唤醒关键词、桌宠气泡去壳、自拍时去 image-studio 找哪个人物、设置页文案）
都统一从这两处读，按顺序取第一个非空的：

1. `%USERPROFILE%\.dsh\surfcore\characters\current.json` 的 `name`
   （设置页切角色时自动写；这是首选，切一次角色全套跟着变）
2. `%USERPROFILE%\.dsh\surfcore\config.json` 的 `persona.name`
3. 都没有 → 提示词里用「这个角色」泛称，自拍退回到 image-studio 里叫
   「小肥鱼」的人物（仅为兼容老配置的兜底，新装的不必管）

所以：想叫什么就在设置页把角色名改成什么，不用改代码。改完最好重启一次 DSH
（角色名有 1 秒缓存，重启最省心）。

另外，必回关键词和唤醒关键词里的**通用词**（「在吗」「DeepSeek」这类）
仍然在 设置 → SurfCore → 社交 里可编辑；角色名/别名是运行时自动并进去的，
不用你手填，也不会因为你把角色改成别的名字就失效。

---

## 没有 git 怎么办

第 2 步改成下载 zip：

```
https://github.com/751969653/dsh-surfcore/archive/refs/heads/main.zip
```

解压到 A1 给的目录（默认 `%USERPROFILE%\dsh-surfcore`），然后从第 2 步的
`npm install` 继续。
（注意：zip 里没有 `.git`，以后没法 `git pull` 升级，只能重新下 zip 覆盖。）

---

## 常见失败对照

| 症状 | 原因 | 怎么办 |
| --- | --- | --- |
| `Cannot find module '@deepseek-ai/schemastery'` | 先跑了 `setup-dsh.mjs` 后跑 `npm install`，顺序反了 | 重跑一次 `npm install`，再重跑 `setup-dsh.mjs`，再重启 DSH |
| `cannot resolve profile bundle` | bundle 接进去了但没装依赖 | 跑一次 `npm install`，再重启 DSH |
| 插件装上了但设置里没有对应页面 | 没重启 DSH，或 bundle 的 `enabled=false` | 重启 DSH；用 `list_bundles` 看 enabled |
| 补丁打不上（对不上） | 那个包的版本变了 | 回到第 1 步确认版本号是 pin 死的那串 |
| 抖音补丁「（对不上）」 | 抖音插件不是 1.5.0 | 卸掉重装 `dsh-douyin-browser-local@github:LockyBee/dsh-douyin-agent#v1.5.0` |
| 抖音刷着刷着要验证 | 触发了抖音风控 | 当天先停；把 `video-policy.json` 的 `dailyMinutes` 降到 10 左右，别调大 |
| `douyin_open` 不弹窗口 / 报 Edge 找不到 | 没装 Microsoft Edge | 装 Edge 再试；它只驱动 Edge，不支持 Chrome |
| 白名单填了还是不理我 | 填的是昵称不是 QQ 号，或群里没勾 | 私聊用 QQ 号；群要填群号 |
| 连不上 QQ，控制台显示「未连接」 | SnowLuma 没开，或 wsUrl/token 填错 | 先确认 3000/3001 在监听；再核对 设置 → SurfCore → 连接 里的地址和令牌 |
| 重启后设置页白屏 | 端口变了，Cookie 绑的是旧 host:port | 关掉 DSH 重开；或用 `start-with-dsh-port.bat` 启动 |
| 桌宠起不来 | 没选 electron.exe 或安装包 | 设置 → 桌宠 → 选目录；不想要就跳过 |
| `npm install` 报 EPERM / 拒绝访问 | 装到了 `C:\Program Files` 下面 | 换个普通目录重来（见 A1），别用管理员权限硬装 |
| 路径里有中文/空格后找不到模块 | 极少见，多半是没用引号 | 命令里路径一律加引号：`cd "D:\我的 项目\dsh-surfcore"` |
| 第二遍里「6 个 MCP 缺了几个」 | 重启前 setup-dsh 没跑成功，或重启没真正退出进程 | 回第一遍第 3 步重跑 `setup-dsh.mjs`，再彻底重启一次 |
| 嘴不出声 | voxd 没起、Breeze key 错、或代理不通 | `mouth_stack action=status` → `action=start`；`mouth_diagnose` 看 key 和代理 |
| 耳朵转写失败 | 没装 ffmpeg，或本地模型没下 | `ffmpeg -version`；`ears_model action=status`；`ears_diagnose` |
| 选了 B 但本地 TTS 跑不动 | 显卡显存不够 6G，或没装 Python | 改回 A 或 C；`nvidia-smi` 确认显存 |

---

## 这些插件分别是干什么的

| 插件 | 作用 |
| --- | --- |
| `surfcore`（主程序） | QQ ↔ DSH 桥接、B站、桌宠、记忆卡、语音链、控制台 |
| `dsh-meme` | 表情包：输入框一键发图、AI 学图、多图库 |
| `dsh-memewiki` | 梗百科 6792 条词库，遇到不懂的词自动查 |
| `dsh-feiyu-mood` | 心情系统：每轮自动判断情绪涨跌 |
| `dsh-breeze-claim` | BreezeBlue 每日免费积分一键领取 |
| `dsh-pet` | 桌面上的蓝色大肥鱼（会溜达、会碎碎念） |
| `billion-context` | 上下文压缩，长会话省 token |
| `dsh-image-studio` | 生图工作室：人物/服饰/场景/道具参考库 + 生图 API |
| `dsh-daily-schedule` | 每日日程：生成她这一天在干什么、穿什么，注入对话 |
| `dsh-fish-ears` | 耳朵：语音转写（本地离线 + 云端兜底 + B站视频音轨） |
| `dsh-fish-mouth` | 嘴巴：TTS 出声（需要 voxd + Breeze key，或本地语音包） |
| `universal-body-clock` | 身体：十二格、八维、欲望、情绪、距离 |
| `dsh-douyin-browser-local` | 抖音：她自己刷抖音（按日程）、看画面听声音、记得住，可选私信/分享 |

**可选前置**（不装也能用，装了才有对应功能）：

- `dsh-fish-ears` 需要 **ffmpeg**（唯一硬依赖）。第二遍第 4.1 步会装。
- `dsh-fish-mouth` 需要 **voxd**（本地 TTS 编排服务，Python）和 **Breeze API key**
  （`brz_` 开头）。选 B（全本地）则换成 GPT-SoVITS 本地引擎，一个 key 都不要。
- `dsh-image-studio` 需要自己的**生图 API key**（设置页里填）。
- `billion-context` 会替换默认的上下文压缩行为，属预期。
