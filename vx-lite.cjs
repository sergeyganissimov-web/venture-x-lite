#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const V = require('./src/core');
function read(p) {
  if (!p || !fs.lstatSync(p).isFile() || fs.statSync(p).size > 16 * 1024 * 1024)
    throw new Error('Expected a local regular file (max 16 MiB).');
  return fs.readFileSync(p,'utf8');
}
function output(o) { process.stdout.write(JSON.stringify(o,null,2)+'\n'); }
function check(rules, text) {
  const results=rules.map((r,i)=>({id:i+1,kind:r.kind,expected:r.to,...V.test(r,text)}));
  const stats={pass:0,fail:0,note:0,review:0};
  for(const x of results) stats[x.state]++;
  output({schema:'vx-lite-report/1',stats,results});
  return stats.fail?1:stats.review||!results.length?3:0;
}
const usage=`VENTURE X Lite — local Markdown regression checks
  node vx-lite.cjs demo
  node vx-lite.cjs learn <relative-document-path> <before.md> <approved.md>
  node vx-lite.cjs approve <draft.json> <comma-separated-rule-ids>
  node vx-lite.cjs check <approved-rules.json> <current.md>
Outputs JSON to stdout. Redirect it to a private file if needed.
Check exit codes: 0 pass/notes, 1 regression, 2 error, 3 manual review.`;
function main([cmd,...args]) {
  if(!cmd||['help','--help','-h'].includes(cmd)){console.log(usage);return 0;}
  if(cmd==='demo'&&args.length===0){
    const d=JSON.parse(read(path.join(__dirname,'examples/example.json')));
    return check(V.learn(d.file,d.before,d.approved).rules,d.candidate);
  }
  if(cmd==='learn'&&args.length===3){
    const [doc,before,approved]=args;
    const r=V.learn(doc,read(before),read(approved));
    output({...V.pack(r.rules,'draft'),notes:r.notes,missed:r.missed,skipped:r.skipped});
    return r.rules.length?0:3;
  }
  if(cmd==='approve'&&args.length===2){
    const {rules}=V.unpack(JSON.parse(read(args[0])),'draft');
    if(!/^[1-9]\d*(?:,[1-9]\d*)*$/.test(args[1]))throw new Error('Select explicit numeric rule IDs (e.g. 1,2).');
    const ids=args[1].split(',').map(Number);
    if(ids.some(x=>!Number.isSafeInteger(x)||!rules[x-1]))throw new Error('Rule ID not found.');
    output(V.pack(ids.map(i=>rules[i-1])));return 0;
  }
  if(cmd==='check'&&args.length===2){
    return check(V.unpack(JSON.parse(read(args[0]))).rules,read(args[1]));
  }
  throw new Error('Invalid arguments. Run node vx-lite.cjs help.');
}
try{process.exitCode=main(process.argv.slice(2));}
catch(e){console.error('VENTURE X Lite: '+String(e.message).replace(/[\x00-\x1f\x7f]/g,' ').slice(0,300));process.exitCode=2;}
