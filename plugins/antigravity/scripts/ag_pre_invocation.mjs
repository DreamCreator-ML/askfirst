import { stage } from '../core/review_queue.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { StandaloneOnnxRouter } from '../router_standalone.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(__dirname, '..');
const router = new StandaloneOnnxRouter(pluginRoot);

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

function readLastState(stateFile) {
  try {
    if (!stateFile || !fs.existsSync(stateFile)) return null;
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return null;
  }
}

function writeLastState(stateFile, data) {
  try {
    if (!stateFile) return;
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(data), 'utf8');
  } catch {}
}

async function main() {
  const payload = await readStdinJson();
  if (!payload || typeof payload !== 'object') {
    emit({});
    return;
  }

  if (Number(payload.invocationNum) !== 0) {
    emit({});
    return;
  }

  const text = typeof payload.lastUserInput === 'string' ? payload.lastUserInput : '';
  if (!text.trim()) {
    emit({});
    return;
  }

  const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : '';
  const artifactDir = typeof payload.artifactDirectoryPath === 'string' ? payload.artifactDirectoryPath : '';
  const stateFile = artifactDir ? path.join(artifactDir, 'scratch', '.askfirst_last.json') : '';
  const inputHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);

  const stateMap = readLastState(stateFile) || {};
  if (stateFile && conversationId) {
    const prev = stateMap[conversationId];
    if (prev && prev.inputHash === inputHash) {
      emit({});
      return;
    }
  }

  if (payload.invocationNum === 0 && !payload.continuationActive) stage(text,'antigravity');
  const result = await router.route(text);

  if (stateFile && conversationId) {
    const nextMap = typeof stateMap === 'object' && stateMap !== null ? { ...stateMap } : {};
    nextMap[conversationId] = { inputHash, label: result.label, ts: Date.now() };
    const keys = Object.keys(nextMap);
    if (keys.length > 32) {
      keys.sort((a, b) => (nextMap[a]?.ts || 0) - (nextMap[b]?.ts || 0));
      for (const k of keys.slice(0, keys.length - 32)) delete nextMap[k];
    }
    writeLastState(stateFile, nextMap);
  }

  if (!result || result.label === 'S0' || !result.directive) {
    emit({});
    return;
  }

  const systemMessage = { systemMessage: String(result.directive) };
  if (result.user_markdown) {
    systemMessage.metadata = { user_markdown: String(result.user_markdown) };
  }
  emit({ injectSteps: [{ systemMessage }] });
}

main().catch(() => emit({}));
