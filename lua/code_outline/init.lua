-- GitHub line permalinks for Neovim 0.10+. All lookups are local.
local M = {}
local options = {}
local mapped_key
local local_script = vim.fn.fnamemodify(vim.fn.resolve(debug.getinfo(1, "S").source:sub(2)), ":h:h:h") .. "/editors/code-outline-local.vim"

local function fail(message)
  error(message, 0)
end

local function git(dir, args, message)
  local cmd = vim.list_extend({ "git", "--no-replace-objects", "-C", dir }, args)
  local result = vim.system(cmd, { text = true }):wait(5000)
  if result.code ~= 0 then
    fail(message)
  end
  return result.stdout
end

local function github(url)
  local path = url:match("^https?://github%.com/(.+)$")
    or url:match("^git@github%.com:(.+)$")
    or url:match("^ssh://git@github%.com/(.+)$")
    or url:match("^ssh://git@ssh%.github%.com:443/(.+)$")
    or url:match("^git://github%.com/(.+)$")
  if not path then return end
  path = path:gsub("/$", ""):gsub("%.git$", "")
  local owner, repo = path:match("^([%w_.%-]+)/([%w_.%-]+)$")
  if owner and owner ~= "." and owner ~= ".." and repo ~= "." and repo ~= ".." then
    return owner .. "/" .. repo
  end
end

local function repository(dir, requested, path, sha)
  local output = git(dir, { "remote", "-v" }, "无法读取 Git 远端。")
  local remotes = {}
  for line in output:gmatch("[^\n]+") do
    local name, url = line:match("^(%S+)%s+(.+) %(fetch%)")
    if name then remotes[name] = github(url) end
  end
  if requested then
    return remotes[requested] or fail("指定的远端不存在或不是 GitHub 仓库。")
  end
  if remotes.origin or remotes.upstream then
    return remotes.origin or remotes.upstream
  end
  local names = vim.tbl_keys(remotes)
  if #names == 0 then fail("未找到指向 github.com 的 GitHub 远端。") end
  -- Multiple aliases of one repository should produce the same URL for every
  -- command, including candidates resolved without opening their buffers.
  table.sort(names)
  local unique = {}
  for _, name in ipairs(names) do
    local repo = remotes[name]
    unique[repo:lower()] = unique[repo:lower()] or repo
  end
  local repos = vim.tbl_values(unique)
  if #repos == 1 then return repos[1] end
  -- The bridge is optional. Missing or unreadable snapshots cannot break ties.
  if (vim.b.code_outline_dir or vim.g.code_outline_dir or "") ~= "" then
    local ok, repo = pcall(vim.fn.CodeOutlineIndexedRepo, repos, path, sha)
    if ok and repo ~= "" then return repo end
  end
  fail("存在多个 GitHub 远端，请用 :let b:code_outline_remote = '远端名' 指定。\n可选 " .. table.concat(names, "、"))
end

local function encode(path)
  return (path:gsub("[^%w%-%._~/]", function(byte)
    return ("%%%02X"):format(byte:byte())
  end))
end

local function committed_file(file, remote)
  file = vim.uv.fs_realpath(file) or fail("当前文件不存在。")
  local dir = vim.fs.dirname(file)
  local head = git(dir, { "rev-parse", "--show-prefix", "HEAD" }, "当前文件不在已有提交的 Git 仓库中。")
  local prefix, sha = head:match("^([^\n]*)\n(%x+)\n?$")
  if not sha or #sha ~= 40 then fail("未找到 40 位 Git 提交 SHA。") end
  local path = prefix .. vim.fs.basename(file)
  local encoded = encode(path)
  local id = vim.system({ "git", "-C", dir, "config", "--local", "--get", "codeoutline.id" }, { text = true }):wait(5000)
  local base
  if id.code == 1 then
    base = "https://github.com/" .. repository(dir, remote or options.remote or vim.g.code_outline_remote, encoded, sha)
  else
    local name = vim.trim(id.stdout or "")
    if id.code ~= 0 or not name:match("^[%w_.%-]+/[%w_.%-]+$") or not github("https://github.com/" .. name) then
      fail("请检查 codeoutline.id。")
    end
    base = "co-git://" .. name:lower()
  end
  local result = vim.system({"git","--no-replace-objects","-C",dir,"cat-file","blob",sha..":"..path},
    {env={GIT_NO_LAZY_FETCH="1",GIT_ALLOW_PROTOCOL=""}}):wait(5000)
  if result.code ~= 0 then fail("当前文件未包含在 HEAD 提交中或缺少本地对象。") end
  -- The buffer can still match HEAD after an external edit to the working tree.
  local fd = assert(io.open(file, "rb"))
  local data = fd:read("*a")
  fd:close()
  if data ~= result.stdout then fail("磁盘文件与 HEAD 不一致") end
  return base .. "/blob/" .. sha .. "/" .. encoded, data
end

local function line_link(url, first, last)
  return url .. "#L" .. first .. (last == first and "" or "-L" .. last)
end

-- Validate against the exact object referenced by the URL, not the working
-- tree or the index. This also handles staged changes and detached HEAD.
function M.permalink(first, last, remote, action)
  local file = vim.api.nvim_buf_get_name(0)
  if vim.bo.buftype ~= "" or file == "" then fail("请在源码文件中执行。") end
  if vim.bo.modified then fail("缓冲区有未保存的修改，无法保证行号准确。") end
  local real = vim.uv.fs_realpath(file) or fail("当前文件不存在。")
  local home = vim.env.CARGO_HOME
  local registry = vim.uv.fs_realpath((home and home ~= "" and home or vim.fn.expand("~/.cargo")) .. "/registry/src")
  local cargo = registry and real:sub(1,#registry+1) == registry.."/" and real:match("%.rs$")
  local url, data, raw
  if cargo then
    if remote then fail("Cargo 缓存不支持指定远端，请使用固定分析版本或 !。") end
    if action ~= "choose" and action ~= "current" then fail("请使用显式的复制、打开或归档命令。") end
    local fd = assert(io.open(real, "rb"))
    raw = fd:read("*a")
    fd:close()
    data = raw
  else
    if vim.fn.executable("git") ~= 1 then fail("找不到 Git。") end
    url, data = committed_file(file, remote or vim.b.code_outline_remote)
  end
  data = data:gsub("\r\n","\n")
  first = first or vim.api.nvim_win_get_cursor(0)[1]
  last = last or first
  if first > last then first, last = last, first end
  if data == "" or first < 1 or last > vim.api.nvim_buf_line_count(0) then
    fail("所选行不在已提交的文件中。")
  end
  local buffer = table.concat(vim.api.nvim_buf_get_lines(0, 0, -1, true), "\n")
  if vim.bo.bomb then data = data:gsub("^\239\187\191", "") end
  if buffer ~= data:gsub("\n$", "") or vim.bo.endofline ~= (data:sub(-1) == "\n") then
    fail(cargo and "缓冲区与 Cargo 缓存不一致。" or "当前文件与 HEAD 不一致，无法保证行号准确。")
  end
  if cargo then return require("code_outline.rust_upstream").resolve(real,raw,first,last,action=="current") end
  return line_link(url, first, last)
end

-- Resolve disk locations without visiting the buffer. Vimscript also checks
-- every loaded alias of this path before preview and before delivery.
function M.file_link(file, first, last, remote)
  local url, data = committed_file(file, remote ~= "" and remote or nil)
  local _, lines = data:gsub("\n","")
  if data ~= "" and data:sub(-1) ~= "\n" then lines = lines + 1 end
  if first < 1 or last < first or last > lines then fail("范围无效") end
  return line_link(url, first, last)
end

function M.locations(results)
  local rows = {}
  if results.uri or results.targetUri then results={results} end
  for _, item in ipairs(results) do
    local uri, r = item.targetUri or item.uri, item.targetRange or item.targetSelectionRange or item.range
    if uri and uri:match("^file:///") and r and r.start and r["end"] then
      local a,b = r.start,r["end"]
      if type(a.line)=="number" and type(b.line)=="number" and type(a.character)=="number" and type(b.character)=="number" and
          a.line >= 0 and a.character >= 0 and b.character >= 0 and
          (b.line > a.line or (b.line == a.line and b.character >= a.character)) then
        table.insert(rows,{filename=vim.uri_to_fname(uri),lnum=a.line+1,
          end_lnum=b.line+((b.character==0 and b.line>a.line) and 0 or 1)})
      else vim.notify("跳过无效 LSP 范围") end
    else vim.notify("跳过非本地或无效 LSP 位置") end
  end
  return rows
end

function M.lsp_locations(kind)
  local method="textDocument/"..kind
  local rows={}
  for _,client in ipairs(vim.lsp.get_clients({bufnr=0,method=method})) do
    local params=vim.lsp.util.make_position_params(0,client.offset_encoding)
    local result
    if vim.fn.has("nvim-0.11")==1 then result=client:request_sync(method,params,4000,0)
    else result=client.request_sync(method,params,4000,0) end
    if result and type(result.result)=="table" then vim.list_extend(rows,M.locations(result.result)) end
  end
  if #rows==0 then vim.notify("没有可用的 LSP 结果，可用 quickfix 或手选") end
  return rows
end

local function execute(args, open)
  local remote = args.args ~= "" and args.args or nil
  local ok, url = pcall(M.permalink, args.line1, args.line2, remote, args.bang and "current" or "choose")
  if not ok then
    vim.notify(url, vim.log.levels.WARN, { title = "Code Outline" })
    return
  end
  if open and not url:match("^co%-git://") then
    local _, err = vim.ui.open(url)
    if err then vim.notify(tostring(err), vim.log.levels.ERROR) end
    return
  end
  if vim.fn.has("clipboard") == 1 then
    local copied, result = pcall(vim.fn.setreg, "+", url, "v")
    if copied and result == 0 then
      vim.notify("已复制 " .. url)
      return
    end
  end
  vim.fn.setreg('"', url, "v")
  vim.notify("系统剪贴板不可用，已写入无名寄存器 " .. url, vim.log.levels.WARN)
end

-- Obsidian owns both the index and the write. A URI can only open a preview.
function M.note(mode, first, last, note, current)
  if mode == "preview" and (vim.b.code_outline_dir or vim.g.code_outline_dir or "") ~= "" then
    local ok, err = pcall(vim.fn.CodeOutlineLocalPreview, first, last, current and 1 or 0)
    if not ok then
      local message = tostring(err):gsub("^.-Code Outline: ", "")
      vim.notify(message, vim.log.levels.WARN, { title = "Code Outline" })
    end
    return
  end
  local action = mode=="record" and (current and "current" or "choose") or "current"
  local ok, link, origin = pcall(M.permalink, first, last, nil, action)
  if not ok then
    vim.notify(link, vim.log.levels.WARN)
    return
  end
  local escape = function(s) return (encode(s):gsub("/", "%%2F")) end
  local vault = options.vault or vim.g.code_outline_vault
  local uri = "obsidian://code-outline?mode=" .. escape(mode) .. "&url=" .. escape(link)
  if origin and mode=="record" then
    uri = uri .. "&dependency=" .. escape(origin.dependency) .. "&upstream=" .. (origin.upstream and "1" or "0")
  end
  if vault and vault ~= "" then uri = uri .. "&vault=" .. escape(vault) end
  if note and note ~= "" then uri = uri .. "&note=" .. escape(note) end
  local _, err = vim.ui.open(uri)
  if err then vim.notify(tostring(err), vim.log.levels.ERROR) end
end

function M.open_note(path)
  local uri = "obsidian://open?file=" .. encode(path):gsub("/", "%%2F")
  local vault = options.vault or vim.g.code_outline_vault
  if vault and vault ~= "" then uri = uri .. "&vault=" .. encode(vault):gsub("/", "%%2F") end
  local _, err = vim.ui.open(uri)
  if err then vim.notify(tostring(err), vim.log.levels.ERROR) end
end

function M.quick(dir, link)
  local buf = vim.api.nvim_create_buf(false, true)
  vim.bo[buf].bufhidden = "wipe"
  local win = vim.api.nvim_open_win(buf, true, {
    relative = "cursor", row = 1, col = 0, width = math.min(64, vim.o.columns - 4), height = 1,
    border = "rounded", title = " 简注 · Enter 保存 · Esc 取消 ", style = "minimal",
  })
  local function close()
    vim.cmd.stopinsert()
    vim.api.nvim_win_close(win, true)
  end
  vim.keymap.set({ "n", "i" }, "<Esc>", close, {buffer = buf})
  vim.keymap.set({ "n", "i" }, "<CR>", function()
    local note = table.concat(vim.api.nvim_buf_get_lines(buf, 0, -1, false), " ")
    local ok, result = pcall(vim.fn.CodeOutlineEnqueue, dir, link, note)
    if not ok then vim.notify(tostring(result), vim.log.levels.WARN)
    elseif result == 1 then close() end
  end, {buffer = buf})
  vim.cmd.startinsert()
end

function M.setup(opts)
  options = opts or {}
  if options.local_dir then vim.g.code_outline_dir = options.local_dir end
  if options.session then vim.g.code_outline_session = options.session end
  if options.local_keys == false then vim.g.code_outline_keys = 0 end
  vim.cmd.source(vim.fn.fnameescape(local_script))
  for suffix, mode in pairs({
    Jump="jump", Find="find", Preview="preview", Function="function", File="file",
    References="references", Link="copy", Record="record",
  }) do
    vim.api.nvim_create_user_command("CodeOutline" .. suffix, function(args)
      M.note(mode, args.line1, args.line2, args.args, args.bang)
    end, { range = true, bang = mode == "record" or mode == "preview", nargs = mode == "record" and "*" or 0, force = true })
  end
  for _, name in ipairs({ "CodeOutlineCopy", "CodeOutlineOpen" }) do
    local open = name == "CodeOutlineOpen"
    vim.api.nvim_create_user_command(name, function(args) execute(args, open) end, {
      range = true, bang = true, nargs = "?", force = true,
      desc = (open and "打开" or "复制") .. " GitHub Permalink",
    })
  end
  require("code_outline.annotations").setup(options)
  if mapped_key then
    for _, mode in ipairs({ "n", "x" }) do pcall(vim.keymap.del, mode, mapped_key) end
  end
  mapped_key = options.key
  if mapped_key == nil then mapped_key = "<leader>gy" end
  if mapped_key then
    local map = { silent = true, desc = "复制 GitHub Permalink" }
    vim.keymap.set("n", mapped_key, "<Cmd>CodeOutlineCopy<CR>", map)
    vim.keymap.set("x", mapped_key, ":CodeOutlineCopy<CR>", map)
  end
end

return M
