-- Position checks are delegated to the regular permalink code. Idle checks
-- observe file identities instead of launching Git on each cursor movement.
local M = {}
local api, uv = vim.api, vim.uv
local stamp = require("code_outline.annotations").stamp
local function first(path)
  local f = io.open(path, "r")
  if not f then return "" end
  local text = f:read("*l")
  f:close()
  return text or ""
end

local function absolute(base, path)
  return vim.fs.normalize(path:sub(1,1) == "/" and path or base .. "/" .. path)
end

local function repository(file)
  local git = vim.fs.find(".git", {path=vim.fs.dirname(file), upward=true})[1]
  if not git then return {} end
  local dir = git
  if vim.fn.filereadable(git) == 1 then
    local path = first(git):match("^gitdir: (.+)")
    if path then dir = absolute(vim.fs.dirname(git), path) end
  end
  local common = first(dir .. "/commondir")
  return {dir=dir, common=common == "" and dir or absolute(dir, common), path=git}
end

local function config()
  return (vim.b.code_outline_dir or vim.g.code_outline_dir or "") .. "/rust-upstream.json"
end

function M.stamp()
  local file = api.nvim_buf_get_name(0)
  local refs = vim.b.co_git_refs
  if not refs or refs.file ~= file or (refs.path and refs.git ~= stamp(refs.path)) then
    refs = repository(uv.fs_realpath(file) or file)
    refs.file, refs.git = file, refs.path and stamp(refs.path)
  end
  local parts = {stamp(file), stamp(config())}
  if refs.dir then
    local head = refs.dir .. "/HEAD"
    local identity = stamp(head)
    if refs.head ~= identity then
      refs.head = identity
      refs.ref = first(head):match("^ref: (refs/.+)")
    end
    table.insert(parts, identity)
    table.insert(parts, stamp(refs.common .. "/config"))
    table.insert(parts, stamp(refs.common .. "/packed-refs"))
    if refs.ref then table.insert(parts, stamp(refs.common .. "/" .. refs.ref)) end
  end
  vim.b.co_git_refs = refs
  return table.concat(parts, "|")
end

-- A pinned upstream method can have different coordinates. Render at the
-- original dependency selection only while both package and mapping match.
function M.cargo_key(file, data)
  local rules = vim.fn.filereadable(config()) == 1 and table.concat(vim.fn.readfile(config()), "\n") or ""
  rules = rules:gsub('"generation"%s*:%s*"[^"]+"', "")
  return "cargo:" .. vim.fn.sha256(file .. "\n" .. vim.fn.sha256(data) .. "\n" .. rules)
end

function M.capture(a, b, current)
  local file = api.nvim_buf_get_name(0)
  assert(vim.bo.buftype == "" and file ~= "", "请在源码文件中批注。")
  local location = {file=file, start=a, ["end"]=b}
  local ok, url, origin = pcall(require("code_outline").permalink, a, b, nil, current and "current" or "choose")
  if not ok then
    if url == "已取消。" then return end
    location.reason = tostring(url)
  else
    location.url = url
    if origin then location.cargoKey = origin.cargoKey end
  end
  return location
end

local function object(item)
  local sha, path = item.url:match("/blob/(%x+)/(.-)#L")
  if not sha or #sha ~= 40 then return end
  path = vim.uri_decode(path)
  local file = uv.fs_realpath(item.file) or item.file
  local root = file:sub(1, -#path-1)
  if item.cargoKey then
    if vim.fn.filereadable(config()) == 0 then return end
    root = nil
    for _, rule in ipairs(vim.json.decode(table.concat(vim.fn.readfile(config()), "\n")).rules) do
      if rule.sha == sha and item.url:find("/" .. rule.repo .. "/blob/", 1, true) then root = rule.root end
    end
  elseif file:sub(-#path) ~= path then return end
  if not root then return end
  local result = vim.system({"git","--no-replace-objects","-C",root,"cat-file","blob",sha..":"..path},
    {text=true,env={GIT_NO_LAZY_FETCH="1",GIT_ALLOW_PROTOCOL=""}}):wait(5000)
  if result.code ~= 0 then return end
  return result.stdout, sha
end

-- Syntax suggestions always refer to the pinned blob, including when a
-- previously saved record is reopened from the sidebar on another checkout.
function M.blob(v)
  if not v.source then return end
  local h=v.localHint
  return object({file=h.file,url=v.source.url,cargoKey=h.cargoKey})
end

function M.jump(item)
  if not item then return end
  local line, last = item.start, item["end"]
  local file = item.file
  assert(not item.legacyKey, "历史草稿无本机路径，请在 Obsidian 核对源码。")
  local function position()
    api.nvim_win_set_cursor(0, {math.min(line, api.nvim_buf_line_count(0)), 0})
    vim.cmd("normal! zvzz")
  end
  if vim.fn.filereadable(file) == 1 then
    local buf = vim.fn.bufadd(file)
    vim.fn.bufload(buf)
    local live = not item.url
    if not live then
      local ok, link = pcall(api.nvim_buf_call, buf, function()
        return (require("code_outline").permalink(line, last, nil, "lookup"))
      end)
      local sourceLine=item.target and item.target.line or item.record and item.record.targetRef and item.record.targetRef.line
      live = ok and ((item.cargoKey or item.url) == link or sourceLine and
        item.url:match("^[^#]+")==link:match("^[^#]+"))
    end
    if live then
      if vim.bo.modified and not vim.o.hidden then vim.cmd("split") end
      api.nvim_win_set_buf(0, buf)
      position()
      if not item.url then vim.notify("待定位，仅按记录时的行号跳转，请核对。") end
      return
    end
  end
  if not item.url then error("原文件不可用，批注仍可从列表查看。", 0) end
  local data, sha = object(item)
  assert(data, "无法读取原提交；批注保留在列表中。")
  line = item.target and item.target.line or item.record and item.record.targetRef and item.record.targetRef.line or tonumber(item.url:match("#L(%d+)"))
  vim.cmd("noautocmd new")
  vim.bo.buftype, vim.bo.bufhidden, vim.bo.swapfile, vim.bo.modeline = "nofile", "wipe", false, false
  api.nvim_buf_set_lines(0, 0, -1, false, vim.split(data:gsub("\n$", ""), "\n", {plain=true}))
  vim.bo.readonly, vim.bo.modifiable, vim.bo.modified = true, false, false
  vim.b.code_outline_snapshot, vim.b.code_outline_path = sha, file
  position()
  vim.notify("只读快照 · " .. sha:sub(1,8) .. " · " .. item.text)
end

return M
