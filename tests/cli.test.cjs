'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const cli=path.join(__dirname,'../vx-lite.cjs');
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
test('demo catches an intended regression',()=>{
 const r=run('demo');assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).stats.fail,1);
});
test('learn, approve, check restored and reverted text',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vx-lite-'));
 try{
 const f=n=>path.join(dir,n);
 fs.writeFileSync(f('before.md'),'Open [policy](old.md)');
 fs.writeFileSync(f('approved.md'),'Open [policy](new.md)');
 const d=run('learn','AGENTS.md',f('before.md'),f('approved.md'));assert.equal(d.status,0);
 fs.writeFileSync(f('draft.json'),d.stdout);
 assert.equal(run('approve',f('draft.json'),'99').status,2);
 const a=run('approve',f('draft.json'),'1');assert.equal(a.status,0);
 fs.writeFileSync(f('rules.json'),a.stdout);
 assert.equal(run('check',f('rules.json'),f('approved.md')).status,0);
 assert.equal(run('check',f('rules.json'),f('before.md')).status,1);
 assert.equal(run('check',f('draft.json'),f('before.md')).status,2);
 } finally{fs.rmSync(dir,{recursive:true,force:true});}
});
