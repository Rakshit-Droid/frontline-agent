/**
 * Recursive splitter: keeps paragraphs whole when they fit, otherwise splits by sentence,
 * and only as a last resort by words. Small neighbours are merged so chunks aren't tiny.
 */
export interface ChunkOptions {
  /** Most words in a chunk. MiniLM reads about 256 tokens, so 150 words leaves room. */
  maxWords: number;
  /** Chunks shorter than this are merged with the next piece where possible. */
  minWords: number;
}

export const DEFAULT_CHUNKS: ChunkOptions = { maxWords: 150, minWords: 40 };

const words = (s: string) => s.split(/\s+/).filter(Boolean);

function splitSentences(p: string): string[] {
  return p.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).map((s) => s.trim()).filter(Boolean);
}

/** Break one piece that is too long into pieces of at most maxWords. */
function breakDown(piece: string, max: number): string[] {
  if (words(piece).length <= max) return [piece];
  const sentences = splitSentences(piece);
  if (sentences.length > 1) return sentences.flatMap((s) => breakDown(s, max));
  const w = words(piece);
  const out: string[] = [];
  for (let i = 0; i < w.length; i += max) out.push(w.slice(i, i + max).join(' '));
  return out;
}

export function chunk(text: string, opts: ChunkOptions = DEFAULT_CHUNKS): string[] {
  const paragraphs = text.split(/\n\s*\n|\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const pieces = paragraphs.flatMap((p) => breakDown(p, opts.maxWords));
  const out: string[] = [];
  let current = '';
  for (const p of pieces) {
    const joined = current ? `${current} ${p}` : p;
    if (words(joined).length <= opts.maxWords) current = joined;
    else {
      if (current) out.push(current);
      current = p;
    }
    if (words(current).length >= opts.minWords) {
      out.push(current);
      current = '';
    }
  }
  if (current) {
    // A short tail joins the previous chunk if it fits, otherwise stands alone.
    const last = out.at(-1);
    if (last && words(`${last} ${current}`).length <= opts.maxWords) out[out.length - 1] = `${last} ${current}`;
    else out.push(current);
  }
  return out;
}
