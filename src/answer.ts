// The answering step: search the hub as the person asking, give the model only those chunks,
// and accept an answer only if it cites them. When the sources don't cover the question, the
// agent says it doesn't know instead of guessing.
import type pg from 'pg';

import type { Reader } from './access.ts';
import { search, type Hit } from './hub.ts';
import type { AnswerModel } from './llm.ts';

export const DONT_KNOW = "I don't know. I'll pass this to a member of our team.";

export const SYSTEM = `You are the customer support assistant for Nimbarra Home, an Indian home-goods shop.
Answer ONLY from the numbered sources you are given. Never use outside knowledge, never guess, never invent policies, numbers or links.
If the sources do not clearly answer the question, set "known" to false.
Keep answers to one to three short, friendly sentences, with the exact numbers from the sources.
Cite every source you used by its number.`;

/** The JSON shape the model must reply in. */
export const SCHEMA = {
  type: 'object',
  properties: {
    known: { type: 'boolean' },
    answer: { type: 'string' },
    sources: { type: 'array', items: { type: 'integer' } },
  },
  required: ['known', 'answer', 'sources'],
};

export function prompt(question: string, hits: Hit[]): string {
  const sources = hits.map((h, i) => `[${i + 1}] ${h.text}`).join('\n\n');
  return `Sources:\n\n${sources}\n\nQuestion: ${question}\n\nReply as JSON: {"known": true or false, "answer": "...", "sources": [numbers]}`;
}

export interface Answer {
  known: boolean;
  text: string;
  /** Article ids of the sources the answer cites. */
  cited: string[];
  /** Why an answer was turned into "I don't know", if it was. */
  rejected?: string;
}

/**
 * Checks the model's reply. An answer that is not valid JSON, says it is unknown, cites nothing,
 * or cites a source number it was not given becomes "I don't know".
 */
export function readReply(raw: string, hits: Hit[]): Answer {
  let parsed: { known?: unknown; answer?: unknown; sources?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { known: false, text: DONT_KNOW, cited: [], rejected: 'not valid JSON' };
  }
  if (parsed.known !== true) return { known: false, text: DONT_KNOW, cited: [] };
  const text = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';
  const nums = Array.isArray(parsed.sources) ? parsed.sources.filter((n): n is number => Number.isInteger(n)) : [];
  if (!text) return { known: false, text: DONT_KNOW, cited: [], rejected: 'empty answer' };
  if (!nums.length) return { known: false, text: DONT_KNOW, cited: [], rejected: 'cited no source' };
  if (nums.some((n) => n < 1 || n > hits.length)) return { known: false, text: DONT_KNOW, cited: [], rejected: 'cited a source it was not given' };
  return { known: true, text, cited: [...new Set(nums.map((n) => hits[n - 1].articleId))] };
}

export interface Answered extends Answer { hits: Hit[]; ms: number; inputTokens: number; outputTokens: number }

export async function answer(db: pg.Client, model: AnswerModel, reader: Reader, question: string, k = 5): Promise<Answered> {
  const hits = await search(db, reader, question, k);
  const reply = await model.complete(SYSTEM, prompt(question, hits), SCHEMA);
  return { ...readReply(reply.text, hits), hits, ms: reply.ms, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
}
