const test=require("node:test"),assert=require("node:assert/strict");
const {api,undo,warnings}=require("./host.cjs");
const {setup,source,def,link,wait,byText}=require("./reference-fixture.cjs");

test("delete preview counts external calls and prose by scope, excludes internal links, reports failed notes",async t=>{
  const {open,p,docs}=setup(t);
  const self=def.replace("加锁","加锁 [[#^co-def]]");
  const v=open("Def.md",self);
  docs.set("Topic.md","[[Def#^co-lock]]\n~~~\n[[Def#^co-def]]\n~~~");
  docs.set("Bad.md","unreadable");
  const read=p.app.vault.cachedRead;
  p.app.vault.cachedRead=f=>f.path==="Bad.md"?Promise.reject(Error("busy")):read(f);
  p.remove(v,api.parseEntries(self)[0]);
  const modal=document.querySelector(".co-delete-modal"),report=modal.querySelector(".co-delete-report");
  assert.ok(modal.querySelector(".co-confirm-delete").disabled);
  await wait();
  assert.match(report.textContent,/检查不完整.*Bad.md/);
  assert.match(report.textContent,/2 处引用，其中 1 处调用/);
  assert.doesNotMatch(report.textContent,/Topic.md/);
  modal.querySelector("input").click();
  assert.match(report.textContent,/Topic.md · L1/);assert.doesNotMatch(report.textContent,/Def.md · L4/);
  byText(modal,"取消").click();assert.equal(v.state.doc.toString(),self);
});

test("stale call enters work queue and repair preserves its status, other references and undo",async t=>{
  const {p,open}=setup(t);
  const before=source.replace("Def#","Lost#").replace(" ^co-call"," <!-- co-status done --> ^co-call");
  const v=open("Code/Caller.md",before);
  p.commands.find(c=>c.id==="analysis-queue").callback();await wait();
  const modal=document.querySelector(".co-index-modal");
  assert.match(modal.querySelector(".co-index-result").textContent,/目标缺失/);
  byText(modal,"修复").click();await wait();
  const form=document.querySelector(".co-definition-modal");
  const field=form.querySelector(".co-definition-input");
  field.value="[[Missing#^co-def]]";byText(form,"继续").click();await wait();
  assert.match(warnings.at(-1),/没有找到/);assert.equal(v.state.doc.toString(),before);
  field.value="[[Def#^co-def]]";byText(form,"继续").click();await wait();
  assert.equal(v.state.doc.toString(),before.replace("Lost#","Def#"));
  assert.ok(!modal.querySelector(".co-index-result"));
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),before);
});

test("repair one missing prose occurrence and display current topic links without counting metadata or examples",async t=>{
  const {p,open}=setup(t);
  const missing="[[Missing#^co-absent|保留别名]]";
  const before=["---","example: "+link,"---",missing,missing,"~~~",link,"~~~","\u0060"+link+"\u0060"].join("\n");
  const v=open("Summary.md",before);
  const root=document.body.createDiv(),panel=new api.KnowledgePanel(root,p.library);
  panel.mount();t.after(()=>panel.dispose());await wait();
  root.querySelector('[data-mode="topics"]').click();
  assert.match(root.textContent,/1 篇引用笔记/);assert.equal(root.querySelector(".co-k-count").textContent,"2");
  root.querySelectorAll("button.co-k-node")[1].click();await wait();
  const modal=document.querySelector(".co-broken-links");
  assert.equal(modal.querySelectorAll(".co-index-result-row").length,2);
  byText(modal,"修复").click();await wait();
  document.querySelector(".co-index-result").click();await wait();
  assert.equal(v.state.doc.toString(),before.replace("Missing#^co-absent","Code/Caller#^co-move"));
  assert.equal(modal.querySelectorAll(".co-index-result-row").length,1);
  await panel.reload();assert.match(root.textContent,/d_move/);
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),before);
});

test("incoming view switches between recorded calls and all note links",async t=>{
  const {p,open,docs}=setup(t);
  docs.set("Topic.md","正文 [[Def#^co-def]]");
  const v=open("Def.md");
  p.references(v,api.parseEntries(def)[0]);await wait();
  const root=document.querySelector(".co-index-modal");
  assert.equal(root.querySelectorAll(".co-index-result").length,1);
  byText(root,"全部引用").click();await wait();
  assert.equal(root.querySelectorAll(".co-link-location").length,2);
  assert.match(root.textContent,/Topic.md/);
  byText(root,"调用点").click();
  assert.equal(root.querySelector(".co-index-result").parentElement.hidden,false);
});

test("definition choices are explicit, same-range candidates rechecked and later actions are distinct",async t=>{
  const {p,open}=setup(t);
  const dest=open("Def.md");
  const before=source.replace(" [[Def#^co-def|函数定义]]","").replace("调用 __d_move()","__d_move()");
  const v=open("Code/Caller.md",before),call=api.parseEntries(before)[1];
  p.linkDefinition(v,call);await wait();
  const form=document.querySelector(".co-definition-modal");
  assert.ok(form.querySelector(".co-definition-match"));
  const field=form.querySelector(".co-definition-input");
  field.value=api.parseEntries(def)[0].ref.url;field.oninput();
  assert.match(form.textContent,/相同源码范围/);
  form.querySelector(".co-definition-match").click();
  assert.equal(field.value,"[[Def#^co-def]]");assert.equal(v.state.doc.toString(),before);
  dest.dispatch({changes:{from:0,to:dest.state.doc.length,insert:def.replace("#L9-L32","#L10-L32")}});
  byText(form,"继续").click();await wait();
  assert.match(warnings.at(-1),/变化/);assert.equal(v.state.doc.toString(),before);
  byText(form,"暂不关联").click();assert.equal(v.state.doc.toString(),before);
  p.order(v,call,{type:"later"});
  assert.equal(api.parseEntries(v.state.doc.toString())[1].status,"todo");
  assert.ok(undo(v));assert.equal(v.state.doc.toString(),before);
});

test("full search edits status, deleted definitions return to pending and retry clears temporary errors",async t=>{
  const {p,open,docs}=setup(t),v=open("Code/Caller.md");
  p.commands.find(c=>c.id==="search-index").callback();await wait();
  document.querySelector('[title="修改分析状态 · d_move()"]').click();await wait();
  document.querySelector('.co-status-modal [data-value="done"]').click();await wait();
  assert.equal(api.parseEntries(v.state.doc.toString())[0].status,"done");
  const read=p.app.vault.cachedRead;p.index.clear();
  p.app.vault.cachedRead=()=>Promise.reject(Error("unavailable"));
  const call=async()=> (await p.index.refresh()).nodes.find(n=>n.entry.id==="co-call");
  assert.equal((await call()).linkError,"读取失败");
  p.app.vault.cachedRead=read;assert.equal((await call()).linkError,undefined);
  docs.delete("Def.md");assert.equal((await call()).linkError,"目标缺失");
});

test("fragment reverse lookup separates prose from occurrences and refuses pasted duplicate IDs",async t=>{
  const {open,p}=setup(t),v=open("Def.md");
  const link="[[Def#^co-lock]]",flow=["<!-- co-ref flow v=2 id=f -->","- "+link+" <!-- co-step id=a -->",
    "  > "+link,"<!-- /co-ref -->"].join("\n");
  const target=open("Topic.md",flow+"\n"+flow);
  p.references(v,api.parseEntries(def)[1]);await wait(100);
  const results=[...document.querySelectorAll(".co-link-location")];
  assert.equal(results.length,4);
  assert.equal(results.filter(b=>b.disabled).length,2);
  assert.equal(results.filter(b=>b.textContent.includes("正文链接")).length,2);
  assert.ok((await p.index.refresh()).flows.every(f=>/ID 重复/.test(f.conflict)));
  assert.equal(target.state.doc.toString(),flow+"\n"+flow);
});

const {host,redo,window}=require("./host.cjs");
const rustUrl=n=>"https://github.com/o/r/blob/"+"a".repeat(40)+"/src/lib.rs#L"+n;
const rustSource=["trait A { fn run(); }","trait B { fn run(); }","struct Vm;",
  "impl A for Vm { fn run() {} } impl B for Vm { fn run() {} }","fn caller() {","    <Vm as B>::run();","}"];
const method=k=>"<crate::Vm as "+k+">::run()";
const marker=k=>" <!-- co-rust-method "+encodeURIComponent(method(k))+" -->";
const rustDef=k=>"- ["+method("B")+"]("+rustUrl(4)+") "+k+" 简注 <!-- co-type function -->"+marker(k)+" ^co-"+k;
const rustCall=["- [caller()]("+rustUrl("5-L7")+") <!-- co-type function --> ^co-parent",
  "  - ["+method("B")+"]("+rustUrl(6)+") 保留简注 <!-- co-type call --> ^co-site"].join("\n");
const field=(el,value)=>{el.value=value;el.dispatchEvent(new window.Event("input"));};
const replaceDoc=(v,text)=>v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}});
async function rustLinks(t,{reverse=false,linked=false,lines=rustSource}={}){
  const env=setup(t),{p,open,docs}=env;
  docs.clear();
  const def=k=>open(k+".md",rustDef(k));
  const views=Object.fromEntries((reverse?["B","A"]:["A","B"]).map(k=>[k,def(k)]));
  const before=linked?rustCall.replace(" ^co-site"," [[A#^co-A|函数定义]] ^co-site"):rustCall;
  const v=open("Calls.md",before),call=api.parseEntries(before)[1];
  p.store.get=async()=>lines;
  const show=async()=>{
    p.linkDefinition(v,call);await wait();
    const form=document.querySelector(".co-definition-modal"),input=form.querySelector(".co-definition-input");
    field(input,rustUrl(4));
    const choose=k=>[...form.querySelectorAll(".co-definition-match")].find(b=>b.textContent.includes(k+".md"));
    return {input,choose,confirm:byText(form,"继续"),form};
  };
  const resolved=async()=>{
    p.index.clear();
    const target=api.parseEntries(v.state.doc.toString())[1].target;
    const [file,id]=target.split("#^");
    const path=p.app.metadataCache.getFirstLinkpathDest(file,"Calls.md").path;
    const snap=await p.index.refresh(v),node=snap.nodes.find(n=>n.path===path&&n.entry.id===id);
    assert.equal(node.entry.rustMethod,method(file));
    assert.deepEqual(p.index.incoming(snap,path,id).map(n=>n.entry.id),["co-site"]);
    assert.equal(p.index.incoming(snap,file==="A"?"B.md":"A.md",file==="A"?"co-B":"co-A").length,0);
    return node;
  };
  return {...env,...views,before,v,call,show,resolved};
}
test("ordinary symbol links keep Dataview separators out of aliases without changing cards or flows",()=>{
  const path="Code/kata/types.rs.md",target="Code/kata/types.rs#^co-info";
  for(const [prefix,name] of [
    ["kata_types::config::hypervisor::","VmTemplateInfo"],
    ["TemplateVm::","new_hypervisor()"],
    ["struct kata_types::config::","Runtime"],
    ["crate::","Runtime.field"],
    ["","解析命令行参数"],
    ["","分析 x::y 的边界"],
  ]){
    const title=prefix+name,entry={title,id:"co-info"},node={path,entry};
    const plain=api.blockLink(path,entry);
    assert.equal(plain,prefix+"[["+target+"|"+name+"]]");
    assert.equal(api.blockLink(path,entry,"#^co-info"),prefix+"[[#^co-info|"+name+"]]");
    assert.deepEqual(api.wikiLinks(plain).map(l=>l.link),[target]);
    for(const text of [api.cardText(node),api.flowText([{node,depth:0}])]){
      const [block]=api.parseReferences(text);
      assert.equal(block.links[0].link,target);assert.equal(block.links[0].alias,"|"+title);
    }
  }
});
test("a copied qualified method can be pasted into the definition picker",async t=>{
  const {show,B,resolved}=await rustLinks(t,{});
  const {input,confirm}=await show();
  const link=api.blockLink("B.md",api.parseEntries(B.state.doc.toString())[0]);
  assert.equal(link,"<crate::Vm as B>::[[B#^co-B|run()]]");
  field(input,link);confirm.click();await wait();
  assert.equal((await resolved()).entry.rustMethod,method("B"));
});
for(const reverse of [false,true])for(const key of ["A","B","paste"]){
  test("F6-R1 cross-note explicit "+key+" survives reindex, undo and redo, reverse="+reverse,async t=>{
    const {show,v,before,A,B,resolved}=await rustLinks(t,{reverse});
    const {input,confirm,choose}=await show();
    confirm.click();await wait();assert.equal(input.value,rustUrl(4));assert.equal(v.state.doc.toString(),before);
    const k=key==="paste"?"B":key;
    for(const text of [method(k),"src/lib.rs","L4",k+".md#^co-"+k])assert(choose(k).textContent.includes(text));
    if(key==="paste")field(input,"[[B#^co-B]]");else choose(k).click();
    confirm.click();await wait();
    assert.equal((await resolved()).entry.rustMethod,method(k));
    assert.equal(v.state.doc.toString(),before.replace(" ^co-site"," [["+k+"#^co-"+k+"|函数定义]] ^co-site"));
    assert(undo(v));assert.equal(v.state.doc.toString(),before);assert(redo(v));
    assert.equal((await resolved()).entry.rustMethod,method(k));
    assert.equal(A.state.doc.toString(),rustDef("A"));assert.equal(B.state.doc.toString(),rustDef("B"));
  });
}
for(const route of ["link","deep"])for(const change of ["A","missing","title","duplicate","conflict","type","deleted"]){
  test("F6-R1 recheck "+route+" after target change: "+change,async t=>{
    const {p,open,show,call,v,before,B,resolved}=await rustLinks(t,{linked:route==="link"});
    let submit;
    if(route==="deep"){
      await p.deep(v,call);await wait();
      const rows=document.querySelectorAll(".co-index-result");
      assert.equal(rows.length,1);assert(rows[0].textContent.includes("co-B"));submit=rows[0];
    }else{
      const {choose,confirm}=await show();choose("B").click();submit=confirm;
    }
    const text=rustDef("B"),changes={
      A:text.replace(marker("B"),marker("A")),missing:text.replace(marker("B"),""),
      title:text.replace(method("B"),"新标题"),duplicate:text+"\n\n正文 ^co-B",type:text.replace("function","block"),
      deleted:""
    };
    if(change==="conflict")open("B.md",text+"\n冲突");else replaceDoc(B,changes[change]);
    submit.click();await wait();
    if(change==="title"){
      assert.equal((await resolved()).entry.title,"新标题");assert(undo(v));
    }else assert(!undo(v));
    assert.equal(v.state.doc.toString(),before);
    assert.equal(B.state.doc.toString(),changes[change]??text);
    if(route==="link")assert.equal((await resolved()).entry.rustMethod,method("A"));
  });
}
for(const lines of [null,["","","","impl Vm { fn broken("]]){
  test("F6-R1 invalid source preserves URL, permits an explicit block: "+(lines?"syntax":"offline"),async t=>{
    const {p,show,v,before,resolved}=await rustLinks(t,{lines});
    if(!lines)p.store.get=async()=>{throw Error("offline");};
    const {input,confirm}=await show();
    confirm.click();await wait();assert.equal(input.value,rustUrl(4));assert.equal(v.state.doc.toString(),before);
    field(input,"[[B#^co-B]]");confirm.click();await wait();assert.equal((await resolved()).entry.rustMethod,method("B"));
  });
}
for(const action of ["close","change","switch","caller","other window"]){
  test("F6-R1 stale confirmation cannot write: "+action,async t=>{
    const {p,show,v,open}=await rustLinks(t,{linked:true});
    const {input,choose,confirm,form}=await show();
    choose("B").click();
    const refresh=p.index.refresh.bind(p.index);
    let release;
    const gate=new Promise(resolve=>release=resolve);
    p.index.refresh=async(...args)=>{await gate;return refresh(...args);};
    confirm.click();await wait();
    if(action==="close")byText(form,"暂不关联").click();
    if(action==="change"){field(input,"");field(input,"[[B#^co-B]]");}
    if(action==="switch")v.state.field(host.editorInfoField).file.path="Other.md";
    if(action==="caller")replaceDoc(v,rustCall);
    if(action==="other window")open("Calls.md",rustCall);
    const before=v.state.doc.toString();
    release();await wait();assert.equal(v.state.doc.toString(),before);
  });
}
test("F6-R1 one plain Rust method needs no marker or extra click, ignores fork and SHA",async t=>{
  const {p,open}=setup(t);
  const single=rustDef("B").replace(marker("B"),"");
  p.store.get=async()=>[...rustSource.slice(0,3),"impl B for Vm { fn run() {} }",...rustSource.slice(4)];
  open("Fork.md",single.replace("o/r/","o/fork/"));
  open("Other.md",single.replace("a".repeat(40),"b".repeat(40)));
  open("Unique.md",single);
  const v=open("Caller.md",rustCall);
  p.linkDefinition(v,api.parseEntries(rustCall)[1]);await wait();
  field(document.querySelector(".co-definition-input"),rustUrl(4));
  document.querySelector(".co-definition-modal .mod-cta").click();await wait();
  assert.equal(api.parseEntries(v.state.doc.toString())[1].target,"Unique#^co-B");
});

for(const route of ["link","deep"]){
  test("F6-R1 "+route+" catches target edits while another note is still being indexed",async t=>{
    const {p,docs,v,call,show,B,before}=await rustLinks(t);
    let submit;
    if(route==="link"){
      const {choose,confirm}=await show();choose("B").click();submit=confirm;
    }else{
      await p.deep(v,call);await wait();submit=document.querySelector(".co-index-result");
    }
    docs.set("Trailing.md","Uncached");
    p.app.vault.cachedRead=async f=>{
      if(f.path==="Trailing.md")replaceDoc(B,rustDef("B").replace(marker("B"),marker("A")));
      return docs.get(f.path);
    };
    submit.click();await wait();
    assert.equal(api.parseEntries(B.state.doc.toString())[0].rustMethod,method("A"));
    assert.equal(v.state.doc.toString(),before);assert(!undo(v));
  });
}
test("F6-R1 closing deep selection during reuse cancels the pending write",async t=>{
  const {p,v,call,before}=await rustLinks(t);
  const original=host.Modal.prototype.open;
  let modal;
  host.Modal.prototype.open=function(){modal=this;original.call(this);};
  try{await p.deep(v,call);await wait();}finally{host.Modal.prototype.open=original;}
  const row=modal.contentEl.querySelector(".co-index-result");
  row.click();modal.close();await wait();
  assert.equal(v.state.doc.toString(),before);assert(!undo(v));
});
