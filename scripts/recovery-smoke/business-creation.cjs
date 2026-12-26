// Run only in isolated disposable PGlite DB; NO production connection.
const { PGlite } = require('@electric-sql/pglite')
const fs = require('node:fs')
const assert = require('node:assert/strict')
;(async()=>{
 const db=new PGlite()
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key,email text, raw_user_meta_data jsonb default '{}',created_at timestamptz default now(),last_sign_in_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select current_user::text $$;
 grant usage on schema auth to authenticated,anon;`)
 const files=fs.readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()
 for(const f of files){try{await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));console.log('OK',f)}catch(e){console.error('BLOCKED',f,e.message);throw e}}
 const ids=Array.from({length:10},(_,i)=>'10000000-0000-0000-0000-'+String(i+1).padStart(12,'0'))
 const [food,home,cdp,sous,chef,expired,unknown,missing,extra,other]=ids
 for(const id of ids) await db.exec(`insert into auth.users(id,email) values('${id}','${id}@example.invalid')`)
 for(const [id,p] of [[home,'home-cook'],[cdp,'chef-de-partie'],[sous,'sous-chef'],[chef,'chef-ejecutivo'],[expired,'chef-ejecutivo'],[extra,'home-cook'],[other,'home-cook']])await db.exec(`update account_plans set plan_slug='${p}' where account_id='${id}'`)
 await db.exec(`update account_plans set extra_businesses=7 where account_id='${food}';update account_plans set extra_businesses=2 where account_id='${extra}';update account_plans set plan_expires_at=now()-interval '1 second' where account_id='${expired}';update account_plans set plan_slug='unknown-legacy' where account_id='${unknown}';delete from account_plans where account_id='${missing}';
 grant select,insert,update,delete on businesses,ingredients to authenticated,anon;
 insert into businesses(id,owner_id,name) values('food-legacy','${food}','Preserve food legacy');
 insert into ingredients(id,owner_id,business_id,name,category) values('food-legacy-ing','${food}','food-legacy','Existing ingredient','test'); `)
 async function auth(id){await db.exec(`reset role;set app.uid='${id}';set role authenticated`)}
 async function insert(owner,id){await db.exec(`insert into businesses(id,owner_id,name) values('${id}','${owner}','${id}')`)}
 for(const id of [food,expired,unknown,missing]){await auth(id);await assert.rejects(insert(id,`denied-${ids.indexOf(id)}`),/gm_business_creation_plan_required/)}
 await auth(food)
 assert.equal((await db.query(`select name from businesses where id='food-legacy'`)).rows[0].name,'Preserve food legacy')
 await db.exec(`update businesses set name='Still editable' where id='food-legacy'; insert into ingredients(id,owner_id,business_id,name,category) values('food-main','${food}',null,'Main still usable','test')`)
 assert.equal((await db.query(`select count(*)::int as n from ingredients where owner_id='${food}'`)).rows[0].n,2)
 await assert.rejects(insert(home,'cross-account'),/gm_business_creation_owner_required/)
 await assert.rejects(db.exec(`select public.guard_named_business_creation()`),/permission denied|trigger functions can only/)
 for(const [owner,count] of [[home,1],[cdp,1],[sous,2],[chef,5],[extra,3]]){await auth(owner);for(let n=0;n<count;n++)await insert(owner,`b-${ids.indexOf(owner)}-${n}`);await assert.rejects(insert(owner,`overflow-${ids.indexOf(owner)}`),/gm_business_creation_limit_reached/)}
 await auth(other);await assert.rejects(db.exec(`insert into businesses(id,owner_id,name) values('bulk-a','${other}','A'),('bulk-b','${other}','B')`),/gm_business_creation_limit_reached/)
 assert.equal((await db.query(`select count(*)::int n from businesses where owner_id='${other}'`)).rows[0].n,0)
 await db.exec(`reset role;set app.uid='';set role anon`);await assert.rejects(insert(food,'anonymous'),/row-level security|permission denied/)
 await db.exec(`reset role;set app.uid='';update account_plans set plan_slug='foodie' where account_id='${chef}'`)
 await auth(chef);assert.equal((await db.query(`select count(*)::int n from businesses where owner_id='${chef}'`)).rows[0].n,5)
 assert.equal((await db.query(`select business_is_locked('b-4-0') ok`)).rows[0].ok,false)
 assert.equal((await db.query(`select business_is_locked('b-4-4') ok`)).rows[0].ok,true)
 await assert.rejects(insert(chef,'after-downgrade'),/gm_business_creation_plan_required/)
 await db.exec(`reset role;set app.uid='';update account_plans set plan_slug='chef-ejecutivo' where account_id='${chef}'`)
 await auth(chef);assert.equal((await db.query(`select business_is_locked('b-4-4') ok`)).rows[0].ok,false)
 await db.exec(`reset role;set app.uid=''; insert into businesses(id,owner_id,name) values('server-restore','${food}','Server restore compatible')`)
 await db.close();console.log('FULL CHAIN BUSINESS CREATION PASS',files.length)
})().catch(e=>{console.error(e.message);process.exit(1)})
