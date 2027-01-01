import type { AiReviewSettings, MoveReviewData, ParsedMove } from '../types/chess';
import { CLASSIFICATION_META, formatEvalScore } from './chessLogic';

export interface AiProviderPreset {
  id: 'gemini' | 'openai' | 'deepseek' | 'siliconflow' | 'ollama';
  label: string;
  endpoint: string;
  model: string;
  requiresKey: boolean;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'gemini',
    label: 'Google AI Studio',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    requiresKey: true,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    requiresKey: true,
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    endpoint: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
    requiresKey: true,
  },
  {
    id: 'ollama',
    label: 'Ollama 本地',
    endpoint: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    requiresKey: false,
  },
];

export interface AiMoveCommentaryRequest {
  move: ParsedMove;
  review: MoveReviewData;
  openingName?: string;
}

export function isGeminiEndpoint(rawEndpoint: string): boolean {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname.toLowerCase().includes('generativelanguage.googleapis.com');
  } catch {
    return trimmed.toLowerCase().includes('generativelanguage.googleapis.com');
  }
}

/**
 * Validates a user-supplied base URL or completions endpoint
 * and normalizes it to a `/chat/completions` URL.
 * Rejects non-HTTP(S) protocols for safety.
 */
export function normalizeChatCompletionsUrl(rawEndpoint: string): string {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) {
    throw new Error('请先在设置中填写 API 接口地址');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('API 接口地址格式无效，请以 https:// 或 http:// 开头');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('仅支持 http:// 或 https:// 协议的 API 接口地址');
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath.endsWith('/chat/completions')) {
    parsed.pathname = `${cleanPath}/chat/completions`;
  } else {
    parsed.pathname = cleanPath;
  }

  return parsed.toString();
}

/**
 * Normalizes a Google AI Studio / Gemini API endpoint to the native
 * `:generateContent?key=...` endpoint so requests never hit `/openai/chat/completions`.
 */
export function normalizeGeminiGenerateContentUrl(
  rawEndpoint: string,
  model: string,
  apiKey: string
): string {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) {
    throw new Error('请先填写接口地址');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('接口地址格式无效，请以 https:// 或 http:// 开头');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('仅支持 http:// 或 https:// 协议的接口地址');
  }

  const cleanModel = (model.trim() || 'gemini-2.5-flash').replace(/^models\//, '');
  let basePath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/openai\/chat\/completions$/i, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/openai$/i, '')
    .replace(/\/models\/[^/]+:generateContent$/i, '');

  if (!basePath) {
    basePath = '/v1beta';
  }

  parsed.pathname = `${basePath}/models/${encodeURIComponent(cleanModel)}:generateContent`;
  parsed.search = '';
  parsed.searchParams.set('key', apiKey.trim());
  return parsed.toString();
}

export function isLocalEndpoint(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return (
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1' ||
      u.hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

export function buildAiReviewPrompt(req: AiMoveCommentaryRequest): {
  system: string;
  user: string;
} {
  const { move, review, openingName } = req;
  const meta = CLASSIFICATION_META[review.classification];
  const evalBefore = formatEvalScore(review.evalBefore);
  const evalAfter = formatEvalScore(review.evalAfter);
  const sideLabel = move.color === 'w' ? '白方' : '黑方';
  const moveText = `${move.moveNumber}${move.color === 'w' ? '. ' : '... '}${move.san}`;
  const bestText = review.bestMoveSan
    ? `${move.moveNumber}${move.color === 'w' ? '. ' : '... '}${review.bestMoveSan}`
    : '无';

  const system =
    '你是一位经验丰富的国际象棋教练。请用简洁、自然、通俗易懂的纯中文对指定一步棋做深度复盘点评，控制在 2 至 4 句话内（约 70 至 140 字），重点说明战略意图、战术得失或关键变化，不要使用 Markdown 标题、项目符号或代码块。';

  const lines = [
    `当前局面 FEN（走子前）：${move.fenBefore}`,
    `走子后 FEN：${move.fen}`,
    `行棋方：${sideLabel}`,
    `实战着法：${moveText}（系统评级：${meta.zhLabel}）`,
    `引擎首选推荐：${bestText}`,
    `评估变化：${evalBefore} → ${evalAfter}（胜率损失 ${review.winLoss.toFixed(1)}%，厘兵损失 ${Math.round(review.cpLoss)}）`,
  ];

  if (openingName) {
    lines.push(`所属开局：${openingName}`);
  }
  if (review.isSacrifice) {
    lines.push('特征提示：本手涉及弃子或主动暴露高价值子力。');
  }
  if (move.isCheckmate) {
    lines.push('特征提示：本手直接将死对手。');
  } else if (move.isCheck) {
    lines.push('特征提示：本手形成将军。');
  }

  return {
    system,
    user: lines.join('\n'),
  };
}

interface AiExecutionPayload {
  mode: 'commentary' | 'test';
  system: string;
  user: string;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}

async function extractErrorDetail(response: Response): Promise<string> {
  try {
    const rawText = await response.text();
    if (!rawText.trim()) return '';
    try {
      const parsed = JSON.parse(rawText) as {
        error?: { message?: string; status?: string } | string;
        message?: string;
      };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
      const errObj = typeof parsed?.error === 'object' && parsed.error !== null ? parsed.error : null;
      const msg = errObj?.message?.trim() || parsed?.message?.trim() || '';
      const status = errObj?.status?.trim() || '';
      if (msg && status && !msg.includes(status)) {
        return `${status}: ${msg}`;
      }
      return msg || rawText.trim().slice(0, 200);
    } catch {
      return rawText.trim().slice(0, 200);
    }
  } catch {
    return '';
  }
}

async function executeGeminiServerRequest(
  settings: AiReviewSettings,
  payload: AiExecutionPayload,
  externalSignal?: AbortSignal
): Promise<string> {
  const model = settings.model.trim() || 'gemini-2.5-flash';
  const serverUrl = payload.mode === 'test' ? '/api/gemini/test' : '/api/gemini/commentary';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), payload.timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('已取消请求');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        payload.mode === 'test'
          ? { model }
          : {
              model,
              system: payload.system,
              user: payload.user,
            }
      ),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await extractErrorDetail(response);
      if (detail) {
        throw new Error(detail.startsWith('HTTP ') ? detail : `HTTP ${response.status}：${detail}`);
      }
      throw new Error(`HTTP ${response.status}：Gemini 服务端请求失败`);
    }

    const data = (await response.json()) as { text?: string };
    const content = data?.text?.trim();
    if (!content) {
      throw new Error('接口未返回有效文本，请检查模型名称');
    }
    return content;
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('请求超时，请检查网络连接');
      }
      throw err;
    }
    throw new Error('接口请求失败，请稍后重试');
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function executeAiRequest(
  settings: AiReviewSettings,
  payload: AiExecutionPayload,
  externalSignal?: AbortSignal
): Promise<string> {
  if (isGeminiEndpoint(settings.endpoint)) {
    return executeGeminiServerRequest(settings, payload, externalSignal);
  }

  const apiKey = settings.apiKey.trim();
  const local = isLocalEndpoint(settings.endpoint);

  if (!apiKey && !local) {
    throw new Error('请先填写 API 密钥');
  }

  const model = settings.model.trim() || 'gpt-4o-mini';
  const url = normalizeChatCompletionsUrl(settings.endpoint);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), payload.timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('已取消请求');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const body = {
    model,
    temperature: payload.temperature,
    max_tokens: payload.maxTokens,
    messages: [
      { role: 'system', content: payload.system },
      { role: 'user', content: payload.user },
    ],
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await extractErrorDetail(response);
      if (detail) {
        throw new Error(`HTTP ${response.status}：${detail}`);
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error(`HTTP ${response.status}：API 密钥无效或无访问权限`);
      }
      if (response.status === 429) {
        throw new Error(`HTTP ${response.status}：请求过于频繁或额度不足`);
      }
      throw new Error(`HTTP ${response.status}：接口请求失败`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = data?.choices?.[0]?.message?.content?.trim();

    if (!content) {
      throw new Error('接口未返回有效文本，请检查模型名称与接口地址');
    }

    return content;
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('请求超时，请检查网络连接或接口地址');
      }
      if (
        err.name === 'TypeError' ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('CORS')
      ) {
        throw new Error(
          local
            ? '无法连接本地接口或跨域被拦截，请确认 Ollama 已启动并允许跨域'
            : '请求被跨域拦截或网络不可达，请检查接口 CORS 设置或网络'
        );
      }
      throw err;
    }
    throw new Error('接口请求失败，请稍后重试');
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function fetchAiMoveCommentary(
  settings: AiReviewSettings,
  req: AiMoveCommentaryRequest,
  externalSignal?: AbortSignal
): Promise<string> {
  if (!settings.enabled) {
    throw new Error('请先在设置中开启 AI 复盘点评');
  }

  const prompt = buildAiReviewPrompt(req);
  return executeAiRequest(
    settings,
    {
      mode: 'commentary',
      system: prompt.system,
      user: prompt.user,
      temperature: 0.65,
      maxTokens: 280,
      timeoutMs: 20000,
    },
    externalSignal
  );
}

/**
 * Verifies the configured endpoint, API key, and model using the exact same
 * server-side Gemini vs OpenAI-compatible routing as live commentary requests.
 */
export async function testAiConnection(
  settings: AiReviewSettings,
  externalSignal?: AbortSignal
): Promise<string> {
  return executeAiRequest(
    settings,
    {
      mode: 'test',
      system: '你是一个连通性测试助手，请只回复「连接正常」。',
      user: '测试连接',
      temperature: 0,
      maxTokens: 16,
      timeoutMs: 12000,
    },
    externalSignal
  );
}
