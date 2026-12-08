# 给 DSH 的安装指令（复制整段）

> 用法：把下面代码块里的全部内容贴给你的 DSH，让它照着做。
> 它会先用弹窗问你三件装之前必须确认的事（装哪、你的 QQ 号、放行哪些群），
> 你答完它才开始装。SnowLuma、语音包、桌宠这些**装完才配**，装的时候不会来烦你。

```
帮我在这台 Windows 机器上安装 SurfCore（一个 QQ × B站 的 DSH 插件）。
按顺序做，每步结束报告结果；任何一步失败就停下来告诉我原因，不要自己猜着改。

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

  只问这三条。SnowLuma 连接、语音包、桌宠、B站、生图 key 都是装完再配的，
  属于 B/C 类，装的过程中一条都不要问。

【0. 检查环境，缺什么先告诉我，别急着装】
- node -v          需要 >= 22.13
- git --version    没有的话改用 zip 方案（见第 2 步备选）
- 确认 DSH 版本是 0.2.1-rc.2 或更新（设置 → 关于）
（不查 SnowLuma，它属于 B 类，装完再配。）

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

【5. 停在这里，剩下的必须我自己做，你不能代做】
装到这里你的活就干完了。按 B / C 两类列给我，别混在一起说：

B 类（装完必须配，不配跑不起来）：
- 完全退出 DSH 再打开（是重启进程，不是刷新页面）
- 设置 → SurfCore → 诊断 → 点「一键安装（全部）」
- 配 SnowLuma 连接：先 netstat -ano | findstr "3000 3001" 确认它在监听且登录了 QQ；
  没装就我自己装、我自己扫码（你不要替我装、不要代扫码）；
  然后在 设置 → SurfCore → 连接 里填 wsUrl / httpUrl / accessToken
- 去群里 @ 她 验证

C 类（可选项，想用再配，不配不影响其它功能）：
- 人格卡 / 角色名、语音包、桌宠、B站登录、生图 key、语音合成（voxd + Breeze key）
- 这 6 条装的时候一条都不要问我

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

## 附：一行命令版（如果 DSH 不方便分步执行）

```
powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/751969653/dsh-surfcore/main/scripts/bootstrap.ps1 | iex"
```

跑完同样要：**重启 DSH → 设置 → SurfCore → 诊断 → 一键安装（全部）**。

## 这张图记住就行

```
git clone → npm install → node scripts/setup-dsh.mjs
        ↓
   重启 DSH（必须）
        ↓
设置 → SurfCore → 诊断 → 一键安装（全部）→ 填 QQ / 勾群
        ↓
   群里 @ 她
```
