import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { allowed, READERS } from '../src/access.ts';
import { allArticles } from '../src/company/articles.ts';
import { allFacts } from '../src/company/facts.ts';
import { chunkArticle } from '../src/hub.ts';

describe('allowed', () => {
  it('shows customers only public pages and their own tier', () => {
    assert.deepEqual(allowed({ kind: 'customer', tier: 'standard' }), ['public']);
    assert.deepEqual(allowed({ kind: 'customer', tier: 'silver' }), ['public', 'tier:silver']);
    assert.deepEqual(allowed({ kind: 'customer', tier: 'gold' }), ['public', 'tier:silver', 'tier:gold']);
  });
  it('never shows a customer any staff note', () => {
    for (const r of READERS.filter((x) => x.kind === 'customer')) assert.ok(!allowed(r).some((v) => v.startsWith('team:')));
  });
  it('shows staff only their own team notes', () => {
    assert.deepEqual(allowed({ kind: 'staff', team: 'finance' }).filter((v) => v.startsWith('team:')), ['team:finance']);
    assert.deepEqual(allowed({ kind: 'agent' }).filter((v) => v.startsWith('team:')), ['team:support']);
  });
});

describe('chunkArticle', () => {
  it('keeps short articles whole, with the title in front', () => {
    const a = allArticles().find((x) => x.id === 'express-delivery')!;
    const chunks = chunkArticle(a.title, a.body);
    assert.equal(chunks.length, 1);
    assert.ok(chunks[0].startsWith('Express delivery. '));
  });
  it('keeps every fact answer whole inside one chunk of its article', () => {
    // If a split cut an answer in half, no chunk could contain it.
    const answers = new Map(allFacts().map((f) => [f.id, f.answer]));
    for (const a of allArticles()) {
      const chunks = chunkArticle(a.title, a.body);
      for (const id of a.facts) assert.ok(chunks.some((c) => c.includes(answers.get(id)!)), `${id} split in ${a.title}`);
    }
  });
});
