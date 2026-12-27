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

async function main() {
  try {
    const payload = await readStdinJson();
    if (!payload || typeof payload !== 'object') {
      emit({});
      return;
    }
    if (payload.is_internal_continuation === true) {
      emit({});
      return;
    }
    const rawPrompt =
      typeof payload.prompt === 'string'
        ? payload.prompt
        : typeof payload.user_prompt === 'string'
          ? payload.user_prompt
          : typeof payload.userPrompt === 'string'
            ? payload.userPrompt
            : '';
    const text = rawPrompt.trim();
    if (!text) {
      emit({});
      return;
    }

    stage(text,'workbuddy');
    const res = await router.route(text);
    if (!res || res.label === 'S0' || !res.directive) {
      emit({});
      return;
    }

    const out = {
      continue: true,
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: String(res.directive),
      },
    };
    const notice = typeof res.user_markdown === 'string' ? res.user_markdown.trim() : '';
    if (notice) out.systemMessage = notice;
    emit(out);
  } catch {
    emit({});
  }
}

main();
