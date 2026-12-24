const {test} = require("node:test");
const assert = require("node:assert/strict");
const {EditorView, Decoration, WidgetType} = require("@codemirror/view");
const {api,host,mount,tick,setLive} = require("./host.cjs");

const path = "https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L";
const doc = [
  "普通正文", "",
  "- [if (likely(status > 0))]("+path+"1682-L1687) haha <!-- co-style red star --> ^co-parent",
  "  <!-- co-detail -->",
  "  详细注释",
  "",
  "  > [!note] this is a 详细注释",
  "  <!-- /co-detail -->",
  "  - [d_revalidate()]("+path+"1681-L1701) d_revalidate ^co-child",
  "    - [L1686]("+path+"1686) 💬 this is a note",
  "", "> [!note] outside", "", "普通结尾"
].join("\n");

// A Live Preview callout can span the parent/child boundary. Even the
// uncovered tail of a replacement makes CM6 mount its entire widget.
class NativeCallout extends WidgetType {
  constructor(text) {super(); this.text=text}
  toDOM() {
    const el=document.createElement("div");
    el.className="callout";
    el.textContent=this.text;
    return el;
  }
}
function setup(t, stop) {
  const original=host.MarkdownRenderer.render;
  host.MarkdownRenderer.render=async (_app,text,el)=>{
    if (text.includes("[!note]")) {
      el.createDiv({cls:"callout",text:"this is a 详细注释"});
    } else el.textContent=text;
  };
  host.requestUrl=async()=>({status:200,text:Array.from({length:1710},(_,i)=>"line "+(i+1)).join("\n")});
  const replace=(from,to,text)=>Decoration.replace({block:true,widget:new NativeCallout(text)}).range(from,to);
  const native=EditorView.decorations.of(Decoration.set([
    replace(doc.indexOf("  > [!note]"),stop,"this is a 详细注释 d_revalidate() d_revalidate"),
    replace(doc.indexOf("> [!note] outside"),doc.indexOf("\n\n普通结尾"),"outside")
  ]));
  const plugin=new api.Plugin();plugin.onload();
  const view=mount(doc,[native,plugin.extension]);
  t.after(()=>{view.destroy();plugin.onunload();host.MarkdownRenderer.render=original});
  const el=view.contentDOM;
  const click=selector=>{const node=el.querySelector(selector);assert(node,selector);node.click()};
  const verify=(details,children)=>{
    const text=el.textContent;
    assert.equal(text.split("this is a 详细注释").length-1,details,"callout count");
    assert.equal(text.split("d_revalidate()").length-1,children,"child title count");
    assert.equal(el.querySelectorAll('[data-co-id="co-child"]').length,children);
    assert.equal(el.querySelectorAll(".co-detail .callout").length,details);
    assert.equal(el.querySelectorAll(".callout").length,details+1);
    assert(text.includes("outside"));assert(text.includes("普通结尾"));
    assert.equal(view.state.doc.toString(),doc);
  };
  return {view,el,click,verify};
}

test("callout extending into child is visible exactly once with details and disappears with source only",async t=>{
  const {view,el,click,verify}=setup(t,doc.indexOf("\n    - [L1686]"));
  click('.co-toolbar [title="显示详情"]');verify(1,1);
  click('.co-toolbar [title="隐藏详情"]');
  click('[data-co-id="co-parent"] .co-title');await tick();
  assert.equal(el.querySelectorAll(".co-preview-row").length,6);verify(0,1);
  click(".co-arrow");verify(0,0);
  click(".co-arrow");verify(0,1);
  click('.co-toolbar [title="Markdown"]');
  assert.equal(el.querySelectorAll(".co-markdown").length,2);
  assert.equal(el.querySelectorAll(".callout").length,1);
  click('.co-toolbar [title="大纲"]');verify(0,1);
  view.dispatch({effects:setLive.of(false)});
  assert.equal(el.querySelectorAll(".co-entry").length,0);
  assert.equal(el.querySelectorAll(".callout").length,2);
});
test("callout spanning the child annotations does not mask child code or leak its notes",async t=>{
  const {el,click,verify}=setup(t,doc.indexOf("\n\n> [!note] outside"));
  verify(0,1);
  click('[data-co-id="co-child"] .co-title');await tick();
  assert.equal(el.querySelectorAll(".co-preview-row").length,21);
  assert.equal(el.querySelector('.co-line-note[data-line="1686"]').textContent,"this is a note");
  click('[data-co-id="co-child"] .co-title');verify(0,1);
  assert(!el.textContent.includes("this is a note"));
});

test("child stays nested and keeps a draft while parent details and source toggle",async t=>{
  const {view,el,click,verify}=setup(t,doc.indexOf("\n    - [L1686]"));
  const child=()=>el.querySelector('[data-co-id="co-child"]');
  const tree=new api.OutlineTree(doc);
  assert.equal(tree.byId.get("co-child").parent.entry.id,"co-parent");
  assert.equal(child().style.getPropertyValue("--co-depth"),"1");
  assert.equal(child().querySelectorAll(".co-guide").length,1);
  assert(child().querySelector(".co-child"));
  assert(!el.querySelector('[data-co-id="co-parent"] .co-child'));
  click('[data-co-id="co-child"] .co-title');await tick();
  click('[data-line="1686"] .co-line-note-text');
  const input=child().querySelector(".co-line-input");
  input.value="still typing";
  click('[data-co-id="co-parent"] .co-detail-toggle[title="显示详情"]');verify(1,1);
  click('[data-co-id="co-parent"] .co-title');await tick();verify(1,1);
  assert.equal(child().querySelector(".co-line-input"),input);
  assert.equal(input.value,"still typing");
  click(".co-arrow");verify(1,0);assert(!el.querySelector(".co-line-note"));
  click(".co-arrow");await tick();verify(1,1);
  assert.equal(child().querySelector(".co-line-note").textContent,"this is a note");
  assert.equal(view.state.doc.toString(),doc);
});
