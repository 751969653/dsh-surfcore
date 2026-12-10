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
| **连 QQ 陪伴那 12 个插件一起装**（含抖音） | [guides/AGENT-INSTALL-ALL.md](guides/AGENT-INSTALL-ALL.md) |
| **已经装过，只想加抖音** | [guides/AGENT-INSTALL-INCREMENT.md](guides/AGENT-INSTALL-INCREMENT.md) |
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
| 抖音功能怎么用 / 怎么配 | [guides/DOUYIN.md](guides/DOUYIN.md) |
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
| [guides/AGENT-INSTALL-PROMPT.md](guides/AGENT-INSTALL-PROMPT.md) | **把安装工作交给 AI**（精简版）：两遍贴的指令块 + 「需要你填的东西」清单格式 + 失败对照 | ✅ |
| [guides/AGENT-INSTALL-ALL.md](guides/AGENT-INSTALL-ALL.md) | **把安装工作交给 AI**（完整版）：12 个插件 + SurfCore + 两套补丁 + 两遍式配置 | ✅ |
| [guides/DOUYIN.md](guides/DOUYIN.md) | **抖音子系统**：补丁改了什么、`state/` 三份策略、日程驱动观看、两条 QQ 接缝、配套脚本 | ✅ |
| [guides/AGENT-INSTALL-INCREMENT.md](guides/AGENT-INSTALL-INCREMENT.md) | **增量安装**：已装过大肥鱼，只加抖音插件 + 补丁 + 设置（整段贴给 AI 就行） | ✅ |