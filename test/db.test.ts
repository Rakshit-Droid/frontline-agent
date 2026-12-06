import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { withDatabase } from '../src/db.ts';

describe('withDatabase', () => {
  it('keeps the server and login and swaps the database', () => {
    assert.equal(withDatabase('postgresql://u:p@localhost:2795/postgres', 'frontline'), 'postgresql://u:p@localhost:2795/frontline');
  });
  it('explains a missing or broken URL without printing it', () => {
    assert.throws(() => withDatabase(undefined, 'x'), /Set DATABASE_URL/);
    assert.throws(() => withDatabase('not a url secret123', 'x'), (e: Error) => /not a valid URL/.test(e.message) && !e.message.includes('secret123'));
  });
});
