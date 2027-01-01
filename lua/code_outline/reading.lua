local M = {}
local api = vim.api
local store = require("code_outline.reading_store")
local records = require("code_outline.records")
local source = require("code_outline.reading_source")
local sessions, pending = {}, {}
local labels = {active="阅读中", paused="已暂停", finished="已结束"}
local prefixes = {note="", question="? ", important="! "}
local function root()
  return assert(store.root(), "请将 local_dir 设为 Obsidian 复制的本机联动目录。")
end

local function rounds(dir)
  local all=records.rounds()
  vim.list_extend(all,store.rounds(dir))
  table.sort(all,function(a,b)return a.updatedAt>b.updatedAt end)
  return all
end
local function backend(r) return r.format==2 and records or store end
local function current()
  local dir = store.root()
  if not dir then return end
  if sessions[dir] == nil then
    local rounds = rounds(dir)
    local r = rounds[1]
    for _, candidate in ipairs(rounds) do
      if candidate.status ~= "finished" then r = candidate; break end
    end
    sessions[dir] = false
    if r then
      local ok, s = pcall(backend(r).open, dir, r)
      if ok then sessions[dir] = s else vim.notify(tostring(s), vim.log.levels.WARN) end
    end
  end
  return sessions[dir]
end

function M.status()
  local s = sessions[store.root()]
  if not s then return "" end
  local state = s.round.status == "active" and not s.token and "待恢复" or labels[s.round.status]
  return "  " .. state .. " · " .. s.round.title .. " · " .. s.count .. " 条 "
end

function M.stamp()
  local s = current()
  local stamp = require("code_outline.annotations").stamp
  if s and s.round.format==2 then return source.stamp()..records.stamp() end
  if s and not s.token then
    local ok, nextSession = pcall(store.sync, s)
    sessions[s.root] = ok and nextSession or false
    if not ok then vim.notify(tostring(nextSession), vim.log.levels.WARN) end
    s = sessions[s.root]
  end
  return source.stamp() .. (store.root() and records.stamp() or "") .. (s and s.round.id .. s.round.updatedAt .. stamp(s.path .. "/receipts.json") or "")
end

local function group(link)
  local s = current()
  if not s or s.round.format==2 then return end
  return s.files[link:match("^[^#]+")], s
end

function M.summary(link, indexTime, line)
  local file, s = group(link)
  local rows = require("code_outline.library").summary(link,line)
  if not file then return rows end
  local receipts = store.receipts(s)
  local function collect(n, items)
    for _, item in ipairs(items) do
      local receipt = receipts[item.id]
      local waiting = receipt and (indexTime or 0) < receipt.writtenAt
      if not item.withdrawn and (not receipt or waiting) then
        local row = rows[n]
        if not row then
          row = {line=n, status="reading", span=-2, count=0,
            text=waiting and "已写入，等待刷新" or prefixes[item.kind] .. item.text}
          rows[n] = row
        end
        row.count = row.count + 1
      end
    end
  end
  if line then collect(line, file.starts[line] or {})
  else for n, items in pairs(file.starts) do collect(n, items) end end
  return rows
end

function M.details(data)
  local rows = require("code_outline.library").details(data)
  local file, s = group(data.link)
  if not file then return rows end
  local receipts = store.receipts(s)
  for _, item in ipairs(file.items) do
    if item.start <= data.last and item["end"] >= data.first then
      local receipt = receipts[item.id]
      if not receipt or data.indexTime < receipt.writtenAt then
        table.insert(rows, {item=item, text=prefixes[item.kind] .. item.text, editable=s.token ~= nil,
          label=item.withdrawn and "已撤回" or receipt and "已写入，等待刷新" or s.round.title})
      end
    end
  end
  return rows
end

local function refresh(s)
  sessions[s.root] = s
  vim.cmd.redrawstatus()
  if vim.bo.buftype == "" then vim.cmd("silent CodeOutlineRefresh") end
end

local function last(s)
  for i=#s.items,1,-1 do if not s.items[i].withdrawn then return s.items[i] end end
end

local function resume(s)
  backend(s.round).resume(s)
  refresh(s)
  local item = last(s)
  vim.notify(M.status() .. " · " .. s.questions .. " 个疑问" ..
    (item and " · " .. item.file .. ":" .. item.start .. " · :CodeOutlineRead last" or ""))
end

local function start(title,structured)
  local dir = root()
  local s = current()
  assert(not s or not s.token, "请先暂停或结束当前轮次。")
  if title == "" then
    local project = vim.fs.root(0, ".git") or vim.fn.getcwd()
    title = vim.fs.basename(project) .. os.date(" %m-%d %H:%M")
  end
  if structured and not records.enabled() then
    vim.notify("已启用本机 v2 阅读稿，请更新 Obsidian 插件并开启联动后审核。")
  end
  s = ((structured or records.enabled()) and records or store).create(dir,title)
  refresh(s)
  return s
end

local function writer(structured)
  local s = current()
  if s and s.token then return s end
  if s and s.round.status ~= "finished" then
    local choice = vim.fn.confirm("「" .. s.round.title .. "」 · " .. s.count .. " 条",
      "继续(&R)\n新开一轮(&N)\n取消(&C)", 1)
    if choice == 1 then resume(s); return s end
    if choice ~= 2 then return end
  end
  return start("",structured)
end

local function parse(text)
  if not text or vim.trim(text) == "" then return end
  text = vim.trim(text)
  local kind = "note"
  for sign, name in pairs({["?"]="question", ["？"]="question", ["!"]="important", ["！"]="important"}) do
    if text:sub(1,#sign+1) == sign .. " " then
      kind, text = name, vim.trim(text:sub(#sign+2))
      break
    end
  end
  if text ~= "" then return {kind=kind, text=text} end
end

local function persist(s, old, change)
  local ok, item
  if s.round.format==2 then ok,item=pcall(records.save,s,records.quick(change))
  else ok,item=pcall(store.save, s, old, change) end
  if not ok then
    pending[s.root] = {session=s, old=old, change=change}
    error(tostring(item) .. " · 输入已保留，修复后执行 :CodeOutlineRead retry。", 0)
  end
  pending[s.root] = nil
  if item.record then require("code_outline.browse").refresh() end
  vim.cmd.redrawstatus()
  if item.reason then
    if vim.bo.buftype == "" then vim.cmd("silent CodeOutlineRefresh") end
    vim.notify("已保存至本机 · 待定位 · " .. item.reason, vim.log.levels.WARN)
  elseif vim.bo.buftype == "" then
    require("code_outline.annotations").update(store.key(item), item.start)
  end
end

local function safe(action)
  return function(...)
    local ok, err = pcall(action, ...)
    if not ok then vim.notify(tostring(err), vim.log.levels.WARN) end
  end
end

local function annotate(args)
  local dir = root()
  assert(not pending[dir], "上次输入仍待保存，请先执行 :CodeOutlineRead retry。")
  local buf, tick = api.nvim_get_current_buf(), api.nvim_buf_get_changedtick(0)
  assert(vim.bo.buftype == "" and api.nvim_buf_get_name(0) ~= "", "请在源码文件中批注。")
  local save = safe(function(value)
    local change = parse(value)
    if not change then return end
    assert(dir == root() and buf == api.nvim_get_current_buf() and tick == api.nvim_buf_get_changedtick(0),
      "位置已变化，请重新批注。")
    local location = source.capture(args.line1, args.line2, args.bang)
    if not location then return end
    local draft = vim.tbl_extend("force", change, location)
    local ok, s = pcall(writer)
    if not ok then
      pending[dir] = {change=draft}
      error(tostring(s) .. " · 已保留输入，请用 :CodeOutlineRead retry 重试。", 0)
    end
    if s then persist(s, nil, draft) end
  end)
  if args.args ~= "" then save(args.args);return end
  local expand=false
  local mapped=vim.fn.maparg("<C-G>","c")==""
  local function clear()
    if mapped then pcall(vim.keymap.del,"c","<C-G>",{buffer=buf}) end
  end
  if mapped then vim.keymap.set("c","<C-G>",function() expand=true;return "<CR>" end,{buffer=buf,expr=true}) end
  local ok,err=pcall(vim.ui.input,{prompt="✎ "},safe(function(text)
    clear()
    if expand and buf==api.nvim_get_current_buf() and tick==api.nvim_buf_get_changedtick(buf) then
      local loc=source.capture(args.line1,args.line2,args.bang)
      if loc then
        local draft=records.quick(vim.tbl_extend("force",parse(text) or {kind="note",text=""},loc))
        require("code_outline.edit").open(draft)
      end
    else save(text) end
  end))
  clear()
  if not ok then error(err) end
end

M.revise = safe(function(item, action)
  if item.record or item.formal then return require("code_outline.edit").action(item,action) end
  local s = current()
  assert(s and s.round.id == item.roundId and s.token, "本轮只读，请先恢复。")
  assert(not pending[s.root], "上次输入仍待保存，请先执行 :CodeOutlineRead retry。")
  if action == "e" then
    vim.ui.input({prompt="✎ ", default=prefixes[item.kind] .. item.text}, safe(function(text)
      local change = parse(text)
      if change then persist(s, item, change) end
    end))
  elseif action == "r" then
    assert(not item.url, "仅可核对待定位项。")
    local line = vim.fn.line(".")
    local loc = source.capture(line, line + item["end"] - item.start, false)
    if not loc then return end
    assert(loc.url, loc.reason)
    if vim.fn.confirm(item.text .. "\n关联到 " .. loc.url .. "？", "关联(&Y)\n取消(&N)", 2) == 1 then
      persist(s, item, loc)
    end
  elseif item.withdrawn ~= (action == "d") then
    persist(s, item, {withdrawn=action == "d"})
  end
end)

local function command(args)
  local dir = root()
  local op, title = args.args:match("^(%S*)%s*(.*)")
  local s = current()
  if op == "retry" then
    local retry = assert(pending[dir], "没有需要重试的批注。")
    local target = retry.session or writer()
    if target then persist(target, retry.old, retry.change) end
    return
  end
  assert(not pending[dir], "上次输入仍待保存，请先执行 :CodeOutlineRead retry。")
  if op == "start" then start(vim.trim(title)); return end
  assert(s or op == "rounds", "还没有阅读轮次。请用 :CodeOutlineRead start 或直接批注。")
  if op == "pause" or op == "finish" then
    backend(s.round).stop(s, op == "pause" and "paused" or "finished")
    refresh(s)
    vim.notify(s.count .. " 条已保存至本机，" .. (op == "pause" and "已暂停" or "等待整理"))
  elseif op == "resume" then resume(s)
  elseif op == "last" then source.jump(last(s))
  elseif op == "rounds" then
    assert(not s or not s.token, "请先暂停或结束当前轮次。")
    vim.ui.select(rounds(dir), {
      prompt="查看阅读轮次", format_item=function(r)
        return labels[r.status] .. " · " .. r.title .. os.date(" · %m-%d %H:%M", math.floor(r.updatedAt/1000))
      end,
    }, safe(function(r)
      if r and dir == root() then refresh(backend(r).open(dir, r)); vim.notify(M.status()) end
    end))
  elseif op == "list" or op == "" then
    require("code_outline.reading_list").open(s, prefixes)
  else error("请使用 start、pause、resume、finish、list、last、rounds 或 retry。", 0) end
end

function M.publish(value,action)
  local s=writer(true)
  assert(s,"已取消保存")
  local item=records.save(s,value,action)
  vim.cmd.redrawstatus()
  require("code_outline.browse").refresh(item.id)
  local change=records.load().change
  require("code_outline.annotations").refresh(item,change and change.old)
  return item
end
M.safe=safe
function M.setup(options)
  require("code_outline.backup").setup()
  require("code_outline.edit").setup(options)
  require("code_outline.browse").setup(options)
  api.nvim_create_user_command("CodeOutlineRead", safe(command), {nargs="*", complete=function()
    return {"start", "pause", "resume", "finish", "list", "last", "rounds", "retry"}
  end})
  api.nvim_create_user_command("CodeOutlineAnnotate", safe(annotate), {range=true, bang=true, nargs="*"})
  local group = api.nvim_create_augroup("CodeOutlineReading", {clear=true})
  api.nvim_create_autocmd("VimLeavePre", {group=group, callback=function()
    for _, s in pairs(sessions) do pcall(store.release, s) end
  end})
  local part = "%{v:lua.require'code_outline.reading'.status()}"
  local function statusline()
    if not store.root() or vim.bo.buftype ~= "" then return end
    local status = vim.wo.statusline
    if status == "" then status = vim.go.statusline end
    if status == "" then status = "%f %h%m%r%=%l,%c %P" end
    if not status:find(part, 1, true) and not status:match("^%%!") then vim.wo.statusline = status .. part end
  end
  if options.reading_status ~= false then
    statusline()
    api.nvim_create_autocmd({"BufWinEnter", "WinEnter"}, {group=group, callback=statusline})
  end
end

return M
