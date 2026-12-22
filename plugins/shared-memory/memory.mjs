#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const MEMORY_ROOT = path.resolve(process.env.ASKFIRST_MEMORY_DIR || path.join(os.homedir(), '.askfirst-memory'));
const SHARED_DIR = path.join(MEMORY_ROOT, 'shared');
const PRIVATE_DIR = path.join(MEMORY_ROOT, 'private');
const LOG_DIR = path.join(MEMORY_ROOT, '_log');
const BACKUP_DIR = path.join(MEMORY_ROOT, '_backup');
const MAX_BACKUPS = 20;

const SCOPE_FILES = {
  projects: { file: '01-PROJECTS.md', header: '# 项目进展（自动生成，请勿手改，请用 memory.mjs append 写入）\n' },
  decisions: { file: '02-DECISIONS.md', header: '# 关键决策（自动生成，请勿手改，请用 memory.mjs append 写入）\n' },
  notes: { file: '03-NOTES.md', header: '# 通用备忘与踩坑（自动生成，请勿手改，请用 memory.mjs append 写入）\n' },
};

function ensureDirs() {
  for (const d of [MEMORY_ROOT, SHARED_DIR, PRIVATE_DIR, LOG_DIR, BACKUP_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

function initMemory() {
  ensureDirs();
  const profilePath = path.join(SHARED_DIR, '00-PROFILE.md');
  if (!fs.existsSync(profilePath)) {
    fs.writeFileSync(
      profilePath,
      '# 个人画像与偏好（可手动编辑）\n\n- 称呼与沟通风格：直接说结论，少客套，大白话\n- 常用开发环境与工具：（按需补充）\n',
      'utf8',
    );
  }
  const privReadme = path.join(PRIVATE_DIR, 'README.md');
  if (!fs.existsSync(privReadme)) {
    fs.writeFileSync(
      privReadme,
      '# 私密区说明\n\n放在本目录（private/）下的任何文件都不会被共享记忆检索或自动同步给 AI。\n',
      'utf8',
    );
  }
  for (const meta of Object.values(SCOPE_FILES)) {
    const p = path.join(SHARED_DIR, meta.file);
    if (!fs.existsSync(p)) {
      fs.writeFileSync(p, meta.header + '\n（暂无记录）\n', 'utf8');
    }
  }
  console.log(`已初始化跨 Agent 共享记忆目录：${MEMORY_ROOT}`);
}

function readAllEvents() {
  if (!fs.existsSync(LOG_DIR)) return [];
  const files = fs.readdirSync(LOG_DIR).filter((f) => f.endsWith('.jsonl')).sort();
  const events = [];
  for (const f of files) {
    const lines = fs.readFileSync(path.join(LOG_DIR, f), 'utf8').split(/\r?\n/);
    for (const ln of lines) {
      const s = ln.trim();
      if (!s) continue;
      try {
        events.push(JSON.parse(s));
      } catch {}
    }
  }
  return events;
}

function atomicWriteWithBackup(targetPath, content) {
  if (fs.existsSync(targetPath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const base = path.basename(targetPath);
    fs.copyFileSync(targetPath, path.join(BACKUP_DIR, `${stamp}_${base}`));
    const backups = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith(`_${base}`)).sort();
    while (backups.length > MAX_BACKUPS) {
      const oldest = backups.shift();
      try { fs.unlinkSync(path.join(BACKUP_DIR, oldest)); } catch {}
    }
  }
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function rebuildSnapshots() {
  ensureDirs();
  const events = readAllEvents();
  const grouped = { projects: new Map(), decisions: new Map(), notes: new Map() };

  for (const ev of events) {
    const scope = SCOPE_FILES[ev.scope] ? ev.scope : 'notes';
    const target = String(ev.target || '默认').trim() || '默认';
    if (!grouped[scope].has(target)) grouped[scope].set(target, []);
    grouped[scope].get(target).push(ev);
  }

  for (const [scope, meta] of Object.entries(SCOPE_FILES)) {
    const map = grouped[scope];
    const parts = [meta.header];
    if (map.size === 0) {
      parts.push('\n（暂无记录）\n');
    } else {
      for (const [target, list] of map.entries()) {
        parts.push(`\n## ${target}\n`);
        for (const ev of list) {
          const date = String(ev.ts || '').slice(0, 10);
          parts.push(`\n### [${date}] ${ev.title}（${ev.agent || 'unknown'}）\n${ev.body}\n`);
        }
      }
    }
    atomicWriteWithBackup(path.join(SHARED_DIR, meta.file), parts.join(''));
  }
  return events.length;
}

function parseFlags(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok.startsWith('--')) {
      const key = tok.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      out[key] = val;
    }
  }
  return out;
}

function cmdAppend(argv) {
  initMemory();
  const flags = parseFlags(argv);
  const agent = String(flags.agent || 'unknown').trim();
  const scope = SCOPE_FILES[flags.scope] ? flags.scope : 'notes';
  const target = String(flags.target || '默认').trim();
  const title = String(flags.title || '').trim();
  const body = String(flags.body || '').trim();
  if (!title || !body) {
    console.error('用法：node memory.mjs append --agent <名称> --scope <projects|decisions|notes> --target "<主题>" --title "<标题>" --body "<内容>"');
    process.exit(1);
  }

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const id = crypto.randomBytes(6).toString('hex');
  const event = { id, ts: now.toISOString(), agent, scope, target, title, body };
  const logFile = path.join(LOG_DIR, `${day}.jsonl`);
  fs.appendFileSync(logFile, JSON.stringify(event) + '\n', 'utf8');
  const total = rebuildSnapshots();
  console.log(`✓ 已写入记忆（id: ${id}，累计 ${total} 条，快照已同步更新）`);
}

function cmdSearch(argv) {
  const query = argv.join(' ').trim();
  if (!query) {
    console.error('用法：node memory.mjs search "<关键词>"');
    process.exit(1);
  }
  if (!fs.existsSync(SHARED_DIR)) {
    console.log('尚未初始化记忆库，请先运行：node memory.mjs init');
    return;
  }
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = [];
  for (const file of fs.readdirSync(SHARED_DIR).filter((f) => f.endsWith('.md')).sort()) {
    const content = fs.readFileSync(path.join(SHARED_DIR, file), 'utf8');
    const sections = content.split(/(?=\n### |\n## )/);
    for (const sec of sections) {
      const lower = sec.toLowerCase();
      let score = 0;
      for (const t of tokens) if (lower.includes(t)) score += 1;
      if (score > 0) {
        hits.push({ file, score, snippet: sec.trim().slice(0, 320) });
      }
    }
  }
  hits.sort((a, b) => b.score - a.score);
  if (hits.length === 0) {
    console.log(`未在共享记忆中找到与「${query}」相关的内容。`);
    return;
  }
  for (const h of hits.slice(0, 8)) {
    console.log(`--- [${h.file}] ---\n${h.snippet}\n`);
  }
}

function cmdStatus() {
  const events = readAllEvents();
  const sharedFiles = fs.existsSync(SHARED_DIR) ? fs.readdirSync(SHARED_DIR).filter((f) => f.endsWith('.md')) : [];
  console.log(JSON.stringify({
    memory_root: MEMORY_ROOT,
    total_events: events.length,
    shared_files: sharedFiles,
    private_dir_isolated: true,
    latest_ts: events.length ? events[events.length - 1].ts : null,
  }, null, 2));
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'init') {
  initMemory();
} else if (cmd === 'append') {
  cmdAppend(rest);
} else if (cmd === 'rebuild') {
  const n = rebuildSnapshots();
  console.log(`✓ 已重建共享记忆快照（共应用 ${n} 条事件）`);
} else if (cmd === 'search') {
  cmdSearch(rest);
} else if (cmd === 'status') {
  cmdStatus();
} else {
  console.log('AskFirst 跨 Agent 本地共享记忆工具（零 Python 依赖）\n');
  console.log('常用命令：');
  console.log('  node memory.mjs init');
  console.log('  node memory.mjs status');
  console.log('  node memory.mjs search "<关键词>"');
  console.log('  node memory.mjs append --agent <dsh|codex|antigravity|workbuddy> --scope <projects|decisions|notes> --target "<项目>" --title "<标题>" --body "<内容>"');
  console.log('  node memory.mjs rebuild');
}
