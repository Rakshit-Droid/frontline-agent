import { pipeline } from '@huggingface/transformers';

/** Small sentence-embedding model (Apache-2.0), run on the CPU. 384 numbers per text. */
export const MODEL = 'Xenova/all-MiniLM-L6-v2';
export const DIMS = 384;

type Extractor = (texts: string[], opts: { pooling: 'mean'; normalize: boolean }) => Promise<{ tolist(): number[][] }>;

let extractor: Extractor | null = null;

/** Unit-length vectors, so cosine distance and inner product agree. */
export async function embed(texts: string[]): Promise<number[][]> {
  extractor ??= (await pipeline('feature-extraction', MODEL, { dtype: 'fp32' })) as unknown as Extractor;
  const out = await extractor(texts, { pooling: 'mean', normalize: true });
  return out.tolist();
}

/** pgvector's text form: [0.1,0.2,...] */
export const toSql = (v: number[]) => `[${v.map((x) => x.toFixed(6)).join(',')}]`;
