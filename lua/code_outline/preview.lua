-- One scrollable document, with anchors for cycling through overlapping notes.
local M = {}
local api = vim.api
local status = require("code_outline.annotations").status
local ns = api.nvim_create_namespace("CodeOutlinePreview")
local active

local function document(buf, data, width)
  local lines, highlights, sections = {}, {}, {}
  local function add(...)
    local line = ""
    for _, chunk in ipairs({ ... }) do
      local text, group = chunk[1], chunk[2]
      if group and text ~= "" then
        table.insert(highlights, { #lines, #line, #line + #text, group })
      end
      line = line .. text
    end
    table.insert(lines, line)
  end
  local function divider()
    if #lines == 0 then return end
    add({ "  " .. string.rep("─", width - 4), "FloatBorder" })
  end
  local function entry(e, historical)
    divider()
    local section={line=#lines+1,path=e.path}
    if not historical and e.editable and e.url and require("code_outline.reading_store").root() then
      local src=require("code_outline.records").source(e.url)
      section.item=require("code_outline.library").formal(src.repo.."/"..src.path,e)
      section.item.file=section.item.file~="" and section.item.file or data.file
    end
    table.insert(sections,section)
    local icon, label, group = status(historical and "history" or e.status)
    local title = e.title ~= "" and e.title or "未命名笔记"
    local range = "L" .. e.start .. (e.start == e["end"] and "" or "–" .. e["end"])
    local meta = label .. "  ·  " .. range
    local space = width - vim.fn.strdisplaywidth("  " .. icon .. "  " .. title .. meta) - 2
    if space < 2 then
      add({ "  " .. icon .. "  ", group }, { title, "CoTitle" })
      add({ "  " .. meta, "CoMeta" })
    else
      add({ "  " .. icon .. "  ", group }, { title, "CoTitle" },
        { string.rep(" ", space) .. label, group }, { "  ·  " .. range, "CoMeta" })
    end
    if not historical then
      local numbers = {}
      for key in pairs(e.lines) do
        local n = tonumber(key)
        if n and data.first <= n and n <= data.last then table.insert(numbers, n) end
      end
      table.sort(numbers)
      for _, n in ipairs(numbers) do
        if section.item then
          local t=section.item
          local item=require("code_outline.library").formal(t.target.source.repo.."/"..t.target.source.path,e,n)
          item.file=t.file
          table.insert(sections,{line=#lines+1,item=item,path=e.path})
        end
        add({ "  ▎ L" .. n .. "  ", "CoLineNote" }, { e.lines[tostring(n)], "CoSummary" })
      end
    end
    if vim.trim(e.note) ~= "" and e.note ~= title then add({ "  " .. e.note, "CoSummary" }) end
    if vim.trim(e.detail) ~= "" then
      add()
      for _, line in ipairs(vim.split(vim.trim(e.detail), "\n", { plain = true })) do
        add({ "  " .. line:gsub("\r$", "") })
      end
    end
    add()
    add({ "  " .. e.path .. "  ·  " .. e.sha:sub(1, 8), "CoMeta" })
  end

  if data.failed > 0 then add({ "  部分笔记读取失败", "DiagnosticWarn" }) end
  for _, draft in ipairs(data.drafts) do
    divider()
    local item = draft.item
    table.insert(sections, {line=#lines + 1, item=item})
    local range = "L" .. item.start .. (item.start == item["end"] and "" or "–" .. item["end"])
    add({"  ✎ #" .. item.seq .. "  " .. draft.text:gsub("[\r\n]+", " "), item.withdrawn and "CoMeta" or "CoTitle"})
    if item.record then
      local c=item.record.content
      if c.title~="" and c.title~=item.text then add({"  "..c.title,"CoSummary"}) end
      if c.detail~="" then for _,line in ipairs(vim.split(c.detail,"\n",{plain=true})) do add({"  "..line}) end end
    end
    add({"  " .. draft.label .. " · " .. range ..
      (draft.editable and (item.withdrawn and " · u 恢复" or " · e 编辑  d 撤回") or " · 只读"), "CoMeta"})
  end
  -- The bridge already orders entries by range length. Keep this order within
  -- each group, promoting a direct line comment ahead of enclosing scopes.
  for _, direct in ipairs({ true, false }) do
    for _, e in ipairs(data.now) do
      if (e.lines[tostring(data.first)] ~= nil) == direct then entry(e, false) end
    end
  end
  for _, e in ipairs(data.old) do entry(e, true) end
  if #sections == 0 then
    add({ "  该位置暂无记录", "CoMeta" })
  end

  api.nvim_buf_set_lines(buf, 0, -1, false, lines)
  for _, mark in ipairs(highlights) do
    api.nvim_buf_set_extmark(buf, ns, mark[1], mark[2], {
      end_col = mark[3], hl_group = mark[4], priority = 150,
    })
  end
  if not pcall(vim.treesitter.start, buf, "markdown") then vim.bo[buf].syntax = "markdown" end
  return sections
end

function M.open(data)
  if active and api.nvim_win_is_valid(active) then api.nvim_win_close(active, true) end
  local group = api.nvim_create_augroup("CodeOutlinePreview", { clear = true })
  local focus = data.focus == 1
  local source = api.nvim_get_current_buf()
  local width = math.min(82, vim.o.columns - 4)
  local height = math.min(28, math.floor(vim.o.lines * 0.65))
  if width < 12 or height < 2 then
    vim.notify("窗口太小，无法显示笔记")
    return
  end
  local buf = api.nvim_create_buf(false, true)
  vim.bo[buf].bufhidden = "wipe"
  data.file=api.nvim_buf_get_name(0)
  data.drafts = require("code_outline.reading").details(data)
  local now={}
  for _,e in ipairs(require("code_outline.library").overlay(data.now,data.link)) do
    for _,r in ipairs(e.ranges or {e}) do
      if r.start<=data.first and r["end"]>=data.last and (not e.hidden or e.lines[tostring(data.first)]) then
        table.insert(now,e);break
      end
    end
  end
  data.now=now
  local sections = document(buf, data, width)
  vim.bo[buf].modifiable = false

  local title = width >= 33 and (" Code Outline · " .. data.updated .. " ") or " 笔记 "
  if width >= 44 and #sections > 1 then title = title .. "· " .. #sections .. " 条 " end
  local footer = ""
  if focus then
    footer = " q 关闭 "
    if #sections > 0 and width >= 24 then footer = " o 打开笔记   " .. footer end
    if #sections > 1 and width >= 42 then footer = " Tab 切换   " .. footer end
    if width >= 56 then footer = " j/k 滚动   " .. footer end
  end
  local cursor = vim.fn.screenrow() - 1
  local col = math.max(0, math.min(vim.fn.screencol() - 4, vim.o.columns - width - 2))
  local win = api.nvim_open_win(buf, focus, {
    relative = "editor", row = 0, col = col, width = width, height = height,
    border = "rounded", style = "minimal", title = title, footer = footer, footer_pos = "right",
  })
  active = win
  local wo = vim.wo[win]
  wo.wrap, wo.linebreak, wo.breakindent = true, true, true
  wo.conceallevel, wo.concealcursor = 2, "nv"
  wo.foldenable, wo.scrolloff = false, 0
  local bottom = vim.o.lines - vim.o.cmdheight - 1
  height = math.min(height, api.nvim_win_text_height(win, {}).all)
  local below, above = bottom - cursor - 3, cursor - 2
  local row = cursor + 1
  if height > below then
    if math.max(above, below) >= math.min(height, 7) then
      height = math.min(height, math.max(above, below))
      if above >= below then row = cursor - height - 2 end
    else
      row = math.max(0, math.floor((bottom - height - 2) / 2))
    end
  end
  api.nvim_win_set_config(win, { relative = "editor", row = row, col = col, height = height })

  local function close()
    if api.nvim_win_is_valid(win) then api.nvim_win_close(win, true) end
  end
  if not focus then
    api.nvim_create_autocmd({ "CursorMoved", "BufLeave", "InsertEnter", "TextChanged" }, {
      group = group, buffer = source, once = true, callback = close,
    })
    return
  end
  api.nvim_create_autocmd("BufLeave", {
    group = group, buffer = buf, once = true, callback = vim.schedule_wrap(close),
  })
  local function map(key, action)
    vim.keymap.set("n", key, action, { buffer = buf, silent = true, nowait = true })
  end
  map("q", close)
  map("<Esc>", close)
  map("j", "gj")
  map("k", "gk")
  local function current()
    local line = api.nvim_win_get_cursor(win)[1]
    for i = #sections, 1, -1 do
      if sections[i].line <= line then return i end
    end
    return 1
  end
  if #sections > 0 then
    map("o", function()
      local path = sections[current()].path
      if path then close(); require("code_outline").open_note(path) end
    end)
  end
  for _, action in ipairs({"e", "d", "u"}) do
    map(action, function()
      local section = sections[current()]
      if not section or not section.item then return end
      close()
      require("code_outline.reading").revise(section.item, action)
    end)
  end
  if #sections > 1 then
    local function cycle(step)
      local target = sections[(current() - 1 + step) % #sections + 1]
      api.nvim_win_set_cursor(win, { target.line, 0 })
      if api.nvim_buf_line_count(buf) > height then vim.cmd("normal! zt") end
    end
    map("<Tab>", function() cycle(1) end)
    map("<S-Tab>", function() cycle(-1) end)
  end
end

return M
