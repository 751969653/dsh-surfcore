# 文档索引（docs/README.md）

> 根目录只留 `README.md` / `README.en.md` / `RULES.md` / `AGENTS.md` 四个文档，其余全部在本目录下。
> 仓库目录结构与 `scripts/` 命名约定见 **[FOLDER_MAP.md](FOLDER_MAP.md)**。
>
> **状态标记**：✅ 仍然有效（按它做就对） · ⚠️ 部分过时（见备注）

---

## 想找什么 → 去哪看（先看这张表）

| 我想…… | 看这个 |
| --- | --- |
| 第一次装，从零开始 | [guides/INSTALL.md](guides/INSTALL.md) → [guides/DSH_SETUP.md](guides/DSH_SETUP.md) |
| 把仓库交给 AI 让它自己装 | [guides/AGENT-INSTALL-PROMPT.md](guides/AGENT-INSTALL-PROMPT.md) |
| 装完打不开 / 连不上 QQ | [guides/SNOWLUMA_TROUBLESHOOT.md](guides/SNOWLUMA_TROUBLESHOOT.md) |
| 搞懂整体架构 | [guides/ARCHITECTURE.md](guides/ARCHITECTURE.md)（总纲，先读这篇） |
| 搞懂全部配置项 / 状态文件 | [guides/DATA-AND-CONFIG.md](guides/DATA-AND-CONFIG.md) |
| 知道某个目录/脚本是干什么的 | [FOLDER_MAP.md](FOLDER_MAP.md) |
| 搞懂角色记得什么 / 怎么遗忘 | [guides/MEMORY_CARD.md](guides/MEMORY_CARD.md)、[guides/VECTOR_MEMORY.md](guides/VECTOR_MEMORY.md) |
| 多角色切换 / 人格卡怎么写 | [guides/CHARACTER_PERSONA.md](guides/CHARACTER_PERSONA.md) |
| 让 AI 知道一段对话什么时候该结束 | [guides/CONVERSATION_CLOSURE.md](guides/CONVERSATION_CLOSURE.md) |
| 桌宠怎么用 | [../plugins/surfcore/docs/PET.md](../plugins/surfcore/docs/PET.md) |
| 看 AI 烧了多少钱 / 计价口径 | [guides/TOKEN_USAGE_CONSOLE.md](guides/TOKEN_USAGE_CONSOLE.md)、[guides/BILLING.md](guides/BILLING.md) |
| 语音怎么出 / 语音包怎么装 | [guides/SUBSYSTEM-VOICE.md](guides/SUBSYSTEM-VOICE.md)、[VOICE-PACKS.md](VOICE-PACKS.md) |
| B站 功能怎么用 | [guides/SUBSYSTEM-BILI.md](guides/SUBSYSTEM-BILI.md) |
| 控制台界面怎么改 / 离线预览 | [guides/UI-AND-CONSOLE.md](guides/UI-AND-CONSOLE.md)、[guides/CONSOLE-UI-TESTING.md](guides/CONSOLE-UI-TESTING.md) |
| 权限边界与安全承诺 | [../RULES.md](../RULES.md)、[guides/BOUNDARIES.md](guides/BOUNDARIES.md)、[guides/SECURITY_BASELINE.md](guides/SECURITY_BASELINE.md) |
| 隐私：哪些数据会出机 | [guides/PRIVACY.md](guides/PRIVACY.md) |
| 升级 DSH 之后要复查什么 | [guides/VERSIONS.md](guides/VERSIONS.md)、[guides/DSH_020_ADAPTATION.md](guides/DSH_020_ADAPTATION.md) |

---

## 安装与运维（面向使用者）

| 文档 | 一句话说明 | 状态 |
| --- | --- | --- |
| [guides/INSTALL.md](guides/INSTALL.md) | **从零安装全流程**：环境检查 → clone → `npm install` → `setup-dsh.mjs` → 重启 DSH → 设置页一键安装 → 填配置 | ✅ 入口文档 |
| [guides/DSH_SETUP.md](guides/DSH_SETUP.md) | DSH 端安装细节：`qq-chat` / `qq-chat-v2` 两代 preset 与六个 MCP server 怎么挂到目标设备 | ✅ |
| [guides/AGENT-INSTALL-PROMPT.md](guides/AGENT-INSTALL-PROMPT.md) | **把安装工作交给 AI**：整段可复制的指令块 + 失败回报格式 + 约束清单 | ✅ |
| [guides/SNOWLUMA_TROUBLESHOOT.md](guides/SNOWLUMA_TROUBLESHOOT.md) | SnowLuma 连不上 / 收不到消息 / 端口漂移的排查顺序 | ✅ |
| [guides/FORCE_UPDATE_PROMPT.md](guides/FORCE_UPDATE_PROMPT.md) | 强制更新 / 覆盖安装的指令模板 | ✅ |
| [guides/VERSIONS.md](guides/VERSIONS.md) | 版本矩阵：本仓库版本 ↔ 目标 DSH 版本 ↔ 依赖版本 | ✅ 升级前必读 |
| [guides/DEV-TESTING.md](guides/DEV-TESTING.md) | 测试机怎么切通道、验收清单 | ✅ |
| [VOICE-PACKS.md](VOICE-PACKS.md) | 语音包：仓库、打包格式、安装与卸载、云端 key 与隐私 | ✅ |
| [FOLDER_MAP.md](FOLDER_MAP.md) | 每个目录 / 脚本干什么 | ✅ |

## 架构与模块（面向改代码的人）

> 这一组是**逐行读代码**写出来的：每条结论都带 `文件:行号`。与其它文档冲突时**以这一组为准**。
> 推荐入口：[guides/ARCHITECTURE.md](guides/ARCHITECTURE.md)（总纲）→ 按需分册。

| 文档 | 一句话说明 | 状态 |
| --- | --- | --- |
| [guides/ARCHITECTURE.md](guides/ARCHITECTURE.md) | **总纲**：进程/端口拓扑、五层代码分层、两个世界（QQ/B站）+ 三个共享引擎、6 条关键数据流、两套状态根、三份配置、安全模型、**启动/重启矩阵**、术语表 | ✅ 先读这篇 |
| [guides/MODULE-BRIDGE.md](guides/MODULE-BRIDGE.md) | **桥接内核逐段**（`src/bridge.js`）：启动序列、入站/出站全链路、会话与状态、控制台 API 分组、安全闸门、定时器、失败模式 | ✅ |
| [guides/MODULE-CORE-A.md](guides/MODULE-CORE-A.md) | **核心引擎 A**：记忆卡、角色人格、目的机制、对话收尾、每日额度、token 账本、价目表、管理员/自我/身份闸、分享范围 | ✅ |
| [guides/MODULE-CORE-B.md](guides/MODULE-CORE-B.md) | **核心引擎 B**：B站 API/记忆/动态/卡片、鱼群、表情语义、黑话、md→纯文本、转发展开、补历史、问候、SSRF 防护、联网搜索、DSH 客户端、语音内核、ACL | ✅ |
| [guides/MODULE-PLUGIN.md](guides/MODULE-PLUGIN.md) | **插件宿主**：装配顺序、配置模型（脱敏/原子写/备份保留）、设置页 API 动作面、B站 调度器、记忆与对齐、token 采集、扩展/平台接口、桥接自愈 | ✅ |
| [guides/UI-AND-CONSOLE.md](guides/UI-AND-CONSOLE.md) | **两套界面**：插件设置页 14 个标签逐页逐卡片（控件↔配置键↔API）、浏览器控制台 10 个页面 | ✅ |
| [guides/SUBSYSTEM-BILI.md](guides/SUBSYSTEM-BILI.md) | **B站 子系统**：账号与凭据、生物钟、内容生产/消费、CLI 命令与库、四本账额度、鱼群、脱敏、配置全解 | ✅ |
| [guides/SUBSYSTEM-VOICE.md](guides/SUBSYSTEM-VOICE.md) | **语音子系统**：三条链路（语音库/现场合成/语音包）、状态机、本地↔云端路由、合成契约、发送全链路、触发规则 | ✅ |
| [guides/SUBSYSTEM-PET.md](guides/SUBSYSTEM-PET.md) | **桌宠子系统**：拓扑、发现与鉴权、pet-api 端点、对话链路、事件队列、目的载体与互斥、语音与回音、专注模式 | ✅ |
| [guides/AGENT-TOOLS-AND-PRESETS.md](guides/AGENT-TOOLS-AND-PRESETS.md) | **工具面与 preset**：六个 MCP server、`qq_*` 工具全表与开关、权限与会话绑定、fail-closed 工具守卫、两代 preset、装配流程 | ✅ |
| [guides/DATA-AND-CONFIG.md](guides/DATA-AND-CONFIG.md) | **配置与数据**：三份配置逐段全解（含默认值/生效时机）、状态文件全表（谁写谁读/能不能删）、角色包结构、备份与迁移 | ✅ |
| [guides/DSH_020_ADAPTATION.md](guides/DSH_020_ADAPTATION.md) | **DSH 0.2.0 适配改动记录**：逐条列出为适配 0.2.0-rc.2 做的改动（现象/为什么必须改/证据/怎么验证） | ✅ 升级 DSH 前先读 |
| [ARCHITECTURE-DELTA-TOKEN.md](ARCHITECTURE-DELTA-TOKEN.md) | token 开销相关的架构差异说明 | ✅ |

## 功能说明（面向使用者）

| 文档 | 一句话说明 | 状态 |
| --- | --- | --- |
| [guides/MEMORY_CARD.md](guides/MEMORY_CARD.md) | **记忆卡**：衰减卡 vs 全量卡、重要度评分、「最初」30 天概率、清晰度/遗忘、容量告警、压缩、全量存档/召回、隐私 scope | ✅ |
| [guides/VECTOR_MEMORY.md](guides/VECTOR_MEMORY.md) | **向量记忆（独立系统）**：与叙事记忆并列、独立 JSONL/索引、三模型、检索打分与过滤、注入预算、失败降级/回滚 | ✅ |
| [guides/EMBEDDING_PACKS.md](guides/EMBEDDING_PACKS.md) | **Embedding 按需安装包**：模型/运行时/云端三类包、pack.json 契约、安装/校验/卸载、云端 key 与隐私 | ✅ |
| [guides/CHARACTER_PERSONA.md](guides/CHARACTER_PERSONA.md) | **角色人格系统**：每角色目录包（人格卡 + 记忆卡 + B站行为账本）、切换序列与隔离矩阵、12 槽自动存档/回档、旧数据迁移 | ✅ |
| [guides/CROSS_PLATFORM_IDENTITY.md](guides/CROSS_PLATFORM_IDENTITY.md) | **跨平台自我识别**：为什么转发记录会被说成 B站 内容、自我卡、标签与规则双写、隐私打码 | ✅ |
| [guides/PURPOSE_OUTREACH.md](guides/PURPOSE_OUTREACH.md) | **目的机制（主动找主人）**：从近期记忆提炼「目的」→ 定期搭话；载体 QQ / 桌宠、互斥与回落、排程与硬闸门、状态文件 | ✅ |
| [guides/CONVERSATION_CLOSURE.md](guides/CONVERSATION_CLOSURE.md) | **对话收尾判断**：六类信号 → continue/linger/close；`qq_close_conversation` 与 mark_read/潜水的边界、冷却与重开 | ✅ |
| [guides/TOKEN_USAGE_CONSOLE.md](guides/TOKEN_USAGE_CONSOLE.md) | 控制台「令牌与花费」看板：数据来源、计价口径（峰谷分时）、API、配置 | ✅ |
| [guides/BILLING.md](guides/BILLING.md) | 计费与额度账本说明 | ✅ |
| [../plugins/surfcore/docs/PET.md](../plugins/surfcore/docs/PET.md) | **桌宠栏目**：安装/启动、文本/语音对话、气泡与「回复」按钮、`pet-api` 本地令牌接口、数据位置与排障 | ✅ |

## 安全、隐私与规范

| 文档 | 一句话说明 | 状态 |
| --- | --- | --- |
| [guides/SECURITY_BASELINE.md](guides/SECURITY_BASELINE.md) | **安全基线与威胁模型**：威胁主体、已实现的边界（准入/工具面/出站/控制台/落盘/网络）、已知残余风险、改动检查单 | ✅ **改动安全相关代码前必读** |
| [guides/PRIVACY.md](guides/PRIVACY.md) | **隐私说明**：哪些数据留在本机、哪些会出机、脱敏规则、日志边界 | ✅ |
| [guides/PERMISSIONS.md](guides/PERMISSIONS.md) | **权限清单**：身份判定唯一来源、7 项主人特权、关系与称呼不参与授权、变更检查单 | ✅ |
| [guides/BOUNDARIES.md](guides/BOUNDARIES.md) | **能力边界**：环境边界、能力矩阵（能做/有条件/不做）、失败模式 → 恢复动作表、资源与数据出机边界 | ✅ |
| [RISK_REGISTER.md](RISK_REGISTER.md) | 风险台账：风险 / 影响 / 现有缓解 / 状态 / 残余风险 | ✅ |
| [guides/ERROR-REPORTING.md](guides/ERROR-REPORTING.md) | **报错与建议规范**：`ok/code/error/hint/tried` 结构、弹窗 vs toast 判据、禁止清单 | ✅ |
| [guides/12-LESSONS-ARCHITECTURE.md](guides/12-LESSONS-ARCHITECTURE.md) | **12 课总结 + 修 bug 手册**：提示词模板、底层机制（进程/连接/文件/时间/身份/状态/契约/配置/消息/AI）、状态所有权表、十问清单与爆炸半径 | ✅ 当提示词用 |
| [guides/MULTI-SESSION-WORKFLOW.md](guides/MULTI-SESSION-WORKFLOW.md) | 多个 AI 会话同时改同一个仓库时的工作树与分支纪律 | ✅ 只有开发本仓库时需要 |
| [guides/SESSION-HANDOFF-PROMPT.md](guides/SESSION-HANDOFF-PROMPT.md) | 会话之间交接用的提示词模板 | ✅ |
| [RELEASE.md](RELEASE.md) | 发布流程与交接块格式 | ✅ 只有维护者需要 |
| [guides/CONSOLE-UI-TESTING.md](guides/CONSOLE-UI-TESTING.md) | 控制台离线预览与离线浏览器回归怎么用 | ✅ |
