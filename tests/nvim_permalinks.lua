-- Run from the project root with nvim --headless -u NONE -i NONE -l tests/nvim_permalinks.lua
local root = vim.fn.getcwd()
local repo = vim.fn.tempname() .. " code outline"
local rel = "fs/目录/a #%(x).c"
local file = repo .. "/" .. rel
local clipboard, notice, opened
local function record(lines, kind)
  assert(kind == "v")
  clipboard = table.concat(lines, "\n")
end
local function paste()
  return { { clipboard or "" }, "v" }
end
-- Do not touch the user's pasteboard or browser.
vim.g.clipboard = {
  name = "test",
  copy = { ["+"] = record, ["*"] = record },
  paste = { ["+"] = paste, ["*"] = paste },
  cache_enabled = 0,
}
vim.g.mapleader = ","
vim.notify = function(msg) notice = msg end
vim.ui.open = function(url) opened = url; return {} end
local function git(...)
  local out = vim.system({ "git", "-C", repo, ... }, { text = true }):wait()
  assert(out.code == 0, out.stderr)
  return vim.trim(out.stdout)
end
local function keys(s)
  vim.api.nvim_feedkeys(vim.keycode(s), "xt", false)
end
local function eq(actual, expected)
  assert(actual == expected, ("expected %s, got %s (%s)"):format(expected, actual, notice))
end
local function test()
  vim.fn.mkdir(vim.fs.dirname(file), "p")
  vim.fn.writefile({"one","two","three","four"}, file)
  git("init", "-q")
  git("add", "--", rel)
  git("-c","user.name=Demo","-c","user.email=test@example.org","-c","commit.gpgsign=false",
    "-c","core.hooksPath=/dev/null","commit","-qm","fixture")
  local sha = git("rev-parse", "HEAD")
  git("remote", "add", "origin", "git@github.com:torvalds/linux.git")
  git("remote", "add", "upstream", "https://github.com/test/kernel.git")
  local suffix = "/blob/" .. sha .. "/fs/%E7%9B%AE%E5%BD%95/a%20%23%25%28x%29.c#L"
  local base = "https://github.com/torvalds/linux" .. suffix
  local other = "https://github.com/test/kernel" .. suffix
  vim.cmd.edit(vim.fn.fnameescape(file))
  if vim.env.CODE_OUTLINE_LAZY then
    vim.go.loadplugins = true
    vim.opt.rtp:prepend(vim.env.CODE_OUTLINE_LAZY)
    local spec = dofile(root .. "/editors/lazyvim.lua")
    require("lazy").setup(spec, {
      root=repo.."/lazy", lockfile=repo.."/lazy-lock.json",
      install={missing=false}, checker={enabled=false}, change_detection={enabled=false},
      performance={rtp={reset=false}},
    })
  else
    vim.cmd.source(vim.fn.fnameescape(root .. "/editors/code-outline.vim"))
  end
  assert(vim.fn.exists(":CodeOutlineCopy") == 2)
  keys("2G,gy")
  eq(clipboard, base.."2")
  keys("4GV2G,gy")
  eq(clipboard, base.."2-L4")
  eq(vim.fn.mode(),"n")
  vim.cmd("1,3CodeOutlineCopy upstream")
  eq(clipboard,other.."1-L3")
  vim.cmd("CodeOutlineOpen")
  eq(opened,base..vim.fn.line("."))
  vim.g.code_outline_vault = "VFS Notes"
  vim.cmd("2,4CodeOutlineRecord check & retry")
  assert(opened:find("obsidian://code-outline?mode=record",1,true))
  assert(opened:find("vault=VFS%20Notes",1,true))
  assert(opened:find("note=check%20%26%20retry",1,true))
  eq(vim.uri_decode(opened:match("&url=([^&]+)")),base.."2-L4")
  vim.cmd("2CodeOutlineFind")
  assert(opened:find("mode=find",1,true))
  git("checkout","--detach","-q",sha)
  vim.b.code_outline_remote="upstream"
  keys("1G,gy")
  eq(clipboard,other.."1")
  vim.b.code_outline_remote=nil
  git("remote","set-url","origin","ssh://git@github.com/torvalds/linux.git")
  keys("3G,gy")
  eq(clipboard,base.."3")
  git("remote","set-url","origin","git@example.org:local/project.git")
  keys("2G,gy")
  eq(clipboard,other.."2")
  local last=clipboard
  git("remote","add","fork","git@github.com:fork/project.git")
  git("remote","remove","upstream")
  keys("3G,gy")
  eq(clipboard, "https://github.com/fork/project"..suffix.."3")
  git("remote","add","other","git@github.com:other/project.git")
  keys("4G,gy")
  assert(notice:find("多个"))
  git("remote","remove","other")
  git("remote","rename","fork","upstream")
  last=clipboard
  vim.cmd("CodeOutlineCopy origin")
  eq(clipboard,last)
  assert(notice:find("GitHub"))
  git("remote","remove","upstream")
  keys("1G,gy")
  eq(clipboard,last)
  assert(notice:find("GitHub"))
  git("remote","set-url","origin","https://github.com/torvalds/linux")
  vim.api.nvim_buf_set_lines(0,0,1,false,{"changed"})
  keys("1G,gy")
  eq(clipboard,last)
  assert(notice:find("修改"))
  vim.cmd("silent write")
  keys("3G,gy")
  eq(clipboard,last)
  assert(notice:find("HEAD"))
  git("add","--",rel)
  keys("3G,gy")
  eq(clipboard,last)
  assert(notice:find("HEAD"))
  vim.cmd.enew()
  vim.cmd.CodeOutlineCopy()
  eq(clipboard,last)
  assert(notice:find("文件"))
  local main = repo .. "/Makefile"
  vim.fn.writefile({"example"}, main, "b")
  vim.cmd.edit(vim.fn.fnameescape(main))
  keys("1G,gy")
  eq(clipboard,last)
  assert(notice:find("HEAD"))
  git("add","--","Makefile")
  git("-c","user.name=Demo","-c","user.email=test@example.org","-c","commit.gpgsign=false",
    "-c","core.hooksPath=/dev/null","commit","-qm","root")
  local expected="https://github.com/torvalds/linux/blob/"..git("rev-parse","HEAD").."/Makefile#L1"
  keys(",gy")
  eq(clipboard,expected)
  require("code_outline").setup({key="<leader>xy"})
  eq(vim.fn.maparg(",gy","n"),"")
  clipboard=nil
  keys(",xy")
  eq(clipboard,expected)
  git("config","remote.origin.promisor","true")
  git("config","remote.origin.partialclonefilter","blob:none")
  eq(require("code_outline").permalink(1,1),expected)
  git("config","codeoutline.id","team/core")
  eq(require("code_outline").permalink(1,1),expected:gsub("https://github.com/torvalds/linux","co-git://team/core"))
  local co=require("code_outline")
  local range={start={line=0,character=2},["end"]={line=2,character=0}}
  local list=co.locations({{uri=vim.uri_from_fname(file),range=range},
    {targetUri=vim.uri_from_fname(main),targetRange=range},{uri="untitled:missing",range=range}})
  eq(#list,2);eq(list[1].lnum,1);eq(list[2].end_lnum,2)
  vim.g.code_outline_dir=repo
  vim.fn.writefile({"{}"},repo.."/index.json")
  vim.cmd("1CodeOutlineRelationStart")
  vim.fn.setqflist({{filename=file,lnum=2},{filename=main,lnum=1}})
  vim.cmd("CodeOutlineCandidates quickfix de")
  local deliveries=vim.fn.glob(repo.."/relation-*.json",false,true)
  eq(#deliveries,1)
  local batch=vim.json.decode(vim.fn.readfile(deliveries[1])[1])
  eq(batch.items[1].role,"definition");eq(batch.items[2].role,"evidence")
  vim.fn.bufload(vim.fn.bufnr(file))
  vim.fn.setbufline(vim.fn.bufnr(file),1,"unsaved")
  vim.cmd("CodeOutlineCandidates quickfix d-")
  eq(#vim.fn.glob(repo.."/relation-*.json",false,true),1)
  print("GitHub and internal permalink tests passed")
end
local ok,err=xpcall(test,debug.traceback)
vim.fn.delete(repo,"rf")
if not ok then error(err) end
