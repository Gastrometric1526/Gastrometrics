const { PGlite } = require('@electric-sql/pglite')
const fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const db=new PGlite()
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now(),last_sign_in_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select current_user::text $$;
 grant usage on schema auth to authenticated;`)
 const files=fs.readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()
 for(const f of files)await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'))
 const plans=['foodie','home-cook','chef-de-partie','sous-chef','chef-ejecutivo']
 const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0'),email=n=>'fixture'+n+'@example.invalid',actor='support-owner@example.invalid'
 const role=async name=>await db.exec('reset role; set role '+name)
 const reset=async()=>await db.exec('reset role')
 const add=async(n,plan='foodie')=>{await db.query('insert into auth.users(id,email) values($1,$2)',[id(n),email(n)]);await db.query('update account_plans set plan_slug=$2 where account_id=$1',[id(n),plan]);await db.query("insert into ingredients(id,owner_id,business_id,name,category,data) values($1,$2,null,'Fixture','test','{}')",['personal-'+n,id(n)])}
 const wipe=async(n,e=email(n))=>(await db.query('select workspace_wipe_from_settings_verified($1,$2) id',[id(n),e])).rows[0].id
 const state=async(n,a=actor)=>(await db.query('select admin_workspace_recovery_status($1,$2) status',[id(n),a])).rows[0].status
 const settings=async n=>(await db.query('select workspace_settings_recovery_status($1) status',[id(n)])).rows[0].status
 const restore=async(n,p,a=actor,e=email(n))=>(await db.query('select admin_workspace_restore_verified($1,$2,$3,$4) ok',[id(n),p,a,e])).rows[0].ok
 const count=async n=>(await db.query("select count(*)::int n from ingredients where owner_id=$1",[id(n)])).rows[0].n
 await db.query("insert into admin_members(email,role,status) values($1,'owner','active'),('ordinary@example.invalid','admin','active')",[actor])
 for(let n=1;n<=13;n++)await add(n,plans[(n-1)%5])
 // Member's wipe can only affect the session account; shared owner's business remains.
 await db.query("insert into businesses(id,owner_id,name) values('shared',$1,'Shared')",[id(5)])
 await db.query("insert into team_members(id,owner_id,email,invited_user_id,status,scope,allowed_features) values('member',$1,$2,$3,'activo','shared','[\"ingredients\"]')",[id(5),email(1),id(1)])
 await db.query("insert into business_members(business_id,user_id) values('shared',$1)",[id(1)])
 await db.query("insert into ingredients(id,owner_id,business_id,name,category) values('other-shared',$1,'shared','Shared','test')",[id(5)])
 for(const r of ['anon','authenticated']){await role(r);await assert.rejects(wipe(1));await assert.rejects(state(1));await assert.rejects(restore(1,id(1)));await assert.rejects(settings(1))}
 await role('service_role')
 await assert.rejects(db.query('select workspace_wipe_verified($1)',[id(1)]),/permission denied/)
 await assert.rejects(db.query('select workspace_restore_verified($1,$2)',[id(1),id(1)]),/permission denied/)
 assert.equal((await state(1)).state,'none');await assert.rejects(restore(1,id(1)))
 assert.deepEqual(await settings(1),{canWipe:true,pending:false,expiresAt:null})
 await assert.rejects(wipe(1,email(2)),/account_confirmation_mismatch/)
 await reset();assert.equal(await count(1),1)
 // Unmarked legacy rows can never be restored by support even if the workspace is empty.
 const legacy=(await db.query('select workspace_wipe_verified($1) id',[id(6)])).rows[0].id
 await role('service_role');assert.equal((await state(6)).state,'none');assert.deepEqual(await settings(6),{canWipe:false,pending:true,expiresAt:null});await assert.rejects(restore(6,legacy));await assert.rejects(wipe(6))
 await reset();assert.equal((await db.query('select settings_wipe_confirmed_at is null marker from workspace_recovery where id=$1',[legacy])).rows[0].marker,true)
 // Five plan tiers and same account ownership, team non-clobber, replay, confirmation, expiry.
 for(let n=1;n<=5;n++){
   await role('service_role');const point=await wipe(n);const st=await state(n);assert.equal(st.point.id,point);assert.equal(st.state,'available')
   assert.equal(Date.parse(st.point.expiresAt)-Date.parse(st.point.createdAt),14*86400000)
   assert.equal((await settings(n)).pending,true);assert.ok((await settings(n)).expiresAt)
   await assert.rejects(restore(n===5?4:n+1,point));await assert.rejects(restore(n,point,actor,email(13)));await assert.rejects(restore(n,point,'ordinary@example.invalid'))
   await reset();assert.equal(await count(n),0);assert.ok((await db.query('select settings_wipe_confirmed_at from workspace_recovery where id=$1',[point])).rows[0].settings_wipe_confirmed_at)
   if(n===1)assert.equal((await db.query("select count(*)::int n from ingredients where id='other-shared'")).rows[0].n,1)
   await role('service_role');assert.equal(await restore(n,point),true);assert.equal((await state(n)).state,'restored');await assert.rejects(restore(n,point));assert.deepEqual(await settings(n),{canWipe:true,pending:false,expiresAt:null})
   await reset();assert.equal(await count(n),n===5?2:1);assert.equal((await db.query('select payload=\'{}\'::jsonb cleared,restored_by_admin from workspace_recovery where id=$1',[point])).rows[0].restored_by_admin,actor)
   console.log('PASS',plans[n-1])
 }
 // Pending account deletion, conflict, expiration/purge and empty workspace.
 await reset();await db.query('update profiles set deletion_requested_at=now() where id=$1',[id(7)]);await role('service_role');await assert.rejects(wipe(7),/account_pending_deletion/);assert.equal((await settings(7)).canWipe,false)
 await reset();assert.equal(await count(7),1);await db.query('update profiles set deletion_requested_at=null where id=$1',[id(7)])
 await role('service_role');const conflict=await wipe(7);await reset();await db.query("insert into ingredients(id,owner_id,name,category) values('new-7',$1,'New','test')",[id(7)]);await role('service_role');assert.equal((await state(7)).state,'conflict');await assert.rejects(restore(7,conflict));await reset();assert.equal(await count(7),1)
 await role('service_role');const expired=await wipe(8);await reset();await db.query("update workspace_recovery set created_at=now()-interval '15 days',settings_wipe_confirmed_at=now()-interval '15 days',expires_at=now()-interval '1 day' where id=$1",[expired]);await role('service_role');assert.equal((await state(8)).state,'expired');await assert.rejects(restore(8,expired));assert.equal((await db.query('select workspace_recovery_prune() n')).rows[0].n,1);assert.equal((await state(8)).state,'none');await assert.rejects(wipe(8),/workspace_empty/)
 // Oversize account and full global capacity must not delete content or mark a new point.
 await reset();await db.query("update ingredients set data=jsonb_build_object('blob',repeat('x',4000001)) where owner_id=$1",[id(9)]);await role('service_role');await assert.rejects(wipe(9),/recovery_too_large/);await reset();assert.equal(await count(9),1)
 await db.query("update ingredients set data=jsonb_build_object('blob',repeat('x',1000000)) where owner_id=$1",[id(10)])
 for(let n=0;n<6;n++)await db.query("insert into workspace_recovery(account_id,payload) values($1,jsonb_build_object('blob',repeat('y',3900000)))",[id(11)])
 await role('service_role');await assert.rejects(wipe(10),/recovery_capacity/);await reset();assert.equal(await count(10),1)
 assert.equal((await db.query('select count(*)::int n from workspace_recovery where account_id=$1',[id(10)])).rows[0].n,0)
 console.log('PASS all 71 migrations; 5 plans, roles, same-account, legacy, team, conflicts, deletion, expiration/prune, 4MB/24MB and rollback')
 await db.close()
})().catch(e=>{console.error(e);process.exit(1)})
