# 问准（AskFirst）— DSH 独立离线插件（内测 v0.1）

一个装在 **DSH（DeepSeek Harness / 肥鱼）** 里的纯本地离线插件。在你发消息给大模型之前，先在本机毫秒级判断一次：

- **需求还模糊时**：先让 AI 用 1–3 个短问题问清关键边界再动手，减少来回返工；
- **想法/方案可能有坑时**：先让 AI 当冷静审稿人指出盲区和更简替代，不顺着夸；
- **有事实矛盾或高危操作时**：发消息或改文件前先核对完成状态与影响范围，避免虚假完成或误操作；
- **本身已经说清楚的指令**：完全静默，不打扰。

## 隐私与运行说明
- **100% 本地离线推理**：内置轻量本地模型，**不联网、不发任何外部请求、不需要 API Key、不需要装 Python 或 `npm install`**。
- **不上传、不存聊天原文**：全部源码都在本仓库公开可审。本机仅可选记录触发类型统计（`~/.dsh/askfirst-feedback.jsonl`），默认不保存你的提问原文。

## 快速安装（推荐：直接下载完整包）
仓库本身只保存轻量源码，模型权重与本地运行时打包在 **GitHub Releases** 里：

1. 打开右侧 **[Releases](https://github.com/world-breaker/askfirst-dsh/releases)**，下载最新版的 `AskFirst-DSH-Standalone-v0.1.zip`（约 17.6 MB，已包含源码 + 本地离线模型 + 一键安装脚本）。
2. 解压到一个**不会被随手删掉**的固定文件夹（例如 `D:\Tools\askfirst-dsh\`）。
3. 运行安装脚本：
   - **Windows**：双击 `一键安装到DSH.cmd`（或用 PowerShell 运行 `install_dsh.ps1`）。
   - **macOS / Linux**：终端执行 `bash install_dsh.sh`。
4. **完全退出并重新打开 DSH**，正常发消息即可。命中时对话里会出现一行简短的「问准 · ...」折叠提示，未命中则完全无感。

> 如果想先审源码再装，直接翻看本仓库的 [`index.mjs`](./index.mjs) 和 [`router_standalone.mjs`](./router_standalone.mjs) 即可，和 Release 包里的代码完全一致。

## 内测吐槽与反馈
当前是内测 v0.1，最想收集的是**「乱触发」**和**「帮倒忙」**的真实案例。你可以在 DSH 对话里直接发：
- `/askfirst-fb 有用`
- `/askfirst-fb 乱触发`
- `/askfirst-fb 帮倒忙`
- `/askfirst-fb 导出`（查看本机累计触发与反馈计数，不含原文，方便复制到群里或提 Issue）

## 卸载
- **Windows**：双击 `一键卸载.cmd`；
- 安装时会自动备份原配置为 `cordis.patch.yml.askfirst.bak`，卸载后重启 DSH 即可完全还原。

## 许可协议
本项目采用 **非商业源码可见许可**（详见 [`LICENSE`](./LICENSE)）：个人免费自用与学习研究，未经作者书面授权禁止任何形式的商业使用、二次打包售卖或集成进收费产品。
