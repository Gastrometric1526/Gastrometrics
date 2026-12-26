const { PGlite } = require('@electric-sql/pglite')
const fs = require('node:fs')
const a = require('node:assert/strict')
;(async () => {
  const db = new PGlite()
  await db.exec(`create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now(),last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;
    grant usage on schema auth to authenticated;`)
  const files = fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()
  for (const f of files) { await db.exec(fs.readFileSync('supabase/migrations/'+f, 'utf8')); console.log('APPLIED SYNTHETIC',f) }
  const owner='11111111-1111-1111-1111-111111111111', other='22222222-2222-2222-2222-222222222222'
  const actor='admin-owner@example.test', customer='customer@example.test'
  const state = async (id=owner, email=actor) => (await db.query('select admin_workspace_recovery_status($1,$2) status',[id,email])).rows[0].status
  const restore = async (account,id,email=actor,confirmation=customer) => (await db.query('select admin_workspace_restore_verified($1,$2,$3,$4) ok',[account,id,email,confirmation])).rows[0].ok
  await db.exec(`insert into auth.users(id,email) values('${owner}','${customer}'),('${other}','other@example.test');
    insert into admin_members(email,role,status) values('${actor}','owner','active'),('ordinary@example.test','admin','active'),('pending@example.test','owner','pending');
    insert into businesses(id,owner_id,name) values('owner-business','${owner}','Kitchen'),('other-business','${other}','Other');
    insert into ingredients(id,business_id,owner_id,name,category) values('own','owner-business','${owner}','Own','test'),('otheritem','other-business','${other}','Other','test');`)
  for (const role of ['anon','authenticated']) {
    await db.exec('set role '+role)
    await a.rejects(state())
    await a.rejects(restore(owner,owner))
    await db.exec('reset role')
  }
  await db.exec('set role service_role')
  await a.rejects(db.query('select payload from workspace_recovery'))
  await a.rejects(state(owner,'ordinary@example.test'))
  await a.rejects(state(owner,'pending@example.test'))
  a.equal((await state()).state,'none')
  a.equal((await state(other)).state,'none')
  const id=(await db.query('select workspace_wipe_from_settings_verified($1,$2) id',[owner,customer])).rows[0].id
  const before=await state()
  a.equal(before.accountId,owner); a.equal(before.state,'available'); a.equal(before.point.id,id)
  a.equal(Date.parse(before.point.expiresAt)-Date.parse(before.point.createdAt),14*86400000)
  a.ok(Date.parse(before.serverNow)>=Date.parse(before.point.createdAt))
  a.deepEqual(Object.keys(before.point).sort(),['createdAt','expiresAt','id','restoredAt','restoredByAdmin','settingsWipeConfirmedAt'].sort())
  a.equal((await state(other)).state,'none')
  await a.rejects(restore(other,id,actor,'other@example.test'))
  await a.rejects(restore(owner,id,actor,'wrong@example.test'))
  await a.rejects(restore(owner,id,'ordinary@example.test'))
  await a.rejects(restore(owner,id,'pending@example.test'))
  await db.exec('reset role')
  await db.exec(`update profiles set deletion_requested_at=now() where id='${owner}'`)
  a.equal((await state()).state,'conflict')
  const pending=(await state()).accountDeletion
  a.equal(Date.parse(pending.purgeAt)-Date.parse(pending.requestedAt),30*86400000)
  await a.rejects(restore(owner,id))
  await db.exec(`update profiles set deletion_requested_at=null where id='${owner}';
    insert into ingredients(id,business_id,owner_id,name,category) values('new',null,'${owner}','New','test');`)
  await db.exec('set role service_role')
  a.equal((await state()).state,'conflict')
  await a.rejects(restore(owner,id))
  await db.exec('reset role')
  a.equal((await db.query("select count(*)::int n from ingredients where id='new'")).rows[0].n,1)
  a.equal((await db.query("select count(*)::int n from ingredients where id='otheritem'")).rows[0].n,1)
  await db.exec("delete from ingredients where id='new'")
  await db.exec(`insert into team_members(id,owner_id,email) values('changed-team','${owner}','new-team@example.test')`)
  await db.exec('set role service_role')
  a.equal((await state()).state,'conflict')
  await a.rejects(restore(owner,id))
  await db.exec("reset role; delete from team_members where id='changed-team'")
  // Unknown incoming FK must prevent status and restoration, not silently omit data.
  await db.exec("create table public.synthetic_unknown (id text primary key, ingredient_id text references ingredients(id))")
  await db.exec('set role service_role')
  await a.rejects(state())
  await a.rejects(restore(owner,id))
  await db.exec('reset role; drop table public.synthetic_unknown')
  await db.exec('set role service_role')
  a.equal((await state()).state,'available')
  a.equal(await restore(owner,id),true)
  const after=await state()
  a.equal(after.state,'restored'); a.equal(after.point.restoredByAdmin,actor); a.ok(Date.parse(after.point.restoredAt)>=Date.parse(after.point.createdAt))
  await a.rejects(restore(owner,id)) // replay / competing later request
  await db.exec('reset role')
  a.equal((await db.query("select count(*)::int n from ingredients where id in('own','otheritem')")).rows[0].n,2)
  a.equal((await db.query("select payload='{}'::jsonb cleared from workspace_recovery where id=$1",[id])).rows[0].cleared,true)
  // Create another genuine transactional point, force its expiry only in this synthetic DB.
  await db.exec('set role service_role')
  const id2=(await db.query('select workspace_wipe_from_settings_verified($1,$2) id',[owner,customer])).rows[0].id
  await db.exec('reset role')
  await db.query("update workspace_recovery set created_at=now()-interval '15 days',expires_at=now()-interval '1 day',settings_wipe_confirmed_at=now()-interval '15 days' where id=$1",[id2])
  // Make old restored point older as well to test the most recent (expired) point.
  await db.query("update workspace_recovery set created_at=now()-interval '16 days',expires_at=now()-interval '2 days',settings_wipe_confirmed_at=now()-interval '16 days' where id=$1",[id])
  await db.exec('set role service_role')
  a.equal((await state()).state,'expired')
  await a.rejects(restore(owner,id2))
  a.equal((await db.query('select workspace_recovery_prune() n')).rows[0].n,2)
  a.equal((await state()).state,'none')
  await db.exec('reset role')
  a.equal((await db.query("select count(*)::int n from ingredients where id='otheritem'")).rows[0].n,1)
  await db.close()
  console.log('ADMIN FULL CHAIN PASS',files.length)
})().catch(e=>{console.error(e);process.exit(1)})
