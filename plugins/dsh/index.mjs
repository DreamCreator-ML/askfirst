import { stage } from './core/review_queue.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { StandaloneOnnxRouter } from './router_standalone.mjs';

export const name = 'askfirst';

const CONTEXT_SUMMARY_MAX_CHARS = 120;
const USAGE_LOG_PATH = path.join(os.homedir(), '.dsh', 'askfirst-feedback.jsonl');

const router = new StandaloneOnnxRouter();
let lastTriggered = null;

function extractUserText(messages) {
  const parts = [];
  for (const msg of messages) {
    if (!msg || msg.source?.kind !== 'user') continue;
    const content = msg.content;
    if (typeof content === 'string') {
      if (content.trim()) parts.push(content.trim());
      continue;
    }
    if (Array.isArray(content)) {
      for (const block of content) {
        if (block && block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
          parts.push(block.text.trim());
        }
      }
    }
  }
  return parts.join('\n').trim();
}

function boundSummary(summary) {
  const clean = String(summary || '').trim();
  if (clean.length <= CONTEXT_SUMMARY_MAX_CHARS) return clean;
  return `${clean.slice(0, CONTEXT_SUMMARY_MAX_CHARS - 1)}…`;
}

function appendLog(record) {
  try {
    fs.mkdirSync(path.dirname(USAGE_LOG_PATH), { recursive: true });
    fs.appendFileSync(USAGE_LOG_PATH, JSON.stringify(record) + '\n', 'utf8');
  } catch {}
}

function handleFeedbackCommand(text) {
  const trimmed = text.trim();
  const m = /^\/askfirst-fb(?:\s+(.+))?$/i.exec(trimmed);
  if (!m) return null;
  const arg = (m[1] || '').trim();
  if (!arg || arg === '状态' || arg === '导出') {
    let total = 0;
    const counts = { 有用: 0, 乱触发: 0, 帮倒忙: 0 };
    try {
      if (fs.existsSync(USAGE_LOG_PATH)) {
        const lines = fs.readFileSync(USAGE_LOG_PATH, 'utf8').split(/\r?\n/).filter(Boolean);
        for (const ln of lines) {
          const obj = JSON.parse(ln);
          if (obj.kind === 'trigger') total += 1;
          if (obj.kind === 'feedback' && counts[obj.verdict] !== undefined) counts[obj.verdict] += 1;
        }
      }
    } catch {}
    return `问准内测反馈汇总（仅本机记录，不上传原文）：累计触发 ${total} 次 | 有用 ${counts.有用} | 乱触发 ${counts.乱触发} | 帮倒忙 ${counts.帮倒忙}。日志文件：${USAGE_LOG_PATH}`;
  }
  const verdict = /帮倒忙|负伤害|变差/.test(arg) ? '帮倒忙' : /乱触发|误触发|多余/.test(arg) ? '乱触发' : '有用';
  appendLog({
    ts: new Date().toISOString(),
    kind: 'feedback',
    verdict,
    note: arg.slice(0, 80),
    last_trigger: lastTriggered ? { summary: lastTriggered.summary, ts: lastTriggered.ts } : null,
  });
  return `已记下本机反馈「${verdict}」（不上传原文）。想把汇总发给作者时，随时发 /askfirst-fb 导出。`;
}

export function apply(ctx) {
  // Warm up local model asynchronously without blocking DSH startup
  router.ensureLoaded().catch(() => {});

  ctx.on('agent/pre-step', async function onAskFirstPreStep(payload, next) {
    let res = null;
    let feedbackNotice = null;
    try {
      const messages = Array.isArray(payload?.messages) ? payload.messages : [];
      const humanPrompts = messages.filter((m) => m?.source?.kind === 'user');
      if (humanPrompts.length === 0) {
        return next();
      }

      const text = extractUserText(humanPrompts.slice(-1));
      if (messages.at(-1)?.source?.kind === 'user') stage(text,'dsh');
      if (!text) {
        return next();
      }

      feedbackNotice = handleFeedbackCommand(text);
      if (!feedbackNotice) {
        res = await router.route(text);
      }
    } catch {
      res = null;
    }

    const downstream = await next();
    if (!downstream || downstream.kind !== 'enter') {
      return downstream;
    }

    if (feedbackNotice) {
      const fbMsg = Object.freeze({
        id: randomUUID(),
        role: 'user',
        content: Object.freeze([Object.freeze({
          type: 'text',
          text: `[问准反馈回执] 请直接把下面这句原样回复给用户，不要做其他多余操作：\n${feedbackNotice}`,
        })]),
        source: Object.freeze({
          kind: 'askfirst',
          form: 'notice',
          summary: boundSummary(feedbackNotice),
        }),
      });
      const baseMessages = Array.isArray(downstream.messages) ? downstream.messages : [];
      return { ...downstream, messages: [...baseMessages, fbMsg] };
    }

    if (!res || res.label === 'S0' || !res.directive) {
      return downstream;
    }

    const noticeSummary = boundSummary(res.user_markdown || '');
    lastTriggered = { summary: noticeSummary, ts: new Date().toISOString() };
    appendLog({
      ts: lastTriggered.ts,
      kind: 'trigger',
      summary: noticeSummary,
      latency_ms: res.latency_ms,
    });

    const injectedMsg = Object.freeze({
      id: randomUUID(),
      role: 'user',
      content: Object.freeze([Object.freeze({ type: 'text', text: String(res.directive) })]),
      source: Object.freeze({
        kind: 'askfirst',
        form: 'notice',
        summary: noticeSummary,
      }),
    });

    const baseMessages = Array.isArray(downstream.messages) ? downstream.messages : [];
    return {
      ...downstream,
      messages: [...baseMessages, injectedMsg],
    };
  });
}

export default { name, apply };
