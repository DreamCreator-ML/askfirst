#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MEM_ROOT="${ASKFIRST_MEMORY_DIR:-${HOME}/.askfirst-memory}"
if [ -f "${MEM_ROOT}/bin/native-binding.json" ]; then echo 'Existing native memory writer, refusing to overwrite' >&2; exit 1; fi
mkdir -p "${MEM_ROOT}/bin/core"
cp -f "${SCRIPT_DIR}/core/review_queue.mjs" "${MEM_ROOT}/bin/core/"
cp -f "${SCRIPT_DIR}/review.mjs" "${SCRIPT_DIR}/review_store.mjs" "${MEM_ROOT}/bin/"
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
