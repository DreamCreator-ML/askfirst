# 问准 AskFirst

**帮你想清楚自己要什么，让 AI 更早弄懂你想做什么，少解释几遍，少返工几次。**

**产品定位**：不想让你为了用好 AI 去钻研提示词，或折腾一堆插件、规则和 Skill——问准的目标是一键安装，把日常高频痛点兜在一个轻量入口里。目前已完成需求澄清、方案挑刺、局部改稿、高危把关和可选跨端共享记忆，其他场景还在持续补齐中。

你照常向 AI 提要求：写清楚了就直接放行；如果缺关键边界、方案有盲区，或者涉及高危操作与状态冲突，问准在本机毫秒级判断一次，提醒 AI 先问最关键的 1–3 个问题或核对范围再动手。它不替换你正在用的 AI；网页扩展只在你确认后修改草稿，发送仍由你操作。

**[新版公开试用 v0.4.1-rc.1](https://github.com/DreamCreator-ML/askfirst/releases/tag/v0.4.1-rc.1)** · [上个稳定版本 v0.3.0](https://github.com/DreamCreator-ML/askfirst/releases/tag/v0.3.0)

| 下载 | 如何使用 |
|---|---|
| [Windows 客户端](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-Windows-x64-v0.4.1-rc.1.zip) | 完整解压运行 AskFirst.exe，先在 Antigravity 试用 |
| [Codex](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-Codex-v0.4.1-rc.1.zip) | 双击一键安装到 Codex，重启并检查钩子信任状态 |
| [Antigravity](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-Antigravity-v0.4.1-rc.1.zip) | 双击一键安装到 Antigravity，在插件设置中检查并新开会话 |
| [WorkBuddy](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-WorkBuddy-v0.4.1-rc.1.zip) | 双击对应的安装脚本，重启宿主 |
| [DSH](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-DSH-v0.4.1-rc.1.zip) | 双击对应的安装脚本，重启宿主 |
| [Chrome / Edge](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-Browser-Extension-v0.4.1-rc.1.zip) | 解压后在扩展管理页加载包含 manifest.json 的目录 |
| [共享记忆（可选）](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/AskFirst-Shared-Memory-v0.4.1-rc.1.zip) | 安装后打开「查看待确认记忆」，主动开启整理 |

请下载对应 ZIP 并完整解压。Agent 插件需要 Node.js 20 或更高版本，解压后请保留所在目录。[SHA256 校验值](https://github.com/DreamCreator-ML/askfirst/releases/download/v0.4.1-rc.1/SHA256SUMS.txt)。

- Windows 客户端和浏览器扩展有建议时可按 Alt+Q 原地应用，再按撤销，Esc 忽略。Windows 版撤销窗口为 10 秒。两者均不代为发送。Windows 为未签名试用版，反重力基本路径已验，Codex 输入框尚待真机验证。
- 四端 Agent 插件在请求进入模型前给出必要的引导。另装共享记忆并主动开启，才会将简短明确的项目约定、长期偏好放入本机待确认列表。该步骤无需额外模型调用。可忽略、暂停或撤回，撤回不会清除历史备份。
- 浏览器扩展默认在扩展内判断，启用本机服务后才向本机接口提交当前草稿。浏览器与独立桌面版不会写入待确认队列。

## 为什么做问准？

写代码时一句没说清边界的要求，往往就是一轮大返工的开始（以下为说明设计思路的**构造示意**，非实测记录）：

| 同一句话：「帮我把导出脚本重构一下，旧的太乱了」 | 对话走向 |
| --- | --- |
| 没有提醒 | AI 直接把整个脚本重写一遍，顺手改了函数签名、输出字段名和默认编码，跑完才发现下游调用全崩了。 |
| 开启问准 | AI 先问 2 个最影响动刀范围的问题：「只拆内部函数不动外部接口，还是连输出格式一起改？需要保留旧参数兼容吗？」你回「接口、字段和编码都别动，把重复逻辑抽出来」，再精准动刀。 |

如果你一开始就说「只把导出的列名从备注改成说明，其他都不动」，问准直接放行不插话。

问准重点兜住这几类高频返工场景：

- **需求模糊先定边界**：像「重构一下」「加个缓存」「选个方案」这类缺条件的指令，先问最影响架构的 1–3 个问题再动手。
- **方案评审不捧杀**：拿来一个实现思路或优化方案时，直说对现有接口、维护成本的实际影响，方案可行就直说，不硬挑毛病也不顺着夸。
- **局部改代码 / 改稿**：只动你点名的片段；试写不覆盖已确认的正式稿。
- **高危操作与状态冲突**：遇到两个同名对象没给编号却要求直接停/删，或测试还没跑完、款还没到账就要求发「已通过 / 已收到」，先提醒核对再执行。
- **卡壳拆解**：问报错或原理时，先讲原因和关键过程，例子确有帮助才加。

## 日常使用、共享记忆与停用

- **停用与卸载**：四个 Windows 宿主插件按包内 `一键卸载.cmd` 移除后重启宿主。独立客户端右键退出后可删除程序目录。浏览器在扩展管理页关闭或移除。共享记忆可在确认窗口暂停，卸载插件会保留本机记录。
- **本地共享记忆**：独立的本机笔记本（`~/.askfirst-memory/`，追加事件日志 + Markdown 快照 + 最近 20 份备份，检索只读 `shared/` 跳过 `private/`）。在一个客户端敲定「导出字段保持兼容」后让它记入共享记忆，换另一个客户端时再查出来接着干。详见 [共享记忆说明](plugins/shared-memory/README.md)。
- **工具调用观察器**：面向 Codex / Antigravity 原生 `PreToolUse` Hook，默认关闭，手动开启后单次采集 15 分钟，纯规则记录类别、原因码与摘要，不调模型也不拦截执行。详见 [观察器配置与卸载说明](https://github.com/DreamCreator-ML/askfirst/blob/v0.3.0-beta.1/plugins/tool-observer/README.md)。

## 技术读者：从一条消息顺着源码读

问准把意图分类和引导做成发消息前的本地轻量层，而不是再调一次云端大模型改写。以下是 `main` 分支的核心代码路径：

1. **接消息**：[Codex UserPromptSubmit](plugins/codex/codex_user_prompt_submit.mjs)、[DSH pre-step](plugins/dsh/index.mjs)、[Antigravity PreInvocation](plugins/antigravity/scripts/ag_pre_invocation.mjs)、[WorkBuddy UserPromptSubmit](plugins/workbuddy/wb_user_prompt_submit.mjs) 分别接入各自宿主事件。
2. **做判断**：[独立本地路由器](core/router_standalone.mjs) 先跑开发/办公高危与状态冲突规则及快速放行，再按需走本地 WordPiece + ONNX/WASM 推理，输出 `S0`（放行）、`B`（核对提醒）或 `P1–P5`（五类引导场景），低置信度默认回落 `S0`。[浏览器端路由](plugins/browser-extension/src/core/router_web.mjs) 走独立的 Lite/ONNX 路径。
3. **注提示**：Codex 返回 `additionalContext`，Antigravity 走 `injectSteps`，WorkBuddy 追加上下文，DSH 附在下游事件消息中；命中 `S0` 或异常时返回空对象，不影响正常聊天。
4. **工具观察（独立链路）**：[观察器入口](plugins/tool-observer/observe.mjs) → [规则匹配](plugins/tool-observer/rules.mjs) → [本地状态](plugins/tool-observer/storage.mjs)，带时间窗、输入上限与并发锁，不依赖分类模型。
5. **共享记忆（独立组件）**：[本地记忆读写](plugins/shared-memory/memory.mjs) 按需调用 `append` / `search` / `rebuild`，与分类器解耦。

浏览器扩展入口：[Manifest](plugins/browser-extension/manifest.json)、[引擎入口](plugins/browser-extension/src/engine/worker.mjs)、[输入框适配](plugins/browser-extension/src/adapters/index.mjs)。模型权重与 WASM 运行时随 Release 发行包提供，不放在源码树中。

## 隐私、边界与反馈

- **本地判断**：问准本身不向任何远程服务器发送你的聊天内容；原 AI 客户端仍按各自条款处理你的消息。DSH 反馈、共享记忆与观察器状态均存在本机（观察器不存原始聊天或命令正文），对外贴日志前请自行脱敏。
- **边界**：问准提供前置提醒，不是强制审批引擎；分类存在漏判或误判可能，大模型也未必每次照做，高风险操作请人工复核。
- **反馈**：欢迎在 Issue 提交脱敏后的「漏提醒」「乱触发」案例；DSH 内也可用 `/askfirst-fb 有用|乱触发|帮倒忙|导出` 记录反馈。

## 许可

采用 [非商业源码可见许可（LICENSE）](LICENSE)：个人非商业自用、学习研究和体验测试免费；未经书面授权禁止商用、二次分发、售卖或集成进收费产品。商业或团队授权请通过 GitHub Issue 联系。第三方依赖各自适用原许可，相关说明随发行包提供。
