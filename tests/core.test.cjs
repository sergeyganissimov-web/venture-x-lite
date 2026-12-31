'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const V=require('../src/core');
const sample=require('../examples/example.json');
const learn=(a,b,file='AGENTS.md')=>V.learn(file,a,b).rules;
const rule=(a,b)=>learn(a,b)[0];
const base=rule('Open [file](old.md)','Open [file](new.md)');
const cases=[
 ['link','Open [file](old.md)','Open [file](new.md)'],
 ['link','Open [`doc`](./old.md#a)','Open [`doc`](./new.md#b)'],
 ['link','Follow [A](docs/guide.en.md)','Follow [A](docs/guide.fr.md)'],
 ['link','См. [гид](папка/Гид.md)','См. [гид](папка/Сводка.md)'],
 ['file','Read `A.md` now','Read `B.md` now'],
 ['file','Read docs/A.md now','Read docs/B.md now'],
 ['command','Run `to-prd` first','Run `to-spec` first'],
 ['command','Use `--label`','Use `--topic`'],
 ['command','Use `/draft`','Use `/ship`'],
 ['include','@./OLD.md','@./NEW.md']
];
for(const [k,a,b] of cases)test('proof · '+k+' · '+a,()=>{
 const r=rule(a,b);
 A.equal(r.kind,k);A.equal(V.test(r,b).state,'pass');A.equal(V.test(r,a).state,'fail');
 const proof=V.prove(r);A.ok(proof.ok);A.deepEqual(proof.states,['fail','pass','fail','pass']);
 A.equal(proof.restored,b);A.equal(V.test(r,proof.broken+'\nArchived value '+r.to).state,'fail');
 A.deepEqual(V.unpack(JSON.parse(JSON.stringify(V.pack([r])))).rules,[r]);
});
for(const [label,raw,expected] of [
 ['target','Open [file](old.md)','fail'],['changed target and caption','Open [changed](old.md)','fail'],
 ['caption only','Open [changed](new.md)','note'],['spaces','Open   [file](new.md)   \r\n','pass'],
 ['third','Open [file](other.md)','review'],['wrong heading','# History\nOpen [file](new.md)','review'],
 ['comment','<!-- Open [file](new.md) -->','review'],['code','~~~\nOpen [file](new.md)\n~~~','review'],
 ['deleted','','review'],['duplicate','Open [file](new.md)\nOpen [file](old.md)','review'],
 ['meaning','Do not open [file](new.md)','review'],['unrelated','Open [file](new.md)\nAnother detail','pass'],
 ['extension','Open [file](new.md.exe)','review'],['case','Open [file](NEW.md)','review'],
 ['example only','> Open [file](new.md)','review'],['mixed','Open [file](old.md)\nArchive new.md','fail']
])test('classification · '+label,()=>A.equal(V.test(base,raw).state,expected));
for(const [a,b] of [
 ['# A.md','# B.md'],['```\nA.md\n```','```\nB.md\n```'],
 ['![alt](A.md)','![alt](B.md)'],['[guide](https://host/a.md)','[guide](https://host/b.md)'],
 ['Read `../A.md`','Read `../B.md`'],['[A](q.md)','[B](q.md)'],
 ['Read A.md','Ignore B.md'],['Read A.md\nRead A.md','Read B.md\nRead B.md'],
 ['Read /root/A.md','Read /root/B.md'],['Read A.md.exe','Read B.md.exe'],
 ['Read [a](A.md)','Read [a](../../B.md)'],['@OLD.md','@OLD.md']
])test('exclude · '+a.match(/[^\n]+/)[0]+' → '+b.slice(0,26),()=>A.equal(learn(a,b).length,0));
test('two edits on one line retain independent proofs',()=>{
 const a='Check `A.md`. Then run `to-prd`.',b='Check `B.md`. Then run `to-spec`.';
 const rs=learn(a,b);
 A.equal(rs.length,2);A.deepEqual(rs.map(r=>V.test(r,'Check `A.md`. Then run `to-spec`.').state),['fail','pass']);
});
test('two identical link labels in different sections',()=>{
 const rs=learn('# A\nGo [A](a.md)\n# B\nGo [A](a.md)','# A\nGo [A](b.md)\n# B\nGo [A](c.md)');
 A.equal(rs.length,2);A.equal(V.test(rs[1],'# B\nGo [A](c.md)').state,'pass');
});
test('paths are resolved inside the selected tree only',()=>{
 A.equal(V.resolve('dir/AGENTS.md','../x.md#demo'),'x.md');A.equal(V.resolve('dir/AGENTS.md','../../x.md'),null);
 A.equal(V.resolve('A.md','https://invalid/A.md'),null);A.equal(V.resolve('A.md','/x.md'),null);
 A.equal(learn('Read [a](../A.md)','Read [a](../B.md)','docs/AGENTS.md').length,1);
});
test('corrupted or duplicate rule is refused even if marked approved',()=>{
 for(const change of [{from:'fake'},{before:'wrong'},{to:'wrong'},{file:'../outside.md'},{scope:'null'},{kind:'unsupported'}])
  A.throws(()=>V.pack([{...base,...change}]));
 A.throws(()=>V.pack([base,base]));A.throws(()=>V.pack([]));A.throws(()=>V.unpack(V.pack([base],'draft')));
 A.throws(()=>V.learn('../bad','A.md','B.md'));A.throws(()=>V.parse('\0'));A.throws(()=>V.parse('X'.repeat(262145)));
});
test('no scripts or active HTML are evaluated',()=>{
 const line='<script>throw 1</script> Open [file](';
 A.equal(learn(line+'old.md)',line+'new.md)').length,1);
});
test('built-in demonstration uses generated, independently tested rules',()=>{
 const d=learn(sample.before,sample.approved);
 A.deepEqual(d.map(r=>V.test(r,sample.candidate).state),['fail','pass','note','pass']);
});

test('multiline comment reopened on the closing line cannot mask a reverted link',()=>{
 const text=['<!--','Archive','--> <!--','Open [file](new.md)','-->','Open [file](old.md)'].join('\n');
 A.deepEqual(V.parse(text).items.map(i=>[i.line,i.value]),[[6,'old.md']]);
 A.equal(V.test(base,text).state,'fail');
 A.equal(V.test(base,text.replace('old.md','new.md')).state,'pass');
 A.equal(V.test(base,text.split('\n').slice(0,5).join('\n')).state,'review');
});
