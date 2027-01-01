-- nvim --headless -u NONE -i NONE -n -l tests/nvim_reading_performance.lua
local home=vim.fn.tempname()
vim.env.HOME=home
vim.opt.rtp:prepend(vim.fn.getcwd())
local function bench()
  local api=vim.api
  local cache=home.."/cache/"..string.rep("a",32)
  require("code_outline").setup({local_dir=cache})
  local r=require("code_outline.records")
  local store=require("code_outline.reading_store")
  local dir=r.root()
  local round={format=2,vaultId=r.vault(),id=store.id(),title="性能",status="finished",createdAt=1,updatedAt=2}
  r.mkdir(dir.."/rounds")
  store.write(dir.."/rounds/"..round.id..".json",round)
  local function keys(k)api.nvim_feedkeys(vim.keycode(k),"xt",false)end
  local function time(label,fn)
    local start=vim.uv.hrtime()
    fn()
    print(("%s %.1f ms"):format(label,(vim.uv.hrtime()-start)/1e6))
  end
  local repo=home.."/repo"
  r.mkdir(repo)
  local function git(...)
    local data=vim.system({"git","-C",repo,...},{text=true}):wait()
    assert(data.code==0,data.stderr)
    return vim.trim(data.stdout)
  end
  git("init","-q");git("config","codeoutline.id","demo/core")
  local lines={}
  for i=1,100 do lines[i]="  check(); " end
  for i=0,49 do vim.fn.writefile(lines,repo.."/file"..i..".c") end
  git("add",".");git("-c","user.name=T","-c","user.email=t@example.org","-c","commit.gpgsign=false","commit","-qm","init")
  local sha=git("rev-parse","HEAD")
  -- CO_PERF_HISTORY=1 adds 2,000 immutable revisions and 500 archived
  -- nodes with long Markdown in the same 50 files.
  local heavy=vim.env.CO_PERF_HISTORY=="1"
  local rounds,formal,first={},{},nil
  local detail=string.rep("**证据** `check()` 与 [[调用路径]]\n",120)
  if heavy then
    for j=1,4 do
      local prior=vim.deepcopy(round)
      prior.id,prior.title=store.id(),"历史 "..j
      rounds[j]=prior.id
      store.write(dir.."/rounds/"..prior.id..".json",prior)
    end
  end
  for i=1,5000 do
    local path="file"..(i%50)..".c"
    local n=math.ceil(i/50)
    local v=r.new({file=repo.."/"..path,start=n,["end"]=n,url="co-git://demo/core/blob/"..sha.."/"..path.."#L"..n})
    v.content.note="节点 "..i
    v.content.detail="验证跨文件搜索 "..i
    v.roundId,v.seq,v.rev,v.createdAt,v.savedAt=round.id,i,1,i,i
    r.mkdir(dir.."/records/"..v.id)
    if heavy and i<=500 then
      local key="local:demo/core/"..path
      formal[key]=formal[key] or {}
      table.insert(formal[key],{id="co-formal-"..i,path=path..".md",url=v.source.url,title="正式 "..i,
        kind="block",status="",note="",detail=detail,ranges=v.source.ranges,start=n,["end"]=n,
        sha=sha,file=repo.."/"..path,editable=true,structure="test",lines={}})
      if i<=250 then
        first=first or v.id
        for rev=1,8 do
          v.roundId,v.rev,v.prevRev=rounds[math.ceil(rev/2)],rev,rev>1 and rev-1 or nil
          v.content.detail="历史 "..rev.."\n"..detail
          vim.fn.writefile({vim.json.encode(v)},dir.."/records/"..v.id.."/"..rev..".json")
        end
        v.roundId,v.rev,v.prevRev=round.id,9,8
        v.content.detail="验证跨文件搜索 "..i.."\n"..detail
      end
    end
    vim.fn.writefile({vim.json.encode(v)},dir.."/records/"..v.id.."/"..v.rev..".json")
  end
  if heavy then
    r.mkdir(cache)
    store.write(cache.."/index.json",{format=1,updated=1,files=formal})
  end
  time("cold",function()vim.cmd("CodeOutlineBrowse")end)
  assert(vim.fn.getline(1):find("5000"),vim.fn.getline(1))
  if heavy then
    local items,_,db=require("code_outline.library").all()
    assert(#items==5500,#items)
    for j,id in ipairs(rounds) do assert(db.members[id][first]==2*j) end
    assert(db.latest[first].revision==9)
  end
  keys("q")
  time("warm",function()vim.cmd("CodeOutlineBrowse")end)
  vim.ui.input=function(_,cb)cb("搜索 4999")end
  time("search",function()keys("/")end)
  assert(vim.fn.getline(1):find("未审核 1"),vim.fn.getline(1))
  time("jump",function()keys("G<CR>")end)
  assert(vim.fn.line(".")==100 and vim.fn.expand("%:t")=="file49.c")
  vim.wait(1200,function()return vim.fn.filereadable(cache.."/reading-index.json")==1 end)
  assert(vim.fn.filereadable(cache.."/reading-index.json")==1)
  local child=vim.system({vim.v.progpath,"--headless","-u","NONE","-i","NONE","-n","-l","tests/nvim_reading_performance.lua"},
    {env={CO_PERF_HOME=home,CO_PERF_CACHE=cache},text=true}):wait(15000)
  assert(child.code==0,child.stderr)
  print(child.stderr)
end
if vim.env.CO_PERF_HOME then
  vim.env.HOME=vim.env.CO_PERF_HOME
  require("code_outline").setup({local_dir=vim.env.CO_PERF_CACHE})
  vim.uv.fs_unlink(vim.env.CO_PERF_CACHE.."/browse.json")
  local start=vim.uv.hrtime()
  vim.cmd("CodeOutlineBrowse")
  assert(vim.fn.getline(1):find("5000"),vim.fn.getline(1))
  if vim.env.CO_PERF_HISTORY=="1" then
    assert(#require("code_outline.library").all()==5500)
  end
  print(("restart %.1f ms"):format((vim.uv.hrtime()-start)/1e6))
  return
end
local ok,err=xpcall(bench,debug.traceback)
vim.fn.delete(home,"rf")
assert(ok,err)
