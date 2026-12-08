# 装一整套「大肥鱼」（给 AI 执行的清单）

> **这份文档是给 AI 看的，不是给人看的。**
> 分**两遍对话**做，中间必须断一次：

| | 做什么 | 谁动手 |
| --- | --- | --- |
| **第一遍** | 只装：问 A 类 3 条 → 装完 → 吐一张交接单 → 结束 | 把「第一遍」整段贴给 AI |
| **中间** | 完全退出 DSH 再打开 | 你自己（AI 做不到） |
| **第二遍** | 只配：读交接单 → 核 B 类 → 配 SnowLuma → 验证 → 列 C 类 | 新开一个对话，贴「第二遍」+ 交接单 |

**为什么不一遍做完**：装完必须重启 DSH，而重启会把正在跑的那个对话打断；
重启之后新 preset 和 MCP 才真正加载，B 类（一键安装、SnowLuma 连接）才有东西可配。
硬塞进一个对话里，AI 只能对着还没生效的环境瞎配，配完还得重来。

---

## 第一遍：只装（把下面整段贴给 AI）

```
帮我在这台 Windows 机器上装一整套 QQ 陪伴 AI（代号「大肥鱼」）。
这是 11 个第三方插件 + 1 个主程序 SurfCore 的组合。

【这一遍只做「装」。装完就停，不要往下配任何东西。】
配置的事（SnowLuma 连接、语音包、桌宠、B站、生图 key）属于下一遍，
装的过程中一条都不要问我，也不要顺手替我配。

规则：
- **动手之前先用 ask_user_question 弹窗把「开工前」那一节的 A 类问题问完。
  A 类没答完不许开始装。**
- 严格按下面的顺序做，一步做完再下一步。
- 每步结束把结果说给我听（成功/失败 + 关键输出一行）。
- 任何一步失败就停下来，把完整报错原文贴给我，不要自己猜着改、不要换方案硬试。
- 不要执行 git commit / git push。
- 不要替我安装、自动登录或代扫码 SnowLuma（第三方专有程序，EULA §5.4 禁止代装）。
- 不要动 %USERPROFILE%\.dsh 里其它 profile 的任何东西。
- 除了下面明确要求改的 config.json 字段，不要覆盖我已有的配置。

==================== 开工前：弹窗问清楚 A 类 ====================

**这一步在动任何文件之前做。** 用 ask_user_question 工具问，一次把 A 类三条问完
（别挤牙膏、别一条一条问），把答案记下来，后面几步直接用。
问完把答案复述一遍让我核对，我确认了才开始第 0 步。
（如果你的工具列表里没有 ask_user_question，就直接用文字把这 3 条一次列出来问我，
效果一样，不要跳过。）

三类事情分清楚，**这一遍只管 A 类**：

  · A 类 = 安装之前必须确认的，不答不能动手（只有下面 3 条）
  · B 类 = 装完之后必须配的（下一遍，新对话里做）
  · C 类 = 可选项（下一遍，新对话里做）

必须问、不答不动手的（A 类）：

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

A 类任何一条没答，就停在那里等，**不许拿默认值自己编**。

==================== 第 0 步：先检查环境 ====================

跑这几条，把结果贴给我：

  node -v
  git --version
  npx --version

要求：
- Node 必须 >= 22.13。低于这个版本就停下，告诉我先升级 Node。
- git 没有的话告诉我，我改用 zip 方案（见最后一节「没有 git 怎么办」）。
- DSH 版本要在 0.2.1-rc.2 或更新（设置 → 关于 里能看到）。

（这里**不查 SnowLuma**。它属于下一遍的事。）

==================== 第 1 步：装 11 个第三方插件 ====================

用你的 plugin_manager 工具，action=install_bundle，target 依次用下面这 11 个值。
**顺序不要改**（第 7、8、11 个后面要打补丁，补丁是按这些版本写的）。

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

注意事项：
- 版本号是 pin 死的，不要「顺手升到最新」。第 7、8、11 个后面要打补丁，
  补丁是按这些版本写的，换版本会打不上。
- 如果某个包报「版本不满足 DSH 要求」，把报错原文贴给我，不要自己改版本号。
- 如果 plugin_manager 工具不在你的工具列表里：改成用 DSH 界面装（设置 → 插件 → 添加插件），
  或者让我手动装。做完告诉我你用了哪种方式。
- 装完用 plugin_manager action=list_bundles 确认这 11 个都在、且 enabled=true。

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
- 装好之后**记住这个绝对路径**（后面所有 node scripts/... 都要在它下面跑），
  最后要写进交接单给我。

==================== 第 3 步：把它接进 DSH ====================

  node scripts/setup-dsh.mjs

它自己判断用哪个 profile，不要给它加参数。
它会做四件事：
  a) 把仓库里的 qq-chat / qq-chat-v2 两套 agent preset 装进去
  b) 往 profile 的 cordis.patch.yml 写 6 个 MCP server
  c) 把 surfcore 这个 bundle 接进 profile
  d) 尝试跑 dsh plugin install

最后一行出现 "Done. Restart DSH" 就算成功。
把输出里提到的 profile 名字记下来，写进交接单。

==================== 第 4 步：打 5 个补丁 ====================

  node patches/apply-patches.mjs

这是把对第三方插件包的 5 处本地改动补回去（因为 npm/dsh 重新解包会覆盖掉）。
它会打印 5 行，每行是「已打补丁」或「已就绪」，最后一行 "全部就绪"。

先跑一次只检查不改文件：

  node patches/apply-patches.mjs --check

如果某一行显示「对不上」或「目标文件不存在」，把那一行贴给我 ——
说明那个包没装上，或者版本不对，回到第 1 步查。

补丁清单（给你理解用，不用你手动改）：
  - dsh-image-studio/lib/compose.js      指定服饰时，参考图里人物自带的衣服不许照搬
  - dsh-image-studio/lib/library.js      中文单字名判定收紧（防「锅」误命中「大锅」）
  - dsh-daily-schedule/lib/generate.js   日程生成重写（模型超时/丢 reasoning/补穿搭）
  - dsh-feiyu-mood/assets/widget.js      关掉右下角心情挂饰（原文件存为 .bak-disabled）
  - universal-body-clock/index.js        会话作用域 + 热重载容错

注意：补丁是打在 profile 的 node_modules 上的。
以后每次重装依赖（npm install / dsh plugin install）之后都要重跑一次这个脚本。

==================== 第 5 步：写配置（只填 A 类的答案） ====================

在仓库根目录：

  copy config.example.json config.json

然后用你打开文件的能力编辑 config.json，**只改下面这 3 处**，其它键一律不要动：

  a) ownerQQ             → A2 里问到的我的 QQ 号（纯数字，不加引号）

  b) allow.private       → 允许她响应的私聊 QQ 号数组，先填 [A2 的 QQ 号]
     allow.groups        → A3 里我问到的群号数组；我说不放行任何群就填 []

  c) consoleToken        → 留空字符串 ""，第一次启动会自动生成到 state/console-token

snowluma 那一段**先保持 config.example.json 里的默认值不动**——
SnowLuma 的地址和令牌属于 B 类，下一遍在设置页里填，现在不用问我也别猜。
填错了反而连不上。

改完把 config.json 里 ownerQQ 和 allow 两段贴给我核对（其它字段不要贴）。
**不要在这里填任何我没给你的号码**，尤其是不要照抄文档示例里的数字。
**注意：白名单为空 = 谁都不响应，不是全放行。**

==================== 第 6 步：自检 ====================

  node scripts/test-version.mjs
  node scripts/detect-profile.mjs

然后读取 %USERPROFILE%\.dsh\profiles\<第3步的 profile>\package.json，
确认 dsh.profile.bundles 数组里有 "surfcore"。
再确认同一个文件里 dependencies 有 "surfcore" 且值是 link: 开头。

==================== 第 7 步：吐交接单，然后结束 ====================

装的部分到此为止。**不要再往下做任何配置。**

按下面这个格式输出一张「交接单」，我要把它复制到下一个对话里用。
每一项都必须填真实值，查不到就写「查不到」并说明原因，不许留空、不许编：

  ┌─────────────── 交接单 ───────────────
  │ 安装路径      : <A1 的绝对路径>
  │ profile 名    : <第3步输出里的 profile>
  │ ownerQQ       : <数字>
  │ allow.private : <数组>
  │ allow.groups  : <数组>
  │ 11 个插件     : <全部 enabled=true / 列出没装上的>
  │ 6 个 MCP      : <setup-dsh 写进去的几个，列出来>
  │ 补丁          : <全部就绪 / 列出对不上的>
  │ config.json   : <3 处已填 / 有哪处没填>
  │ Node 版本     : <node -v 的输出>
  │ 失败步骤      : <无 / 第几步 + 报错原文>
  └──────────────────────────────────────

然后**明确告诉我这三件事，这一遍就结束**：

  1. 「第一遍装完了，现在需要你手动做一件事：**完全退出 DSH 再重新打开**
     （是关掉进程重开，不是刷新页面）。不重启的话新插件和新 MCP 都不会加载。」
  2. 「重启之后，**新开一个对话**，把这张交接单和《第二遍：只配》那段一起贴进去，
     那边会接着配 SnowLuma 和验证。」
  3. 「这一遍到此为止，我不再往下做。剩下的配置在第二遍里。」

**不要在这一遍里**：重启 DSH（你重启不了，也别尝试）、点设置页、
配 SnowLuma、问我要语音包/桌宠/B站/生图 key。这些全是第二遍的事。
```

---

## 中间：你自己做的一件事

**完全退出 DSH，再重新打开。**

是关掉进程重开，不是刷新浏览器页面 —— 刷新不会重新加载 bundle 和 MCP。
（任务栏图标也要退出；Windows 下托盘里可能还有残留。）

---

## 第二遍：只配（新开一个对话，贴交接单 + 下面整段）

```
这是第二遍。第一遍已经把 11 个插件和 SurfCore 装好了，DSH 也已经重启过。

我先把交接单贴给你：

<在这里粘贴第一遍吐出来的交接单>

==================== 第 1 步：确认重启后东西真的加载了 ====================

先核对交接单里的值跟我实际机器对得上，对不上就停下来问我，别猜。

然后读 %USERPROFILE%\.dsh\profiles\<交接单的 profile>\cordis.patch.yml，
确认下面 6 个 MCP server 都在：

  mcp-snowluma / mcp-snowluma-host / mcp-web-search-safe
  mcp-bili-inbox / mcp-qq-meme / mcp-self

再读同一个目录的 package.json，确认 dsh.profile.bundles 里有 "surfcore" 且 enabled=true。

缺哪个就列出来告诉我缺什么，**不要自己补、不要重跑 setup-dsh 覆盖**。

==================== 第 2 步：确认补丁还在 ====================

在交接单的安装路径下：

  node patches/apply-patches.mjs --check

输出必须是「全部就绪」。如果重启或重装依赖把补丁冲掉了，
跑一次不带 --check 的把它打回去，再 --check 一遍确认。

==================== 第 3 步：SurfCore 自己的设置界面 ====================

这一步需要我自己在 DSH 里点，你做不了：

  设置 → SurfCore → 诊断 → 点「一键安装（全部）」

它会装上 SurfCore 自己的设置页和控制台。
**告诉我什么时候点完了，我回来你再往下走。**

==================== 第 4 步：SnowLuma 连接（不配收不到任何 QQ 消息） ====================

先跑这条看它在不在：

  netstat -ano | findstr "3000 3001"

- **没有任何输出** → 告诉我「SnowLuma 没在监听」。
  然后停下来等我：我自己去装、自己去扫码登录。
  **你不许替我装 SnowLuma、不许代我扫码**（第三方专有程序，EULA §5.4 禁止）。
- **有输出（在监听）** → 让我去 设置 → SurfCore → 连接，
  填 wsUrl / httpUrl / accessToken 三个值。
  提醒我：HTTP 和 WS 的端口、令牌可能是两个不同的值，以 SnowLuma 界面上显示的为准。

我填完会告诉你，你再往下。

==================== 第 5 步：验证 ====================

让我去群里 @ 她。

- 有反应 → 装完了，进第 6 步。
- 没反应 → 先看 设置 → SurfCore → 控制台 有没有「未连接」，
  再核对接线里的地址和令牌，把控制台的报错原文贴给我。

==================== 第 6 步：把 C 类列给我，然后结束 ====================

这 6 条都是可选项，**现在一条都不要替我配**，只列给我，我自己按需来：

  C1. 人格卡 / 角色名（想让她叫别的名字再改，不改就用默认）
  C2. 语音包（几百 MB，下载慢，随时能补）
  C3. 桌宠（要我自己选 electron.exe 或安装包路径）
  C4. 接 B站（要扫码登录 B站 账号；不接就没有 B站 相关功能）
  C5. 生图 key（要接生图才填，在 设置 → 生图工作室 里）
  C6. 语音合成（要出声才配 voxd + Breeze key，见文末「可选前置」）

然后说一句「全部配完了」，这一遍结束。

==================== 约束（两遍通用） ====================

- 不要把 SnowLuma 打包、安装、自动登录或代扫码（EULA §5.4 禁止）
- 不要覆盖我已存在的 config.json 字段，只填我明确给过的值
- 不要 commit / push 任何东西，只做安装和配置
- 不要动 %USERPROFILE%\.dsh 里其它 profile
- 不要照抄文档示例里的任何号码，只用我亲口给你的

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
| 白名单填了还是不理我 | 填的是昵称不是 QQ 号，或群里没勾 | 私聊用 QQ 号；群要填群号 |
| 连不上 QQ，控制台显示「未连接」 | SnowLuma 没开，或 wsUrl/token 填错 | 先确认 3000/3001 在监听；再核对 设置 → SurfCore → 连接 里的地址和令牌 |
| 重启后设置页白屏 | 端口变了，Cookie 绑的是旧 host:port | 关掉 DSH 重开；或用 `start-with-dsh-port.bat` 启动 |
| 桌宠起不来 | 没选 electron.exe 或安装包 | 设置 → 桌宠 → 选目录；不想要就跳过 |
| `npm install` 报 EPERM / 拒绝访问 | 装到了 `C:\Program Files` 下面 | 换个普通目录重来（见 A1），别用管理员权限硬装 |
| 路径里有中文/空格后找不到模块 | 极少见，多半是没用引号 | 命令里路径一律加引号：`cd "D:\我的 项目\dsh-surfcore"` |
| 第二遍里「6 个 MCP 缺了几个」 | 重启前 setup-dsh 没跑成功，或重启没真正退出进程 | 回第一遍第 3 步重跑 `setup-dsh.mjs`，再彻底重启一次 |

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
| `dsh-fish-mouth` | 嘴巴：TTS 出声（需要自己准备 voxd + Breeze key） |
| `universal-body-clock` | 身体：十二格、八维、欲望、情绪、距离 |

**可选前置**（不装也能用，装了才有对应功能）：

- `dsh-fish-ears` 需要 **ffmpeg**（唯一硬依赖）。缺的话在 DSH 里说「帮我装一下 ffmpeg」。
- `dsh-fish-mouth` 需要 **voxd**（本地 TTS 服务，Python）和 **Breeze API key**（`brz_` 开头）。
  这两个都**不自带**，得自己准备；没有就跳过，其它功能不受影响。
- `dsh-image-studio` 需要自己的**生图 API key**（设置页里填）。
- `billion-context` 会替换默认的上下文压缩行为，属预期。
