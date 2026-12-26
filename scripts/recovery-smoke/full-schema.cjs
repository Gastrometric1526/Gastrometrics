const {PGlite}=require('@electric-sql/pglite'),fs=require('fs'),path=require('path'),a=require('node:assert/strict');
(async()=>{const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text, raw_user_meta_data jsonb default '{}',created_at timestamptz default now(),last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
grant usage on schema auth to authenticated;`);
const dir='supabase/migrations';
for(const required of ['0058_inventory_manifest_replacement.sql','0059_live_service_cards.sql']) if(!fs.existsSync(dir+'/'+required)) throw Error('Run after integrating all migration branches: '+required);
const files=[...fs.readdirSync(dir).filter(x=>x.endsWith('.sql')).map(x=>dir+'/'+x)].sort((a,b)=>path.basename(a).localeCompare(path.basename(b)));
for(const f of files){try{await db.exec(fs.readFileSync(f,'utf8'));console.log('OK',path.basename(f))}catch(e){console.error('BLOCKED',f,e.message);throw e}}
const known=(await db.query("select workspace_recovery_tables() tables")).rows[0].tables;
const incoming=(await db.query("select c.conrelid::regclass::text table_name,c.confrelid::regclass::text target from pg_constraint c where c.contype='f' and c.confrelid in(select to_regclass('public.'||x)::oid from unnest(workspace_recovery_tables()) x)")).rows;
console.log('FK coverage',incoming);a.ok(incoming.every(x=>known.includes(x.table_name)));
const owner='11111111-1111-1111-1111-111111111111',other='22222222-2222-2222-2222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','owner@example.test'),('${other}','other@example.test');insert into businesses(id,owner_id,name) values('b','${owner}','B'),('other','${other}','Other');insert into ingredients(id,business_id,owner_id,name,category) values('a','b','${owner}','A','test'),('n',null,'${owner}','N','test'),('otheritem','other','${other}','O','test');insert into inventory_count_sheets(id,owner_id,business_id,rows) values(gen_random_uuid(),'${owner}','b','[{"id":"a","code":"R00001","unit":"kilogramos","packageContent":0,"factor":1}]');insert into live_service_cards(id,owner_id,business_id,data) values(gen_random_uuid(),'${owner}','b','{}');insert into recipe_drafts(user_id,business_key) values('${owner}','b');insert into admin_members(email,role,status) values('owner-support@example.test','owner','active');set role service_role;`);
const id=(await db.query(`select workspace_wipe_from_settings_verified('${owner}','owner@example.test') id`)).rows[0].id;
a.equal((await db.query(`select admin_workspace_restore_verified('${owner}','${id}','owner-support@example.test','owner@example.test') ok`)).rows[0].ok,true);await db.exec('reset role');
a.equal((await db.query("select count(*)::int n from ingredients")).rows[0].n,3);
a.equal((await db.query("select count(*)::int n from inventory_count_sheets")).rows[0].n,1);
a.equal((await db.query("select count(*)::int n from live_service_cards")).rows[0].n,1);
await db.close();console.log('FULL CHAIN PASS',files.length)
})().catch(e=>{console.error(e.message);process.exit(1)});
