-- Exercise real Neovim buffers, Tree-sitter, immutable Git blobs and the
-- desktop receipt format. Nothing is written outside the disposable vault.
local api=vim.api
local home=vim.fn.tempname()
vim.env.HOME=home
vim.opt.rtp:prepend(vim.fn.getcwd())
local dir=home.."/cache/"..string.rep("a",32)
local repo=home.."/repo"
local file=repo.."/code.c"
local store=require("code_outline.reading_store")
local records=require("code_outline.records")
local lib=require("code_outline.library")
local ranges=require("code_outline.reading_ranges")
local edit=require("code_outline.edit")
local function keys(s) api.nvim_feedkeys(vim.keycode(s),"xt",false) end
local function text() return table.concat(api.nvim_buf_get_lines(0,0,-1,false),"\n") end
local function put(s)api.nvim_buf_set_lines(0,0,-1,false,{s})end
local function git(...)
  local result=vim.system({"git","-C",repo,...},{text=true}):wait()
  assert(result.code==0,result.stderr)
  return vim.trim(result.stdout)
end
local function test()
  vim.fn.mkdir(repo,"p");vim.fn.mkdir(dir,"p")
  git("init","-q");git("config","codeoutline.id","demo/code")
  vim.fn.writefile({"int check(int x) {","  if (x) {","    x++;","  } else {","    x--;","  }",
    "  log(x);","  cleanup();","  return x;","}"},file)
  vim.fn.writefile({"start","finish"},repo.."/script.unknown")
  git("add",".");git("-c","user.name=T","-c","user.email=t@example.org","-c","commit.gpgsign=false","commit","-qm","source")
  local sha=git("rev-parse","HEAD")
  local link="co-git://demo/code/blob/"..sha.."/code.c"
  local key="local:demo/code/code.c"
  local function node(a,b)
    return records.new({file=file,start=a,["end"]=b,url=link.."#L"..a..(a==b and "" or "-L"..b)})
  end
  local e={id="b",path="Note.md",url=link.."#L1-L9",title="分段分析",kind="block",status="",note="第一稿",detail="原文",
    ranges={{start=1,["end"]=3},{start=7,["end"]=9}},start=1,["end"]=9,sha=sha,
    file=file,editable=true,structure="structure",lines={["8"]="清理"}}
  local snap={format=1,updated=1,files={[key]={e}}}
  store.write(dir.."/index.json",snap)
  store.write(dir.."/reading.json",{format=2,vaultId=string.rep("a",32)})
  local notice,answer,prompt,choice
  vim.notify=function(msg)notice=msg end
  vim.fn.confirm=function(q)prompt=q;return answer or 1 end
  vim.ui.select=function(_,_,cb)cb(choice)end
  require("code_outline").setup({local_dir=dir,reading_follow=true})
  vim.cmd.edit(file)
  local origin=api.nvim_get_current_win()
  local function search(s) assert(vim.fn.search(s,"w")>0,tostring(notice).." / "..text()) end
  local function selected(win)
    local n=api.nvim_win_get_cursor(win)[1]
    return api.nvim_buf_get_lines(api.nvim_win_get_buf(win),n-1,n,false)[1]
  end
  vim.cmd("CodeOutlineRead start 阅读一")
  local formal=lib.formal(key,e)
  assert(not ranges.matches(formal,5,5) and not ranges.matches(formal,3,7))
  assert(ranges.matches(formal,7,9) and ranges.label(formal)=="L1–3、L7–9")
  edit.action(formal,"e")
  put("调整分段")
  vim.cmd.wq()
  vim.wait(10)
  local item=vim.tbl_values(records.load().latest)[1]
  local function gap()
    local matches,parents=lib.at(5,5,false)
    assert(#matches==0 and #parents==0,"anchor gap matched")
    assert(#lib.details({first=5,last=5,link=link})==0)
    assert(#lib.details({first=7,last=7,link=link})==1)
    local summary=lib.summary(link)
    assert(summary[1] and summary[7] and not summary[5])
  end
  gap()
  assert(#lib.all()==2,"duplicate draft and formal node")
  vim.cmd.CodeOutlineBrowse()
  local sidebar=api.nvim_get_current_win()
  assert(text():find("L1–3、L7–9"))
  api.nvim_set_current_win(origin)
  keys("5G");vim.cmd.CodeOutlineLocate()
  assert(not vim.wo[sidebar].cursorline)
  keys("7G");vim.cmd.CodeOutlineLocate()
  assert(vim.wo[sidebar].cursorline and selected(sidebar):find("分段分析"))
  api.nvim_set_current_win(sidebar)
  keys("e")
  assert(text()=="调整分段")
  put("新的分析")
  keys("gV")
  assert(api.nvim_win_get_config(0).relative=="")
  vim.cmd.wq();vim.wait(20)
  assert(api.nvim_get_current_win()==sidebar and selected(sidebar):find("分段分析"))
  keys("q")
  vim.cmd("CodeOutlineRead finish")
  -- A desktop write returns before the asynchronous formal index refresh.
  local stamp=store.id()
  local latest=records.load().latest[item.id]
  local entry=vim.deepcopy(e)
  entry.detail="归档后的解释"
  local receipt={revision=latest.revision,path=e.path,blockId=e.id,writtenAt=10,writeId=stamp,entry=entry}
  records.mkdir(records.root().."/receipts")
  store.write(records.root().."/receipts/"..stamp..".json",{format=2,vaultId=records.vault(),path=e.path,writeId=stamp,
    before="old",digest="new",receipts={[item.id]=receipt}})
  local list,byId=lib.all()
  local pending=byId[formal.id]
  assert(#list==2 and pending.state=="已写入待刷新" and pending.origins[item.id])
  assert(pending.formal.detail=="归档后的解释")
  vim.cmd("CodeOutlineRead start 阅读二")
  edit.action(pending,"e")
  assert(text()=="归档后的解释")
  put("归档后修改")
  vim.cmd.wq();vim.wait(20)
  assert(records.load().latest[item.id].record.base.receipt==stamp)
  assert(#lib.all()==2)
  gap()
  snap.updated=11
  snap.files[key]={entry}
  store.write(dir.."/index.json",snap)
  assert(#lib.all()==2)
  vim.cmd.CodeOutlineBrowse()
  keys("gv")
  assert(text():find("阅读一") and text():find("阅读二") and text():find("#2 → #3"),text())
  keys("gv");keys("gv");keys("q")
  local function kind(k)choice=k;keys("gk")end
  edit.open(node(3,3))
  put("完整函数")
  kind("function")
  assert(prompt and prompt:find("L3 → L1–10"),vim.inspect({prompt,notice}))
  vim.cmd.wq();vim.wait(15)
  local fn
  for _,i in pairs(records.load().latest)do if i.record.content.kind=="function" then fn=i end end
  assert(fn and fn.start==1 and fn["end"]==10 and fn.record.intent=="definition")
  edit.open(node(3,3))
  kind("flow")
  assert(prompt:find("L3 → L2–4"),prompt)
  put("条件分支")
  vim.ui.select=function(list,opts,cb)
    for _,i in ipairs(list) do
      if i.id==fn.id then
        assert(opts.format_item(i):find("完整函数 · L1–10"))
        cb(i);return
      end
    end
    error("missing function parent")
  end
  keys("gp");vim.cmd.wq();vim.wait(15)
  local flow
  for _,i in pairs(records.load().latest)do if i.record.content.kind=="flow" then flow=i end end
  assert(flow and flow.start==2 and flow["end"]==4 and flow.record.parentRef.id==fn.id)
  assert(lib.sameRange(node(2,4)):find("完整函数 · L1–10 › 条件分支 · L2–4"))
  local bad=node(5,5)
  bad.parentRef=formal.target
  edit.open(bad)
  put("失败保留")
  assert(not pcall(vim.cmd.write))
  assert(vim.bo.modified and text()=="失败保留")
  vim.ui.select=function(list,_,cb)cb(list[1])end
  keys("gp");vim.cmd.wq();vim.wait(15)
  local manual=records.new({file=repo.."/script.unknown",url=link:gsub("code.c$","script.unknown").."#L1-L2",start=1,["end"]=2})
  manual.content.kind="function"
  edit.open(manual);put("人工核对")
  answer=2
  assert(not pcall(vim.cmd.write))
  assert(vim.bo.modified and text()=="人工核对" and prompt:find("人工核对"))
  answer=1;vim.cmd.wq();vim.wait(10)
  assert(records.load().latest[manual.id].record.manualDefinition)
  vim.cmd("7CodeOutlineAnnotate ? 问题甲")
  vim.cmd("9CodeOutlineAnnotate ? 问题乙")
  vim.cmd.CodeOutlineBrowse()
  sidebar=api.nvim_get_current_win()
  vim.ui.select=function(list,opts,cb)
    if opts.prompt=="轮次" then
      for _,r in ipairs(list)do if r.title=="阅读二" then cb(r);return end end
    else cb(choice) end
  end
  keys("f");keys("gr");choice="question";keys("gs")
  assert(vim.fn.getline(1):find("未审核 2"),text())
  search("问题甲");keys("]q")
  assert(selected(sidebar):find("问题乙") and api.nvim_win_get_cursor(origin)[1]==9)
  keys("[q")
  assert(selected(sidebar):find("问题甲") and api.nvim_win_get_cursor(origin)[1]==7)
  choice="done";keys("s")
  assert(selected(sidebar):find("问题乙") and not text():find("问题甲"),text())
  keys("gc")
  -- A metadata edit with unchanged placement updates just its visible row.
  search("问题乙")
  local maxChanged=0
  api.nvim_buf_attach(0,false,{on_lines=function(_,_,_,first,_,last)maxChanged=math.max(maxChanged,last-first)end})
  keys("s")
  assert(maxChanged==1,"redrew "..maxChanged.." rows for a status change")
  assert(selected(sidebar):find("✓"))
  keys("q")
  vim.cmd("CodeOutlineRead finish")
  assert(git("status","--porcelain")=="")
end
local ok,err=xpcall(test,debug.traceback)
vim.fn.delete(home,"rf")
assert(ok,err)
print("Pinned ranges, branch selection, navigation, receipts and incremental updates passed")
