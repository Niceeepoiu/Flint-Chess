import type { AiReviewSettings, MoveReviewData, ParsedMove } from '../types/chess';
import { CLASSIFICATION_META, formatEvalScore } from './chessLogic';

export interface AiMoveCommentaryRequest {
  move: ParsedMove;
  review: MoveReviewData;
  openingName?: string;
}

/**
 * Validates a user-supplied OpenAI-compatible base URL or completions endpoint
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

export async function fetchAiMoveCommentary(
  settings: AiReviewSettings,
  req: AiMoveCommentaryRequest,
  externalSignal?: AbortSignal
): Promise<string> {
  if (!settings.enabled) {
    throw new Error('请先在设置中启用 AI 复盘点评');
  }

  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    throw new Error('请先在设置中填写 API Key');
  }

  const url = normalizeChatCompletionsUrl(settings.endpoint);
  const model = settings.model.trim() || 'gpt-4o-mini';
  const prompt = buildAiReviewPrompt(req);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('已取消请求');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.65,
        max_tokens: 280,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        detail = errJson?.error?.message?.trim() || '';
      } catch {
        // ignore non-JSON body
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('API Key 无效或无访问权限（请检查密钥与接口配置）');
      }
      if (response.status === 429) {
        throw new Error('请求过于频繁或额度不足，请稍后再试');
      }
      throw new Error(detail ? `接口返回错误（${response.status}）：${detail}` : `接口请求失败（HTTP ${response.status}）`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('AI 未返回有效点评内容，请检查模型名称与接口兼容性');
    }

    return content;
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('请求超时，请检查网络连接或接口地址');
      }
      if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        throw new Error('网络请求失败，可能是接口地址有误或服务未开启跨域支持（CORS）');
      }
      throw err;
    }
    throw new Error('AI 点评请求失败，请稍后重试');
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
