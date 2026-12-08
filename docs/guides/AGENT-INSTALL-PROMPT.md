# 给 DSH 的安装指令（复制整段）

> 用法：**分两遍贴**，中间要你自己动手重启一次 DSH。
>
> | | 贴什么 | 之后 |
> | --- | --- | --- |
> | 第一遍 | 下面「第一遍」代码块 | AI 装完会吐一张交接单，然后停住 |
> | 中间 | 不用贴 | **你自己完全退出 DSH 再打开** |
> | 第二遍 | 新开一个对话，贴「第二遍」代码块 + 交接单 | 配 SnowLuma、验证、列可选项 |
>
> 为什么要断一次：装完必须重启 DSH，而重启会把正在跑的那个对话打断；重启之后
> 新插件和新 MCP 才真正加载，SnowLuma 连接和一键安装才有东西可配。

---

## 第一遍：只装

```
帮我在这台 Windows 机器上安装 SurfCore（一个 QQ × B站 的 DSH 插件）。
按顺序做，每步结束报告结果；任何一步失败就停下来告诉我原因，不要自己猜着改。

【这一遍只做「装」。装完就停，不要往下配任何东西。】

【开工前：先弹窗问我，问完再动手】
用 ask_user_question 一次把下面 3 条问完（别一条一条挤牙膏），
把答案复述一遍让我核对，我确认了才开始第 0 步。

  A1. 装到哪个目录？
      默认 %USERPROFILE%\dsh-surfcore，也可以让我填别的盘。
      注意：路径有空格/中文都行（命令里加引号）；
      **不要装到 C:\Program Files 下面**，那里要管理员权限，后面每步都得提权。
  A2. 我的 QQ 号是多少？（纯数字，写进 ownerQQ）
  A3. 要放行哪些群？（群号，可多个，也可以一个都不放行）
      **白名单为空 = 谁都不响应，不是全放行。**

  A 类没答完不许开工，不许拿默认值自己编。
  （工具列表里没有 ask_user_question 的话，就用文字把这 3 条一次列出来问我，
    效果一样，不要跳过这一步。）

  这一遍只问这三条。SnowLuma 连接、语音包、桌宠、B站、生图 key 都是下一遍的事，
  装的过程中一条都不要问。

【0. 检查环境，缺什么先告诉我，别急着装】
- node -v          需要 >= 22.13
- git --version    没有的话改用 zip 方案（见第 2 步备选）
- 确认 DSH 版本是 0.2.1-rc.2 或更新（设置 → 关于）
（不查 SnowLuma，它属于下一遍。）

【1. 拉代码】到 A1 里我给的目录
cd <A1 的父目录>
git clone --depth 1 https://github.com/751969653/dsh-surfcore.git <A1 的目录名>
cd <A1 的目录名>
（已经有目录就 git pull --ff-only）
记下这个目录的绝对路径，后面都用它。

【2. 装依赖】
npm install
失败的话先执行 npm config set registry https://registry.npmmirror.com 再重试一次

【3. 装进 DSH】
node scripts/setup-dsh.mjs
注意：不要给它加 profile 参数，它自己判断。把输出里 "使用 profile" 或写入的 profile 路径记下来。

【4. 自检，把结果贴给我】
node scripts/test-version.mjs
node scripts/detect-profile.mjs
然后读取 %USERPROFILE%\.dsh\profiles\<上一步的 profile>\package.json，
确认 dsh.profile.bundles 里有 "surfcore"。

【5. 吐交接单，然后这一遍结束】
装到这里你的活就干完了。不要再往下配任何东西。

按这个格式输出一张交接单，每项填真实值，查不到就写「查不到」并说明原因，不许编：

  ┌─────────────── 交接单 ───────────────
  │ 安装路径      : <绝对路径>
  │ profile 名    : <第3步输出里的>
  │ ownerQQ       : <数字>
  │ allow.private : <数组>
  │ allow.groups  : <数组>
  │ 11 个插件     : <全部 enabled=true / 列出没装上的>
  │ 6 个 MCP      : <setup-dsh 写进去的几个>
  │ 补丁          : <全部就绪 / 列出对不上的>
  │ config.json   : <3 处已填 / 哪处没填>
  │ Node 版本     : <node -v>
  │ 失败步骤      : <无 / 第几步 + 报错原文>
  └──────────────────────────────────────

然后明确告诉我这三件事：
1. 「第一遍装完了，现在需要你手动做一件事：**完全退出 DSH 再重新打开**
   （关掉进程重开，不是刷新页面）。不重启的话新插件和新 MCP 都不会加载。」
2. 「重启之后**新开一个对话**，把这张交接单和《第二遍：只配》那段一起贴进去。」
3. 「这一遍到此为止，剩下的配置在第二遍里。」

不要在这一遍里：重启 DSH、点设置页、配 SnowLuma、问我要语音包/桌宠/B站/生图 key。

【约束】
- 不要把 SnowLuma 打包、安装、自动登录或代扫码（EULA §5.4 禁止）
- 不要改任何已存在的 config.json 字段，不要覆盖我的配置
- 不要 commit / push 任何东西，只做安装
- 不要动 %USERPROFILE%\.dsh 里其它 profile
- 不要照抄文档示例里的任何号码，只用我亲口给你的

【如果失败，按这个格式回报】
1. 卡在第几步
2. 完整报错原文
3. node -v 的输出
4. node scripts/detect-profile.mjs 的输出
5. %USERPROFILE%\.dsh\surfcore\plugin.log 的最后 10 行
```

**然后你自己做：完全退出 DSH，再重新打开。**（关进程，不是刷页面。）

---

## 第二遍：只配

新开一个对话，贴下面这段，并把第一遍吐出来的交接单放在最上面。

```
这是第二遍。第一遍已经装好了，DSH 也已经重启过。

<在这里粘贴第一遍吐出来的交接单>

【1. 确认重启后东西真的加载了】
先核对交接单里的值跟我机器对得上，对不上就停下来问我，别猜。

读 %USERPROFILE%\.dsh\profiles\<交接单的 profile>\cordis.patch.yml，
确认这 6 个 MCP 都在：
  mcp-snowluma / mcp-snowluma-host / mcp-web-search-safe
  mcp-bili-inbox / mcp-qq-meme / mcp-self

再读同目录 package.json，确认 bundles 里有 "surfcore" 且 enabled=true。
缺哪个就列出来告诉我，不要自己补、不要重跑 setup-dsh 覆盖。

【2. 确认补丁还在】
在安装路径下：node patches/apply-patches.mjs --check
必须输出「全部就绪」。被冲掉了就跑一次不带 --check 的，再 --check 确认。

【3. 一键安装（我自己点，你等）】
提醒我：设置 → SurfCore → 诊断 → 点「一键安装（全部）」。
我点完告诉你，你再往下。

【4. SnowLuma 连接（不配收不到任何 QQ 消息）】
先跑：netstat -ano | findstr "3000 3001"
- 没输出 → 告诉我「SnowLuma 没在监听」，然后停下等我。我自己装、自己扫码，
  **你不许替我装、不许代扫码**（EULA §5.4 禁止）。
- 有输出 → 让我去 设置 → SurfCore → 连接 填 wsUrl / httpUrl / accessToken。
  提醒我 HTTP 和 WS 的端口、令牌可能是两个不同的值，以 SnowLuma 界面为准。
我填完告诉你，你再往下。

【5. 验证】
让我去群里 @ 她。
有反应就进第 6 步；没反应就看 设置 → SurfCore → 控制台 有没有「未连接」，
把控制台报错原文贴给我。

【6. 把可选项列给我，然后结束】
这 6 条现在一条都不要替我配，只列出来：
  C1 人格卡/角色名  C2 语音包  C3 桌宠
  C4 接 B站  C5 生图 key  C6 语音合成（voxd + Breeze key）
然后说一句「全部配完了」，结束。

【约束】
- 不要把 SnowLuma 打包、安装、自动登录或代扫码
- 不要覆盖我已存在的 config.json 字段
- 不要 commit / push，不要动其它 profile
- 不要照抄文档示例里的任何号码，只用我亲口给你的
```

---

## 一行命令版（如果不想分步执行）

```
powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/751969653/dsh-surfcore/main/scripts/bootstrap.ps1 | iex"
```

跑完同样要走上面的流程：**重启 DSH → 新开对话 → 第二遍**。

## 这张图记住就行

```
第一遍：git clone → npm install → node scripts/setup-dsh.mjs → 吐交接单 → 停
                              ↓
        你自己：完全退出 DSH 再打开
                              ↓
第二遍：贴交接单 → 核 MCP/补丁 → 一键安装（全部）→ 填 SnowLuma → 群里 @ 她
                              ↓
        可选：角色名 / 语音包 / 桌宠 / B站 / 生图 / 语音合成
```
