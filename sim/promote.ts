import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEV_VARS_PATHS = [resolve(ROOT, 'BACKEND/src/.dev.vars'), resolve(ROOT, 'BACKEND/.dev.vars')];

function readAdminToken(): string {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  for (const p of DEV_VARS_PATHS) {
    try {
      const raw = readFileSync(p, 'utf8');
      const m = /^ADMIN_TOKEN=["']?([^"'\r\n]+)["']?/m.exec(raw);
      if (m?.[1]) return m[1];
    } catch {
      // ignore
    }
  }
  throw new Error('Missing ADMIN_TOKEN env var or BACKEND/src/.dev.vars');
}

const args = process.argv.slice(2);
const baseUrl = (args.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:8787').replace(/\/$/, '');
const semester = args.find((a) => a.startsWith('--semester='))?.slice(11) ?? '115-1';
const enroll = !args.includes('--no-enroll');
const batchSize = Number(args.find((a) => a.startsWith('--batch='))?.slice(8) ?? 8);
const resetFirst = args.includes('--reset');

const token = readAdminToken();
const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`,
};

async function main() {
  if (resetFirst) {
    console.log(`Resetting promoted_at on ${baseUrl}...`);
    const r = await fetch(`${baseUrl}/api/admin/sim/reset`, { method: 'POST', headers });
    if (!r.ok) throw new Error(`Reset failed: ${r.status} ${await r.text()}`);
  }

  let totalPromoted = 0;
  let totalEnrolled = 0;

  for (let round = 1; ; round++) {
    const res = await fetch(`${baseUrl}/api/admin/sim/promote`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ semester, batchSize, enroll }),
    });
    if (!res.ok) {
      throw new Error(`Promote batch ${round} failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as { promoted: number; remaining: number; enrolled: number; phase: string };
    totalPromoted += data.promoted;
    totalEnrolled += data.enrolled;
    console.log(
      `[Batch ${round}] promoted=${data.promoted}, enrolled=${data.enrolled}, remaining=${data.remaining}, phase=${data.phase}`,
    );
    if (data.promoted === 0 || data.remaining === 0) break;
  }

  console.log(`Done! Total promoted: ${totalPromoted}, total enrolled into EnrollmentDO: ${totalEnrolled}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
