export const errorClassificationSchema: Record<string, unknown>;
export const phraseExplanationSchema: Record<string, unknown>;
export const grammarExplanationSchema: Record<string, unknown>;
export function extractStructuredOutput<T = unknown>(payload: unknown): T;
export function requestStructured<T = unknown>(options: {
  fetchImpl?: typeof fetch; apiKey: string; model: string; effort: "low" | "medium";
  schemaName: string; schema: object; instructions: string; input: string;
  timeoutMs?: number; retries?: number;
}): Promise<T>;
