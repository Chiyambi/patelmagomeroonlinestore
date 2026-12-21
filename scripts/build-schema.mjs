// Regenerates supabase_schema.sql from every file in supabase/migrations, in order.
// Usage: npm run db:schema
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'supabase/migrations';
const files = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();

const header = `-- Patel Online Store — complete database setup
--
-- GENERATED FILE: all files in supabase/migrations, in order. Do not edit by hand;
-- change a migration and run \`npm run db:schema\` instead.
--
-- How to use on a NEW Supabase project: SQL Editor > New query > paste this whole file > Run.
-- Run it once. To update an existing database, run only the new migration files.
`;

const body = files
  .map((name) => `
-- ============================================================
-- ${name}
-- ============================================================
${readFileSync(join(dir, name), 'utf8')}
`)
  .join('');

writeFileSync('supabase_schema.sql', header + body);
console.log(`Wrote supabase_schema.sql from ${files.length} migrations.`);
