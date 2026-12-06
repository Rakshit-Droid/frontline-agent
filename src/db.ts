// Where the project's database is. DATABASE_URL (from .env) points at the default `postgres`
// database; this project lives in its own `frontline` database next to it.
import pg from 'pg';

export const DB_NAME = 'frontline';

/** The same server and login as `url`, pointed at another database. Never prints the URL: it holds a password. */
export function withDatabase(url: string | undefined, name: string): string {
  if (!url) throw new Error('Set DATABASE_URL in .env first (see .env.example).');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('DATABASE_URL in .env is not a valid URL (see .env.example).');
  }
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

export async function connect(name = DB_NAME): Promise<pg.Client> {
  const db = new pg.Client({ connectionString: withDatabase(process.env.DATABASE_URL, name) });
  await db.connect();
  return db;
}
