import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const BACKEND_DIR = resolve(dirname(SCRIPT), '..');

// Must match src/auth.ts so the Worker can verify these hashes: PBKDF2-SHA256, 16-byte salt, 256-bit key, hex.
const PBKDF2_ITERATIONS = 100_000;
const MIN_PASSWORD_LENGTH = 8;
const USERNAME = /^[A-Za-z0-9_.-]{3,32}$/;

export function hashAdminPassword(password: string, salt = randomBytes(16), iterations = PBKDF2_ITERATIONS) {
  return {
    hash: pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex'),
    salt: salt.toString('hex'),
    iterations,
  };
}

const USAGE = 'usage: ADMIN_PASSWORD=... npm run create-admin -- <username> [--local|--remote]';

if (process.argv[1] === SCRIPT) {
  const [username, target = '--local'] = process.argv.slice(2);
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!username || !USERNAME.test(username) || !['--local', '--remote'].includes(target)) throw new Error(USAGE);
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`);

  const { hash, salt, iterations } = hashAdminPassword(password);
  const now = Date.now();
  // Same username updates the password and signs that admin out everywhere.
  const sql = [
    `INSERT INTO admins (id, username, password_hash, password_salt, password_iter, created_at)
     VALUES ('a_${randomUUID()}', '${username}', '${hash}', '${salt}', ${iterations}, ${now})
     ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash,
       password_salt = excluded.password_salt, password_iter = excluded.password_iter;`,
    `DELETE FROM admin_sessions WHERE admin_id = (SELECT id FROM admins WHERE username = '${username}');`,
  ].join(' ');

  // The SQL goes straight to wrangler (no shell, no file), so not even the hash is written to disk.
  execFileSync(
    process.execPath,
    [resolve(BACKEND_DIR, 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'shichill-users', target, `--command=${sql}`],
    { cwd: BACKEND_DIR, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  console.log(`admin '${username}' saved (${target.slice(2)}); existing sessions for it were revoked`);
}
