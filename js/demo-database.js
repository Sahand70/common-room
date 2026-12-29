// A private copy of the real database, running inside this page. It uses the same migration files as the
// live site, so the demo and the tests go through the same access rules real students would.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js';

const MIGRATIONS = ['20261228000001_community.sql', '20261228000002_free_version.sql', '20261229000003_profiles.sql', '20261229000004_profile_details.sql', '20261229000005_crew.sql', '20261229000006_moonlight.sql', '20261229000007_moonlight_chats.sql'];

// The parts of Supabase the migration expects to find already there.
const SUPABASE_STANDINS = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage to authenticated, anon, service_role;
  grant execute on function auth.uid() to authenticated, anon, service_role;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
`;

export async function openDatabase() {
  const files = await Promise.all(MIGRATIONS.map(async name => {
    const reply = await fetch(new URL('../../supabase/migrations/' + name, import.meta.url));
    if (!reply.ok) throw new Error('A demo database file is missing.');
    return reply.text();
  }));
  const db = await PGlite.create();
  await db.exec(SUPABASE_STANDINS);
  for (const sql of files) await db.exec(sql);

  /** Runs `work` the way Supabase would for this student: their role, their id, all rules on. */
  const as = (uid, work, role = 'authenticated') => db.transaction(async tx => {
    await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${role}`);
    return work(tx);
  });
  const call = (uid, name, args = {}, role) => as(uid, async tx => {
    if (!/^[a-z_]+$/.test(name)) throw new Error('Bad function name');
    const keys = Object.keys(args);
    const list = keys.map((k, i) => `"${k.replaceAll('"', '')}" => $${i + 1}`).join(', ');
    return (await tx.query(`select public.${name}(${list}) as value`, keys.map(k => args[k]))).rows[0].value;
  }, role);
  const addUser = async email => (await db.query('insert into auth.users (email) values ($1) returning id', [email])).rows[0].id;
  return { db, as, call, addUser };
}
