const test=require('node:test'),assert=require('node:assert/strict');
const {api,mount,host,tick,window}=require('./host.cjs');
const base='https://github.com/torvalds/linux/blob/'+'a'.repeat(40)+'/fs/namei.c#L';
const node=(id,title,start,end,indent='',suffix='')=>`${indent}- [${title}](${base}${start}${end?'-L'+end:''})${suffix?` ${suffix}`:''} ^${id}`;
const source=['# Source','',
 '<!-- code-outline format=1 -->','## VFS',
 node('co-root','lookup_fast()',1,60,'','<!-- co-type function -->'),
 node('co-child','d_revalidate()',12,55,'  ','<!-- co-type call --> [[#^co-definition|函数定义]]'),
 node('co-definition','definition()',40,50,'    ','<!-- co-type block --> <!-- co-priority high -->'),
 '      <!-- co-detail -->','      详细注释 [[#^co-root|根]]、[[#^co-outside]]、[[Other#Section]]','      `[[#^co-root]]`','      ```','      [[#^co-root]]','      ```','      <!-- /co-detail -->',
 `      - [L41](${base}41) 💬 批注`,
 node('co-outside','outside()',60,70,'','<!-- co-type function -->'),
 '', '普通双链 [[#^co-child|调用点]]。',''].join('\n');
const target=['# Target','',node('co-definition','已存在同 ID',99,0),'',node('co-parent','父函数',80,90,'','<!-- co-type function -->'),''].join('\n');
const third=['# Ref','',node('co-caller','external()',3,0,'','<!-- co-type call --> [[Src#^co-definition|函数定义]]'),'','![[Src#^co-root|预览]]','`[[Src#^co-root]]`','```md','[[Src#^co-definition]]','```',''].join('\n');
const notes=()=>new Map([['Src.md',source],['Dest.md',target],['Third.md',third],['Other.md','# Section']]);
const resolveFor=map=>(link,from)=>map.has(link)?link:map.has(link+'.md')?link+'.md':undefined;
const alloc=()=>{let i=0;return used=>{let id;do{id='co-new-'+(++i)}while(used.has(id));return id;};};
const plan=(mode='move',choice={})=>{const map=notes();return api.planTransfer(map,{source:'Src.md',id:'co-root',destination:'Dest.md',mode,...choice},resolveFor(map),alloc());};

test('move to an existing parent preserves subtree raw text, remaps only collisions, updates native links in source, target and third notes',()=>{
 assert.throws(()=>plan('move',{anchor:'co-parent',asChild:true}),/归档/);const p=plan('move',{anchor:'co-parent'});assert.equal(p.nodes,3);assert.deepEqual([...p.idMap],[['co-root','co-root'],['co-child','co-child'],['co-definition','co-new-1']]);
 assert.deepEqual(p.edits.map(e=>e.path),['Dest.md','Third.md','Src.md']);
 const src=p.edits.at(-1).after,dest=p.edits[0].after,other=p.edits[1].after;
 assert.match(src,/普通双链 \[\[Dest#\^co-child\|调用点\]\]/);assert(!src.includes('详细注释'));
 assert.match(dest,/\[\[#\^co-new-1\|函数定义\]\]/);assert.match(dest,/\[\[#\^co-root\|根\]\]/);assert.match(dest,/\[\[Src#\^co-outside\]\]/);assert.match(dest,/\[\[Other#Section\]\]/);
 assert.match(dest,/`\[\[#\^co-root\]\]`/);assert.match(dest,/```\n\s+\[\[#\^co-root\]\]\n\s+```/);
 assert.match(other,/\[\[Dest#\^co-new-1\|函数定义\]\]/);assert.match(other,/!\[\[Dest#\^co-root\|预览\]\]/);assert.match(other,/`\[\[Src#\^co-root\]\]`/);assert.match(other,/```md\n\[\[Src#\^co-definition\]\]\n```/);
 const tree=new api.OutlineTree(dest);assert.equal(tree.byId.get('co-root').parent,undefined);assert.equal(tree.byId.get('co-new-1').parent.entry.id,'co-child');assert.equal(tree.byId.get('co-new-1').entry.lineNotes.get(41),'批注');assert.deepEqual(tree.byId.get('co-new-1').entry.unknownMetadata,['<!-- co-priority high -->']);
 assert.equal(new api.OutlineTree(src).nodes.length,1);assert.match(src,/## VFS/);
});

test('copy allocates every ID, internal references point to copied definitions, outside links retain source, source and external backlinks unchanged',()=>{
 const p=plan('copy');assert.deepEqual([...p.idMap.values()],['co-new-1','co-new-2','co-new-3']);assert.equal(p.edits.length,1);
 const dest=p.edits[0].after;assert.match(dest,/<!-- code-outline format=1 -->\n## lookup_fast\(\)/);assert.match(dest,/\[\[#\^co-new-3\|函数定义\]\]/);assert.match(dest,/\[\[#\^co-new-1\|根\]\]/);assert.match(dest,/\[\[Src#\^co-outside\]\]/);
 assert.equal(new api.OutlineTree(dest).nodes.length,5);assert.equal(p.edits[0].before,target);
});

test('whole independent outline removes only its marker and heading, preserves unrelated prose; existing block top append works',()=>{
 const map=new Map([['Src.md','before\n\n<!-- code-outline format=1 -->\n## moved\n'+node('co-only','only',1)+'\n\nafter'],['Dest.md',target]]);
 const p=api.planTransfer(map,{source:'Src.md',id:'co-only',destination:'Dest.md',anchor:'co-parent',mode:'move'},resolveFor(map),alloc());
 assert.equal(p.edits[1].after,'before\n\n\nafter');assert.equal(new api.OutlineTree(p.edits[0].after).byId.get('co-only').parent,undefined);
});

test('reject mixed indents, duplicate source ID, protected external reference, unresolved matching link and unsupported Markdown block links',()=>{
 const choice={source:'Src.md',id:'co-root',destination:'Dest.md',mode:'move'};
 for(const [path,text,expected] of [
  ['Src.md',source.replace('\n'+node('co-outside','outside()',60,70,'','<!-- co-type function -->'),'\n    普通缩进内容\n'+node('co-outside','outside()',60,70,'','<!-- co-type function -->')),/混排/],
  ['Src.md',source+'\n重复 ^co-root',/重复块 ID/],
  ['Third.md','<!-- code-outline format=99 -->\n## frozen\n'+node('co-future','unknown',9,0,'','[[Src#^co-root]]'),/未知格式/],
  ['Third.md','[[Missing#^co-root]]',/无法解析/],
  ['Third.md','[old](Src.md#%5Eco-root)',/Markdown 格式/],
  ['Dest.md','```\n未闭合',/布局/],
 ]){
  const map=notes();map.set(path,text);assert.throws(()=>api.planTransfer(map,choice,resolveFor(map),alloc()),expected,path+': '+expected);
 }
});

function memoryIO(map,fail){return {read:async path=>{if(!map.has(path))throw Error('missing '+path);return map.get(path)},write:async edit=>{assert.equal(map.get(edit.path),edit.before);await fail?.(edit,map);map.set(edit.path,edit.after);}};}

test('writes destination, references then source; recovery restores source first; failed writes roll back exactly',async()=>{
 const p=plan(),map=notes(),order=[];
 const io=memoryIO(map,edit=>{order.push(edit.path);});
 const result=await api.executeTransfer(p,io);assert.equal(result.ok,true);assert.deepEqual(order,['Dest.md','Third.md','Src.md']);
 const undo=await api.recoverTransfer(result.pending,io);assert.equal(undo.ok,true);assert.deepEqual(order.slice(3),['Src.md','Third.md','Dest.md']);assert.deepEqual(map,notes());
 let once=true;const io2=memoryIO(map,edit=>{if(edit.path==='Third.md'&&once){once=false;throw Error('write failed');}});
 const failed=await api.executeTransfer(p,io2);assert.equal(failed.ok,false);assert.equal(failed.pending.length,0);assert.deepEqual(map,notes());
});

test('source concurrent change prevents rolling back the only destination copy; recovery refuses to overwrite divergent notes',async()=>{
 const p=plan(),map=notes();
 let once=true;const io=memoryIO(map,(edit,current)=>{if(edit.path==='Third.md'&&once){once=false;current.set('Src.md','externally edited');}});
 const failed=await api.executeTransfer(p,io);assert.equal(failed.ok,false);assert(failed.pending.length>0);assert.equal(map.get('Src.md'),'externally edited');assert.equal(map.get('Dest.md'),p.edits[0].after);
 const refused=await api.recoverTransfer(failed.pending,io);assert.equal(refused.ok,false);assert.equal(map.get('Dest.md'),p.edits[0].after);
 map.set('Src.md',source);const good=await api.recoverTransfer(refused.pending,io);assert.equal(good.ok,true);assert.deepEqual(map,notes());
});

test('a destination change before removing the source stops the move, and repeated source edit during recovery retains destination',async()=>{
 const p=plan(),map=notes();
 let once=true;const io=memoryIO(map,(edit,current)=>{if(edit.path==='Third.md'&&once){once=false;current.set('Dest.md','destination edited');}});
 const failed=await api.executeTransfer(p,io);assert.equal(failed.ok,false);assert.equal(map.get('Src.md'),source);assert.equal(map.get('Dest.md'),'destination edited');assert(failed.pending.length);
 // A separate successful move, then an external change during undo.
 const map2=notes();const ok=await api.executeTransfer(p,memoryIO(map2));assert(ok.ok);
 const undo=await api.recoverTransfer(ok.pending,memoryIO(map2,(edit,m)=>{if(edit.path==='Third.md')m.set('Src.md','new source edit');}));
 assert.equal(undo.ok,false);assert.equal(map2.get('Dest.md'),p.edits[0].after);assert.equal(map2.get('Src.md'),'new source edit');
});

function mockVault(plugin,map,open=[]){
 const files=new Map([...map].map(([path,text])=>[path,{path,extension:'md',stat:{mtime:1,size:text.length}}]));
 const writes=[];
 plugin.app.vault={getName:()=> 'test',getMarkdownFiles:()=>[...files.values()],getFileByPath:path=>files.get(path)||null,
  read:async f=>map.get(f.path),cachedRead:async f=>map.get(f.path),on:()=>({}),
  process:async (f,fn)=>{const text=fn(map.get(f.path));map.set(f.path,text);writes.push(f.path);return text;}};
 plugin.app.metadataCache={getFirstLinkpathDest:(link,from)=>files.get(resolveFor(map)(link,from))||null};
 const leaves=[];
 plugin.app.workspace.getLeavesOfType=()=>leaves;
 const add=(path,editor)=>{const view={file:files.get(path),editor:{cm:editor},getMode:()=> 'source',save:async()=>{map.set(path,editor.state.doc.toString());writes.push(path);}};leaves.push({view});return view;};
 for(const [path,editor] of open)add(path,editor);
 return {add,writes};
}
const q=s=>{const el=document.querySelector(s);assert(el,s);return el;};
const select=(s,v)=>{const el=q(s);el.value=v;el.dispatchEvent(new window.Event('change',{bubbles:true}));};

test('plugin modal preview is read-only, moves subtree through closed files and saved editors, then recovers via command',async t=>{
 const plugin=new api.Plugin(),map=notes(),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,'Src.md'),destView=mount(target,plugin.extension,'Dest.md');
 plugin.active=mock.add('Src.md',view);mock.add('Dest.md',destView);
 t.after(()=>{plugin.onunload();view.destroy();destView.destroy();document.querySelectorAll('.co-modal,.co-reader').forEach(e=>e.remove());});
 const item=new api.OutlineTree(source).byId.get('co-root').entry;
 view.dispatch({selection:{anchor:item.from}});
 plugin.commands.find(c=>c.id==='transfer-subtree').callback();await tick();
 select('.co-transfer-mode','move');select('.co-transfer-destination','Dest.md');
 q('.co-transfer-preview').click();await tick();assert.match(q('.co-transfer-summary').textContent,/3 个节点/);assert.deepEqual(map,notes());
 q('.co-transfer-apply').click();await tick();await tick();
 assert.equal(document.querySelector('.co-transfer-modal'),null);assert.deepEqual(mock.writes,['Dest.md','Third.md','Src.md']);
 assert(!new api.OutlineTree(view.state.doc.toString()).byId.has('co-root'));assert.equal(new api.OutlineTree(destView.state.doc.toString()).byId.get('co-root').parent,undefined);
 plugin.commands.find(c=>c.id==='recover-transfer').callback();await tick();await tick();
 assert.deepEqual(map,notes());assert.equal(view.state.doc.toString(),source);assert.equal(destView.state.doc.toString(),target);
 assert.deepEqual(mock.writes.slice(3),['Src.md','Third.md','Dest.md']);
});

test('service refuses stale preview and unsaved affected editors before writing; normal recovery refuses changed files',async t=>{
 const plugin=new api.Plugin(),map=notes(),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,'Src.md');mock.add('Src.md',view);
 t.after(()=>{plugin.onunload();view.destroy();});
 const service=new api.TransferService(plugin.app),choice={source:'Src.md',id:'co-root',destination:'Dest.md',mode:'move'};
 const snapshot=await service.snapshot(view),p=api.planTransfer(snapshot,choice,service.resolve,alloc());
 map.set('Other.md','changed');await assert.rejects(service.run(p,snapshot,view),/预览后/);assert.equal(mock.writes.length,0);map.set('Other.md','# Section');
 view.dispatch({changes:{from:0,insert:'unsaved\n'}});
 const unsaved=await service.snapshot(view),planned=api.planTransfer(unsaved,choice,service.resolve,alloc());
 await assert.rejects(service.run(planned,unsaved,view),/尚未保存/);assert.equal(mock.writes.length,0);
 view.dispatch({changes:{from:0,to:8}});assert.equal(view.state.doc.toString(),source);
 const ok=await service.run(p,snapshot,view);assert.equal(ok.ok,true);
 map.set('Third.md',map.get('Third.md')+'new edit');const before=map.get('Src.md');await assert.rejects(service.recover(),/不能自动撤销/);assert.equal(map.get('Src.md'),before);
});

test('copy recovery refuses to discard the copy after source disappears',async()=>{
 const p=plan('copy'),map=notes(),io=memoryIO(map);
 const result=await api.executeTransfer(p,io);assert(result.ok);
 map.delete('Src.md');const recover=await api.recoverTransfer(result.pending,io);
 assert.equal(recover.ok,false);assert.equal(map.get('Dest.md'),p.edits[0].after);
});

test('new backlink in a previously unchanged note during execution stops source deletion',async t=>{
 const plugin=new api.Plugin(),map=notes(),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,'Src.md');mock.add('Src.md',view);
 t.after(()=>{plugin.onunload();view.destroy();});
 const service=new api.TransferService(plugin.app),snapshot=await service.snapshot(view);
 const p=api.planTransfer(snapshot,{source:'Src.md',id:'co-root',destination:'Dest.md',mode:'move'},service.resolve,alloc());
 const process=plugin.app.vault.process;let once=true;
 plugin.app.vault.process=async(file,fn)=>{const value=await process(file,fn);if(file.path==='Third.md'&&once){once=false;map.set('Other.md','# Section\n[[Src#^co-root]]');}return value;};
 const result=await service.run(p,snapshot,view);assert.equal(result.ok,false);assert.equal(map.get('Src.md'),source);assert.equal(map.get('Dest.md'),target);assert.equal(map.get('Third.md'),third);assert.match(map.get('Other.md'),/\[\[Src#\^co-root\]\]/);
});

test('wiki scanner ignores quoted fences, nested list fences, multiline code and escaped examples',()=>{
 const text=['> ```md','> [[Src#^co-root]]','> ```','- ```','  [[Src#^co-root]]','  ```','inline `example','[[Src#^co-root]]` end','\\[[Src#^co-root]]','<!-- [[Src#^co-root]] -->','[[Src#^co-root|real]]'].join('\n');
 const links=api.wikiLinks(text);assert.equal(links.length,1);assert.equal(links[0].alias,'|real');
});
test("cross-note move updates card and excerpt links, including a remapped target, leaving aliases intact",()=>{
 const map=notes();
 const topic=["问题","<!-- co-ref card v=1 -->","[[Src#^co-root|入口]]","<!-- /co-ref -->",
   "<!-- co-ref flow v=2 id=flow-test -->","- [[Src#^co-child|调用点]] <!-- co-step id=s1 -->","  - [[Src#^co-definition|定义]] <!-- co-step id=s2 -->","<!-- /co-ref -->","结论"].join("\n");
 map.set("Topic.md",topic);
 const p=api.planTransfer(map,{source:"Src.md",id:"co-root",destination:"Dest.md",mode:"move"},resolveFor(map),alloc());
 const next=p.edits.find(e=>e.path==="Topic.md").after;
 assert.equal(next,topic.replaceAll("Src#","Dest#").replace("co-definition","co-new-1"));
 assert.deepEqual(api.parseReferences(next).map(b=>b.links.length),[1,2]);
});

for(const mode of ["move","copy"])test(mode+" undo guards later references to newly assigned destination IDs, even from an unsaved editor",async t=>{
 const plugin=new api.Plugin(),map=notes(),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,"Src.md");mock.add("Src.md",view);
 const other=mount(map.get("Other.md"),plugin.extension,"Other.md");mock.add("Other.md",other);
 t.after(()=>{plugin.onunload();view.destroy();other.destroy()});
 const service=new api.TransferService(plugin.app),snapshot=await service.snapshot(view);
 const p=api.planTransfer(snapshot,{source:"Src.md",id:"co-root",destination:"Dest.md",mode},service.resolve,alloc());
 assert.ok((await service.run(p,snapshot,view)).ok);
 const link="[[Dest#^"+p.idMap.get("co-definition")+"|新引用]]";
 const before=new Map(map);
 other.dispatch({changes:{from:other.state.doc.length,insert:"\n"+link}});
 await assert.rejects(service.recover(),/新增引用.*Other.md/);
 assert.deepEqual(map,before);
 other.dispatch({changes:{from:0,to:other.state.doc.length,insert:"变更\n`"+link+"`"}});
 assert.ok((await service.recover()).ok);assert.deepEqual(map,notes());
});

test("a reference introduced during recovery retains the destination until a safe retry",async t=>{
 const plugin=new api.Plugin(),map=notes(),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,"Src.md");mock.add("Src.md",view);
 t.after(()=>{plugin.onunload();view.destroy()});
 const service=new api.TransferService(plugin.app),snapshot=await service.snapshot(view);
 const p=api.planTransfer(snapshot,{source:"Src.md",id:"co-root",destination:"Dest.md",mode:"move"},service.resolve,alloc());
 assert.ok((await service.run(p,snapshot,view)).ok);
 const process=plugin.app.vault.process;
 plugin.app.vault.process=async(f,fn)=>{const result=await process(f,fn);if(f.path==="Third.md")map.set("Other.md","[[Dest#^co-root]]");return result};
 const answer=await service.recover();
 assert.equal(answer.ok,false);assert.equal(service.needsRecovery,true);
 assert.equal(map.get("Src.md"),source);assert.notEqual(map.get("Dest.md"),target);
 map.set("Other.md","# Section");
 assert.ok((await service.recover()).ok);assert.deepEqual(map,notes());
});

test("automatic rollback keeps the destination when a new backlink arrives before source deletion",async t=>{
 const plugin=new api.Plugin(),map=notes(),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,"Src.md");mock.add("Src.md",view);
 t.after(()=>{plugin.onunload();view.destroy()});
 const service=new api.TransferService(plugin.app),snapshot=await service.snapshot(view);
 const p=api.planTransfer(snapshot,{source:"Src.md",id:"co-root",destination:"Dest.md",mode:"move"},service.resolve,alloc());
 const process=plugin.app.vault.process;
 plugin.app.vault.process=async(f,fn)=>{const result=await process(f,fn);if(f.path==="Third.md")map.set("Other.md","![[Dest#^co-root]]");return result};
 const answer=await service.run(p,snapshot,view);
 assert.equal(answer.ok,false);assert.match(answer.message,/新增引用/);
 assert.equal(service.needsRecovery,true);assert.equal(map.get("Src.md"),source);
 assert.notEqual(map.get("Dest.md"),target);
 map.set("Other.md","# Section");
 assert.ok((await service.recover()).ok);assert.deepEqual(map,notes());
});

for(const kind of ['call','flow','block'])for(const mode of ['copy','move']){
 test(mode+' '+kind+' requires the original definition, independent of assigned IDs',()=>{
  const {path,text,entries:[f,site],third}=require('./host.cjs').auditFixture();
  const src=text.replace('co-type call','co-type '+kind).replace(/ \[\[#\^co-[\w-]+\|函数定义\]\]/,'');
  const owner=node('co-owner','f()',1,4,'','<!-- co-type function -->').replace(base,f.ref.url.split('#')[0]+'#L');
  const choice={source:path,destination:'Topic.md',id:site.id,mode};
  for(const [dest,child] of [['',false],['# Topic',false],[owner,false],[owner+'\n\ncollision ^'+site.id,false],
      [owner.replace('1-L4','1-L40'),true],[owner.replace('function','global'),true],
      [owner.replace('1-L4','3-L4'),true],[owner.replace('a.c','b.c'),true],[owner.replace('a'.repeat(40),'b'.repeat(40)),true]]){
    const map=new Map([[path,src],['Topic.md',dest],['Third.md',third]]),before=new Map(map);
    assert.throws(()=>api.planTransfer(map,{...choice,anchor:child?'co-owner':undefined,asChild:child},resolveFor(map)),/所属|归属|源码文件|跨越/,dest);
    assert.deepEqual(map,before);
  }
  const map=new Map([[path,src],['Topic.md',owner+'\n\ncollision ^'+site.id]]);
  const p=api.planTransfer(map,{...choice,anchor:'co-owner',asChild:true},resolveFor(map));
  assert.notEqual(p.idMap.get(site.id),site.id);
  assert.equal(new api.OutlineTree(p.edits[0].after).nodes[1].parent.entry.id,'co-owner');
 });
}
test('a complete global carries analysis children but cannot orphan them or cross their range',()=>{
 const map=notes(),global=source.replace('co-type function','co-type global');
 map.set('Src.md',global);
 const copy=id=>api.planTransfer(map,{source:'Src.md',destination:'Dest.md',id,mode:'copy'},resolveFor(map));
 assert.equal(copy('co-root').nodes,3);
 assert.throws(()=>copy('co-child'),/所属/);
 map.set('Src.md',global.replace('1-L60','1-L20'));
 assert.throws(()=>copy('co-root'),/跨越/);
});
test('transfer modal disables topic landing and execution replans a changed choice',async t=>{
 const plugin=new api.Plugin(),map=notes();map.set('Topic.md','# Topic');
 const before=new Map(map),mock=mockVault(plugin,map);plugin.onload();
 const view=mount(source,plugin.extension,'Src.md');plugin.active=mock.add('Src.md',view);
 t.after(()=>{plugin.onunload();view.destroy();document.querySelectorAll('.modal').forEach(e=>e.remove())});
 const service=new api.TransferService(plugin.app),snapshot=await service.snapshot(view);
 const p=api.planTransfer(snapshot,{source:'Src.md',destination:'Topic.md',id:'co-root',mode:'copy'},service.resolve);
 p.choice.id='co-child';
 await assert.rejects(service.run(p,snapshot,view),/所属/);
 plugin.order(view,new api.OutlineTree(source).byId.get('co-child').entry,{type:'transfer'});await tick();
 select('.co-transfer-destination','Topic.md');
 for(const mode of ['copy','move']){
   select('.co-transfer-mode',mode);
   assert(q('.co-transfer-preview').disabled);assert(q('.co-transfer-apply').disabled);
   assert.match(q('.co-transfer-modal').textContent,/引用.*卡片.*流程/);
 }
 assert.deepEqual(mock.writes,[]);assert.deepEqual(map,before);
});

test('a field cannot switch structures or a method enter an unverified Class, even on ID collision',()=>{
 const structure=node('co-root','S',1,8,'','<!-- co-type struct --> <!-- co-decl struct S 1 8 -->');
 const field=node('co-field','x',2,0,'  ','<!-- co-type block --> <!-- co-field S.x 2 2 -->');
 const cls=node('co-root','A',1,8,'','<!-- co-type class -->').replace('.c#','.rs#');
 const method=node('co-f','f()',2,4,'  ','<!-- co-type function -->').replace('.c#','.rs#');
 for(const [src,dest,id] of [[structure+'\n'+field,structure.replace('1-L8','1-L9').replace('S 1 8','S 1 9'),'co-field'],
   [cls+'\n'+method,cls.replace('[A]','[B]'),'co-f']]){
  const map=new Map([['A.md',src],['B.md',dest]]);
  for(const mode of ['copy','move'])assert.throws(()=>api.planTransfer(map,{source:'A.md',destination:'B.md',mode,id,anchor:'co-root',asChild:true},resolveFor(map)),/字段|Class/);
 }
});

test('an untyped subtree root cannot smuggle a child call into a different enclosing function',()=>{
 const root=node('co-root','f()',1,10,'','<!-- co-type function -->');
 const src=[root,node('co-wrap','section',2,6,'  '),node('co-site','g()',4,0,'    ','<!-- co-type call -->')].join('\n');
 const map=new Map([['A.md',src],['B.md',root.replace('1-L10','1-L50')]]);
 for(const mode of ['copy','move'])assert.throws(()=>api.planTransfer(map,{source:'A.md',destination:'B.md',mode,id:'co-wrap',anchor:'co-root',asChild:true},resolveFor(map)),/所属/);
});
