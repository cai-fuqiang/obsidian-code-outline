// Optional browser check: NODE_PATH=/path/to/node_modules node tests/share-browser.cjs /path/to/examples
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const {pathToFileURL}=require("node:url"),{chromium,webkit}=require("playwright-core");
const url=name=>pathToFileURL(path.join(process.argv[2],name+".html")).href;
async function run(engine){
 const browser=await engine.launch(engine===chromium?{channel:"chrome"}:{});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1280,height:820}});
  p.setDefaultTimeout(4000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("request",r=>{if(!r.url().startsWith("file:"))errors.push(r.url());});
  const at=async n=>p.waitForFunction(n=>document.querySelector(".target .number")?.textContent===String(n),n);
  const click=async text=>p.locator(".name").filter({hasText:text}).first().click();
  await p.goto(url("B-VFS-Summary"));await at(1656);
  await p.getByText("折叠全部").click();assert.equal(await p.locator(".name:visible").count(),1);
  await p.getByText("展开全部").click();await click("验证通过");await at(1682);
  await p.getByLabel("定位 L1683").click();await at(1683);
  const deep=p.url();assert.match(deep,/line=1683/);
  await p.reload();await at(1683);assert.match(await p.locator(".summary").innerText(),/直接返回/);
  await p.goBack();await at(1682);await p.goForward();await at(1683);
  await p.setViewportSize({width:390,height:844});await p.emulateMedia({colorScheme:"dark"});
  await p.goto(deep);await at(1683);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  assert(await p.evaluate(()=>document.querySelector(".target .number").offsetHeight<32));
  await p.locator("header button").first().click();await click("校验父");await at(1678);
  assert.match(await p.locator(".summary").innerText(),/未随本页分享/);
  await p.goto(deep.replace(/source=[^&]+/,"source=old"));await p.getByText(/源码版本已变化/).waitFor();
  await p.goto(deep.replace(/node=[^&]+/,"node=removed"));await p.getByText(/已移除/).waitFor();
  await p.setViewportSize({width:1280,height:820});
  await p.goto(url("B-VFS-Calls"));
  for(const l of [2415,2418]){
    await click("L"+l);await at(l);await p.getByText("进入定义 ↗").click();await at(2036);
    await p.goBack();await at(l);
  }
  await p.goto(url("B-VFS-Path-Walk"));await p.locator("aside").filter({hasText:"调用方才会继续走"}).waitFor();
  if(fs.existsSync(path.join(process.argv[2],"large.html"))){
    await p.goto(url("large"));await at(1);
    console.log(engine.name(),"open ms",Math.round(await p.evaluate(()=>performance.now())));
    console.log("switch ms",await p.evaluate(async()=>{
      const t=performance.now();document.querySelectorAll(".name")[999].click();
      while(!location.hash||document.querySelector(".target .number").textContent==="1"){if(performance.now()-t>3000)throw Error("定位超时");await new Promise(r=>setTimeout(r,10));}
      return Math.round(performance.now()-t);
    }));
    assert(await p.locator(".row").count()<=400);
  }
  assert.deepEqual(errors,[]);console.log(engine.name(),"offline OK");
 }finally{await browser.close();}
}
(async()=>{await run(chromium);if(process.env.TEST_WEBKIT)await run(webkit)})();
