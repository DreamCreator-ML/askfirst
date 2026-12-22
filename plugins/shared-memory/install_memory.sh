#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MEM_ROOT="${HOME}/.askfirst-memory"
mkdir -p "${MEM_ROOT}/bin"
cp -f "${SCRIPT_DIR}/memory.mjs" "${MEM_ROOT}/bin/memory.mjs"
node "${MEM_ROOT}/bin/memory.mjs" init

installed=0
for pair in \
  "DSH:${HOME}/.dsh:${HOME}/.dsh/skills/askfirst-memory" \
  "Antigravity:${HOME}/.agents:${HOME}/.agents/skills/askfirst-memory" \
  "Codex:${HOME}/.codex:${HOME}/.codex/skills/askfirst-memory" \
  "WorkBuddy:${HOME}/.workbuddy:${HOME}/.workbuddy/skills/askfirst-memory"; do
  IFS=: read -r name check dest <<< "${pair}"
  if [[ -d "${check}" ]]; then
    mkdir -p "${dest}"
    cp -f "${SCRIPT_DIR}/SKILL.md" "${dest}/SKILL.md"
    echo "已为 ${name} 安装共享记忆技能：${dest}"
    installed=$((installed + 1))
  fi
done

echo "安装完成！共接入 ${installed} 个客户端，记忆目录：${MEM_ROOT}"
