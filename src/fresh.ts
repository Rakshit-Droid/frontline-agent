// Finds hub chunks that no longer match the help articles, adapted from Recall Check's ghost
// finder (src/ghosts.ts there) for text article ids and permission tags:
//   ghost       – the article was deleted, its chunk is still searchable
//   stale       – the article text changed since the chunk was embedded
//   visibility  – the article's audience changed, the chunk still has the old one (a leak risk)
//   other model – embedded with a different model from the rest
import type pg from 'pg';

import { MODEL } from './embed.ts';
import { chunkArticle, sha } from './hub.ts';

export interface Freshness { ghost: string[]; stale: string[]; visibility: string[]; otherModel: string[] }

export async function findStale(db: pg.Client): Promise<Freshness> {
  const { rows: chunks } = await db.query<{ article_id: string; text_hash: string; visibility: string; model: string }>('SELECT article_id, text_hash, visibility, model FROM chunks');
  const { rows: articles } = await db.query<{ id: string; title: string; body: string; visibility: string }>('SELECT id, title, body, visibility FROM articles');
  const byId = new Map(articles.map((a) => [a.id, { ...a, pieces: new Set(chunkArticle(a.title, a.body).map(sha)) }]));
  const out: Freshness = { ghost: [], stale: [], visibility: [], otherModel: [] };
  const add = (list: string[], id: string) => { if (!list.includes(id)) list.push(id); };
  for (const c of chunks) {
    const a = byId.get(c.article_id);
    if (c.model !== MODEL) add(out.otherModel, c.article_id);
    if (!a) { add(out.ghost, c.article_id); continue; }
    if (!a.pieces.has(c.text_hash)) add(out.stale, c.article_id);
    if (a.visibility !== c.visibility) add(out.visibility, c.article_id);
  }
  return out;
}

export const total = (f: Freshness) => f.ghost.length + f.stale.length + f.visibility.length + f.otherModel.length;
