const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,window,tick,warnings,undo}=require("./host.cjs");
const base="https://github.com/org/demo/blob/"+"b".repeat(40)+"/src/demo.c#L";
const doc=["- [lookup()]("+base+"1-L3) 原简注 ^co-test",
  "  <!-- co-detail -->","  **原文**","  <!-- /co-detail -->"].join("\n");
const path="源码/查找.md";
const q=(selector,root=document)=>{const el=root.querySelector(selector);assert(el,selector);return el;};
const type=(el,value)=>{el.value=value;el.dispatchEvent(new window.Event("input",{bubbles:true}));};

async function setup(t,fromReader=false){
  const p=new api.Plugin(),registry=new Map(),leaves=[];
  const {ItemView,requestUrl}=host;
  host.requestUrl=async()=>({status:200,text:"int lookup() {\n return 0;\n}"});
  host.ItemView=class{contentEl=document.implementation.createHTMLDocument().body;};
  p.registerView=(type,create)=>registry.set(type,create);
  p.app.workspace.openPopoutLeaf=()=>{
    const leaf={
      async setViewState({type,state,active}){
        assert(active);
        this.view=registry.get(type)(this);
        await this.view.setState(state,{});
      },
      detach(){this.closed=true;void this.view?.onClose();}
    };
    leaves.push(leaf);return leaf;
  };
  p.onload();
  const cm=mount(doc,p.extension,path);
  const entry=api.parseEntries(doc)[0];
  if(fromReader){
    p.read(cm,entry);await tick();
    q(".co-reader-note").dispatchEvent(new window.MouseEvent("dblclick",{bubbles:true}));
  }else p.edit(cm,entry);
  t.after(()=>{
    leaves.forEach(leaf=>leaf.detach());
    cm.destroy();p.onunload();Object.assign(host,{ItemView,requestUrl});
    document.querySelectorAll(".co-dialog-editor").forEach(el=>el.remove());
  });
  await tick();
  const detach=async()=>{
    q(".co-editor-popout").click();await tick();
    assert(!document.querySelector(".co-dialog-editor"));
    return leaves.at(-1).view.contentEl;
  };
  return {p,cm,leaves,detach};
}

test("live Markdown preview keeps the note path, isolates renders and opens links away from the draft",async t=>{
  const {p,cm}=await setup(t);
  const input=q(".co-detail-editor textarea"),preview=q(".co-detail-preview");
  assert.equal(input.value,"**原文**");
  assert(preview.hidden);
  const calls=[];
  p.app.workspace.openLinkText=(...args)=>calls.push(args);
  q('[data-mode="preview"]').click();
  const first=q(".markdown-rendered",preview);
  assert.equal(first.dataset.sourcePath,path);
  assert(input.hidden&&!preview.hidden);
  const link=first.createEl("a",{cls:"internal-link",attr:{"data-href":"同级笔记"}});
  link.dispatchEvent(new window.MouseEvent("click",{bubbles:true,cancelable:true}));
  assert.deepEqual(calls,[["同级笔记",path,true]]);
  q('[data-mode="split"]').click();
  assert(!input.hidden&&!preview.hidden);
  type(input,"第一稿");type(input,"> [!note] 注意\n> [[源码]]");
  await new Promise(resolve=>setTimeout(resolve,240));
  first.append("stale");
  assert.equal(preview.textContent,input.value);
  q(".co-editor-focus").click();
  assert(q(".co-writing"));
  q('[data-mode="edit"]').click();
  assert(preview.hidden&&preview.childElementCount===0);
  assert.equal(input.value,"> [!note] 注意\n> [[源码]]");
  assert.equal(cm.state.doc.toString(),doc);
  q(".co-form-actions button:nth-last-child(2)").click();
  assert.equal(cm.state.doc.toString(),doc);
});

test("detach carries the same draft, source selection and line notes, and saves in one undo step",async t=>{
  const {cm,leaves,detach}=await setup(t);
  const input=q(".co-detail-body textarea");
  type(input,"**修改**\n\n- [[线索]]");
  type(document.querySelectorAll('.co-modal input[type=text]')[2],"新简注");
  q('[data-line="2"] .co-preview-number').click();
  q('[data-line="2"] .co-line-add').click();
  type(q(".co-line-input"),"临时批注");
  q('[data-mode="split"]').click();
  const panel=await detach();
  assert.equal(q("textarea",panel),input);
  assert.equal(q(".co-detail-body",panel).dataset.mode,"split");
  assert.equal(q(".co-detail-preview",panel).textContent,input.value);
  assert.equal(q(".co-line-input",panel).value,"临时批注");
  assert.deepEqual(leaves[0].view.getState(),{});
  assert(!panel.querySelector(".co-editor-popout"));
  q(".mod-cta",panel).click();
  assert.match(warnings.at(-1),/行批注/);
  assert.equal(cm.state.doc.toString(),doc);
  q(".co-line-input",panel).dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  q(".co-editor-focus",panel).click();
  q(".mod-cta",panel).click();
  assert(leaves[0].closed);
  const entry=api.parseEntries(cm.state.doc.toString())[0];
  assert.equal(entry.ref.end,2);
  assert.equal(entry.note,"新简注");
  assert.equal(entry.detail,input.value);
  assert.equal(entry.lineNotes.get(2),"临时批注");
  assert(undo(cm));assert.equal(cm.state.doc.toString(),doc);
});

test("a changed or switched source cannot be overwritten, and closing the window cancels preview work",async t=>{
  const {cm,detach,leaves}=await setup(t);
  const panel=await detach();
  const file=cm.state.field(host.editorInfoField).file;
  file.path="另一篇.md";
  q('[data-mode="split"]',panel).click();
  type(q("textarea",panel),"仍可复制");
  q(".mod-cta",panel).click();
  assert.match(warnings.at(-1),/切换/);
  assert.equal(cm.state.doc.toString(),doc);
  file.path=path;
  cm.dispatch({changes:{from:0,insert:"变化\n"}});
  q(".mod-cta",panel).click();
  assert.match(warnings.at(-1),/笔记已变化/);
  assert(!leaves[0].closed);
  assert.equal(q("textarea",panel).value,"仍可复制");
  const preview=q(".co-detail-preview",panel);
  leaves[0].detach();
  await new Promise(resolve=>setTimeout(resolve,240));
  assert.equal(preview.childElementCount,0);
  assert.equal(cm.state.doc.toString(),"变化\n"+doc);
});

test("failed popout keeps the modal and late completion after cancel detaches the unused leaf",async t=>{
  const {p,cm}=await setup(t);
  let closed=0,finish;
  const button=q(".co-editor-popout"),input=q(".co-detail-body textarea");
  type(input,"未保存");
  p.app.workspace.openPopoutLeaf=()=>({async setViewState(){throw Error("failed");},detach(){closed++;}});
  button.click();await tick();
  assert.match(warnings.at(-1),/无法打开独立编辑窗口/);
  assert(!button.disabled&&button.isConnected);
  assert.equal(input.value,"未保存");
  p.app.workspace.openPopoutLeaf=()=>({setViewState:()=>new Promise(done=>finish=done),detach(){closed++;}});
  button.click();
  q(".co-form-actions button:nth-last-child(2)").click();
  finish();await tick();
  assert.equal(closed,2);assert.equal(cm.state.doc.toString(),doc);
});

test("detaching from a reader leaves it interactive and the draft survives exiting the reader",async t=>{
  const {cm,detach}=await setup(t,true);
  const reader=q(".co-reader");
  const panel=await detach();
  type(q("textarea",panel),"阅读器里的新注释");
  q('[data-line="2"] .co-preview-number',reader).click();
  assert(q(".co-preview-selected",reader));
  q('[title="退出阅读"]',reader).click();
  assert(!reader.isConnected);
  assert.equal(cm.state.doc.toString(),doc);
  q(".mod-cta",panel).click();
  assert.equal(api.parseEntries(cm.state.doc.toString())[0].detail,"阅读器里的新注释");
});
