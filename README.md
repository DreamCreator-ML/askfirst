# 问准（AskFirst）— 全平台独立离线插件（内测 v0.2）

> **[v0.3.0 Beta 1 · 工具调用静默观察](https://github.com/world-breaker/askfirst/releases/tag/v0.3.0-beta.1)** 是 Codex 和 Antigravity 的独立实验组件，默认关闭，只记录、不拦截。[安装与限制](plugins/tool-observer/README.md)　下方仍为 v0.2 主插件和共享记忆包的说明。

给 **DSH（肥鱼）/ Codex / Antigravity / WorkBuddy / Chrome & Edge 浏览器** 装的本地自动把关插件——**省得你每次发消息前都得自己写“先别动手，问清楚再干”、“别顺着夸我”、“别动其他代码”。**

在你发出消息之前，本机内置的轻量小模型会先扫一眼，只在真需要的时候给大模型补一句针对性提醒：

- **自己还没想清楚需求时，先引导你想透再动手**：很多时候不是 AI 笨，而是我们自己也只抓到一个模糊念头。插件会先按住 AI 别闷头乱写，让它用 1–3 个彼此独立的关键问题，顺着帮你理清目标、边界和取舍，并附上简单的默认假设方便你直接拍板——把“自己硬憋 1、2、3 需求”的活交给 AI 来引导。
- **拿方案或决定问它时，别让它顺着捧杀**：遇到拍板、选型或评审思路，让 AI 收起客套话，直接指出最容易翻车的盲区、隐含前提和更省事的替代方案，有坑就直说。
- **遇到没吃透的概念或卡点时，用白话和例子讲明白**：想真正弄懂原理或取舍时，拦住 AI 别直接堆术语甩结论，先定位卡住的地方，用大白话加一个具体例子带你走一遍，缺条件不硬猜。
- **局部改稿不越界，写对外消息不硬编**：只改一处时按住它不动其他内容、试写不覆盖正式稿；代写或调语气时写成自然人话，对象或事实还不确定就先问清，不替你瞎编承诺。
- **高危动作和事实矛盾，动手前先拦一下**：删文件、强推、外发敏感名单，或者材料里明明还没确认的事却要往外说“已完成”时，先提醒核对状态和范围。

你本来就说清楚的普通指令，它会完全静默放行，不打扰。全靠本机小模型离线跑，**不联网、不用配 Python、也不用上传你的聊天内容**。

## 配套模块：跨 Agent 本地共享记忆（可选装）

如果你平时在 **DSH（肥鱼）、Codex、Antigravity、WorkBuddy** 之间来回切换，最烦的就是每个客户端记忆不互通——在一个客户端刚拍板的方案、踩过的环境坑，换个客户端全得从头讲一遍。

这个可选的共享记忆包（仅 8.6 KB，零 Python 依赖）会在你电脑建一本**所有客户端共用的本地共享笔记本**（`~/.askfirst-memory/`）：
- **怎么运行**：安装脚本会自动把同一套读写规范装进你本机已有的各客户端。以后你在任意一个客户端说「把这个决定/踩坑写进共享记忆」，它会用追加日志的方式写进去并自动生成干净的 Markdown 快照；换到另一个客户端干活时，让它看一眼共享记忆就能直接接上进度。
- **不会写坏、不串台**：所有客户端统一走“只追加流水账 + 自动重拼快照 + 留存最近 20 份备份”，多个 AI 同时开着也不会互相覆盖丢记录。
- **公开与私密硬隔离**：AI 只会查 `shared/` 目录里的项目进展、决策和备忘；你自己放进 `private/` 目录的私密笔记，检索脚本直接跳过，不会混进共享记忆。

## 支持平台与按需下载（不用全下，用哪个下哪个）

仓库本身只保存轻量源码（共几十 KB），各平台的**独立离线包（每个约 17.6 MB，内置本地模型与一键安装脚本）**挂在 **[Releases `v0.2.0`](https://github.com/world-breaker/askfirst/releases/tag/v0.2.0)**，按你用的客户端点对应链接单独下载即可：

| 平台 | 单独下载（点击直下） | 安装方式 |
| :--- | :--- | :--- |
| **DSH（肥鱼）** | [AskFirst-DSH-v0.2.zip](https://github.com/world-breaker/askfirst/releases/download/v0.2.0/AskFirst-DSH-v0.2.zip) | 解压到固定目录 → Windows 双击 `一键安装到DSH.cmd`（macOS/Linux 跑 `bash install_dsh.sh`）→ 重启 DSH |
| **Codex** | [AskFirst-Codex-v0.2.zip](https://github.com/world-breaker/askfirst/releases/download/v0.2.0/AskFirst-Codex-v0.2.zip) | 解压到固定目录 → Windows 双击 `一键安装到Codex.cmd` → 重启 Codex（仅写 `hooks.json`，不动任何账号配置） |
| **Antigravity** | [AskFirst-Antigravity-v0.2.zip](https://github.com/world-breaker/askfirst/releases/download/v0.2.0/AskFirst-Antigravity-v0.2.zip) | 解压 → Windows 双击 `一键安装到Antigravity.cmd` → 在 Plugins 中确认已开启 `askfirst` |
| **WorkBuddy** | [AskFirst-WorkBuddy-v0.2.zip](https://github.com/world-breaker/askfirst/releases/download/v0.2.0/AskFirst-WorkBuddy-v0.2.zip) | 解压到固定目录 → Windows 双击 `一键安装到WorkBuddy.cmd` → 重启 WorkBuddy（自动备份原配置） |
| **Chrome / Edge 浏览器** | [AskFirst-Browser-Extension-v0.2.zip](https://github.com/world-breaker/askfirst/releases/download/v0.2.0/AskFirst-Browser-Extension-v0.2.zip) | 解压 → 浏览器打开扩展管理页 → 开启「开发者模式」→ 点「加载已解压的扩展程序」选中解压目录（支持 ChatGPT / DeepSeek / Kimi / 豆包网页版） |
| **跨 Agent 本地共享记忆（可选配套）** | [AskFirst-Shared-Memory-v0.2.zip](https://github.com/world-breaker/askfirst/releases/download/v0.2.0/AskFirst-Shared-Memory-v0.2.zip) | 解压 → Windows 双击 `一键安装共享记忆.cmd`（macOS/Linux 跑 `bash install_memory.sh`），自动打通 DSH / Codex / Antigravity / WorkBuddy 共用同一份本地记忆（公开区与私密区硬隔离，防并发写坏） |

## 仓库目录结构

```text
.
├── core/                        # 五端共用的纯本地离线推理引擎与分词词表
├── plugins/
│   ├── dsh/                     # DSH（肥鱼）插件源码与安装卸载脚本
│   ├── codex/                   # Codex 插件源码与安装卸载脚本
│   ├── antigravity/             # Antigravity 插件源码与安装卸载脚本
│   ├── workbuddy/               # WorkBuddy 插件源码与安装卸载脚本
│   ├── browser-extension/       # Chrome / Edge 浏览器扩展源码
│   └── shared-memory/           # 跨 Agent 本地共享记忆包（零 Python，一键打通四端）
├── LICENSE                      # 非商业源码可见许可协议
└── README.md
```

> 所有客户端包安装前都会自动备份原配置，并附带 `一键卸载.cmd`。想先审代码再装，直接翻看 `core/` 和对应 `plugins/` 目录即可，和 Release 包里的代码完全一致。

## 内测吐槽与反馈
当前是内测版，最想收集的是**「乱触发」**和**「帮倒忙」**的真实案例：
- 在 DSH 里可以直接发 `/askfirst-fb 有用`、`/askfirst-fb 乱触发`、`/askfirst-fb 帮倒忙` 或 `/askfirst-fb 导出`；
- 其他平台遇到问题欢迎直接提 Issue 或群里反馈。

## 后续计划（内测打磨中）
- **个人习惯与偏好驱动的提示词调优**：在跨 Agent 共享记忆的基础上，自动结合你的做事习惯、说话口吻和历史避坑项来微调提示词，并提供本地可视化面板随时手动勾选或纠偏（目前正在作者本地自用攒反馈，验证稳定后开放）。

## 许可协议
本项目采用 **非商业源码可见许可**（详见 [`LICENSE`](./LICENSE)）：个人免费自用与学习研究，未经作者书面授权禁止任何形式的商业使用、二次打包售卖或集成进收费产品。
