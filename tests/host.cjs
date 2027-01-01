// Real CM6 and DOM. Substitute only Obsidian's host services and HTTP.
const {JSDOM} = require('jsdom');
const {buildSync} = require('esbuild');
const {EditorState,StateField,StateEffect} = require('@codemirror/state');
const {EditorView} = require('@codemirror/view');
const {history,undo,redo} = require('@codemirror/commands');
const {window} = new JSDOM('<!doctype html><html><body></body></html>',{pretendToBeVisual:true});
for(const k of ['window','document','MutationObserver','HTMLElement','Node','Window','Element','HTMLInputElement','DOMRect','getComputedStyle','Range','ResizeObserver']) {
  if (k in window) globalThis[k]=window[k];
}
window.Range.prototype.getClientRects=()=>[];
window.Range.prototype.getBoundingClientRect=()=>new window.DOMRect();
globalThis.createEl=tag=>document.createElement(tag);
globalThis.createDiv=()=>createEl("div");
globalThis.createSpan=()=>createEl("span");
globalThis.createFragment=()=>document.createDocumentFragment();
globalThis.createSvg=tag=>document.createElementNS("http://www.w3.org/2000/svg",tag);
window.SVGElement.prototype.createSvg=function(tag){const el=createSvg(tag);this.append(el);return el;};
const proto=window.HTMLElement.prototype;
proto.createEl=function(tag,opts={}) {
  const e=document.createElement(tag);
  if(typeof opts==='string')opts={cls:opts};
  if(opts.cls)e.className=opts.cls;
  if(opts.text)e.textContent=opts.text;
  for(const [k,v] of Object.entries(opts.attr||{}))e.setAttribute(k,v);
  for(const k of ['type','value'])if(opts[k])e[k]=opts[k];
  this.append(e);return e;
};
proto.createDiv=function(opts){return this.createEl('div',opts)};
proto.createSpan=function(opts){return this.createEl('span',opts)};
proto.addClass=function(...c){this.classList.add(...c)};
proto.empty=function(){this.replaceChildren()};
const warnings=[];
const setLive=StateEffect.define();
const editorLivePreviewField=StateField.define({create:()=>true, update:(v,tr)=>tr.effects.find(e=>e.is(setLive))?.value??v});
const host={
  editorLivePreviewField,
  editorInfoField:StateField.define({create:()=>({file:{path:'Sample.md'}}),update:v=>v}),
  MarkdownRenderChild:class{constructor(el){this.containerEl=el}},
  Component:class{load(){} unload(){}},
  MarkdownRenderer:{async render(_app,md,el,path){
    el.dataset.sourcePath=path;
    el.textContent=md;
  }},
  Notice:class{constructor(text){warnings.push(text)}},
  Modal:class{
    constructor(app){this.app=app}
    get doc(){return this.contentEl.ownerDocument}
    modalEl=document.createElement('div');
    contentEl=this.modalEl.createDiv('modal-content');
    open(){
      // Obsidian reserves Modal.selection for restoring the host selection on close.
      this.selection=window.getSelection();
      this.modalEl.addClass('modal');document.body.append(this.modalEl);this.onOpen();
    }
    close(){this.onClose();this.modalEl.remove()}
  },
  Plugin:class{
    commands=[]; events={};
    app={workspace:{on:(type,cb)=>{this.events[type]=cb},getActiveViewOfType:()=>this.active}};
    registerMarkdownPostProcessor(fn){this.post=fn}
    registerEditorExtension(ext){this.extension=ext}
    registerEvent(){} register(){} addRibbonIcon(_i,_t,cb){this.ribbon=cb}
    addCommand(c){this.commands.push(c)}
  },
  MarkdownView:class{},
  setIcon:(e,i)=>{e.dataset.icon=i},
  loadPrism:async()=>({languages:{c:{}},tokenize:text=>[{type:'keyword',content:text}]}),
  requestUrl:async()=>{throw Error('Unexpected network access')},
};
function load(src){
 const out=buildSync({...require('../build.cjs'),stdin:{contents:src,resolveDir:process.cwd(),loader:'ts'},write:false});
 const mod={exports:{}};
 new Function('module','exports','require',out.outputFiles[0].text)(mod,mod.exports,name=>name==='obsidian'?host:require(name));return mod.exports
}
const api=load('export * from "./src/trait-record";export {hierarchy,applyReview,RustHierarchy} from "./src/rust-hierarchy";export {FocusIndex} from "./src/focus-index";export * from "./src/node-draft";export * from "./src/draft-workbench";export * from "./src/draft-box";export {ReadingRows} from "./src/reading-ui-rows";export * from "./src/reading-inbox";export * from "./src/reading-archive";export * from "./src/reading-session";export * from "./src/reading-files";export * from "./src/reading-legacy";export * from "./src/reader-path";export * from "./src/flow-output";export * from "./src/definition-search";export * from "./src/share-pages";export * from "./src/share-save";export * from "./src/share-selection";export * from "./src/share-data";export * from "./src/share-html";export * from "./src/symbols";export * from "./src/reading-entries";export * from "./src/editor-candidates";export * from "./src/lifecycle";export * from "./src/structure-graph";export * from "./src/call-tree";export * from "./src/organize";export * from "./src/reading-map";export * from "./src/relations";export * from "./src/local-git";export * from "./src/flow-edit";export * from "./src/reference-canvas";export * from "./src/excerpt";export * from "./src/excerpt-basket";export * from "./src/reference-catalog";export * from "./src/reference-format";export * from "./src/field-access";export * from "./src/file-version";export * from "./src/reuse";export * from "./src/knowledge";export * from "./src/editor-bridge";export * from "./src/note-links";export * from "./src/archive";export * from "./src/archive-service";export * from "./src/version";export * from "./src/version-copy";export * from "./src/rust-class";export * from "./src/rust-structure";export * from "./src/vault-index";export * from "./src/transfer";export * from "./src/transfer-service";export * from "./src/structure";export * from "./src/tree";export * from "./src/source";export * from "./src/outline";export * from "./src/preview";export * from "./src/modal";export {default as Plugin} from "./src/main"');
function mount(doc,ext,path='Sample.md') {
 const view=new EditorView({parent:document.body,state:EditorState.create({doc,extensions:[editorLivePreviewField,host.editorInfoField.init(()=>({file:{path}})),history(),ext]})});
 return view;
}
module.exports={api,host,window,warnings,setLive,mount,undo,redo,tick:()=>new Promise(res=>setTimeout(res,5))};

// Mount the actual archive as a writable, open Markdown file. Saves exercise
// ArchiveService, CodeMirror history and read-after-write verification.
module.exports.archiveEditor=function(p,text,url){
  const ref=api.parseRef(url),path=api.archivePath(ref,p.archives.folder(ref));
  const cm=mount(text,p.extension,path),file={path,extension:"md",stat:{mtime:1,size:text.length}};
  const view={file,editor:{cm},getMode:()=>"source",save:async()=>{text=cm.state.doc.toString();file.stat.mtime++;}};
  const lookup=name=>name===path?file:null;
  p.app.vault={getMarkdownFiles:()=>[file],getFileByPath:lookup,getAbstractFileByPath:lookup,read:async()=>text,
    cachedRead:async()=>text,createFolder:async()=>{}};
  p.app.workspace.getLeavesOfType=()=>[{view}];
  p.app.metadataCache={getFirstLinkpathDest:name=>lookup(name+".md")};
  p.active=view;
  return cm;
};

module.exports.auditFixture=function(){
  const lines=['int f(void) {','  g();','  return 0;','}','','int g(void) {','  return 1;','}'];
  const ref=(range,path='a.c',repo='lab/audit',sha='a')=>api.parseRef('https://github.com/'+repo+'/blob/'+sha.repeat(40)+'/src/'+path+'#L'+range);
  const value=ref=>({ref,title:'',note:'',detail:'',lineNotes:new Map(),parentId:''});
  const call=api.archiveEdit(api.inspectArchive('',ref(2),lines),value(ref(2)),{});
  const g=api.archiveEdit(api.inspectArchive(call.text,ref('6-L8'),lines),value(ref('6-L8')),{bind:{text:call.text,id:call.entry.id}});
  const path='Code/audit/src/a.c.md';
  return {ref,lines,value,path,text:g.text,entries:api.parseEntries(g.text),third:api.blockLink(path,g.entry)};
};

module.exports.confirmDraft=async()=>{
  const assert=require("node:assert/strict");
  const root=document.querySelector(".co-workbench");
  assert.ok(root,String(warnings.at(-1)));
  const button=text=>[...root.querySelectorAll("button")].find(el=>el.textContent===text);
  assert.ok(button("确认写入").disabled);
  button("预览差异").click();await module.exports.tick();
  assert.ok(!button("确认写入").disabled,String(warnings.at(-1)));
  button("确认写入").click();
  // Source rechecks and target fingerprints can finish on a later event loop turn.
  for(let i=0;i<160&&root.isConnected;i++)await module.exports.tick();
  assert.ok(!root.isConnected,root.textContent.slice(-250)+" · "+String(warnings.at(-1)));
};
