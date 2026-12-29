const test=require('node:test'),assert=require('node:assert/strict');
const {api}=require('./host.cjs');
const link='[[Code/linux/fs/dcache.c#^co-lock|获取父目录锁]]';
const card=['<!-- co-ref card v=1 -->',link,'<!-- /co-ref -->'].join('\n');
test("reference offsets, native links and surrounding prose survive CRLF",()=>{
  for(const sep of ['\n','\r\n']){
    const block=card.replaceAll('\n',sep);
    const text=['前文',block,block,'后文',block,''].join(sep);
    const refs=api.parseReferences(text);
    assert.equal(refs.length,3);
    for(const r of refs){
      assert.equal(text.slice(r.from,r.to),block);
      assert.equal(r.kind,"card");
      assert.equal(r.links.length,1);
      assert.equal(text.slice(r.links[0].from,r.links[0].to),link);
      assert.equal(r.links[0].link,"Code/linux/fs/dcache.c#^co-lock");
    }
    assert.equal(api.parseEntries(text).length,0);
  }
});
test("damaged or literal references leave all source text alone",()=>{
  for(const text of [link,'!'+link,'---\n'+card+'\n---','~~~md\n'+card+'\n~~~','\u0060\n'+card+'\n\u0060','<!--\n'+card+'\n-->',
    card.replace('v=1','v=2'),card.replace(link,link+'\n'+link),card.replace(link,'!'+link),
    card.replace(link,card),card.replace('co-lock','wrong'),card.slice(0,-18),card.replaceAll('\n','\n> ')]){
    assert.equal(api.parseReferences(text).length,0,text);
  }
});
test("flow accepts exact native lists, including repeated nodes, rejects malformed or nested blocks",()=>{
  const flow=lines=>["<!-- co-ref flow v=2 id=flow-test -->",...lines.map((l,i)=>l+" <!-- co-step id=s"+i+" -->"),"<!-- /co-ref -->"].join("\r\n");
  const item="- "+link,valid=flow([item,"  "+item,"    "+item,item]);
  const [r]=api.parseReferences(valid);assert.equal(r.kind,"flow");
  assert.deepEqual(r.links.map(l=>l.depth),[0,1,2,0]);
  for(const l of r.links)assert.equal(valid.slice(l.from,l.to),link);
  for(const lines of [[],[link],["  "+item],[item,"    "+item],[" "+item],[item,card],[item,"正文"],[item,"- !"+link]])
    assert.equal(api.parseReferences(flow(lines)).length,0);
});
test("inline cards have one native link, no line breaks and exact ranges among ordinary links",()=>{
  const {source}=require("./reference-fixture.cjs");
  const raw=api.cardText({entry:api.parseEntries(source)[0],path:"Code/A.md"});
  assert.ok(!raw.includes("\n"));
  const text="正文 "+link+" 先"+raw+"，再"+raw+"。";
  const refs=api.parseReferences(text);
  assert.deepEqual(refs.map(r=>r.kind),["inline","inline"]);
  for(const r of refs)assert.equal(text.slice(r.from,r.to),raw);
  assert.equal(api.wikiLinks(text).length,3);
  for(const s of ["!"+raw,"~~~\n"+raw+"\n~~~","\u0060"+raw+"\u0060","---\n"+raw+"\n---",
    "<!-- "+raw+" -->",raw.replace("v=1","v=3"),"<!-- co-ref card v=1 -->\n"+raw+"\n<!-- /co-ref -->"])
    assert.equal(api.parseReferences(s).length,0,s);
});

test("v2 step line is separate from the native link, copy renews IDs, conflicts stop writes",()=>{
 const node={path:"A.md",entry:api.parseEntries(require("./reference-fixture.cjs").def)[0]};
 const raw=api.flowText([0,1,1].map(depth=>({node,depth})));
 const [a]=api.parseReferences(raw);
 assert(a.id);assert.equal(new Set(a.links.map(l=>l.id)).size,3);
 const text=api.applyText(raw,[api.flowContextChange(raw,a,1,"一个步骤")]);
 assert.match(text,/co-step id=[\w-]+ -->\n    > 一个步骤/);
 const [b]=api.parseReferences(api.copyFlow(text));assert.notEqual(b.id,a.id);
 assert.notEqual(b.links[0].id,a.links[0].id);
 const dup=text+"\n"+text;
 const blocks=api.parseReferences(dup);
 assert(blocks.every(x=>x.conflict));assert.throws(()=>api.flowContextChange(dup,blocks[0],1,"x"));
 assert(api.parseReferences(text.replace(a.links[1].id,a.links[0].id))[0].conflict);
});
