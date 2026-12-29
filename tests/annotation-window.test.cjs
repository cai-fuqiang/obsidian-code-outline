const test=require("node:test"),assert=require("node:assert/strict");
const {api,host,mount,tick,window,warnings}=require("./host.cjs");
const base="https://github.com/org/demo/blob/"+"a".repeat(40)+"/config.h#L";
const doc=[
  "- [struct demo]("+base+"1-L3) <!-- co-type struct --> <!-- co-decl struct demo 1 3 --> ^co-demo",
  "  - [cpus]("+base+"2) 配置 **CPU** <!-- co-type block --> <!-- co-status review --> <!-- co-field demo.cpus 2 2 --> ^co-cpus",
  "    <!-- co-detail -->","    [[配置]]","    ```toml","    cpus = 2","    ```","    $x^2$","    <!-- /co-detail -->",
  "    - [L2]("+base+"2) 💬 字段批注"
].join("\n");
const q=(selector,root=document)=>{const el=root.querySelector(selector);assert(el,selector);return el};
async function setup(t,text=doc){
  const plugin=new api.Plugin(),views=new Map(),windows=[];
  host.requestUrl=async()=>({status:200,text:"struct demo {\n  long cpus;\n};"});
  const prior=host.ItemView;
  host.ItemView=class{
    app=plugin.app;
    contentEl=document.implementation.createHTMLDocument().body;
  };
  plugin.registerView=(type,create)=>views.set(type,create);
  plugin.app.workspace.openPopoutLeaf=()=>{
    const leaf={
      async setViewState({type,state,active}){
        this.active=active;
        this.view=views.get(type)(this);
        await this.view.setState(state,{});
      },
      detach(){this.detached=true}
    };
    windows.push(leaf);
    return leaf;
  };
  plugin.onload();
  const cm=mount(text,plugin.extension,"笔记/配置.md");
  t.after(async()=>{
    for(const leaf of windows)await leaf.view?.onClose();
    plugin.onunload();cm.destroy();host.ItemView=prior;
  });
  plugin.read(cm,api.parseEntries(text)[0]);await tick();
  return {plugin,cm,windows};
}

test("field and hover buttons open independent Markdown views without toggling or editing",async t=>{
  const {plugin,cm,windows}=await setup(t);
  q(".co-field-row .co-field-trigger").click();
  const detail=q(".co-field-card .co-annotation-detail");
  q(".co-field-card .co-annotation-popout").click();await tick();
  assert(!detail.isConnected);
  const toggle=q(".co-reader .co-embedded-title"),expanded=toggle.getAttribute("aria-expanded");
  toggle.focus();await tick();
  q(".co-annotation-card .co-annotation-popout").click();await tick();
  assert(!document.querySelector(".co-annotation-card"));
  assert.equal(toggle.getAttribute("aria-expanded"),expanded);
  assert.equal(windows.length,2);
  q('.co-reader [title="退出阅读"]').click();
  for(const {view,active} of windows){
    assert(active);
    assert.match(view.getDisplayText(),/cpus/);
    const panel=q(".co-annotation-window",view.contentEl);
    assert.equal(q(".co-annotation-brief",panel).textContent,"配置 **CPU**");
    const body=q(".co-annotation-detail.markdown-rendered",panel);
    assert.equal(body.dataset.sourcePath,"笔记/配置.md");
    assert.equal(body.textContent,"[[配置]]\n```toml\ncpus = 2\n```\n$x^2$");
    assert.match(panel.textContent,/待复审/);
    assert.match(q(".co-annotation-lines",panel).textContent,/L2字段批注/);
  }
  const card=windows[1].view;
  assert.match(q(".is-current",card.contentEl).textContent,/L2/);
  const calls=[];
  plugin.app.workspace.openLinkText=(...args)=>calls.push(args);
  const link=q(".co-annotation-detail",card.contentEl).createEl("a",{cls:"internal-link",attr:{"data-href":"配置"}});
  link.dispatchEvent(new window.MouseEvent("click",{bubbles:true,cancelable:true}));
  assert.deepEqual(calls,[["配置","笔记/配置.md",false]]);
  assert.equal(cm.state.doc.toString(),doc);
});

test("detail-only button works while collapsed and workspace restore resolves the saved block only",async t=>{
  const {plugin,windows}=await setup(t,doc.replace(" 配置 **CPU**",""));
  q(".co-field-row .co-field-trigger").click();
  q(".co-field-card .co-annotation-popout").click();await tick();
  assert(!document.querySelector(".co-field-card"));
  const view=windows[0].view,state=view.getState();
  assert.deepEqual(JSON.parse(JSON.stringify(state)),{path:"笔记/配置.md",id:"co-cpus"});
  assert.match(view.contentEl.textContent,/cpus = 2/);
  plugin.app.vault={getFileByPath:path=>({path}),cachedRead:async()=>doc.replace("cpus = 2","cpus = 4")};
  const restored=plugin.app.workspace.openPopoutLeaf();
  await restored.setViewState({type:view.getViewType(),state});
  assert.match(restored.view.contentEl.textContent,/cpus = 4/);
  await restored.view.setState({...state,id:"co-gone"});
  assert.match(restored.view.contentEl.textContent,/无法定位/);
  assert.match(view.contentEl.textContent,/cpus = 2/);
});

test("failed popout detaches the empty leaf and leaves the reader usable",async t=>{
  const {plugin}=await setup(t);
  let detached=false;
  plugin.app.workspace.openPopoutLeaf=()=>({setViewState:async()=>{throw Error("failed")},detach(){detached=true}});
  q(".co-field-row .co-field-trigger").click();
  const button=q(".co-field-card .co-annotation-popout");
  button.click();await tick();
  assert(detached&&!button.disabled);
  assert.match(warnings.at(-1),/无法打开注释窗口/);
  q(".co-field-row .co-field-trigger").click();
  assert.match(q(".co-field-card .co-annotation-detail").textContent,/cpus = 2/);
});

test("field summaries stay compact, hover transfers to the card and leaving closes it",async t=>{
  const {cm}=await setup(t);
  const row=q(".co-field-row"),name=q(".co-reader-name",row);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const enter=el=>el.dispatchEvent(new window.MouseEvent("mouseenter"));
  const leave=el=>el.dispatchEvent(new window.MouseEvent("mouseleave"));
  assert.equal(q(".co-field-summary",row).textContent,"配置 CPU");
  assert.equal(q(".co-field-status",row).dataset.status,"review");
  assert(!row.querySelector(".co-field-meta,.co-reader-item-tools,.co-annotation-detail"));
  assert(!name.title);
  enter(row);leave(row);await wait(330);
  assert(!document.querySelector(".co-field-card"));
  enter(row);
  assert(!document.querySelector(".co-field-card"));
  await wait(330);
  const card=q(".co-field-card");
  assert.match(card.textContent,/long cpus;/);
  assert.match(card.textContent,/待复审/);
  assert.match(q(".co-annotation-detail",card).textContent,/cpus = 2/);
  assert.match(q(".co-annotation-lines",card).textContent,/字段批注/);
  const adjacent=q(".co-declaration-row");
  leave(row);enter(adjacent);leave(adjacent);enter(card);await wait(220);
  assert(card.isConnected);
  leave(card);await wait(220);
  assert(!card.isConnected);
  enter(row);name.click();await wait(330);
  assert(!document.querySelector(".co-field-card"));
  assert.equal(q(".co-reader .co-target").dataset.line,"2");
  assert.equal(cm.state.doc.toString(),doc);
});

test("field card supports keyboard dismissal and clears on scroll, rebuild and close",async t=>{
  const {plugin}=await setup(t,doc.replace("[cpus]","[CPU 配置]").replace(" 配置 **CPU**",""));
  const trigger=q(".co-field-row .co-field-trigger");
  assert.equal(q(".co-field-row .co-reader-name>span").textContent,"cpus");
  assert.equal(q(".co-field-row .co-field-summary").textContent,"CPU 配置");
  trigger.focus();trigger.click();
  const card=q(".co-field-card");
  assert.equal(document.activeElement,card);
  assert.equal(trigger.getAttribute("aria-expanded"),"true");
  card.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  assert.equal(document.activeElement,trigger);
  assert.equal(trigger.getAttribute("aria-expanded"),"false");
  trigger.click();q(".co-reader-list").dispatchEvent(new window.Event("scroll"));
  assert(!card.isConnected);
  trigger.click();q(".co-field-modes button:last-child").click();
  assert(!document.querySelector(".co-field-card"));
  q(".co-field-row .co-field-trigger").click();
  plugin.reader.close();
  assert(!document.querySelector(".co-field-card"));
});

test("a linked definition opens its own annotation window without the call line",async t=>{
  const text=[
    "- [setup()]("+base+"1-L3) <!-- co-type function --> ^co-root",
    "  - [validate()]("+base+"2) <!-- co-type call --> [[#^co-def|函数定义]] ^co-site",
    "", "- [validate()]("+base+"8-L11) 返回配置 <!-- co-type function --> ^co-def"
  ].join("\n");
  const {windows}=await setup(t,text);
  const toggle=q(".co-reader .co-embedded-title");
  toggle.focus();
  q(".co-annotation-section + .co-annotation-section .co-annotation-popout").click();await tick();
  const view=windows[0].view;
  assert.deepEqual(view.getState(),{path:"笔记/配置.md",id:"co-def",line:undefined});
  assert.equal(q(".co-annotation-brief",view.contentEl).textContent,"返回配置");
  assert.equal(toggle.getAttribute("aria-expanded"),"true");
  q('.co-reader [title="退出阅读"]').click();
});
