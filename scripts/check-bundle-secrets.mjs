// Fails if the built site contains a Supabase secret key or a service_role JWT.
// The anon / publishable key is allowed: it is meant to be public.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(js|html|css|json|map)$/.test(name)) files.push(full);
  }
};
walk(process.argv[2] || 'dist');

const problems = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (/sb_secret_[A-Za-z0-9_-]{20,}/.test(text)) problems.push(`${file}: Supabase secret key`);
  for (const [token] of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
      if (payload.role && payload.role !== 'anon') problems.push(`${file}: JWT with role "${payload.role}"`);
    } catch { /* not a JWT */ }
  }
}
if (problems.length) {
  console.error('Server-only secrets found in the built site (rotate them now):');
  problems.forEach((p) => console.error(' -', p));
  process.exit(1);
}
console.log(`No server secrets in ${files.length} built files.`);
