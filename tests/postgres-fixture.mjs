import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

export async function testDatabase() {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role supabase_auth_admin;
      create schema auth;
      create function auth.uid() returns uuid language sql as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      create table auth.users (id uuid primary key, email text);
      create table auth.identities (user_id uuid, provider text, identity_data jsonb);
    `)
    const migrations = new URL('../supabase/migrations/', import.meta.url)
    for (const file of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, migrations), 'utf8'))
    }
    const owner = crypto.randomUUID()
    const other = crypto.randomUUID()
    await db.exec(`
      insert into daymark.owner(email) values ('owner@example.test');
      insert into auth.users values ('${owner}', 'owner@example.test'), ('${other}', 'other@example.test');
      insert into auth.identities values
        ('${owner}', 'google', '{"email":"owner@example.test","email_verified":true}'),
        ('${other}', 'google', '{"email":"other@example.test","email_verified":true}');
    `)
    const useAccount = async id => {
      await db.exec('set role authenticated')
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
    }
    const rpc = async (name, ...args) => {
      if (!/^[a-z_]+$/.test(name)) throw new Error('Unknown RPC')
      const values = args.map((_, index) => '$' + (index + 1)).join(',')
      const result = await db.query(`select public.daymark_${name}(${values}) as value`, args)
      return result.rows[0].value
    }
    return { db, owner, other, rpc, useAccount }
  } catch (error) {
    await db.close()
    throw error
  }
}
