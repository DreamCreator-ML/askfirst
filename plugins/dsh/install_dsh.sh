#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_PATH="${SCRIPT_DIR}/index.mjs"
PROFILES_ROOT="${HOME}/.dsh/profiles"

if [[ ! -f "${PLUGIN_PATH}" ]]; then
  echo "未找到插件入口文件: ${PLUGIN_PATH}" >&2
  exit 1
fi

for prof in desktop headless; do
  patch_file="${PROFILES_ROOT}/${prof}/cordis.patch.yml"
  [[ -f "${patch_file}" ]] || continue
  [[ -f "${patch_file}.askfirst.bak" ]] || cp "${patch_file}" "${patch_file}.askfirst.bak"
  python3 - "${patch_file}" "${PLUGIN_PATH}" <<'PY'
import re, sys
from pathlib import Path
p = Path(sys.argv[1])
plugin = sys.argv[2].replace("'", "''")
raw = p.read_text(encoding='utf-8')
block = f"# >>> askfirst >>>\n- insert:\n    - id: askfirst\n      name: '{plugin}'\n# <<< askfirst <<<"
if '# >>> askfirst >>>' in raw and '# <<< askfirst <<<' in raw:
    out = re.sub(r'(?s)# >>> askfirst >>>.*?# <<< askfirst <<<', lambda _: block, raw)
elif re.match(r'(?m)^(?:#.*\n)*\[\s*\]$', raw.strip()):
    headers = [ln for ln in raw.splitlines() if ln.strip().startswith('#')]
    out = ('\n'.join(headers) + '\n' if headers else '') + block + '\n'
else:
    sep = '' if raw.endswith('\n') else '\n'
    out = raw + sep + '\n' + block + '\n'
p.write_text(out, encoding='utf-8')
print(f"已安装问准插件到: {p}")
PY
done

echo "安装完成！请重启 DSH（肥鱼）生效，且不要删除当前解压目录。"
