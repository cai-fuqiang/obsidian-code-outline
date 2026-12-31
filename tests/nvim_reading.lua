-- Real subprocess restarts, a competing writer, private storage and ten files.
-- Run from project root with nvim --headless -u NONE -i NONE -n -l tests/nvim_reading.lua
local api = vim.api
local root = vim.env.CO_TEST_WORK or vim.fn.tempname() .. " reading"
local dir = root .. "/cache/" .. string.rep("b", 32)
local repo = root .. "/git"
vim.env.HOME = root
local function git(...)
  local out = vim.system({"git","-C",repo,...}, {text=true}):wait()
  assert(out.code == 0, out.stderr)
  return vim.trim(out.stdout)
end
local function run(phase)
  local out = vim.system({vim.v.progpath,"--headless","-u","NONE","-i","NONE","-n","-l","tests/nvim_reading.lua"},
    {env={CO_TEST_WORK=root,CO_PHASE=phase}, text=true}):wait(30000)
  assert(out.code == 0, out.stderr)
end
local function file(i) return repo .. "/file " .. i .. ".c" end
if not vim.env.CO_PHASE then
  local ok, err = xpcall(function()
    vim.fn.mkdir(repo, "p")
    git("init", "-q")
    git("config", "--local", "codeoutline.id", "lab/core")
    for i=1,10 do vim.fn.writefile({"int f(void) {","  check();","  return 0;","}"}, file(i)) end
    vim.fn.mkdir(repo .. "/fs", "p")
    vim.fn.mkdir(repo .. "/include/linux", "p")
    local lines = {}
    for i=1,1702 do lines[i] = "" end
    lines[1678] = "  if (read_seqcount_retry(&parent->d_seq, nd->seq))"
    vim.fn.writefile(lines,repo.."/fs/namei.c")
    vim.fn.writefile(lines,repo.."/include/linux/dcache.h")
    git("add", ".")
    git("-c","user.name=Demo","-c","user.email=test@example.org","-c","commit.gpgsign=false",
      "-c","core.hooksPath=/dev/null","commit","-qm","fixture")
    run("first")
    run("second")
    run("third")
    run("vfs")
    assert(git("status", "--porcelain") == "")
  end, debug.traceback)
  vim.fn.delete(root, "rf")
  if not ok then error(err) end
  print("100 offline reading annotations across 10 files, restart and lock checks passed")
  return
end

vim.g.mapleader = ","
vim.opt.rtp:prepend(vim.fn.getcwd())
local co = require("code_outline")
co.setup({local_dir=dir})
local store = require("code_outline.reading_store")
local reading = require("code_outline.reading")
local path = store.root()
local notice, value
vim.ui.input = function(_, save) save(value) end
vim.ui.open = function() error("unexpected external action") end
vim.notify = function(msg) notice = msg end
local function edit(i) vim.cmd.edit(vim.fn.fnameescape(file(i))) end
local function keys(text) api.nvim_feedkeys(vim.keycode(text), "xt", false) end
local function contains(s) assert(notice and notice:find(s, 1, true), tostring(notice)) end
local function marks()
  return api.nvim_buf_get_extmarks(0, api.nvim_get_namespaces().CodeOutlineAnnotations, 0, -1, {details=true})
end
local function mark(i)
  local text = ""
  for _, chunk in ipairs(marks()[i][4].virt_text) do text = text .. chunk[1] end
  return text
end
local function session()
  local rounds = store.rounds(path)
  assert(#rounds == 1, vim.inspect({rounds,notice}))
  return store.open(path, rounds[1])
end
local function add(i, j)
  vim.cmd("2,3CodeOutlineAnnotate " .. i .. ":" .. j)
end
local function batches(a, b)
  for i=a,b do
    edit(i)
    for j=1,10 do add(i,j) end
    assert(#marks() == 1 and mark(1):find("+9",1,true), vim.inspect({marks(),notice}))
  end
end
edit(1)
assert(vim.fn.exists(":CodeOutlineQuickNote") == 0)
assert(vim.fn.maparg(",cn","n"):find("Annotate"))
if vim.env.CO_PHASE == "vfs" then
  local other = root .. "/cache/" .. string.rep("a",32)
  vim.fn.mkdir(other, "p")
  vim.g.code_outline_dir = other
  local fixture = table.concat(vim.fn.readfile("tests/fixtures/mixed-vfs/VFS-Call-Chain.md"), "\n")
  local note = fixture:match("#L1678%) (.-) <!%-%- co%-type block")
  local detail = fixture:match("dentry.d_seq %-%-> (L1678.-)\n")
  local formal = {id="co-parent-check",sha=git("rev-parse","HEAD"),start=1678,["end"]=1678,
    note=assert(note),detail=assert(detail),title="校验父目录项",lines=vim.empty_dict(),status="question",
    path="VFS-Call-Chain.md",kind="block"}
  vim.fn.writefile({vim.json.encode({format=1,updated=12346,files={["local:lab/core/fs/namei.c"]={formal}}})},
    other .. "/index.json")
  vim.cmd.edit(vim.fn.fnameescape(repo .. "/fs/namei.c"))
  vim.cmd("CodeOutlineRead start 两次校验")
  vim.cmd("1678CodeOutlineAnnotate ？ 为什么还要看 parent？")
  vim.cmd.edit(vim.fn.fnameescape(repo .. "/include/linux/dcache.h"))
  vim.cmd("85CodeOutlineAnnotate 观察 d_seq")
  vim.cmd.edit(vim.fn.fnameescape(repo .. "/fs/namei.c"))
  vim.cmd("1678CodeOutlineAnnotate 父目录可能变过")
  keys("1678G,cp")
  local text = table.concat(api.nvim_buf_get_lines(0,0,-1,true),"\n")
  local q = assert(text:find("为什么还要看 parent？",1,true),text)
  local a = assert(text:find("父目录可能变过",1,true),text)
  assert(q < a and a < text:find(note,1,true) and text:find("dentry.d_seq",1,true))
  keys("q")
  assert(reading.status():find("3 条") and #store.rounds(path)==2)
  local system = vim.system
  vim.system = function() error("CursorHold must not run Git") end
  for _=1,20 do vim.cmd("doautocmd CursorHold") end
  vim.system = system
  assert(#marks()==1)
  vim.cmd("CodeOutlineRead pause")
  vim.cmd("CodeOutlineRead finish")
  contains("等待整理")
  co.setup({local_dir=other, annotation_keys={annotate=false}})
  assert(vim.fn.maparg(",cn","n")=="")
  vim.keymap.set("n", ",cn", ":echo 42<CR>")
  co.setup({local_dir=other})
  assert(vim.fn.maparg(",cn","n"):find("42"))
  co.setup({local_dir=other, annotation_keys={annotate=",zz"}})
  assert(vim.fn.maparg(",zz","x"):find("Annotate"))
  co.setup({local_keys=false})
  assert(vim.fn.maparg(",zz","x")=="" and vim.fn.maparg(",cn","n"):find("42"))
  return
end
if vim.env.CO_PHASE == "other" then
  vim.cmd("CodeOutlineRead resume")
  contains("另一实例")
  assert(session().count == 10)
  return
end
if vim.env.CO_PHASE == "first" then
  keys(",cn")
  assert(#store.rounds(path) == 0)
  value = "? 为什么"
  keys("2G,cn")
  assert(api.nvim_eval_statusline(vim.wo.statusline,{}).str:find("阅读中"),vim.wo.statusline)
  assert(vim.fn.line(".")==2 and #marks()==1, vim.inspect({notice,marks()}))
  assert(mark(1):find("✎ ? 为什么",1,true), mark(1))
  value = "！ 核对"
  keys("2GV3G,cn")
  assert(#marks() == 1 and mark(1):find("+1",1,true))
  keys("3G,cp")
  assert(vim.fn.getline(1):find("核对",1,true), vim.fn.getline(1))
  value = "! 已改"
  keys("e")
  assert(session().items[2].revision==2, tostring(notice))
  keys("3G,cpd")
  assert(session().items[2].withdrawn, tostring(notice))
  for j=3,10 do add(1,j) end
  keys("3G,cpu")
  assert(not session().items[2].withdrawn)
  run("other")
  keys("3G,cpd")
  batches(2,5)
  assert(session().seq == 50)
  assert(vim.fn.getfperm(session().path) == "rwx------")
  assert(vim.fn.getfperm(session().path .. "/round.json") == "rw-------")
elseif vim.env.CO_PHASE == "second" then
  assert(#marks()==1, tostring(notice))
  assert(reading.status():find("待恢复"))
  local lock = session().path .. "/writer.lock"
  vim.fn.writefile({vim.json.encode({pid=9999999,token=string.rep("f",32)})},lock)
  vim.fn.confirm = function() return 2 end
  vim.cmd("CodeOutlineRead resume")
  contains("已取消")
  assert(vim.fn.filereadable(lock)==1)
  vim.fn.confirm = function() return 1 end
  vim.cmd("CodeOutlineRead resume")
  contains("1 个疑问")
  local s = session()
  assert(s.items[2].text == "已改" and s.items[2].revision == 5 and s.items[2].withdrawn)
  assert(s.items[1].url:find("co-git://lab/core/blob/",1,true))
  vim.fn.setqflist({{filename=file(1),lnum=1}})
  local qf = vim.fn.getqflist()
  vim.cmd("CodeOutlineRead list")
  keys("?")
  assert(vim.fn.line("$")==1 and vim.fn.getline(1):find("为什么"))
  keys("ax")
  assert(vim.fn.line("$")==1 and vim.fn.getline(1):find("已改"))
  keys("u")
  vim.cmd("CodeOutlineRead list")
  keys("!")
  assert(vim.fn.line("$")==1 and vim.fn.getline(1):find("已改"))
  keys("aG<CR>")
  assert(vim.uv.fs_realpath(api.nvim_buf_get_name(0))==vim.uv.fs_realpath(file(5)), vim.inspect({api.nvim_buf_get_name(0),file(5),notice}))
  assert(vim.deep_equal(qf,vim.fn.getqflist()))
  vim.cmd("CodeOutlineRead pause")
  assert(session().round.status=="paused")
  edit(6)
  value = "6:1"
  keys("2G,cn")
  for j=2,9 do add(6,j) end
  vim.fn.rename(s.path.."/items",s.path.."/items-offline")
  add(6,10)
  contains("retry")
  vim.fn.rename(s.path.."/items-offline",s.path.."/items")
  vim.cmd("CodeOutlineRead retry")
  batches(7,10)
  s = session()
  assert(s.count==100)
  for i,item in ipairs(s.items) do assert(item.seq==i and not item.withdrawn) end
  vim.cmd("CodeOutlineRead finish")
  contains("100 条")
  assert(session().round.status=="finished")
else
  assert(session().count==100)
  assert(#marks()==1)
  local s = session()
  local receipts = {}
  for i=1,10 do
    local item = s.items[i]
    receipts[item.id] = {writtenAt=12345,revision=item.revision,path="note.md",blockId="co-saved"}
  end
  vim.fn.writefile({vim.json.encode(receipts)}, s.path .. "/receipts.json")
  vim.cmd("doautocmd CursorHold")
  assert(mark(1):find("等待刷新"))
  vim.fn.mkdir(dir, "p")
  local official = {id="co-saved",sha=git("rev-parse","HEAD"),start=2,["end"]=3,note="正式注释",
    detail="",title="已有分析",lines=vim.empty_dict(),status="",path="note.md",kind="block"}
  vim.fn.writefile({vim.json.encode({format=1,updated=12346,files={["local:lab/core/file%201.c"]={official}}})},dir.."/index.json")
  vim.cmd("doautocmd CursorHold")
  assert(mark(1):find("正式注释") and not mark(1):find("✎"))
  edit(2)
  vim.fn.delete(dir, "rf")
  vim.cmd("doautocmd CursorHold")
  assert(mark(1):find("✎"))
  git("-c","user.name=Demo","-c","user.email=test@example.org","-c","commit.gpgsign=false",
    "-c","core.hooksPath=/dev/null","commit","--allow-empty","-qm","new")
  vim.cmd("doautocmd CursorHold")
  assert(#marks()==0)
  vim.cmd("CodeOutlineRead last")
  assert(vim.bo.readonly and vim.b.code_outline_snapshot, tostring(notice))
  vim.cmd.close()
  api.nvim_buf_set_lines(0, 0, 1, true, {"edited"})
  value="待检查"
  keys("2G,cn")
  contains("待定位")
  local rounds = store.rounds(path)
  assert(#rounds==2)
  local s = store.open(path, rounds[1])
  assert(s.items[1].reason and not s.items[1].url)
  vim.cmd("edit!")
  vim.fn.confirm = function() return 1 end
  vim.cmd("CodeOutlineRead list")
  keys("r")
  assert(store.open(path, rounds[1]).items[1].url)
  assert(#vim.fn.glob(dir.."/note-*",false,true)==0)
end
