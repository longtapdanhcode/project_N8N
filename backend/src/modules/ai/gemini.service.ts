import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI, Type } from '@google/genai';

export interface ConversationTurn {
  question: string;
  answer: string;
}

/**
 * Lịch sử chỉ để hiểu câu hỏi nối tiếp; câu trả lời cũ không phải nguồn căn cứ.
 * Mỗi câu cắt ngắn để không lấn chỗ tài liệu tham khảo.
 */
export function formatHistory(history: ConversationTurn[] = []) {
  if (!history.length) return '';
  const turns = history
    .map(
      (t, i) =>
        `[${i + 1}] Hỏi: ${t.question.slice(0, 500)}\nĐáp: ${t.answer.slice(0, 800)}`,
    )
    .join('\n');
  return `Các lượt hỏi đáp trước trong cùng cuộc trò chuyện (chỉ dùng để hiểu câu hỏi hiện tại đang nói về gì, không dùng làm căn cứ trả lời):\n${turns}\n\n`;
}

export interface StructuredAiResponse {
  answer: string;
  confidence_score: number;
  citations: string[];
  requires_human_escalation: boolean;
  suggested_actions: string[];
}

export const STRUCTURED_AI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    answer: {
      type: Type.STRING,
      description: 'câu trả lời súc tích, rõ ràng cho sinh viên dựa trên tài liệu tham khảo',
    },
    confidence_score: {
      type: Type.NUMBER,
      description: 'thang điểm 0 - 1 đánh giá độ tin cậy dựa trên tài liệu',
    },
    citations: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
      description: 'danh sách tiêu đề các tài liệu tham khảo được dùng để trả lời',
    },
    requires_human_escalation: {
      type: Type.BOOLEAN,
      description: 'true nếu câu hỏi nằm ngoài phạm vi tài liệu hoặc điểm tin cậy < 0.6',
    },
    suggested_actions: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
      description: 'gợi ý các hành động tiếp theo cho sinh viên',
    },
  },
  required: [
    'answer',
    'confidence_score',
    'citations',
    'requires_human_escalation',
    'suggested_actions',
  ],
};

export interface ThesisDocumentAiReview {
  summary: string;
  score: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
}

export const THESIS_DOC_REVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Nhận xét tổng quan chi tiết (3-5 câu) bằng tiếng Việt dựa trực tiếp vào nội dung tệp sinh viên nộp',
    },
    score: {
      type: Type.NUMBER,
      description: 'Điểm tham khảo thang 0 đến 10 (có thể lẻ 0.5)',
    },
    strengths: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 đến 4 điểm mạnh cụ thể rút ra từ nội dung tệp',
    },
    weaknesses: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 đến 4 điểm thiếu sót hoặc chưa rõ cần chỉnh sửa',
    },
    suggestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 đến 4 đề xuất cải thiện cụ thể cho sinh viên',
    },
  },
  required: ['summary', 'score', 'strengths', 'weaknesses', 'suggestions'],
};

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly ai: GoogleGenAI;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (!apiKey) {
      const errorMsg = 'GEMINI_API_KEY is not defined in application configuration.';
      this.logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    this.ai = new GoogleGenAI({ apiKey });
  }

  /**
   * Generates a 768-dimensional vector embedding for the provided text.
   * Uses gemini-embedding-001 by default with fallback to text-embedding-004.
   *
   * @param text The input string to embed
   * @returns Array of numbers representing the 768-dimensional embedding vector
   */
  async generateEmbedding(text: string): Promise<number[]> {
    if (!text || text.trim() === '') {
      const errorMsg = 'Input text for generating embedding cannot be empty.';
      this.logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    const primaryModel = this.configService.get<string>(
      'GEMINI_EMBEDDING_MODEL',
      'gemini-embedding-001',
    );
    const fallbackModel =
      primaryModel === 'gemini-embedding-001'
        ? 'text-embedding-004'
        : 'gemini-embedding-001';

    try {
      return await this.executeWithRetry(
        () => this.callEmbedApi(primaryModel, text),
        primaryModel,
      );
    } catch (error: any) {
      if (
        error?.status === 404 ||
        error?.message?.includes('not found') ||
        error?.message?.includes('404')
      ) {
        this.logger.warn(
          `Model '${primaryModel}' not found in current API version. Falling back to '${fallbackModel}'...`,
        );
        try {
          return await this.executeWithRetry(
            () => this.callEmbedApi(fallbackModel, text),
            fallbackModel,
          );
        } catch (fallbackError: any) {
          const fallbackMsg =
            fallbackError instanceof Error
              ? fallbackError.message
              : String(fallbackError);
          this.logger.error(
            `Failed to generate embedding with fallback model: ${fallbackMsg}`,
            fallbackError instanceof Error ? fallbackError.stack : undefined,
          );
          throw fallbackError;
        }
      }

      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to generate embedding with Gemini: ${errorMessage}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
  }

  /**
   * Generates embeddings in batches with concurrency control to prevent rate limiting.
   *
   * @param texts Array of string chunks to embed
   * @param concurrency Number of parallel requests per batch (default: 5)
   * @returns Array of 768-dimensional embedding vectors
   */
  async generateBatchEmbeddings(
    texts: string[],
    concurrency = 5,
  ): Promise<number[][]> {
    if (!texts || texts.length === 0) {
      return [];
    }

    this.logger.log(
      `Generating batch embeddings for ${texts.length} items (concurrency: ${concurrency})...`,
    );

    const embeddings: number[][] = [];
    for (let i = 0; i < texts.length; i += concurrency) {
      const batch = texts.slice(i, i + concurrency);
      const batchPromises = batch.map((text) => this.generateEmbedding(text));
      const batchResults = await Promise.all(batchPromises);
      embeddings.push(...batchResults);
    }

    this.logger.log(
      `Successfully generated batch embeddings for ${texts.length} items.`,
    );
    return embeddings;
  }

  /**
   * Generates a structured JSON response using Gemini Structured Outputs.
   * Ensures output adheres strictly to StructuredAiResponse schema.
   * Resilient against temporary 503/429 spikes via exponential backoff and fallback model chain.
   *
   * @param prompt The question or user prompt
   * @param contextDocs Array of relevant context text snippets
   * @returns Validated StructuredAiResponse object
   */
  async generateStructuredResponse(
    prompt: string,
    contextDocs: string[] = [],
    history: ConversationTurn[] = [],
  ): Promise<StructuredAiResponse> {
    if (!prompt || prompt.trim() === '') {
      const errorMsg = 'Prompt cannot be empty.';
      this.logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    const primaryModel = this.configService.get<string>(
      'GEMINI_MODEL',
      'gemini-3.5-flash-lite',
    );
    const fallbackModel = this.configService.get<string>(
      'GEMINI_FALLBACK_MODEL',
      'gemini-3.5-flash-lite',
    );
    const modelChain = Array.from(
      new Set([
        'gemini-3.5-flash-lite',
        primaryModel,
        fallbackModel,
        'gemini-2.5-flash-lite',
        'gemini-3.8-flash',
      ]),
    );

    const contextText =
      contextDocs && contextDocs.length > 0
        ? contextDocs.join('\n\n---\n\n')
        : 'Không có tài liệu tham khảo nào được tìm thấy.';

    const contents = `Dưới đây là các tài liệu tham khảo được cung cấp:\n${contextText}\n\n${formatHistory(history)}Câu hỏi của sinh viên:\n${prompt}`;

    let lastError: any;
    for (const model of modelChain) {
      try {
        return await this.executeWithRetry(
          () => this.callGenerateStructuredContent(model, contents),
          model,
        );
      } catch (error: any) {
        lastError = error;
        this.logger.warn(
          `Model '${model}' failed: ${error?.message || error}. Falling back to next model in chain...`,
        );
      }
    }

    const errorMessage =
      lastError instanceof Error ? lastError.message : String(lastError);
    this.logger.error(
      `All models in fallback chain failed: ${errorMessage}`,
      lastError instanceof Error ? lastError.stack : undefined,
    );
    throw lastError;
  }

  /**
   * Đánh giá chi tiết nội dung tệp đề cương hoặc tệp báo cáo đồ án sinh viên nộp.
   */
  async evaluateThesisDocument(input: {
    kind: 'outline' | 'report';
    courseName?: string;
    title: string;
    description?: string;
    fileName: string;
    documentText: string;
  }): Promise<ThesisDocumentAiReview> {
    const docLabel =
      input.kind === 'outline' ? 'Đề cương đồ án' : 'Báo cáo đồ án';
    const snippet = input.documentText.slice(0, 18_000);
    const prompt = [
      `Bạn là giảng viên hướng dẫn đồ án tại Trường Đại học CNTT và Truyền thông Việt - Hàn (VKU).`,
      `Hãy đọc kỹ nội dung tệp "${docLabel}" mà sinh viên nộp và đưa ra đánh giá chi tiết, khách quan bằng tiếng Việt.`,
      `Học phần: ${input.courseName || 'Đồ án'}`,
      `Tên đề tài: ${input.title}`,
      input.description ? `Mô tả yêu cầu: ${input.description}` : '',
      `Tên tệp: ${input.fileName}`,
      `--- NỘI DUNG TỆP SINH VIÊN NỘP ---`,
      snippet,
      `--- HẾT NỘI DUNG ---`,
      `Hãy nhận xét sát nội dung thực tế trong tệp (mục tiêu, phạm vi, kiến trúc/phương pháp, kết quả, tính logic và trình bày), cho điểm tham khảo 0-10 và nêu rõ điểm mạnh, thiếu sót, gợi ý chỉnh sửa.`,
    ]
      .filter(Boolean)
      .join('\n');

    const primaryModel = this.configService.get<string>(
      'GEMINI_MODEL',
      'gemini-3.5-flash-lite',
    );
    const fallbackModel = this.configService.get<string>(
      'GEMINI_FALLBACK_MODEL',
      'gemini-3.5-flash-lite',
    );
    const modelChain = Array.from(
      new Set([
        'gemini-3.5-flash-lite',
        primaryModel,
        fallbackModel,
        'gemini-2.5-flash-lite',
        'gemini-3.8-flash',
      ]),
    );

    let lastError: any;
    for (const model of modelChain) {
      try {
        return await this.executeWithRetry(async () => {
          const response = await this.ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: THESIS_DOC_REVIEW_SCHEMA,
              temperature: 0.3,
            },
          });
          const text = response.text;
          if (!text) {
            throw new Error(`Empty response from Gemini model '${model}'.`);
          }
          const parsed = JSON.parse(text) as ThesisDocumentAiReview;
          const rawScore = Number(parsed.score);
          const score = Number.isFinite(rawScore)
            ? Math.max(0, Math.min(10, Math.round(rawScore * 10) / 10))
            : 0;
          return {
            summary: String(parsed.summary || '').trim(),
            score,
            strengths: Array.isArray(parsed.strengths)
              ? parsed.strengths.filter((s) => typeof s === 'string' && s.trim())
              : [],
            weaknesses: Array.isArray(parsed.weaknesses)
              ? parsed.weaknesses.filter((s) => typeof s === 'string' && s.trim())
              : [],
            suggestions: Array.isArray(parsed.suggestions)
              ? parsed.suggestions.filter((s) => typeof s === 'string' && s.trim())
              : [],
          };
        }, model);
      } catch (error: any) {
        lastError = error;
        this.logger.warn(
          `Thesis doc evaluation model '${model}' failed: ${error?.message || error}`,
        );
      }
    }
    throw lastError;
  }

  private isRetryableError(error: any): boolean {
    const status = error?.status || error?.code;
    const msg = error?.message || String(error);
    return (
      status === 503 ||
      status === 429 ||
      msg.includes('503') ||
      msg.includes('429') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('high demand')
    );
  }

  private async executeWithRetry<T>(
    action: () => Promise<T>,
    modelName: string,
    maxRetries = 3,
  ): Promise<T> {
    const delays = [1000, 2000, 4000];
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await action();
      } catch (error: any) {
        if (attempt < maxRetries && this.isRetryableError(error)) {
          const delayMs = delays[attempt] ?? 4000;
          this.logger.warn(
            `Gemini API returned retryable error for '${modelName}'. Retrying in ${delayMs / 1000}s (attempt ${attempt + 1}/${maxRetries})...`,
          );
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
        throw error;
      }
    }
    throw new Error('Unreachable retry state');
  }

  private async callGenerateStructuredContent(
    model: string,
    contents: string,
  ): Promise<StructuredAiResponse> {
    const response = await this.ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction:
          'Bạn là trợ lý AI học vụ của VKU. Trả lời chính xác dựa trên tài liệu được cung cấp. Nếu tài liệu không chứa câu trả lời, hãy báo requires_human_escalation = true.',
        responseMimeType: 'application/json',
        responseSchema: STRUCTURED_AI_RESPONSE_SCHEMA,
      },
    });

    const responseText = response.text;
    if (!responseText) {
      throw new Error(`Empty response returned from Gemini API for model '${model}'.`);
    }

    let cleanJson = responseText.trim();
    if (cleanJson.startsWith('```json')) {
      cleanJson = cleanJson.replace(/^```json\s*/, '').replace(/\s*```$/, '');
    } else if (cleanJson.startsWith('```')) {
      cleanJson = cleanJson.replace(/^```\s*/, '').replace(/\s*```$/, '');
    }

    const parsed: StructuredAiResponse = JSON.parse(cleanJson);

    // Business rule: if confidence < 0.6, requires_human_escalation must be true
    const confidence =
      typeof parsed.confidence_score === 'number'
        ? parsed.confidence_score
        : 0;
    const requiresEscalation =
      parsed.requires_human_escalation === true || confidence < 0.6;

    return {
      answer: parsed.answer ?? '',
      confidence_score: confidence,
      citations: Array.isArray(parsed.citations) ? parsed.citations : [],
      requires_human_escalation: requiresEscalation,
      suggested_actions: Array.isArray(parsed.suggested_actions)
        ? parsed.suggested_actions
        : [],
    };
  }

  private async callEmbedApi(model: string, text: string): Promise<number[]> {
    const response = await this.ai.models.embedContent({
      model,
      contents: text,
      config: {
        outputDimensionality: 768,
      },
    });

    const values =
      response.embeddings?.[0]?.values ??
      (response as any).embedding?.values;

    if (!values || values.length === 0) {
      throw new Error(
        `No embedding values returned from Gemini API for model '${model}'.`,
      );
    }

    return values;
  }
}
