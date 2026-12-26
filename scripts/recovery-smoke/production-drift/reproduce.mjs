// Synthetic regression of historical migrations and 0074–0076. Never connects to external databases.
// Run with @electric-sql/pglite@0.3.15 available or GM_PGLITE_MODULE pointing to its ESM module.
import {fileURLToPath} from 'node:url';
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.GM_PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite(),dir=process.env.GM_MIGRATIONS_DIR || fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url)),rolloutDir=process.env.GM_ROLLOUT_DIR || dir;
const srcs=Object.fromEntries(await Promise.all(["0074_admin_workspace_recovery_controls.sql","0075_security_advisor_scoped_rpc.sql","0076_named_business_creation_entitlement.sql"].map(async name=>[name,await readFile(rolloutDir+'/'+name,'utf8')])));
const load=async file=>readFile(dir+'/'+file,'utf8');
const setup=async()=>await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_user) $$;
grant usage on schema auth,public to anon,authenticated,service_role;grant execute on all functions in schema auth to anon,authenticated,service_role;`);
await setup();
// Ordered full canonical chain, then synthetic historical replay (not external schema snapshots).
for(const f of (await readdir(dir)).filter(x=>x.endsWith('.sql') && Number(x.slice(0,4))<74).sort())await db.exec('begin;\n'+await load(f)+'\ncommit;');
const get=(s,n)=>s.match(new RegExp('create or replace function public\\.'+n+'\\([\\s\\S]*?\\$\\$;', 'i'))[0];
const old=await load('0036_team_requires_owner_plan.sql'),next=await load('0037_plan_excess_locks.sql');
// Simulate replay of an older membership migration with CRLF line endings; preserve historic policy form.
await db.exec((get(old,'is_business_member')+'\n'+get(old,'has_feature_access')).replace(/\n/g,'\r\n'));
for(const t of ['sales_imports','pos_column_mappings','dish_name_mappings'])await db.exec('alter policy '+t+'_owner_all on public.'+t+' using (auth.uid()=owner_id) with check (auth.uid()=owner_id)');
await db.exec('begin;'+srcs['0074_admin_workspace_recovery_controls.sql']+'commit;');
const revised75=srcs['0075_security_advisor_scoped_rpc.sql'];
// Mutation of a trigger contract must cause migration to abort, not silently rewrite an unexpected trigger.
await db.exec('alter table public.pos_column_mappings disable trigger stamp_business_owner');
await assert.rejects(db.exec(revised75),/trigger catalog drift/);await db.exec('rollback');await db.exec('alter table public.pos_column_mappings enable trigger stamp_business_owner');
await db.exec(revised75);
await db.exec('begin;'+srcs['0076_named_business_creation_entitlement.sql']+'commit;');
const id=n=>'00000000-0000-4000-8000-00000000000'+n;
for(let n=1;n<7;n++)await db.query('insert into auth.users(id,email) values($1,$2)',[id(n),'test'+n+'@example.invalid']);
await db.query("update account_plans set plan_slug='sous-chef' where account_id=$1",[id(1)]);
for(let n=1;n<4;n++)await db.query("insert into businesses(id,owner_id,name,created_at) values($1,$2,$3,now()+$4*interval '1 day')",['b'+n,id(1),'b'+n,n]);
for(let n=2;n<4;n++){await db.query("insert into team_members(id,owner_id,email,invited_user_id,status,scope,allowed_features,invited_at) values($1,$2,$3,$4,'activo','b1','[\"stats_finance\",\"team\",\"ingredients\"]',now()+$5*interval '1 day')",['t'+n,id(1),'test'+n+'@example.invalid',id(n),n]);for(const b of [1,3])await db.query("insert into business_members(business_id,user_id) values($1,$2)",['b'+b,id(n)]);}
await db.query("insert into ingredients(id,owner_id,business_id,name,category,data) values('i1',$1,'b1','i1','OTROS','{}')",[id(1)]);
await db.exec('grant select,insert,update,delete on public.businesses,public.team_members,public.business_members,public.ingredients to authenticated;');
const auth=async n=>{await db.exec('reset role; set role authenticated;');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)])};
const verdict=async n=>{await auth(n);return (await db.query("select is_business_member('b1') m1,is_business_member('b2') m2,is_business_member('b3') m3,has_feature_access('b1','stats_finance') f1,has_feature_access('b2','stats_finance') f2,has_feature_access('b3','stats_finance') f3,can_manage_team($1::uuid) manage",[id(1)])).rows[0]};
assert.deepEqual(await verdict(3),{m1:false,m2:false,m3:false,f1:false,f2:false,f3:false,manage:false});
assert.deepEqual(await verdict(2),{m1:true,m2:false,m3:false,f1:true,f2:false,f3:false,manage:true});
assert.deepEqual(await verdict(4),{m1:false,m2:false,m3:false,f1:false,f2:false,f3:false,manage:false});
assert.deepEqual(await verdict(1),{m1:false,m2:false,m3:false,f1:false,f2:false,f3:false,manage:true});
await auth(3);assert.equal((await db.query("update team_members set name='forbidden' where id='t2' returning id")).rows.length,0);
await assert.rejects(db.query("insert into business_members(business_id,user_id) values('b1',$1)",[id(4)]));
await auth(2);assert.equal((await db.query("update team_members set name='allowed' where id='t2' returning id")).rows.length,1);
await db.query("insert into business_members(business_id,user_id) values('b1',$1)",[id(4)]);
await assert.rejects(db.query("insert into business_members(business_id,user_id) values('b2',$1)",[id(4)]));
await assert.rejects(db.query("insert into business_members(business_id,user_id) values('b3',$1)",[id(4)]));
await assert.rejects(db.query("update ingredients set data='{\"merma\":{\"x\":1}}' where id='i1'"),/No tienes permiso para modificar la merma/);
await auth(1);assert.equal((await db.query("update team_members set name='owner allowed' where id='t3' returning id")).rows.length,1);await db.query("insert into business_members(business_id,user_id) values('b3',$1)",[id(4)]);
await db.query("update ingredients set data='{\"merma\":{\"x\":1}}' where id='i1'");

await db.exec('reset role; grant select,insert,update,delete on public.sales_imports,public.pos_column_mappings,public.dish_name_mappings to authenticated; grant select on public.sales_imports,public.pos_column_mappings,public.dish_name_mappings to anon;');
for(const t of ['sales_imports','pos_column_mappings','dish_name_mappings']){
 await db.query("select set_config('request.jwt.claim.sub','',false)");await db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,'b3','{}')",['locked-'+t,id(1)]);
 await auth(4);
 for(const b of ['b1','b3']) await assert.rejects(db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,$3,'{}')",['forged-'+t+b,id(4),b]));
 await db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,null,'{}')",['personal-'+t,id(4)]);
 await assert.rejects(db.query("update "+t+" set business_id='b1' where id=$1",['personal-'+t]));
 await assert.rejects(db.query("update "+t+" set business_id='b3' where id=$1",['personal-'+t]));
 assert.equal((await db.query("select id from "+t+" where id=$1",['locked-'+t])).rows.length,0);
 await auth(1); assert.equal((await db.query("select id from "+t+" where id=$1",['locked-'+t])).rows.length,1);
 let writeLocked=false;try{await db.query("update "+t+" set data='{\"change\":1}' where id=$1",['locked-'+t]);writeLocked=true}catch(e){console.log('locked write denied',t,e.code)}
 console.log('locked owner update permitted?',t,writeLocked);
 assert.equal(writeLocked,false); await assert.rejects(db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,'b3','{}')",['locked-insert-'+t,id(1)]),/Este negocio está bloqueado/);
 assert.equal((await db.query("delete from "+t+" where id=$1 returning id",['locked-'+t])).rows.length,1);
 await db.exec('reset role;');
}
await db.exec('reset role;set role anon;');await db.query("select set_config('request.jwt.claim.sub','',false)");for(const t of ['sales_imports','pos_column_mappings','dish_name_mappings'])assert.equal((await db.query('select id from '+t)).rows.length,0);
for(const [f,args] of [['business_is_locked',"'b3'"],['is_business_member',"'b3'"],['can_manage_team',"'"+id(1)+"'::uuid"]])await assert.rejects(db.query("select "+f+"("+args+")"),/permission denied/);
await db.exec('reset role;');
console.log('PASS forged association denied on insert and update, owner read/delete retained, anon no rows and RPC');

await db.exec('reset role;'); await db.query("select set_config('request.jwt.claim.sub','',false)");
for(const t of ['sales_imports','pos_column_mappings','dish_name_mappings']){
 await auth(1);const row='active-owner-'+t;await db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,'b1','{}')",[row,id(1)]); await db.query("update "+t+" set data='{\"active\":true}' where id=$1",[row]);await assert.equal((await db.query("select id from "+t+" where id=$1",[row])).rows.length,1);
 await auth(2);const memberRow='active-member-'+t;await db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,'b1','{}')",[memberRow,id(2)]);await db.query("update "+t+" set data='{\"member\":true}' where id=$1",[memberRow]);await assert.equal((await db.query("select owner_id from "+t+" where id=$1",[memberRow])).rows[0].owner_id,id(1));
 await db.exec('reset role;');
}
await db.query("select set_config('request.jwt.claim.sub','',false)");
await db.query("insert into admin_members(email,role,status) values('owner@example.invalid','owner','active')");
for(const b of ['q1','q2'])await db.query("insert into businesses(id,owner_id,name) values($1,$2,$3)",[b,id(6),b]);
for(const t of ['sales_imports','pos_column_mappings','dish_name_mappings'])await db.query("insert into "+t+"(id,owner_id,business_id,data) values($1,$2,'q2','{\"original\":true}')",['recovery-'+t,id(6)]);
await db.exec('set role service_role');const point=(await db.query("select workspace_wipe_verified($1) as id",[id(6)])).rows[0].id;assert.ok(point);
const status=(await db.query("select admin_workspace_recovery_status($1,'owner@example.invalid') status",[id(6)])).rows[0].status;assert.equal(status.state,'available');
assert.equal((await db.query("select admin_workspace_restore_verified($1,$2,'owner@example.invalid','test6@example.invalid') as restored",[id(6),point])).rows[0].restored,true);
await db.exec('reset role;');for(const t of ['sales_imports','pos_column_mappings','dish_name_mappings'])assert.deepEqual((await db.query("select owner_id,business_id,data from "+t+" where id=$1",['recovery-'+t])).rows[0],{owner_id:id(6),business_id:'q2',data:{original:true}});
await db.exec('set role service_role');assert.equal((await db.query("select admin_workspace_recovery_status($1,'owner@example.invalid') status",[id(6)])).rows[0].status.state,'restored');
await assert.rejects(db.query("select admin_workspace_restore_verified($1,$2,'owner@example.invalid','test6@example.invalid')",[id(6),point]),/recovery_unavailable/);
await db.exec('reset role;');console.log('PASS active owner/member mapping and sales write; actual synthetic admin/service restore recovered locked business rows, point replay denied');

await db.exec('reset role;');await db.query("update account_plans set plan_slug='foodie' where account_id=$1",[id(1)]);
assert.deepEqual(await verdict(2),{m1:false,m2:false,m3:false,f1:false,f2:false,f3:false,manage:false});
await db.exec('reset role;');const policies=(await db.query("select tablename,roles,qual,with_check from pg_policies where policyname in ('sales_imports_owner_all','pos_column_mappings_owner_all','dish_name_mappings_owner_all') order by tablename")).rows;
for(const p of policies){assert.equal(p.qual,'(auth.uid() = owner_id)');assert.equal(p.with_check,p.qual);assert.deepEqual(p.roles,['authenticated','service_role']);}
console.log('PASS RLS member/delegate locked/unassigned/overflow/owner/outsider/downgrade, merma permissions, policy preservation');
await db.close();
