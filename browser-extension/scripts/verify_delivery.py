"""Verify exact package coverage + each SHA-256. Run from any working directory."""
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIST = ROOT / '交付清单.sha256'
IGNORED_PARTS = {'.git', '__pycache__', 'node_modules', 'runs', '.pytest_cache', '.venv'}
def included(path):
    return path.is_file() and path != LIST and not (set(path.relative_to(ROOT).parts) & IGNORED_PARTS)
found = {p.relative_to(ROOT).as_posix():p for p in ROOT.rglob('*') if included(p)}
expected = {}
for line in LIST.read_text(encoding='utf-8').splitlines():
    digest, name = line.split('  ',1)
    if name in expected: raise SystemExit('duplicate manifest path: '+name)
    expected[name] = digest
if set(found) != set(expected):
    raise SystemExit('manifest missing='+str(sorted(set(found)-set(expected)))+' files missing='+str(sorted(set(expected)-set(found))))
for name,p in found.items():
    if p.is_symlink() or hashlib.sha256(p.read_bytes()).hexdigest() != expected[name]:
        raise SystemExit('file does not match: '+name)
print(f'Verified {len(found)}/{len(expected)} files in {LIST.name}')
