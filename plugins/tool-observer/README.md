# 问准工具调用观察器 · v0.3.0 Beta 1

这个可选组件用来验证 Codex 和 Antigravity 是否在执行工具前通知了问准。它只在本机记录类别和原因码，不审批、不阻止操作，不调用模型。原有问准插件可独立使用。

**适用范围**　Windows 本地个人环境，已验证的开发环境使用 Node.js 24。需要支持原生 PreToolUse 的宿主。建议在独立的空白工作区试用。先确认能备份和编辑 JSON，不熟悉配置可暂缓安装。

## 1. 预览后安装

解压到自己控制的固定位置。在该目录打开 PowerShell，先确认 node 指向可信的 Node.js，再为你使用的一个客户端预览配置。下文的 codex 换成 ag 即为反重力。

```powershell
Get-Command node
node --version
node manage.mjs preview codex
```

预览只打印 JSON。退出对应客户端，备份已有配置。保留原有条目，按下列方式合并，文件不存在才使用完整的预览结果。

- Codex 默认使用 `%USERPROFILE%\.codex\hooks.json`，自定义 CODEX_HOME 时以该目录为准。把两个数组的新增元素分别追加到 hooks.UserPromptSubmit 和 hooks.PreToolUse。
- Antigravity 使用 `%USERPROFILE%\.gemini\config\hooks.json`。只新增顶层 askfirst-observer 组，保持 matcher 和 hooks 的嵌套结构。

如果已有同名项，先核对，不要重复注册。检查脚本绝对路径。如果预览以 node 开头，要确保宿主能从可信 PATH 找到 Node，避免在不可信目录执行。重启客户端，按正常流程审阅新 Hook。若策略不允许或版本不支持，就恢复备份。不要绕过信任检查。

## 2. 开启一次观察

在解压目录用 PowerShell 执行，管理命令不用发给 AI。

```powershell
node manage.mjs enable codex
```

开启后 15 分钟内，在新对话把终端给出的测试消息和两行命令一起发送。两条命令只打印随机标记，不读取文件、不跑真实测试。发送测试消息会消耗客户端本身的用量。复制输出的 32 位标记替换下方 TAG，在窗口过期前查询。

```powershell
node manage.mjs check codex TAG
```

示例按原样执行、上下文关联成功时，第一条应为 PASS，第二条应为 SUSPECT。两条都能执行。check 只显示本次匹配标记的记录。空数组可能是命令被改写，不能单凭它断言没有触发。普通调用请查看本地 events.ndjson 是否新增行。

**能力边界**　只匹配少数固定命令和示例话术。工具名、参数形式、子代理、缺失轮次信息都会影响识别。UNKNOWN 代表证据不足。SUSPECT 仅提示可能超出范围。即使 PASS 也不代表安全或任务完成。锁冲突、输入过大或超时可能漏记。该组件不提供安全防护。

## 3. 停止与卸载

```powershell
node manage.mjs disable codex
```

过期后要重新开启，先执行 disable。停止采集后，已注册的命令仍可能随工具调用启动并立即退出。彻底卸载请退出客户端，只移除本次添加的 Hook，重启后再删除解压目录。

数据保存在 `%LOCALAPPDATA%\AskFirst-Observer-v1\codex` 或 `ag`。观察器读取宿主输入，保存类别、原因码、随机盐和会话关联摘要，不保存原始消息或命令。日志按约 8 KiB 轮换，保留当前和上一个文件。到期不会删除日志，需要清除时停用并仅删除对应观察器数据目录。

适用仓库根目录的非商业源码可见许可，独立包附 LICENSE。
