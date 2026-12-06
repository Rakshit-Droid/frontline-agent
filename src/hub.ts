// The knowledge hub: articles are split into chunks, embedded and stored with the article's
// visibility, and kept in step with the articles table. Searches always filter by reader.
import { createHash } from 'node:crypto';
import type pg from 'pg';

import { allowed, type Reader } from './access.ts';
import { chunk } from './chunk.ts';
import { DIMS, embed, MODEL, toSql } from './embed.ts';

export const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/**
 * Help articles here are short (most under 120 words). Recall Check's SciFact test found that
 * splitting short documents gained nothing and slowed search, so a chunk is usually a whole
 * article; only long ones are split. Each chunk starts with the title so it stands alone.
 */
export function chunkArticle(title: string, body: string): string[] {
  return chunk(body, { maxWords: 150, minWords: 40 }).map((piece) => `${title}. ${piece}`);
}

export async function createHub(db: pg.Client): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS chunks (
    id serial PRIMARY KEY, article_id text NOT NULL, ord int NOT NULL, text text NOT NULL, text_hash text NOT NULL,
    visibility text NOT NULL, model text NOT NULL, embedded_at timestamptz NOT NULL DEFAULT now(), embedding vector(${DIMS}) NOT NULL,
    UNIQUE (article_id, ord))`);
  await db.query("ALTER TABLE chunks ADD COLUMN IF NOT EXISTS tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', text)) STORED");
  await db.query('CREATE INDEX IF NOT EXISTS chunks_tsv ON chunks USING gin (tsv)');
  await db.query('CREATE INDEX IF NOT EXISTS chunks_visibility ON chunks (visibility)');
  await db.query('CREATE INDEX IF NOT EXISTS chunks_hnsw ON chunks USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)');
}

export interface SyncReport { added: number; updated: number; removed: number; unchanged: number }

/**
 * Brings the chunks in line with the articles table: new and edited articles are (re-)embedded,
 * chunks of deleted articles are removed, and a changed visibility is copied across. Runs inside
 * the caller's transaction if there is one.
 */
export async function syncHub(db: pg.Client): Promise<SyncReport> {
  const report: SyncReport = { added: 0, updated: 0, removed: 0, unchanged: 0 };
  const { rowCount } = await db.query('DELETE FROM chunks c WHERE NOT EXISTS (SELECT 1 FROM articles a WHERE a.id = c.article_id)');
  report.removed = rowCount ?? 0;

  const { rows: articles } = await db.query('SELECT id, title, body, visibility FROM articles ORDER BY id');
  const { rows: stored } = await db.query('SELECT article_id, array_agg(text_hash ORDER BY ord) AS hashes, min(visibility) AS visibility, min(model) AS model FROM chunks GROUP BY 1');
  const have = new Map(stored.map((r) => [r.article_id as string, r]));

  for (const a of articles) {
    const pieces = chunkArticle(a.title, a.body);
    const hashes = pieces.map(sha);
    const old = have.get(a.id);
    if (old && old.model === MODEL && old.hashes.join() === hashes.join()) {
      if (old.visibility !== a.visibility) await db.query('UPDATE chunks SET visibility = $2 WHERE article_id = $1', [a.id, a.visibility]);
      report.unchanged++;
      continue;
    }
    const vectors = await embed(pieces);
    await db.query('DELETE FROM chunks WHERE article_id = $1', [a.id]);
    for (const [i, text] of pieces.entries()) {
      await db.query('INSERT INTO chunks (article_id, ord, text, text_hash, visibility, model, embedding) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [a.id, i, text, hashes[i], a.visibility, MODEL, toSql(vectors[i])]);
    }
    if (old) report.updated++;
    else report.added++;
  }
  return report;
}

export interface Hit { chunkId: number; articleId: string; visibility: string; text: string; distance: number }

export const MODES = ['vector', 'keyword', 'hybrid'] as const;
export type Mode = (typeof MODES)[number];

/** How many results each list contributes before hybrid search merges them. */
const POOL = 20;
// Any word of the question may match (OR); plain AND matching finds almost nothing for questions.
const TSQ = `SELECT to_tsquery('english', coalesce(string_agg(quote_literal(lexeme), ' | '), '')) AS q FROM unnest(to_tsvector('english', $4::text))`;
const VEC = `SELECT id, row_number() OVER (ORDER BY embedding <=> $1::vector) AS r FROM chunks WHERE visibility = ANY($2) ORDER BY embedding <=> $1::vector LIMIT ${POOL}`;
const KEY = `SELECT id, row_number() OVER (ORDER BY ts_rank_cd(tsv, q.q) DESC) AS r FROM chunks, q WHERE visibility = ANY($2) AND tsv @@ q.q ORDER BY ts_rank_cd(tsv, q.q) DESC LIMIT ${POOL}`;
/** Each mode gives (id, rk): rk 1 is the best match. */
const RANKED: Record<Mode, string> = {
  vector: `WITH q AS (SELECT $4::text), v AS (${VEC}) SELECT id, r AS rk FROM v`,
  keyword: `WITH q AS (${TSQ}), v AS (SELECT $1::vector), k AS (${KEY}) SELECT id, r AS rk FROM k`,
  // Reciprocal rank fusion: each list adds 1 / (60 + rank).
  hybrid: `WITH q AS (${TSQ}), v AS (${VEC}), k AS (${KEY})
    SELECT id, row_number() OVER (ORDER BY coalesce(1.0 / (60 + v.r), 0) + coalesce(1.0 / (60 + k.r), 0) DESC, id) AS rk FROM v FULL JOIN k USING (id)`,
};

/**
 * The k chunks that best answer the question and that this reader may see. Every mode filters by
 * the reader's visibilities inside the query, so nothing else can ever come back.
 */
export async function search(db: pg.Client, reader: Reader, question: string, k = 5, mode: Mode = 'vector'): Promise<Hit[]> {
  const [v] = await embed([question]);
  const { rows } = await db.query(
    `WITH ranked AS (${RANKED[mode]})
     SELECT c.id, c.article_id, c.visibility, c.text, c.embedding <=> $1::vector AS distance
     FROM ranked JOIN chunks c USING (id) ORDER BY ranked.rk LIMIT $3`,
    [toSql(v), allowed(reader), k, question]);
  return rows.map((r) => ({ chunkId: r.id, articleId: r.article_id, visibility: r.visibility, text: r.text, distance: Number(r.distance) }));
}
