// Run separately. No absolute timing assertions on shared build machines.
const assert=require("node:assert/strict");
const {api,host,mount}=require("./host.cjs");
const url="https://github.com/torvalds/linux/blob/"+"a".repeat(40)+"/fs/namei.c#L";
const source=["static int walk(int x)","{",...Array(997).fill("    x += 1;"),"}"].join("\n");
const item=(n,level,range)=>"  ".repeat(level)+"- [part"+n+"]("+url+range+") ^co-id"+n;
const click=s=>document.querySelector(s).click();
const now=()=>performance.now();
const elapsed=start=>+(now()-start).toFixed(1);
async function run(size) {
  const doc=Array.from({length:1000},(_,i)=>item(i,i%20,i%20?String(i%20+1):"1-L"+size)).join("\n");
  let downloads=0;
  host.requestUrl=async()=>{downloads++;return {status:200,text:source}};
  const plugin=new api.Plugin();plugin.onload();
  const v=mount(doc,plugin.extension);
  try {
    assert.equal(downloads,0);
    const show=async()=>{
      const start=now();
      click(".co-read");
      await new Promise(resolve=>setTimeout(resolve,0));
      const time=elapsed(start);
      assert.equal(document.querySelectorAll(".co-reader .co-preview-row").length,size);
      assert.equal(document.querySelectorAll(".co-reader-item").length,20);
      return time;
    };
    const first=await show();
    click('[title="退出阅读"]');
    const samples=[];
    for(let n=0;n<5;n++) {
      const cached=await show();
      let start=now();
      click('.co-reader [data-line="4"] .co-preview-number');
      click('.co-reader [data-line="9"] .co-preview-number');
      const selection=elapsed(start);
      assert.equal(document.querySelectorAll(".co-reader .co-picked").length,6);
      start=now();
      click('.co-reader [data-node="co-id19"] .co-reader-name');
      const jump=elapsed(start);
      assert(document.querySelector('.co-reader .co-target[data-line="20"]'));
      samples.push({cached,selection,jump});
      click('[title="退出阅读"]');
    }
    assert.equal(downloads,1);
    assert.equal(v.state.doc.toString(),doc);
    const median=key=>samples.map(s=>s[key]).sort((a,b)=>a-b)[2];
    console.log({lines:size,downloads,first,cached:median("cached"),selection:median("selection"),jump:median("jump")});
  } finally {plugin.onunload();v.destroy();}
}
(async()=>{console.log(process.version,process.platform,process.arch);await run(94);await run(1000)})().catch(e=>{console.error(e);process.exitCode=1});
