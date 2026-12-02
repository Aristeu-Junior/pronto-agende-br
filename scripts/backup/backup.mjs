// Backup manual do Supabase do ProntoAgende (sem plano Pro).
// Salva todas as tabelas do schema "public" em JSON (uma por arquivo) + a lista de contas (sem senhas).
// A estrutura (tabelas, funções, políticas) já está versionada em supabase/migrations/.
//
// Uso (PowerShell, dentro de scripts\backup):
//   npm install                    (só na primeira vez)
//   $env:PRONTOAGENDE_DB_URL = "postgresql://postgres.<ref>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres"
//   node backup.mjs
//
// A URL (com a senha do banco) fica só na sua sessão. Nunca grave em arquivo do repositório.
// Pegue em Supabase > Connect > Session pooler. Resultado em Documents\ProntoAgende-Backups\.

import { mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

const url = process.env.PRONTOAGENDE_DB_URL;
if (!url) {
  console.error('Defina $env:PRONTOAGENDE_DB_URL (Supabase > Connect > Session pooler). Nada foi feito.');
  process.exit(1);
}

const KEEP = 12; // quantos backups manter
const root = join(homedir(), 'Documents', 'ProntoAgende-Backups');
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(/[: ]/g, (c) => (c === ' ' ? '_' : '-'));
const dir = join(root, stamp);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  await mkdir(dir, { recursive: true });
  const { rows: tables } = await client.query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1"
  );

  const manifest = { created_at: new Date().toISOString(), tables: {} };

  for (const { table_name: t } of tables) {
    const { rows } = await client.query(`select * from public."${t.replace(/"/g, '""')}"`);
    await writeFile(join(dir, `${t}.json`), JSON.stringify(rows, null, 1));
    manifest.tables[t] = rows.length;
    console.log(`${t}: ${rows.length} linhas`);
  }

  // Contas: sem hash de senha. Na restauração, a pessoa usa "Esqueci minha senha".
  const { rows: users } = await client.query(
    'select id, email, created_at, last_sign_in_at, raw_user_meta_data from auth.users order by created_at'
  );
  await writeFile(join(dir, '_auth_users.json'), JSON.stringify(users, null, 1));
  manifest.tables['_auth_users'] = users.length;
  console.log(`_auth_users: ${users.length} contas`);

  await writeFile(join(dir, '_manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\nBackup salvo em: ${dir}`);
} finally {
  await client.end();
}

// Mantém só os últimos KEEP backups.
const all = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
for (const old of all.slice(0, Math.max(0, all.length - KEEP))) {
  await rm(join(root, old), { recursive: true, force: true });
  console.log(`Removido backup antigo: ${old}`);
}
