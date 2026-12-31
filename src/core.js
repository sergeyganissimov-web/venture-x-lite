'use strict';
// Shared, synchronous engine. No filesystem, shell, browser APIs or network.
const VentureX = (() => {
  const LIMIT = 262144, MAXLINE = 4096, MAXRULES = 300;
  const trim = s => s.trim().replace(/[ \t]+/g,' ');
  // Mask neighbouring inline identifiers so several repairs on one line
  // can be verified separately. Keep prose and block position significant.
  const surroundings = part => trim(part)
    .replace(/\[[^\[\]\n]{1,280}\]\([^()\s]{1,512}\)/gu,'[⋯](⋯)')
    .replace(/\x60[\p{L}\p{N}_./-]{1,240}\x60/gu,'‹⋯›');
  const CHECK = 'vx-check/1';
  const fail = msg => {throw new Error(msg)};
  const clean = s => {
    if(typeof s!=='string'||s.length>LIMIT||s.includes('\0'))fail('Нужен текст без нулевых байтов до 262 144 знаков.');
    return s.replace(/\r\n?/g,'\n');
  };
  const validPath = path => typeof path==='string'&&path.length>0&&path.length<1024&&
    !/[\u0000-\u001f\u007f\\:\u202a-\u202e\u2066-\u2069]/u.test(path)&&
    !path.split('/').some(p=>!p||p==='.'||p==='..');
  function resolve(file,target){
    const body=target.split('#')[0];
    if(!body||!validPath(file)||body.startsWith('/')||/[\\:?%]/.test(body))return null;
    const parts=file.split('/').slice(0,-1);
    for(const x of body.split('/')){
      if(x==='..'){if(!parts.length)return null;parts.pop()}
      else if(x!=='.'){if(!x)return null;parts.push(x)}
    }
    const path=parts.join('/');
    return validPath(path)?path:null;
  }
  // Return exact offsets in the original line, including where another instance
  // of the same filename is the link caption. Unsupported syntax is reported.
  function parse(text){
    const lines=clean(text).split('\n'), items=[], skipped=[];
    let fence=null,comment=false,section=[];
    for(let i=0;i<lines.length;i++){
      const raw=lines[i],line=i+1;
      const skip=reason=>skipped.push({line,reason});
      if(fence){
        const end=raw.trim().match(/^(`+|~+)$/);
        if(end&&end[1][0]===fence[0]&&end[1].length>=fence.length)fence=null;
        continue;
      }
      const start=!comment&&raw.match(/^\s*(`{3,}|~{3,})/);
      if(start){fence=start[1];skip('code');continue}
      if(comment||raw.includes('<!--')){
        // A closing marker can be followed by another opening on the same line.
        if(!comment)skip('comment');
        const close=raw.lastIndexOf('-->');
        comment=close<0||raw.lastIndexOf('<!--')>close;
        continue;
      }
      if(!raw.trim())continue;
      if(raw.length>MAXLINE){skip('long-line');continue}
      if(/^\s*>/.test(raw)||/^(?:    |\t)/.test(raw)){skip('quote-or-indent');continue}
      const head=raw.match(/^(#{1,6})\s+(.+)$/);
      if(head){section=section.slice(0,Number(head[1].length)-1);section[head[1].length-1]=trim(head[2]);skip('heading');continue}
      if(/^\s*\[[^\]]+\]:\s|\]\[/.test(raw)){skip('reference-style');continue}
      const scope=JSON.stringify(section);
      const ranges=[];
      function emit(kind,value,col,left,right,label=''){
        const shape=JSON.stringify([surroundings(raw.slice(0,left)),surroundings(raw.slice(right))]);
        const slot=JSON.stringify([scope,kind,shape]);
        items.push({kind,value,col,line,raw,scope,shape,slot,label});
      }
      // Simple inline Markdown destinations. External URLs are never resolved.
      for(const m of raw.matchAll(/(!?)\[([^\[\]\n]{1,280})\]\(([^()\s]{1,512})\)/gu)){
        const pos=m.index,stop=pos+m[0].length;
        ranges.push([pos,stop]);
        const ref=m[3];
        if(m[1]||raw[pos-1]==='\\'||(raw.slice(0,pos).split('`').length%2===0)){
          skip('image-or-example');continue;
        }
        if(!/^[\p{L}\p{N}_@./-]+\.mdx?(?:#[\p{L}\p{N}_.-]+)?$/iu.test(ref)||ref.startsWith('/')){
          skip('external-or-unsupported');continue;
        }
        emit('link',ref,stop-1-ref.length,pos,stop,m[2]);
      }
      const overlaps=(lo,hi)=>ranges.some(([a,b])=>lo<b&&hi>a);
      if(raw.includes('](')&&!ranges.length){skip('complex-link');continue}
      for(const m of raw.matchAll(/`([^`\n]{1,240})`/gu)){
        const a=m.index,b=a+m[0].length;
        if(overlaps(a,b))continue;
        ranges.push([a,b]);
        const val=m[1];
        if(/^[\p{L}\p{N}_./-]+\.mdx?$/iu.test(val)&&!val.startsWith('/'))emit('file',val,a+1,a,b);
        else if(/^(?:\/[a-z][\w-]*|--[a-z][\w-]*|[a-z][\w]*-[a-z][\w-]*)$/i.test(val))
          emit('command',val,a+1,a,b);
      }
      if(/^ *@(?:\.?\.?\/)?[\p{L}\p{N}_./-]+\.mdx? *$/iu.test(raw)){
        const col=raw.indexOf('@')+1;
        emit('include',raw.trim().slice(1),col,col,raw.trimEnd().length);continue;
      }
      // No loose match inside a link, URL, fragment or a longer filename.
      for(const m of raw.matchAll(/(?:^|[\s("'«])([\p{L}\p{N}_./-]+\.mdx?)(?=$|[\s)"'»;,!?]|\.(?:\s|$))/giu)){
        const a=m.index+m[0].length-m[1].length,b=a+m[1].length;
        if(!overlaps(a,b)&&!m[1].startsWith('/'))emit('file',m[1],a,a,b);
      }
      if(items.length>5000)fail('Слишком много ссылок в одном документе.');
    }
    return {items,skipped,lines};
  }
  function index(doc){
    const out=new Map();
    for(const item of doc.items){
      let set=out.get(item.slot);if(!set){set=[];out.set(item.slot,set)}
      set.push(item);
    }
    return out;
  }
  const get=(map,key)=>map.get(key)||[];
  function ruleFrom(file,a,b){
    return {file,kind:b.kind,scope:b.scope,shape:b.shape,from:a.value,to:b.value,
      before:a.raw,after:b.raw,beforeLine:a.line,afterLine:b.line};
  }
  const identity=r=>JSON.stringify([r.file,r.kind,r.scope,r.shape]);
  const slot=r=>JSON.stringify([r.scope,r.kind,r.shape]);
  function testIndexed(r,map){
    const current=get(map,slot(r));
    if(current.length!==1)return {state:'review',reason:current.length?'ambiguous':'missing'};
    const x=current[0];
    const basic={line:x.line,column:x.col+1,actual:x.value};
    if(x.value===r.from)return {...basic,state:'fail',reason:'reverted'};
    if(x.value!==r.to)return {...basic,state:'review',reason:'third-value'};
    if(x.kind==='link'){
      const t=parse(r.after).items.find(z=>z.kind==='link'&&z.shape===r.shape);
      if(!t||t.label!==x.label)return {...basic,state:'note',reason:'caption'};
    }
    return {...basic,state:'pass',reason:'match'};
  }
  function test(r,text){return testIndexed(r,index(parse(text)))}
  function header(scope){
    const names=JSON.parse(scope);
    if(!Array.isArray(names)||names.length>6||names.some(n=>n!==null&&(typeof n!=='string'||n.length>MAXLINE||/[\r\n]/.test(n))))fail('Некорректный раздел.');
    return names.map((n,i)=>n?'#'.repeat(i+1)+' '+n+'\n':'').join('');
  }
  function replaceSpan(line,i,value,replacement){
    if(line.slice(i,i+value.length)!==value)fail('Неверная позиция проверки.');
    return line.slice(0,i)+replacement+line.slice(i+value.length);
  }
  function prove(r){
    // Replay the approved line in its heading context. Move a second string
    // into a neutral line so total mentions cannot decide the outcome.
    const h=header(r.scope), text=h+r.after;
    const t=get(index(parse(text)),slot(r));
    if(t.length!==1||t[0].value!==r.to)fail('Нельзя выделить одну исправленную ссылку.');
    const broken=replaceSpan(r.after,t[0].col,r.to,r.from);
    const restored=replaceSpan(broken,t[0].col,r.from,r.to);
    const sample=(line,extra)=>h+line+'\n\nИстория изменений · '+extra+' · конец';
    const runs=[test(r,h+r.before),test(r,sample(r.after,r.from)),test(r,sample(broken,r.to)),test(r,sample(restored,r.from))];
    const states=runs.map(x=>x.state);
    return {ok:states.join(',')==='fail,pass,fail,pass'&&restored===r.after,states,broken,restored};
  }
  function learn(file,oldText,fixedText){
    if(!validPath(file))fail('Укажите относительный путь документа.');
    const a=parse(oldText),b=parse(fixedText),am=index(a),bm=index(b),rules=[],notes=[];
    const missed=[];
    for(const [key,group] of bm){
      const prior=get(am,key),after=group[0],before=prior[0];
      if(prior.length!==1||group.length!==1){missed.push({line:after.line,reason:prior.length?'ambiguous':'unpaired'});continue}
      if(before.value===after.value){
        if(before.label!==after.label)notes.push({line:after.line,reason:'caption'});continue;
      }
      if(after.kind!=='command'&&(!resolve(file,before.value)||!resolve(file,after.value))){
        missed.push({line:after.line,reason:'path-outside'});continue;
      }
      const r=ruleFrom(file,before,after);
      if(rules.length>=MAXRULES)fail('Уточните диапазон. Лимит в одном файле составляет 300 правил.');
      if(testIndexed(r,am).state==='fail'&&testIndexed(r,bm).state==='pass'&&prove(r).ok)rules.push(r);
      else missed.push({line:after.line,reason:'unproved'});
    }
    for(const [key,prior] of am)if(!bm.has(key))missed.push({line:prior[0].line,reason:'removed-or-edited'});
    return {rules,notes,missed,skipped:b.skipped};
  }
  function validate(r){
    if(!r||!validPath(r.file)||!/\.mdx?$/i.test(r.file))fail('Некорректный файл правила.');
    for(const key of ['before','after','from','to','shape','scope','kind']){
      if(typeof r[key]!=='string'||r[key].length>(key==='scope'?30000:key==='shape'?9000:MAXLINE)||/[\r\n\0]/.test(r[key]))fail('Некорректный формат правила.');
    }
    const h=header(r.scope);
    const a=get(index(parse(h+r.before)),slot(r)),b=get(index(parse(h+r.after)),slot(r));
    if(a.length!==1||b.length!==1||r.from===r.to||a[0].value!==r.from||b[0].value!==r.to||
       (r.kind!=='command'&&(!resolve(r.file,r.to)||!resolve(r.file,r.from)))||!prove(r).ok)
       fail('Правило не прошло повторное испытание.');
    const checked=ruleFrom(r.file,a[0],b[0]);
    for(const k of ['beforeLine','afterLine'])if(Number.isSafeInteger(r[k])&&r[k]>0)checked[k]=r[k];
    return checked;
  }
  function pack(rules,stage='approved'){
    if(!['approved','draft'].includes(stage)||!Array.isArray(rules)||rules.length>MAXRULES||(!rules.length&&stage==='approved'))fail('Выберите от 1 до 300 правил.');
    const seen=new Set(),verified=rules.map(r=>{
      const ok=validate(r),id=identity(ok);
      if(seen.has(id))fail('Два правила для одного места. Выберите одно.');
      seen.add(id);return ok;
    });
    return {schema:CHECK,stage,rules:verified};
  }
  function unpack(json,stage='approved'){
    if(!json||json.schema!==CHECK||json.stage!==stage)fail('Неверный формат или статус набора проверок.');
    return pack(json.rules,stage);
  }
  return {learn,parse,index,test,testIndexed,resolve,identity,prove,validate,pack,unpack,validPath,MAXRULES,LIMIT};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=VentureX;
