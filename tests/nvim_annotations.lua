-- Run from the project root with nvim --headless -u NONE -i NONE -n -l tests/nvim_annotations.lua
local api = vim.api
local repo = vim.fn.tempname() .. " note UI"
local file = repo .. "/demo.rs"
local opened, copied
vim.ui.open = function(uri) opened = uri; return {} end
local function copy(lines) copied = lines[1] end
local function paste() return { { copied or "" }, "v" } end
vim.g.clipboard = {
  name = "test", copy = { ["+"] = copy, ["*"] = copy },
  paste = { ["+"] = paste, ["*"] = paste }, cache_enabled = 0,
}
vim.g.mapleader = ","
vim.opt.rtp:prepend(vim.fn.getcwd())

local function git(...)
  local result = vim.system({ "git", "-C", repo, ... }, { text = true }):wait()
  assert(result.code == 0, result.stderr)
  return vim.trim(result.stdout)
end
local function commit()
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false",
    "-c", "core.hooksPath=/dev/null", "commit", "--allow-empty", "-qm", "fixture")
  return git("rev-parse", "HEAD")
end
local function keys(s)
  api.nvim_feedkeys(vim.keycode(s), "xt", false)
end
local function marks()
  return api.nvim_buf_get_extmarks(0, api.nvim_get_namespaces().CodeOutlineAnnotations, 0, -1, { details = true })
end
local function text(chunks)
  local s = ""
  for _, chunk in ipairs(chunks) do s = s .. chunk[1] end
  return s
end
local function contains(s, pattern)
  assert(s:find(pattern, 1, true), s .. " does not contain " .. pattern)
end

local function test()
  vim.fn.mkdir(repo, "p")
  vim.fn.writefile({ "fn read() {", "    fetch();", "    check();", "}", "fn next() {}", "fn old() {}" }, file)
  git("init", "-q")
  git("remote", "add", "origin", "https://github.com/test/kernel")
  local target = repo .. "/lib #.rs"
  vim.fn.writefile({ "fn fetch() {}" }, target)
  git("add", "demo.rs", "lib #.rs")
  local sha = commit()
  local entries = {
    { title = "read()", start = 1, ["end"] = 4, kind = "function", status = "done", sha = sha,
      note = "读取目录文件和权限信息", detail = "## 流程\n\n1. **读取** `inode`\n```rust\nfetch();\n```",
      lines = { ["3"] = "核对权限" }, path = "VFS/文件.md" },
    { title = "下一步", start = 5, ["end"] = 5, kind = "block", status = "doing", sha = sha,
      note = "", detail = "", lines = vim.empty_dict(), path = "VFS/文件.md" },
    { title = "check()", start = 3, ["end"] = 3, kind = "block", status = "question", sha = sha,
      note = "为何重试", detail = string.rep("说明\n", 40), lines = vim.empty_dict(), path = "VFS/权限 & 访问.md" },
    { title = "old()", start = 120, ["end"] = 140, kind = "function", status = "done", sha = string.rep("a", 40),
      note = "历史笔记", detail = "", lines = { ["3"] = "旧行号" }, path = "旧.md" },
  }
  local files = { ["test/kernel/demo.rs"] = entries }
  local function publish()
    local snapshot = { format = 1, updated = 1700000000000, files = files, failed = 0 }
    vim.fn.writefile({ vim.json.encode(snapshot) }, repo .. "/tmp")
    assert(vim.uv.fs_rename(repo .. "/tmp", repo .. "/index.json"))
  end
  publish()
  vim.keymap.set("n", "[n", ":echo 42<CR>")
  local co = require("code_outline")
  co.setup({ local_dir = repo, annotation_width = 9, vault = "测试 & Test" })
  contains(vim.fn.maparg("[n", "n"), "42")
  vim.cmd.edit(vim.fn.fnameescape(file))
  local source = api.nvim_get_current_win()
  local items = marks()
  assert(#items == 3, vim.inspect(items))
  contains(text(items[1][4].virt_text), "// ✓ 读取目录…  📖")
  contains(text(items[2][4].virt_text), "// 核对权限  📖  +1")
  contains(text(items[3][4].virt_text), "◐ 下一步")
  assert(not text(items[3][4].virt_text):find("📖"))
  assert(not vim.bo.modified and git("diff") == "")
  keys(",ct")
  assert(#marks() == 0)
  assert(#vim.fn.sign_getplaced(0, { group = "CodeOutline" })[1].signs == 4)
  keys("]n")
  assert(vim.fn.line(".") == 3)
  vim.cmd("CodeOutlineAnnotations above")
  items = marks()
  assert(items[1][4].virt_lines_above)
  contains(text(items[2][4].virt_lines[1]), "    // 核对权限  📖  +1")
  local detail = entries[3].detail
  entries[3].detail = "   \n\t"
  publish()
  vim.cmd("doautocmd CursorHold")
  contains(text(marks()[2][4].virt_lines[1]), "// 核对权限  +1")
  entries[3].detail = detail
  publish()
  vim.cmd("doautocmd CursorHold")
  keys(",ct,ct")
  assert(marks()[1][4].virt_lines_above)

  keys(",cp")
  local win = api.nvim_get_current_win()
  assert(win ~= source and not vim.bo.modifiable)
  local body = table.concat(api.nvim_buf_get_lines(0, 0, -1, true), "\n")
  contains(body, "L3  核对权限")
  contains(body, "## 流程")
  contains(body, "为何重试")
  assert(not body:find("历史笔记") and not body:find("旧行号"))
  assert(api.nvim_win_get_height(0) < api.nvim_buf_line_count(0))
  keys("<Tab>")
  contains(vim.fn.getline("."), "check()")
  keys("<S-Tab>")
  contains(vim.fn.getline("."), "read()")
  keys("<Tab>jo")
  assert(api.nvim_get_current_win() == source and not api.nvim_win_is_valid(win))
  contains(opened, "obsidian://open?file=VFS%2F")
  contains(vim.uri_decode(opened), "权限 & 访问.md&vault=测试 & Test")
  keys("2GV3G,cp")
  assert(api.nvim_get_current_win() ~= source)
  body = table.concat(api.nvim_buf_get_lines(0, 0, -1, true), "\n")
  assert(not body:find("为何重试"))
  keys("q")
  assert(api.nvim_get_current_win() == source)
  keys("6G,cp")
  contains(vim.fn.getline(1), "历史版本")
  keys("<Esc>")
  assert(api.nvim_get_current_win() == source)
  vim.cmd.CodeOutlineNext()
  assert(vim.fn.line(".") == 1)
  vim.cmd.CodeOutlinePrev()
  assert(vim.fn.line(".") == 5)

  entries[2].title = "新标题"
  publish()
  vim.cmd("doautocmd CursorHold")
  contains(text(marks()[3][4].virt_lines[1]), "新标题")
  commit()
  vim.cmd("doautocmd FocusGained")
  assert(#marks() == 0)
  git("checkout", "-q", "--detach", sha)
  vim.cmd.CodeOutlineRefresh()
  assert(#marks() == 3)
  api.nvim_buf_set_lines(0, 0, 0, false, { "// changed" })
  vim.cmd("doautocmd TextChanged")
  assert(#marks() == 0)
  vim.cmd("edit!")
  assert(#marks() == 3)

  -- A non-GitHub origin and several forks must not block a unique indexed match.
  git("remote", "rename", "origin", "github_upstream")
  git("remote", "add", "origin", "git@example.org:internal/kernel.git")
  git("remote", "add", "other", "git@github.com:Other/kernel.git")
  git("remote", "add", "mirror", "https://github.com/TEST/kernel.git")
  vim.cmd.CodeOutlineRefresh()
  assert(#marks() == 3)
  keys("3G,cp")
  assert(api.nvim_get_current_win() ~= source)
  contains(vim.fn.getline(1), "read()")
  keys("q")
  local base = "https://github.com/test/kernel/blob/" .. sha .. "/"
  local url = base .. "demo.rs#L2-L3"
  local other = url:gsub("test/kernel", "Other/kernel")
  vim.cmd("2,3CodeOutlineCopy")
  assert(copied == url, copied)
  vim.cmd("2,3CodeOutlineOpen")
  assert(opened == url)
  vim.cmd("2,3CodeOutlineCopy other")
  assert(copied == other)
  for cmd, mode in pairs({
    Jump="jump", Find="find", Function="function", File="file",
    References="references", Link="copy", Record="record",
  }) do
    opened = nil
    vim.cmd("2,3CodeOutline" .. cmd)
    contains(opened, "mode=" .. mode .. "&")
    assert(vim.uri_decode(opened:match("&url=([^&]+)")) == url, cmd)
  end
  vim.cmd("2,3CodeOutlineQuickNote check")
  local function deliveries(kind) return vim.fn.glob(repo .. "/" .. kind .. "-*.json", false, true) end
  local function read(path) return vim.json.decode(vim.fn.readfile(path)[1]) end
  assert(read(deliveries("note")[1]).url == url)

  -- Candidates in files without notes use the unique indexed repository.
  local definition = base .. "lib%20%23.rs#L1"
  vim.cmd("2,3CodeOutlineRelationStart")
  vim.fn.setqflist({ { filename = target, lnum = 1 } })
  vim.cmd("CodeOutlineCandidates quickfix d")
  local batch = read(deliveries("relation")[1])
  assert(batch.source == url and batch.items[1].url == definition)
  local locations = co.lsp_locations
  co.lsp_locations = function() return { { filename = target, lnum = 1 } } end
  vim.cmd("CodeOutlineCandidates definition d")
  co.lsp_locations = locations
  assert(#deliveries("relation") == 2)
  for _, path in ipairs(deliveries("relation")) do
    assert(read(path).items[1].url == definition)
  end
  local fork = vim.deepcopy(entries[2])
  fork.title, fork.sha = "分支", string.rep("b", 40)
  files["other/kernel/demo.rs"] = { fork }
  publish()
  vim.cmd("doautocmd CursorHold")
  assert(#marks() == 3, "prefer matching commit over historical fork")
  assert(co.permalink(2, 3) == url)
  fork.sha = sha
  publish()
  vim.cmd("doautocmd CursorHold")
  assert(#marks() == 0, "never pick an arbitrary fork when both match")
  assert(not pcall(co.permalink, 2, 3))
  assert(not pcall(co.file_link, file, 2, 3))
  assert(not pcall(vim.cmd, "2,3CodeOutlineQuickNote ambiguous"))
  assert(#deliveries("note") == 1)
  local notify, warning = vim.notify
  vim.notify = function(message) warning = message end
  keys(",cp")
  vim.notify = notify
  contains(warning, "b:code_outline_remote")
  contains(warning, "github_upstream")
  assert(not warning:find("CodeOutlineLocalPreview") and not warning:find("SNR"))
  vim.b.code_outline_remote = "other"
  assert(co.permalink(2, 3) == other)
  assert(co.permalink(2, 3, "github_upstream") == url)
  vim.cmd("doautocmd CursorHold")
  assert(#marks() == 1)
  contains(text(marks()[1][4].virt_lines[1]), "分支")
  vim.b.code_outline_remote = nil
  files["other/kernel/demo.rs"] = nil
  publish()
  vim.cmd("doautocmd CursorHold")
  assert(#marks() == 3)
  vim.fn.delete(repo .. "/index.json")
  vim.cmd("doautocmd CursorHold")
  assert(#marks() == 0)
  assert(not pcall(co.permalink, 2, 3))
  assert(co.permalink(2, 3, "github_upstream") == url)
  publish()
  vim.g.code_outline_remote = "other"
  co.setup({ local_dir = repo, remote = "github_upstream", annotation_keys = { preview = ",xx", toggle = false } })
  assert(co.permalink(2, 3) == url)
  vim.cmd("2,3CodeOutlineRelationStart")
  vim.cmd("CodeOutlineCandidates quickfix d")
  assert(#deliveries("relation") == 3)
  for _, path in ipairs(deliveries("relation")) do
    local item = read(path)
    assert(item.source == url and item.items[1].url == definition)
  end
  assert(vim.fn.maparg(",ct", "n") == "" and vim.fn.maparg(",cp", "n") == "")
  contains(vim.fn.maparg(",xx", "n"), "CodeOutlinePreview!")
  print("Neovim annotations and detail window checks passed")
end

local ok, err = xpcall(test, debug.traceback)
vim.fn.delete(repo, "rf")
if not ok then error(err) end
