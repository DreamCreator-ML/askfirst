import { stage } from './core/review_queue.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StandaloneOnnxRouter } from './router_standalone.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const router = new StandaloneOnnxRouter(__dirname);

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractPromptText(payload) {
  if (!payload || typeof payload !== 'object') return '';
  for (const c of [payload.prompt, payload.user_prompt, payload.userPrompt, payload.lastUserInput, payload.input]) {
    if (typeof c === 'string' && c.trim()) return c;
  }
  return '';
}

async function main() {
  const payload = await readStdinJson();
  const text = extractPromptText(payload);
  if (!text.trim()) {
    emit({});
    return;
  }
  if (!payload.is_internal_continuation && !payload.is_subagent && typeof payload.prompt === 'string') stage(text,'codex');
  const result = await router.route(text);
  if (!result || result.label === 'S0' || !result.directive) {
    emit({});
    return;
  }
  emit({
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: String(result.directive),
    },
  });
}

main().catch(() => emit({}));
