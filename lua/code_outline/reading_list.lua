local api = vim.api
local M = {}
function M.open(s, prefixes)
  local file = api.nvim_buf_get_name(0)
  local width = math.min(108, vim.o.columns - 4)
  local height = math.min(math.floor(vim.o.lines * 0.72), math.max(#s.items, 3))
  local receipts = s.round.format==2 and require("code_outline.records").load().receipts or require("code_outline.reading_store").receipts(s)
  local buf = api.nvim_create_buf(false, true)
  vim.bo[buf].bufhidden = "wipe"
  local win = api.nvim_open_win(buf, true, {
    relative="editor", row=math.floor((vim.o.lines-height-2)/2), col=math.floor((vim.o.columns-width-2)/2),
    width=width, height=height, border="rounded", style="minimal",
    title=" " .. s.round.title .. " · " .. s.count .. " 条 · ? " .. s.questions ..
      (s.token and "  e编辑 d撤回 u恢复 r关联 " or "  只读 "),
    footer=" /搜索 f文件 ?疑问 !重点 x撤回 a全部  ↵定位  q关闭 ",
  })
  vim.wo[win].wrap = false
  local items, kind, query, localOnly, withdrawn
  local function render()
    if not api.nvim_win_is_valid(win) then return end
    items = {}
    local lines = {}
    for _, item in ipairs(s.items) do
      if item.withdrawn == (withdrawn or false)
        and (not localOnly or item.file == file) and (not kind or item.kind == kind)
        and (not query or (item.text .. " " .. item.file):lower():find(query, 1, true)) then
        local path = vim.fn.fnamemodify(item.file, ":~:.")
        local label = receipts[item.id] and "✓" or item.reason and "待定位" or "✎"
        local range = item.start .. (item.start == item["end"] and "" or "–" .. item["end"])
        local text = item.text:gsub("[\r\n]+", " ")
        table.insert(lines, ("%4d  %s %s%s  ·  %s:%s"):format(item.seq, label, prefixes[item.kind], text, path, range))
        table.insert(items, item)
      end
    end
    vim.bo[buf].modifiable = true
    api.nvim_buf_set_lines(buf, 0, -1, false, #lines == 0 and {" 无匹配项 · a 显示全部"} or lines)
    vim.bo[buf].modifiable = false
  end
  local function map(key, fn) vim.keymap.set("n", key, fn, {buffer=buf, silent=true, nowait=true}) end
  local function close() api.nvim_win_close(win, true) end
  map("q", close)
  map("<Esc>", close)
  map("a", function() kind, query, localOnly, withdrawn = nil, nil, false, false; render() end)
  map("f", function() localOnly = not localOnly; render() end)
  map("x", function() withdrawn = not withdrawn; render() end)
  map("?", function() kind = kind ~= "question" and "question" or nil; render() end)
  map("!", function() kind = kind ~= "important" and "important" or nil; render() end)
  map("/", function()
    vim.ui.input({prompt="筛选 ", default=query}, function(value)
      if value then query = value:lower(); render() end
    end)
  end)
  for _, key in ipairs({"<CR>", "e", "d", "u", "r"}) do
    map(key, function()
      local item = items[vim.fn.line(".")]
      if not item then return end
      close()
      if key == "<CR>" then
        local ok, err = pcall(require("code_outline.reading_source").jump, item)
        if not ok then vim.notify(tostring(err), vim.log.levels.WARN) end
      else require("code_outline.reading").revise(item, key) end
    end)
  end
  render()
end
return M
