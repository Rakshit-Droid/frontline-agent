// One small interface for every answer model, so they can be swapped and compared fairly.
// Only the local Ollama model is wired in for now: it is free and nothing leaves the PC.

export interface ModelReply { text: string; ms: number; inputTokens: number; outputTokens: number }
export interface AnswerModel {
  name: string;
  /** Rupees per million tokens, for the cost column. 0 for local models. */
  price: { input: number; output: number };
  complete(system: string, user: string, schema: object): Promise<ModelReply>;
}

/** A model served by Ollama on this PC (http://localhost:11434). */
export function ollama(model: string): AnswerModel {
  return {
    name: `${model} (local, Ollama)`,
    price: { input: 0, output: 0 },
    async complete(system, user, schema) {
      const t = performance.now();
      const res = await fetch('http://localhost:11434/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          model, stream: false, think: false, format: schema,
          // Low temperature: the same question should get the same answer.
          options: { temperature: 0, seed: 7, num_ctx: 4096 },
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      });
      if (!res.ok) throw new Error(`Ollama returned ${res.status}: ${await res.text()}`);
      const body = await res.json() as { message: { content: string }; prompt_eval_count?: number; eval_count?: number };
      return { text: body.message.content, ms: performance.now() - t, inputTokens: body.prompt_eval_count ?? 0, outputTokens: body.eval_count ?? 0 };
    },
  };
}
