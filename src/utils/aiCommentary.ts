import type { AiReviewSettings, MoveReviewData, ParsedMove } from '../types/chess';
import { CLASSIFICATION_META, formatEvalScore } from './chessLogic';

export interface AiProviderPreset {
  id: 'gemini' | 'openai' | 'deepseek' | 'siliconflow' | 'ollama';
  label: string;
  endpoint: string;
  requiresKey: boolean;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'gemini',
    label: 'Google AI Studio',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    requiresKey: false,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    requiresKey: true,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1',
    requiresKey: true,
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    endpoint: 'https://api.siliconflow.cn/v1',
    requiresKey: true,
  },
  {
    id: 'ollama',
    label: 'Ollama 本地',
    endpoint: 'http://localhost:11434/v1',
    requiresKey: false,
  },
];

export interface AiModelFetchErrorInfo {
  detail: string;
  hint: string;
  status?: number;
}

export class AiModelFetchError extends Error {
  readonly info: AiModelFetchErrorInfo;

  constructor(info: AiModelFetchErrorInfo) {
    super(info.detail);
    this.name = 'AiModelFetchError';
    this.info = info;
  }
}

const modelListCache = new Map<string, string[]>();

export function normalizeModelCacheKey(rawEndpoint: string): string {
  const parsed = validateAiBaseUrl(rawEndpoint);
  const cleanPath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/openai\/chat\/completions$/i, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/models$/i, '');
  return `${parsed.origin.toLowerCase()}${cleanPath}`;
}

export function getCachedAiModels(rawEndpoint: string): string[] | null {
  try {
    const key = normalizeModelCacheKey(rawEndpoint);
    const cached = modelListCache.get(key);
    return cached ? [...cached] : null;
  } catch {
    return null;
  }
}

export function clearAiModelsCache(): void {
  modelListCache.clear();
}

export interface AiMoveCommentaryRequest {
  move: ParsedMove;
  review: MoveReviewData;
  openingName?: string;
}

/**
 * Strictly validates that a user-supplied AI endpoint URL is a complete
 * http:// or https:// URL (trimmed), rejecting empty strings, relative paths
 * (such as `/api/...` or `/v1`), and non-HTTP(S) schemes before any fetch().
 */
export function validateAiBaseUrl(rawEndpoint: string): URL {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) {
    throw new Error('请先填写 API 接口地址（需以 http:// 或 https:// 开头）');
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('API 接口地址格式无效，必须以 http:// 或 https:// 开头');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('API 接口地址格式无效，必须以 http:// 或 https:// 开头');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('API 接口地址格式无效，必须以 http:// 或 https:// 开头');
  }

  if (!parsed.hostname) {
    throw new Error('API 接口地址格式无效，缺少有效域名');
  }

  return parsed;
}

export function isGeminiEndpoint(rawEndpoint: string): boolean {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) return false;
  try {
    const parsed = validateAiBaseUrl(trimmed);
    return parsed.hostname.toLowerCase().includes('generativelanguage.googleapis.com');
  } catch {
    return false;
  }
}

/**
 * Validates a user-supplied base URL or completions endpoint
 * and normalizes it to a `/chat/completions` URL.
 * Rejects relative paths and non-HTTP(S) protocols for safety.
 */
export function normalizeChatCompletionsUrl(rawEndpoint: string): string {
  const parsed = validateAiBaseUrl(rawEndpoint);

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
  const parsed = validateAiBaseUrl(rawEndpoint);

  const cleanModel = model.trim().replace(/^models\//, '');
  if (!cleanModel) {
    throw new Error('请先拉取并选择可用模型');
  }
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

/**
 * Validates and normalizes an OpenAI-compatible baseUrl to its `/models` endpoint.
 */
export function normalizeModelsUrl(rawEndpoint: string): string {
  const parsed = validateAiBaseUrl(rawEndpoint);
  const cleanPath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '');
  parsed.pathname = cleanPath.endsWith('/models') ? cleanPath : `${cleanPath}/models`;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

const NON_TEXT_GEMINI_MODEL_RE =
  /(^|[-_/])(embedding|text-embedding|aqa|imagen|veo|tts|native-audio)([-_/]|$)/i;

/**
 * Extracts deduplicated, sorted text-capable Gemini model IDs whose
 * `supportedGenerationMethods` includes `generateContent`.
 */
export function parseGeminiModelsResponse(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  const rawModels = (data as { models?: unknown }).models;
  if (!Array.isArray(rawModels)) return [];

  const ids = new Set<string>();
  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { name?: unknown; supportedGenerationMethods?: unknown };
    const methods = Array.isArray(rec.supportedGenerationMethods)
      ? rec.supportedGenerationMethods
      : [];
    if (!methods.includes('generateContent')) continue;
    if (typeof rec.name !== 'string') continue;
    const id = rec.name.trim().replace(/^models\//, '');
    if (!id || NON_TEXT_GEMINI_MODEL_RE.test(id)) continue;
    ids.add(id);
  }
  return Array.from(ids).sort((a, b) => a.localeCompare(b));
}

/**
 * Extracts deduplicated, sorted model IDs from OpenAI-compatible `/models` responses (`data[].id`).
 */
export function parseOpenAiModelsResponse(data: unknown): string[] {
  const rawList = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { data?: unknown }).data)
      ? ((data as { data: unknown[] }).data)
      : [];

  const ids = new Set<string>();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id === 'string' && id.trim()) {
      ids.add(id.trim());
    }
  }
  return Array.from(ids).sort((a, b) => a.localeCompare(b));
}

export function isLocalEndpoint(urlStr: string): boolean {
  try {
    const u = validateAiBaseUrl(urlStr);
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

export function isHtmlPayload(contentType: string, rawText: string): boolean {
  if (contentType.toLowerCase().includes('text/html')) {
    return true;
  }
  return /^\s*(<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(rawText);
}

/**
 * Strips script/style blocks and HTML tags, decodes common entities,
 * collapses whitespace, and caps output to at most `maxLen` characters (default 120).
 */
export function summarizeHtmlError(rawText: string, maxLen = 120): string {
  const withoutScripts = rawText
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');

  const titleMatch = withoutScripts.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const candidate = titleMatch?.[1]?.trim() ? titleMatch[1] : withoutScripts;

  const stripped = candidate
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) return '';
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

export function formatHttpErrorMessage(
  status: number,
  contentType: string,
  rawText: string,
  fallbackMessage: string,
  options?: { isServerProxy?: boolean }
): string {
  const trimmed = rawText.trim();

  if (isHtmlPayload(contentType, trimmed)) {
    const summary = summarizeHtmlError(trimmed, 120);
    if (options?.isServerProxy && status === 404) {
      const hint = summary ? `（${summary}）` : '';
      return `HTTP 404：当前站点未找到 /api/gemini 服务端接口${hint}，若部署在 Netlify 等静态托管平台请改用支持跨域的第三方 API 接口`;
    }
    return summary
      ? `HTTP ${status}：接口返回了 HTML 页面（${summary}），请检查接口地址是否正确`
      : `HTTP ${status}：接口返回了 HTML 页面，请检查接口地址是否完整正确`;
  }

  if (!trimmed) {
    return `HTTP ${status}：${fallbackMessage}`;
  }

  const looksJson =
    contentType.toLowerCase().includes('json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (looksJson) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string; status?: string } | string;
        message?: string;
      };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        const msg = parsed.error.trim();
        return msg.startsWith('HTTP ') ? msg : `HTTP ${status}：${msg.slice(0, 200)}`;
      }
      const errObj =
        typeof parsed?.error === 'object' && parsed.error !== null ? parsed.error : null;
      const msg = errObj?.message?.trim() || parsed?.message?.trim() || '';
      const errStatus = errObj?.status?.trim() || '';
      if (msg && errStatus && !msg.includes(errStatus)) {
        return `HTTP ${status}：${`${errStatus}: ${msg}`.slice(0, 200)}`;
      }
      if (msg) {
        return msg.startsWith('HTTP ') ? msg : `HTTP ${status}：${msg.slice(0, 200)}`;
      }
    } catch {
      // Fall through to plain-text sanitization
    }
  }

  const summary = summarizeHtmlError(trimmed, 120);
  if (summary) {
    return summary.startsWith('HTTP ') ? summary : `HTTP ${status}：${summary}`;
  }
  return `HTTP ${status}：${fallbackMessage}`;
}

export async function parseJsonResponse<T>(
  response: Response,
  options?: { isServerProxy?: boolean; fallbackErrorMessage?: string }
): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();

  if (!response.ok) {
    throw new Error(
      formatHttpErrorMessage(
        response.status,
        contentType,
        rawText,
        options?.fallbackErrorMessage ?? '接口请求失败',
        { isServerProxy: options?.isServerProxy }
      )
    );
  }

  if (!contentType.toLowerCase().includes('json')) {
    if (isHtmlPayload(contentType, rawText)) {
      const summary = summarizeHtmlError(rawText, 120);
      if (options?.isServerProxy) {
        const detail = summary ? `（${summary}）` : '';
        throw new Error(
          `HTTP ${response.status}：接口返回了 HTML 页面而非 JSON${detail}，请确认当前环境已部署 /api/gemini 服务端接口`
        );
      }
      throw new Error(
        summary
          ? `HTTP ${response.status}：接口返回了 HTML 页面而非 JSON（${summary}），请检查接口地址是否正确`
          : `HTTP ${response.status}：接口返回了 HTML 页面而非 JSON，请检查接口地址是否正确`
      );
    }
    throw new Error(
      `HTTP ${response.status}：接口响应不是 JSON 格式（${contentType || '未知 Content-Type'}），请检查接口地址是否正确`
    );
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error(`HTTP ${response.status}：接口返回的 JSON 内容无法解析`);
  }
}

export function classifyHttpModelFetchError(
  status: number,
  contentType: string,
  rawText: string,
  options?: { isServerProxy?: boolean }
): AiModelFetchErrorInfo {
  const trimmed = rawText.trim();

  if (isHtmlPayload(contentType, trimmed)) {
    const summary = summarizeHtmlError(trimmed, 120);
    const detail = summary
      ? `HTTP ${status}：接口返回了 HTML 页面（${summary}）`
      : `HTTP ${status}：接口返回了 HTML 页面而非 JSON`;
    const hint = options?.isServerProxy
      ? '当前站点可能未部署 /api/gemini 服务端接口（如静态托管），或 Base URL 路径有误；请检查 Base URL 是否多了或少了 /v1、/v1beta 等路径。'
      : '请检查 Base URL 是否多了或少了 /v1、/v1beta 等路径。';
    return { status, detail, hint };
  }

  const upstreamMsg = extractJsonErrorMessage(contentType, trimmed);

  if (status === 401 || status === 403) {
    return {
      status,
      detail: upstreamMsg
        ? `HTTP ${status}：${upstreamMsg}`
        : `HTTP ${status}：密钥无效或无权限`,
      hint: '请检查 API Key 是否完整、是否有效，以及所属平台是否与当前接口地址匹配。',
    };
  }

  if (status === 404) {
    const summary = upstreamMsg || summarizeHtmlError(trimmed, 120);
    return {
      status,
      detail: summary ? `HTTP 404：${summary}` : 'HTTP 404：未找到模型列表接口',
      hint: options?.isServerProxy
        ? '当前环境未找到服务端 /api/gemini/models 接口，请检查部署环境或改用其他支持跨域的接口。'
        : '请检查 Base URL 是否多了或少了 /v1、/v1beta 等路径。',
    };
  }

  if (status === 429 || status >= 500) {
    const summary = upstreamMsg || summarizeHtmlError(trimmed, 120);
    return {
      status,
      detail: summary
        ? `HTTP ${status}：${summary}`
        : status === 429
          ? 'HTTP 429：请求过于频繁或额度不足'
          : `HTTP ${status}：服务端异常`,
      hint: '请稍后重试，或检查账户额度与目标服务状态。',
    };
  }

  const summary = upstreamMsg || summarizeHtmlError(trimmed, 120);
  return {
    status,
    detail: summary ? `HTTP ${status}：${summary}` : `HTTP ${status}：获取模型列表失败`,
    hint: '请检查接口地址、密钥与模型接口权限后重试。',
  };
}

function extractJsonErrorMessage(contentType: string, trimmed: string): string {
  if (!trimmed) return '';
  const looksJson =
    contentType.toLowerCase().includes('json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');
  if (!looksJson) return '';
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string; status?: string } | string;
      message?: string;
    };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim().slice(0, 200);
    }
    const errObj =
      typeof parsed?.error === 'object' && parsed.error !== null ? parsed.error : null;
    const msg = errObj?.message?.trim() || parsed?.message?.trim() || '';
    const errStatus = errObj?.status?.trim() || '';
    if (msg && errStatus && !msg.includes(errStatus)) {
      return `${errStatus}: ${msg}`.slice(0, 200);
    }
    return msg.slice(0, 200);
  } catch {
    return '';
  }
}

/**
 * Fetches real available text-generation models from the configured endpoint.
 * Caches successful results by normalized baseUrl so switching tabs never re-fetches.
 * Always throws AiModelFetchError with explicit `detail` and `hint` on failure.
 */
export async function fetchAvailableAiModels(
  settings: Pick<AiReviewSettings, 'endpoint' | 'apiKey'>,
  options?: { forceRefresh?: boolean; signal?: AbortSignal; timeoutMs?: number }
): Promise<string[]> {
  let validatedBaseUrl: URL;
  try {
    validatedBaseUrl = validateAiBaseUrl(settings.endpoint);
  } catch (err) {
    throw new AiModelFetchError({
      detail: err instanceof Error ? err.message : 'API 接口地址格式无效，必须以 http:// 或 https:// 开头',
      hint: '请填写完整的接口地址（例如 https://api.openai.com/v1），不要使用相对路径。',
    });
  }

  const cacheKey = normalizeModelCacheKey(validatedBaseUrl.toString());
  if (!options?.forceRefresh) {
    const cached = modelListCache.get(cacheKey);
    if (cached && cached.length > 0) {
      return [...cached];
    }
  }

  const gemini = isGeminiEndpoint(validatedBaseUrl.toString());
  const local = isLocalEndpoint(validatedBaseUrl.toString());
  const apiKey = settings.apiKey.trim();

  if (!gemini && !local && !apiKey) {
    throw new AiModelFetchError({
      detail: '尚未填写 API Key',
      hint: '请先输入与当前接口地址匹配的 API Key，再点击「刷新模型」。',
    });
  }

  const requestUrl = gemini
    ? apiKey
      ? '/api/ai/models'
      : '/api/gemini/models'
    : normalizeModelsUrl(validatedBaseUrl.toString());

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options?.timeoutMs ?? 12000);
  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeoutId);
      throw new AiModelFetchError({
        detail: '已取消获取模型列表',
        hint: '如需重新拉取，请点击「刷新模型」。',
      });
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const doFetchAndParse = async (
    fetchUrl: string,
    init: RequestInit,
    isProxy: boolean
  ): Promise<string[]> => {
    const response = await fetch(fetchUrl, { ...init, signal: controller.signal });
    const contentType = response.headers.get('content-type') || '';
    const rawText = await response.text();

    if (!response.ok || !contentType.toLowerCase().includes('json')) {
      throw new AiModelFetchError(
        classifyHttpModelFetchError(response.status, contentType, rawText, {
          isServerProxy: isProxy,
        })
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new AiModelFetchError({
        status: response.status,
        detail: `HTTP ${response.status}：接口返回的 JSON 内容无法解析`,
        hint: '请检查 Base URL 是否指向正确的模型列表接口。',
      });
    }

    const models = gemini
      ? parseGeminiModelsResponse(parsed)
      : parseOpenAiModelsResponse(parsed);

    if (models.length === 0) {
      throw new AiModelFetchError({
        detail: '未找到可用于文本对话的模型',
        hint: '请检查账户模型权限或更换其他接口地址。',
      });
    }

    return models;
  };

  try {
    let models: string[];
    if (gemini) {
      models = await doFetchAndParse(
        requestUrl,
        apiKey
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ baseUrl: validatedBaseUrl.toString(), apiKey }),
            }
          : { method: 'GET', headers: { Accept: 'application/json' } },
        true
      );
    } else {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      try {
        models = await doFetchAndParse(
          requestUrl,
          { method: 'GET', mode: 'cors', credentials: 'omit', headers },
          false
        );
      } catch (directErr) {
        const isCorsOrNetwork =
          !local &&
          !(directErr instanceof AiModelFetchError) &&
          directErr instanceof Error &&
          (directErr.name === 'TypeError' ||
            directErr.message.includes('Failed to fetch') ||
            directErr.message.includes('NetworkError') ||
            directErr.message.includes('CORS'));
        if (!isCorsOrNetwork) {
          throw directErr;
        }
        // Automatically retry via same-origin Worker/Express proxy on CORS or network block
        try {
          models = await doFetchAndParse(
            '/api/ai/models',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ baseUrl: validatedBaseUrl.toString(), apiKey }),
            },
            true
          );
        } catch (proxyErr) {
          // If same-origin proxy route is absent (static host HTML 404), keep clear CORS guidance
          if (proxyErr instanceof AiModelFetchError && proxyErr.info.status === 404) {
            throw directErr;
          }
          throw proxyErr;
        }
      }
    }

    modelListCache.set(cacheKey, models);
    return [...models];
  } catch (err) {
    if (err instanceof AiModelFetchError) {
      throw err;
    }
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new AiModelFetchError({
          detail: '获取模型列表超时',
          hint: '请检查网络连接或稍后重试。',
        });
      }
      if (
        err.name === 'TypeError' ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError') ||
        err.message.includes('CORS')
      ) {
        throw new AiModelFetchError({
          detail: local
            ? '无法连接本地接口或跨域被拦截（Failed to fetch）'
            : '请求被拦截或网络不可达（Failed to fetch / CORS）',
          hint: local
            ? '请确认本地 Ollama 服务已启动并允许跨域访问。'
            : '请检查网络连接、确认目标接口已开启 CORS，或改用支持跨域的代理/本地配置。',
        });
      }
      throw new AiModelFetchError({
        detail: err.message || '获取模型列表失败',
        hint: '请检查接口地址与网络状态后重试。',
      });
    }
    throw new AiModelFetchError({
      detail: '获取模型列表失败',
      hint: '请稍后重试或检查接口配置。',
    });
  } finally {
    clearTimeout(timeoutId);
    if (options?.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function executeGeminiProxyRequest(
  settings: AiReviewSettings,
  baseUrl: string,
  payload: AiExecutionPayload,
  externalSignal?: AbortSignal
): Promise<string> {
  const model = settings.model.trim();
  if (!model) {
    throw new Error('请先拉取并选择可用模型');
  }
  const apiKey = settings.apiKey.trim();
  const useGenericProxy = Boolean(apiKey);
  const serverUrl = useGenericProxy
    ? '/api/ai/chat'
    : payload.mode === 'test'
      ? '/api/gemini/test'
      : '/api/gemini/commentary';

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
        useGenericProxy
          ? {
              baseUrl,
              apiKey,
              model,
              system: payload.system,
              user: payload.user,
              temperature: payload.temperature,
              maxTokens: payload.maxTokens,
            }
          : payload.mode === 'test'
            ? { model }
            : {
                model,
                system: payload.system,
                user: payload.user,
              }
      ),
      signal: controller.signal,
    });

    const data = await parseJsonResponse<{ text?: string }>(response, {
      isServerProxy: true,
      fallbackErrorMessage: 'Gemini 服务端请求失败',
    });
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
  // Strictly validate full http(s) baseUrl before any routing or fetch()
  const validatedBaseUrl = validateAiBaseUrl(settings.endpoint);

  if (isGeminiEndpoint(validatedBaseUrl.toString())) {
    return executeGeminiProxyRequest(
      settings,
      validatedBaseUrl.toString(),
      payload,
      externalSignal
    );
  }

  const apiKey = settings.apiKey.trim();
  const local = isLocalEndpoint(validatedBaseUrl.toString());

  if (!apiKey && !local) {
    throw new Error('请先填写 API 密钥');
  }

  const model = settings.model.trim();
  if (!model) {
    throw new Error('请先拉取并选择可用模型');
  }
  const url = normalizeChatCompletionsUrl(validatedBaseUrl.toString());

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
    let response: Response;
    let viaProxy = false;
    try {
      response = await fetch(url, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (directErr) {
      const isCorsOrNetwork =
        !local &&
        directErr instanceof Error &&
        (directErr.name === 'TypeError' ||
          directErr.message.includes('Failed to fetch') ||
          directErr.message.includes('NetworkError') ||
          directErr.message.includes('CORS'));
      if (!isCorsOrNetwork) {
        throw directErr;
      }
      // Retry via same-origin Worker/Express AI proxy when direct call hits CORS/network block
      const proxyResp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          baseUrl: validatedBaseUrl.toString(),
          apiKey,
          model,
          system: payload.system,
          user: payload.user,
          temperature: payload.temperature,
          maxTokens: payload.maxTokens,
        }),
        signal: controller.signal,
      });
      if (proxyResp.status === 404) {
        throw directErr;
      }
      response = proxyResp;
      viaProxy = true;
    }

    const data = await parseJsonResponse<{
      text?: string;
      choices?: Array<{ message?: { content?: string } }>;
    }>(response, {
      isServerProxy: viaProxy,
      fallbackErrorMessage:
        response.status === 401 || response.status === 403
          ? 'API 密钥无效或无访问权限'
          : response.status === 429
            ? '请求过于频繁或额度不足'
            : '接口请求失败',
    });

    const content = viaProxy
      ? data?.text?.trim()
      : data?.choices?.[0]?.message?.content?.trim();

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
