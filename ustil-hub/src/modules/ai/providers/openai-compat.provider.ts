import { Injectable } from '@nestjs/common';
import {
  LlmChatParams,
  LlmChatResult,
  LlmProvider,
  LlmStreamCallbacks,
  LlmUsage,
} from '../ai.types';

function sanitizeUpstreamError(status: number, rawText?: string): string {
  // 绝不回传上游原始堆栈或密钥，只抽取简短可读错误提示
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string }; message?: string };
      const msg = parsed.error?.message || parsed.message;
      if (typeof msg === 'string' && msg.trim()) {
        return `模型服务返回错误（HTTP ${status}）：${msg.trim().slice(0, 200)}`;
      }
    } catch {
      // ignore non-json
    }
  }
  return `模型服务请求失败（HTTP ${status}）`;
}

function estimateUsage(
  messages: Array<{ content: string }>,
  reply: string,
  usage?: Partial<{ prompt_tokens: number; completion_tokens: number; total_tokens: number }>,
): LlmUsage {
  if (usage && typeof usage.total_tokens === 'number' && usage.total_tokens > 0) {
    const promptTokens = Number(usage.prompt_tokens ?? 0);
    const completionTokens = Number(usage.completion_tokens ?? 0);
    return {
      promptTokens,
      completionTokens,
      totalTokens: Number(usage.total_tokens),
    };
  }
  // 无 usage 字段时按中英文混合经验估算（约 1.5 字符/token 下限 1）
  const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0);
  const promptTokens = Math.max(1, Math.ceil(inputChars / 1.8));
  const completionTokens = Math.max(1, Math.ceil(reply.length / 1.8));
  return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens };
}

/**
 * 通用 OpenAI 兼容 Chat Completions 实现（/v1/chat/completions）
 * 一份实现覆盖阿里云百炼兼容模式、DeepSeek、OpenAI、Moonshot、智谱、OpenRouter 等主流厂商。
 * 安全约束：强制 redirect: 'error' 禁止跟随重定向；错误信息脱敏不回显密钥。
 */
@Injectable()
export class OpenAiCompatProvider implements LlmProvider {
  private buildEndpoint(baseUrl: string): string {
    const clean = baseUrl.replace(/\/+$/, '');
    return clean.endsWith('/chat/completions') ? clean : `${clean}/chat/completions`;
  }

  async complete(params: LlmChatParams): Promise<LlmChatResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 60000);
    try {
      const res = await fetch(this.buildEndpoint(params.baseUrl), {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify({
          model: params.model,
          messages: params.messages,
          temperature: params.temperature ?? 0.7,
          max_tokens: params.maxTokens ?? 1024,
          stream: false,
        }),
        signal: controller.signal,
      });

      const rawText = await res.text();
      if (!res.ok) {
        throw new Error(sanitizeUpstreamError(res.status, rawText));
      }

      let data: {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('模型服务返回了无法解析的响应');
      }

      const content = data.choices?.[0]?.message?.content?.trim() ?? '';
      if (!content) {
        throw new Error('模型服务返回了空回复');
      }

      return {
        content,
        model: data.model || params.model,
        usage: estimateUsage(params.messages, content, data.usage),
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('模型服务请求超时，请稍后重试');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async streamComplete(
    params: LlmChatParams,
    callbacks: LlmStreamCallbacks,
  ): Promise<LlmChatResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 60000);
    try {
      const res = await fetch(this.buildEndpoint(params.baseUrl), {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify({
          model: params.model,
          messages: params.messages,
          temperature: params.temperature ?? 0.7,
          max_tokens: params.maxTokens ?? 1024,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(sanitizeUpstreamError(res.status, errText));
      }

      if (!res.body) {
        // 无可读流时回退非流式
        return this.complete(params);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullContent = '';
      let resolvedModel = params.model;
      let usageObj: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || !line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              model?: string;
              choices?: Array<{ delta?: { content?: string } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
            };
            if (parsed.model) resolvedModel = parsed.model;
            if (parsed.usage) usageObj = parsed.usage;
            const delta = parsed.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              fullContent += delta;
              callbacks.onDelta(delta);
            }
          } catch {
            // 忽略单个非 JSON 心跳行
          }
        }
      }

      const reply = fullContent.trim();
      if (!reply) {
        throw new Error('模型服务返回了空回复');
      }

      return {
        content: reply,
        model: resolvedModel,
        usage: estimateUsage(params.messages, reply, usageObj),
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('模型服务流式响应超时，请稍后重试');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
