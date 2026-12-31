local api=vim.api
local root=vim.env.CO_FIXTURE or vim.fn.tempname()
local repo=root.."/repo"
local dir=root.."/.cache/code-outline/"..string.rep("a",32)
vim.env.HOME=root
vim.g.mapleader=","
vim.opt.rtp:prepend(vim.fn.getcwd())
local function git(...)
  local r=vim.system({"git","-C",repo,...},{text=true}):wait()
  assert(r.code==0,r.stderr)
  return vim.trim(r.stdout)
end
local function keys(s)api.nvim_feedkeys(vim.keycode(s),"xt",false)end
local function text()return table.concat(api.nvim_buf_get_lines(0,0,-1,true),"\n")end
local records=require("code_outline.records")
local co=require("code_outline")
local function run()
  local phase=vim.env.CO_PHASE
  if not phase then
    vim.fn.mkdir(repo,"p")
    vim.fn.mkdir(dir,"p")
    git("init","-q")
    git("config","--local","codeoutline.id","lab/core")
    vim.fn.writefile({'{"format":2,"vaultId":"'..string.rep("a",32)..'"}'},dir.."/reading.json")
    for _,name in ipairs({"code.c","other.c"}) do vim.fn.writefile({"int f(void) {"," check();"," return 0;","}"},repo.."/"..name) end
    git("add",".")
    git("-c","user.name=Demo","-c","user.email=demo@example.org","-c","commit.gpgsign=false","commit","-qm","fixture")
    for _,step in ipairs({"start","resume","recover","parallel"}) do
      local r=vim.system({vim.v.progpath,"--headless","-u","NONE","-i","NONE","-n","-l","tests/nvim_nodes.lua"},
        {env={CO_FIXTURE=root,CO_PHASE=step},text=true}):wait(15000)
      assert(r.code==0,r.stderr)
    end
    assert(git("status","--porcelain")=="")
    return
  end
  co.setup({local_dir=dir})
  vim.cmd.edit(repo.."/code.c")
  local notice=""
  vim.notify=function(s) notice=s end
  if phase=="start" then
    vim.cmd("CodeOutlineRead start 第一轮")
    vim.cmd("2CodeOutlineAnnotate ? 为什么")
    assert(vim.tbl_count(records.load().latest)==1,notice)
    vim.cmd("CodeOutlineRead finish")
  elseif phase=="resume" then
    keys("2G,ce")
    assert(vim.bo.filetype=="markdown",notice)
    vim.ui.input=function(_,cb)cb("检查参数")end
    keys("gt")
    api.nvim_buf_set_lines(0,0,-1,false,{"推理","", "- 细节"})
    vim.cmd("wq")
    vim.wait(20)
    vim.cmd.edit(repo.."/other.c")
    vim.cmd("3CodeOutlineAnnotate 返回")
    vim.cmd("CodeOutlineRead finish")
    vim.cmd("CodeOutlineBrowse")
    assert(text():find("检查参数") and text():find("返回"),notice..text())
    keys("?")
    assert(not text():find("返回"))
    keys("q")
    vim.cmd("CodeOutlineBrowse")
    assert(not text():find("返回"))
    keys("G<CR>")
    assert(vim.fn.line(".")==2 and vim.fn.expand("%:t")=="code.c",notice)
    keys(",ce")
    assert(text()=="推理\n\n- 细节",text())
    api.nvim_buf_set_lines(0,0,-1,false,{"恢复我"})
    vim.cmd("doautocmd TextChanged")
    vim.wait(420)
    vim.cmd("q!")
  elseif phase=="parallel" then
    local s=records.create(require("code_outline.reading_store").root(),"并发 A")
    local v=vim.deepcopy(vim.tbl_values(records.load().latest)[1].record)
    local current=v.rev
    local result=vim.system({vim.v.progpath,"--headless","-u","NONE","-i","NONE","-n","-l","tests/nvim_nodes.lua"},
      {env={CO_FIXTURE=root,CO_PHASE="competitor",CO_ACTIVE=s.round.id,CO_ID=v.id},text=true}):wait(10000)
    assert(result.code==0,result.stderr)
    v.content.note="未覆盖"
    local ok,err=pcall(records.save,s,v)
    assert(not ok and tostring(err):find("已有更新"),err)
    local latest=records.load().latest[v.id]
    assert(latest.revision==current+1 and latest.text=="并发更新")
    records.stop(s,"finished")
    keys("ggV3G,ce")
    assert(vim.bo.filetype=="markdown",notice)
    api.nvim_buf_set_lines(0,0,-1,false,{"局部分析"})
    keys("gV")
    assert(vim.bo.filetype=="markdown" and text()=="局部分析")
    vim.cmd.wq()
    vim.wait(15)
    vim.cmd("CodeOutlineRead finish")
    vim.cmd("CodeOutlineBrowse")
    keys("gc")
    assert(text():find("局部分析"),text())
    keys("gv")
    assert(text():find("并发 B"),text())
    keys("gv")
    assert(text():find("理解状态"))
    keys("gv")
    local line=vim.fn.search("局部分析","w")
    assert(line>0)
    keys("d")
    keys("x")
    assert(text():find("局部分析"),text())
    keys("Gu")
    keys("x")
    assert(text():find("局部分析"),text())
    keys("q")
  elseif phase=="competitor" then
    local base=require("code_outline.reading_store").root()
    local db=records.load()
    local other=records.open(base,db.rounds[vim.env.CO_ACTIVE])
    local ok,err=pcall(records.resume,other)
    assert(not ok and tostring(err):find("另一实例"),err)
    local session=records.create(base,"并发 B")
    local v=vim.deepcopy(db.latest[vim.env.CO_ID].record)
    v.content.note="并发更新"
    records.save(session,v)
    records.stop(session,"finished")
  elseif phase=="recover" then
    vim.ui.select=function(list,_,cb)cb(list[1])end
    vim.cmd("CodeOutlineRecover")
    assert(text()=="恢复我",notice..text())
    vim.cmd.wq()
    vim.cmd("CodeOutlineRead finish")
    local backup=require("code_outline.backup")
    local file=backup.export()
    assert(backup.restore(file)==0)
    local dir=records.root()
    local chosen=vim.tbl_values(records.load().latest)[1]
    local path=dir.."/records/"..chosen.id.."/1.json"
    assert(vim.uv.fs_unlink(path))
    assert(backup.restore(file)==1)
    assert(backup.restore(file)==0)
    for id,item in pairs(records.load(true).latest) do
      if item.start==2 then
        assert(item.revision==3 and item.record.content.detail=="恢复我")
        assert(records.revision(id,1).content.note=="为什么")
      end
    end
  end
end
local ok,err=xpcall(run,debug.traceback)
if not vim.env.CO_FIXTURE then vim.fn.delete(root,"rf")end
assert(ok,err)
print("Structured reading, navigation, restart and recovery passed")
