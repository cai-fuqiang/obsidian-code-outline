-- Each item commits independently under the single-writer lease. The
-- maximum persisted sequence survives abrupt exits.
local M = {}
local uv = vim.uv
local function id()
  return (assert(uv.random(16)):gsub(".", function(c) return ("%02x"):format(c:byte()) end))
end

local function now()
  local s, us = uv.gettimeofday()
  return s * 1000 + math.floor(us / 1000)
end

local function valid(value)
  return type(value) == "string" and #value == 32 and value:match("^[a-f0-9]+$")
end

function M.root()
  local dir = vim.b.code_outline_dir or vim.g.code_outline_dir or ""
  local vault = dir:match("([^/\\]+)[/\\]*$")
  if valid(vault) then
    return (vim.env.HOME or uv.os_homedir()) .. "/.local/share/code-outline/reading/" .. vault .. "/rounds"
  end
end

local function read(file)
  local fd=assert(io.open(file,"rb"))
  local data,err=fd:read("*a")
  fd:close()
  assert(data,err)
  return vim.json.decode(data)
end

local function write(file, data, exclusive)
  local tmp = file .. "." .. id() .. ".tmp"
  local raw = vim.json.encode(data)
  local fd = assert(uv.fs_open(tmp, "wx", 384))
  local written, err = uv.fs_write(fd, raw, 0)
  local synced, syncError = uv.fs_fsync(fd)
  local closed, message = uv.fs_close(fd)
  if not closed or not synced or err or written ~= #raw then
    uv.fs_unlink(tmp)
    error(err or syncError or message or "写入不完整", 0)
  end
  local ok, reason = (exclusive and uv.fs_link or uv.fs_rename)(tmp, file)
  if exclusive or not ok then uv.fs_unlink(tmp) end
  if not ok then error(reason, 0) end
end

local function metadata(path)
  local r = read(path .. "/round.json")
  assert(r.format == 1 and valid(r.id) and r.id == vim.fs.basename(path)
    and type(r.title) == "string" and type(r.updatedAt) == "number"
    and (r.status == "active" or r.status == "paused" or r.status == "finished"),
    path .. " · 无效的阅读轮次")
  return r
end

function M.rounds(root)
  local rounds = {}
  if uv.fs_stat(root) then
    for name, kind in vim.fs.dir(root) do
      if kind == "directory" and valid(name) then
        local ok, r = pcall(metadata, root .. "/" .. name)
        if ok then table.insert(rounds, r) else vim.notify(tostring(r), vim.log.levels.WARN) end
      end
    end
  end
  table.sort(rounds, function(a, b) return a.updatedAt > b.updatedAt end)
  return rounds
end

function M.release(s)
  if not s or not s.token then return end
  local file = s.lock or s.path .. "/writer.lock"
  local ok, owner = pcall(read, file)
  if ok and owner.token == s.token then assert(uv.fs_unlink(file)) end
  s.token = nil
end

local function acquire(s)
  local file = s.lock or s.path .. "/writer.lock"
  if uv.fs_stat(file) then
    local owner = read(file)
    if type(owner.pid) ~= "number" or owner.pid <= 0 or not valid(owner.token) then
      error("占用信息损坏，请检查 " .. file, 0)
    end
    local _, _, reason = uv.kill(owner.pid, 0)
    if reason ~= "ESRCH" then error("另一实例正在写入，请只读查看或新开一轮。", 0) end
    if not s.short and vim.fn.confirm("写入进程已退出，恢复「" .. s.round.title .. "」？", "恢复(&Y)\n取消(&N)", 2) ~= 1 then
      error("已取消。", 0)
    end
    -- Serialize stale-owner removal so two recovering readers cannot remove
    -- each other's newly acquired lease.
    local claim = file .. "." .. owner.token
    assert(uv.fs_link(file, claim))
    local ok, err = pcall(function()
      assert(read(file).token == owner.token, "占用已改变")
      assert(uv.fs_unlink(file))
    end)
    uv.fs_unlink(claim)
    if not ok then error(err, 0) end
  end
  local token = id()
  write(file, {pid=vim.fn.getpid(), token=token}, true)
  s.token = token
end

function M.key(item)
  return item.cargoKey or (item.url and item.url:match("^[^#]+"))
end

local function index(s, item)
  local key = M.key(item)
  if key then
    local group = s.files[key] or {items={}, starts={}}
    s.files[key] = group
    group.starts[item.start] = group.starts[item.start] or {}
    table.insert(group.starts[item.start], item)
    table.insert(group.items, item)
  end
end

local function tally(s, item, sign)
  if not item.withdrawn then
    s.count = s.count + sign
    if item.kind == "question" then s.questions = s.questions + sign end
  end
end

local function load(s)
  s.files, s.items, s.count, s.questions, s.seq = {}, {}, 0, 0, 0
  local dir = s.path .. "/items"
  assert((uv.fs_lstat(dir) or {}).type == "directory", "无法打开原稿目录 " .. dir)
  for name, kind in vim.fs.dir(dir) do
    if name:match("%.json$") then
      assert(kind == "file", "无效的批注文件 " .. name)
      local item = read(s.path .. "/items/" .. name)
      assert(valid(item.id) and name == item.id .. ".json" and item.roundId == s.round.id and
        type(item.seq) == "number" and type(item.revision) == "number" and type(item.file) == "string" and
        type(item.text) == "string" and type(item.start) == "number" and type(item["end"]) == "number"
        and item.start > 0 and item.start <= item["end"] and type(item.withdrawn) == "boolean"
        and (item.kind == "note" or item.kind == "question" or item.kind == "important")
        and (not item.url or type(item.url) == "string"),
        "批注损坏，请检查 " .. name)
      table.insert(s.items, item)
    end
  end
  table.sort(s.items, function(a, b) return a.seq < b.seq end)
  for _, item in ipairs(s.items) do
    assert(item.seq > s.seq, "批注序号冲突，请检查 " .. s.path)
    s.seq = item.seq
    index(s, item)
    tally(s, item, 1)
  end
  return s
end

function M.open(root, r)
  local s = {root=root, path=root .. "/" .. r.id, round=r}
  return load(s)
end

-- Obsidian may have finished or cleaned up a read-only round while this
-- instance was idle. Check one small metadata file before reusing the index.
function M.sync(s)
  if s.token then return s end
  local file = s.path .. "/round.json"
  if not uv.fs_stat(file) then return false end
  local stamp = require("code_outline.annotations").stamp(file)
  if s.metadataStamp and stamp ~= s.metadataStamp then
    s = M.open(s.root, metadata(s.path))
  end
  s.metadataStamp = stamp
  return s
end

function M.create(root, title)
  local r = {format=1, id=id(), title=title, createdAt=now(), updatedAt=now(), status="active"}
  local s = {root=root, path=root .. "/" .. r.id, round=r}
  vim.fn.mkdir(s.path .. "/items", "p", 448)
  acquire(s)
  local ok, err = pcall(write, s.path .. "/round.json", r)
  if not ok then M.release(s); error(err, 0) end
  return load(s)
end

local function status(s, value)
  local r = vim.tbl_extend("force", s.round, {status=value, updatedAt=now()})
  write(s.path .. "/round.json", r)
  s.round = r
end

local function reopen(s, value)
  if s.token then return end
  assert(s.round.status ~= "finished", "这一轮已结束，仅供回顾。")
  acquire(s)
  local ok, err = pcall(function()
    s.round = metadata(s.path)
    assert(s.round.status ~= "finished", "这一轮已结束，仅供回顾。")
    load(s)
    status(s, value)
  end)
  if not ok then M.release(s); error(err, 0) end
end

function M.resume(s)
  reopen(s, "active")
end

local function check(s)
  assert(s.token and read(s.path .. "/writer.lock").token == s.token
    and metadata(s.path).status == "active", "本轮只读，请恢复或另开一轮。")
end

function M.stop(s, value)
  if s.token then
    check(s)
    status(s, value)
  else
    reopen(s, value)
  end
  M.release(s)
end

function M.save(s, old, change)
  check(s)
  local item = vim.tbl_extend("force", old or {
    id=id(), roundId=s.round.id, seq=s.seq + 1, revision=0, createdAt=now(), withdrawn=false,
  }, change)
  item.revision, item.updatedAt = item.revision + 1, now()
  if item.url then item.reason = nil end
  write(s.path .. "/items/" .. item.id .. ".json", item)
  -- Existing references in file and line indexes stay valid after edits.
  if old then
    tally(s, old, -1)
    local located = not M.key(old) and M.key(item)
    old.reason = nil
    for k, v in pairs(item) do old[k] = v end
    if located then index(s, old) end
  else
    table.insert(s.items, item)
    s.seq = item.seq
    index(s, item)
  end
  tally(s, item, 1)
  return old or item
end

function M.receipts(s)
  local path = s.path .. "/receipts.json"
  local stamp = require("code_outline.annotations").stamp(path)
  if stamp ~= s.receiptStamp then
    s.receipts = uv.fs_stat(path) and read(path) or {}
    s.receiptStamp = stamp
  end
  return s.receipts
end

M.id, M.now, M.read, M.write, M.acquire, M.valid = id, now, read, write, acquire, valid
return M
