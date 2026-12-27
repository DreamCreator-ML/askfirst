---
name: askfirst-memory
description: 读取与写入本机跨 Agent 统一共享记忆库（~/.askfirst-memory/），让 DSH、Codex、Antigravity、WorkBuddy 共用同一份项目进展、关键决策与踩坑记录。当用户说「记住这个」「更新记忆」「查一下我之前做的项目/决定」或开启跨客户端协作任务时使用。
---

# 跨 Agent 共享记忆使用规范

本机所有 AI 客户端共用同一份本地记忆目录：`~/.askfirst-memory/`（仅读取 `shared/`，绝不触碰 `private/`）。

自动整理为用户可选功能。只读取 shared/ 中的已确认资料（含 04-AskFirst-*.md）。不要扫描 review-v1、私有区、归档或聊天原文。不要代用户批准、忽略或撤回自动整理的候选。自动整理不会添加对话消息，明确请求手动记忆时才按下文执行。

## 1. 读取记忆（只读）
- 直接读取 `~/.askfirst-memory/shared/` 下的文件：
  - `00-PROFILE.md`：用户个人偏好与常用环境
  - `01-PROJECTS.md`：各项目近期进展
  - `02-DECISIONS.md`：已拍板的关键决策
  - `03-NOTES.md`：通用备忘与踩坑记录
- 或运行快速搜索：
  ```bash
  node ~/.askfirst-memory/bin/memory.mjs search "关键词"
  ```

## 2. 写入记忆（严禁手改快照文件！）
为了避免多个客户端同时写入互相覆盖，**绝对不要直接编辑 `01-PROJECTS.md`、`02-DECISIONS.md` 或 `03-NOTES.md`**，必须统一通过脚本追加（会自动写只追加日志并原子重建快照与备份）：

```bash
node ~/.askfirst-memory/bin/memory.mjs append \
  --agent <当前客户端名，如 dsh/codex/antigravity/workbuddy> \
  --scope <projects|decisions|notes> \
  --target "<项目名或主题>" \
  --title "<简短标题>" \
  --body "<具体进展、拍板结论或踩坑原因>"
```

## 3. 隐私边界
- `~/.askfirst-memory/private/` 为用户本地私密目录，**禁止主动读取、索引或写入共享记忆**。
- 禁止把任何 API Key、密码、Token 写入共享记忆。
