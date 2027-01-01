-- Real editor writes, navigation actions and a process restart, in a disposable vault.
local api=vim.api
local home=vim.env.CO_REV_HOME or vim.fn.tempname()
vim.env.HOME=home
vim.opt.rtp:prepend(vim.fn.getcwd())
local store=require("code_outline.reading_store")
local records=require("code_outline.records")
local edit=require("code_outline.edit")
local lib=require("code_outline.library")
local dir=home.."/cache/"..string.rep("a",32)
local function keys(s) api.nvim_feedkeys(vim.keycode(s),"xt",false) end
local function latest(id) return records.full(assert(records.load().latest[id])) end
local function body(s) api.nvim_buf_set_lines(0,0,-1,false,{s}) end
local function test(phase)
  vim.fn.mkdir(dir,"p")
  require("code_outline").setup({local_dir=dir})
  local notice=""
  vim.notify=function(msg)notice=msg end
  if phase=="repair" then
    local cases=store.read("tests/fixtures/reading-v2-line.json")
    local v=cases.invalid
    local valid=vim.deepcopy(cases.valid)
    records.prepare(valid)
    assert(vim.deep_equal(valid,cases.valid) and not pcall(records.prepare,vim.deepcopy(v)))
    for _,s in ipairs({"\r","\n"}) do
      valid.content.note="多"..s.."行"
      assert(not pcall(records.prepare,valid))
    end
    local folder=records.root().."/records/"..v.id
    records.mkdir(folder)
    store.write(folder.."/1.json",v)
    vim.cmd.CodeOutlineBrowse()
    assert(vim.fn.search("gU 修复","w")>0,notice)
    vim.fn.confirm=function()return 1 end
    keys("gU")
    local saved=latest(v.id)
    assert(saved.rev==2 and saved.recoveredFrom==1 and saved.content.status=="" and saved.action=="save",notice)
    assert(vim.deep_equal(saved.changedFields,{"note"}) and vim.deep_equal(records.revision(v.id,1),v))
    local stale=records.item(v)
    assert(not pcall(edit.action,stale,"gU"))
    keys("q")
    vim.cmd("CodeOutlineRead finish")
    return
  end
  local e={id="test",path="Note.md",title="原标题",note="原简注",detail="A",kind="function",status="",
    sha=string.rep("b",40),editable=true,structure="structure",lines={["2"]="原批注"},start=1,["end"]=4}
  e.url="co-git://lab/core/blob/"..e.sha.."/code.c#L1-L4"
  store.write(dir.."/index.json",{format=1,files={["local:lab/core/code.c"]={e}}})
  local formal=lib.formal("local:lab/core/code.c",e,phase=="line" and 2 or nil)
  if phase=="line" then
    local v=lib.editable(formal)
    edit.open(v)
    body("新批注");vim.cmd.wq()
    vim.wait(10)
    assert(vim.deep_equal(latest(v.id).changedFields,{"note"}))
    vim.ui.select=function(_,_,cb) cb("question") end
    vim.cmd.CodeOutlineBrowse()
    assert(vim.fn.search("新批注","w")>0,notice)
    keys("s")
    assert(latest(v.id).rev==1 and latest(v.id).content.status=="","line draft accepted independent status")
    assert(notice:find("gN"),notice)
    keys("gN")
    assert(vim.bo.filetype=="markdown",notice)
    keys("gs");vim.cmd.wq()
    vim.wait(15)
    local db=records.load(true)
    assert(vim.tbl_count(db.latest)==2)
    for id in pairs(db.latest) do
      if id~=v.id then
        local node=latest(id)
        assert(node.content.note=="新批注" and node.content.status=="question")
        assert(node.source.ranges[1].start==2 and node.source.ranges[1]["end"]==2 and not node.targetRef)
      end
    end
    assert(latest(v.id).rev==1)
    keys("q")
    vim.cmd("CodeOutlineRead finish")
    return
  end
  if phase=="restart" then
    local prev=vim.tbl_values(records.load().latest)[1]
    local v=lib.editable(formal)
    assert(v.id==prev.id and v.rev==prev.revision,"empty withdrawal lost its identity")
    edit.open(v)
    body("重启后")
    vim.cmd.wq()
    vim.wait(10)
    local saved=latest(v.id)
    assert(saved.action=="save" and saved.roundId~=prev.roundId and saved.rev==v.rev+1)
    assert(vim.deep_equal(saved.changedFields,{"detail"}))
    vim.cmd("CodeOutlineRead finish")
    return
  end
  local v=lib.editable(formal)
  edit.open(v)
  body("B");vim.cmd.write()
  body("A");vim.cmd.write()
  assert(latest(v.id).action=="withdraw")
  body("C");vim.cmd.write()
  local current=latest(v.id)
  assert(current.action=="save","A → B → A → C still withdrawn")
  assert(vim.deep_equal(current.changedFields,{"detail"}) and current.rev==3)
  vim.cmd.write()
  assert(latest(v.id).rev==3)
  body("A");vim.cmd.wq()
  vim.wait(10)
  assert(latest(v.id).withdrawal=="empty")
  assert(not pcall(edit.action,records.load().latest[v.id],"u"))
  local function metadata(title,note,status)
    vim.ui.input=function(o,cb)cb(o.prompt:find("标题") and title or note)end
    vim.ui.select=function(_,_,cb)cb(status)end
    keys("gtgngs")
    vim.cmd.write()
  end
  edit.action(formal,"e")
  metadata("新标题","新简注","done")
  assert(vim.deep_equal(latest(v.id).changedFields,{"title","note","status"}))
  metadata(e.title,e.note,e.status)
  assert(latest(v.id).withdrawal=="empty")
  metadata("新标题","新简注","question")
  assert(latest(v.id).action=="save" and not latest(v.id).withdrawal)
  vim.cmd.wq()
  vim.wait(10)
  edit.action(records.load().latest[v.id],"d")
  assert(latest(v.id).action=="withdraw" and latest(v.id).withdrawal=="manual")
  edit.action(records.load().latest[v.id],"u")
  assert(latest(v.id).action=="restore")
  edit.action(formal,"e")
  metadata(e.title,e.note,e.status)
  vim.cmd.wq()
  vim.wait(10)
  vim.cmd("CodeOutlineRead finish")
end
if vim.env.CO_REV_HOME then test(vim.env.CO_REV_PHASE);return end
local failures={}
for _,phase in ipairs({"line","node","restart","repair"}) do
  local path=home.."/"..(phase=="restart" and "node" or phase)
  local r=vim.system({vim.v.progpath,"--headless","-u","NONE","-i","NONE","-n","-l","tests/nvim_revision.lua"},
    {env={CO_REV_HOME=path,CO_REV_PHASE=phase},text=true}):wait(10000)
  if r.code~=0 then table.insert(failures,phase.." · "..r.stderr) end
end
vim.fn.delete(home,"rf")
assert(#failures==0,table.concat(failures,"\n"))
print("Formal revision transitions and line annotation actions passed")
