# 问准 · 本地共享记忆

完整解压，准备好 Node.js 20 或更高版本。Windows 双击「一键安装共享记忆」，再打开「查看待确认记忆」，点击「开启整理」。已有其他记忆库请保留原库，本工具不会自动导入。

配合本版 Codex、Antigravity、WorkBuddy 或 DSH 插件使用。正常输入「以后导出默认都用白色。」后，打开确认窗口或点刷新。整理规则只筛选当前用户明确的短句，不另发模型请求，不会自动提交。可能漏记或误识别，分享前请核对。普通提问、引述、临时例外及常见敏感字段尽量跳过。请不要用它保存机密。

待确认的候选在用户目录的 .askfirst-memory/review-v1 下单独保存，最多 40 条，打开管理工具时清理超过 14 天的候选。确认后才会在 shared/ 里生成独立记录，其他助手可用 memory.mjs search 按需查找。撤回后移到 _backup/，不能移除已有备份或其他应用已读的内容。忽略只清除该候选。暂停会停止收集，保留现有记录。

命令行在安装目录 bin/ 下运行 node review.mjs enable、list、approve 编号、ignore 编号、undo 编号或 pause。Linux 和 macOS 可先运行 bash install_memory.sh。多条互相冲突的偏好请手动撤回旧项。启用只影响四个 Agent，浏览器与 Windows 客户端不自动收集。
