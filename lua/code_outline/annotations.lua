-- Use only the entries validated against the current commit by the local bridge.
local M = {}
local api = vim.api
local ns = api.nvim_create_namespace("CodeOutlineAnnotations")
local mode, max_width
local mappings, buffers = {}, {}

function M.stamp(path)
  local stat = vim.uv.fs_stat(path)
  if not stat then return path end
  return table.concat({ path, stat.ino, stat.size, stat.mtime.sec, stat.mtime.nsec }, ":")
end

local states = {
  reading = { "✎", "本轮批注", "DiagnosticHint" },
  done = { "✓", "已理解", "DiagnosticOk" },
  question = { "?", "有疑问", "DiagnosticWarn" },
  doing = { "◐", "分析中", "DiagnosticInfo" },
  review = { "↻", "待复审", "DiagnosticWarn" },
  todo = { "○", "待分析", "Comment" },
  draft = { "○", "待整理", "Comment" },
  supplement = { "+", "待补充", "DiagnosticHint" },
  verify = { "○", "待验证", "DiagnosticWarn" },
  organized = { "✓", "已整理", "DiagnosticOk" },
  history = { "◇", "历史版本", "Special" },
  note = { "●", "笔记", "DiagnosticInfo" },
}

function M.status(key)
  return unpack(states[key] or states.note)
end

local function highlights()
  for name, link in pairs({
    CoComment = "Comment", CoCount = "Special", CoTitle = "Title",
    CoMeta = "Comment", CoSummary = "NormalFloat", CoLineNote = "DiagnosticInfo",
  }) do
    api.nvim_set_hl(0, name, { link = link, default = true })
  end
end

-- Display cells, not byte offsets. Only truncate the virtual copy.
local function truncate(text, budget)
  if vim.fn.strdisplaywidth(text) <= budget then return text end
  local lo, hi = 0, vim.fn.strchars(text, true)
  while lo < hi do
    local mid = math.ceil((lo + hi) / 2)
    if vim.fn.strdisplaywidth(vim.fn.strcharpart(text, 0, mid, true)) < budget then
      lo = mid
    else
      hi = mid - 1
    end
  end
  return vim.fn.strcharpart(text, 0, lo, true) .. "…"
end

local function redraw(line)
  local state = buffers[api.nvim_get_current_buf()]
  if not state then return end
  local rows = line and {[line]=state.rows[line]} or state.rows
  api.nvim_buf_clear_namespace(0, ns, line and line-1 or 0, line or -1)
  local style = vim.b.co_annotation_mode or mode
  if style == "off" or vim.bo.modified then return end
  local width = api.nvim_win_get_width(0) - vim.fn.getwininfo(api.nvim_get_current_win())[1].textoff
  local prefix = vim.bo.commentstring:match("^%s*(%S-)%s*%%s%s*$")
  if not prefix or prefix == "" then prefix = "//" end
  for _, row in pairs(rows) do
    local code = vim.fn.getline(row.line)
    local above = style == "above"
    local start = vim.fn.strdisplaywidth(above and code:match("^%s*") or code)
    local padding = above and start or math.max(2, math.min(48, math.floor(width * 0.49)) - start)
    local icon, _, hl = M.status(row.status)
    -- An explicit line comment has no status of its own.
    local badge = row.span == -1 and "" or icon .. " "
    local book = row.has_detail and "  📖" or ""
    local count = row.count > 1 and ("  +" .. (row.count - 1)) or ""
    local left = string.rep(" ", padding) .. prefix .. " "
    local room = width - (above and 0 or start) - 1
    local available = room - vim.fn.strdisplaywidth(left .. badge .. book .. count)
    local chunks
    if available >= 3 then
      chunks = {
        { left, "CoComment" }, { badge, hl },
        { truncate(row.text, math.min(max_width, available)), "CoComment" },
        { book, "Special" }, { count, "CoCount" },
      }
    elseif row.has_detail and vim.fn.strdisplaywidth(left .. "📖" .. count) <= room then
      chunks = { { left, "CoComment" }, { "📖", "Special" }, { count, "CoCount" } }
    end
    if chunks then
      api.nvim_buf_set_extmark(0, ns, row.line - 1, 0, above
        and { virt_lines = { chunks }, virt_lines_above = true }
        or { virt_text = chunks, virt_text_pos = "eol" })
    end
  end
  if style == "above" and rows[1] and rows[1].line == 1 and vim.fn.line("w0") == 1 then
    vim.fn.winrestview({ topfill = 1 })
  end
end

function M.clear()
  api.nvim_buf_clear_namespace(0, ns, 0, -1)
  buffers[api.nvim_get_current_buf()] = nil
end

local function combine(state, line, draft)
  local formal = state.formal[line]
  if draft and formal then
    draft.count, draft.has_detail = draft.count + formal.count, draft.has_detail or formal.has_detail
  end
  state.rows[line] = draft or formal
end

function M.link()
  local state=buffers[api.nvim_get_current_buf()]
  return state and state.link:match("^[^#]+")
end
function M.refresh(item,previous)
  local key=require("code_outline.reading_store").key
  local affected={}
  for buf,state in pairs(buffers) do
    local link=state.link:match("^[^#]+")
    if api.nvim_buf_is_valid(buf) and (not item or link==key(item) or previous and link==key(previous)) then
      vim.b[buf].co_stamp=nil
      affected[buf]=true
    end
  end
  for _,win in ipairs(api.nvim_list_wins()) do
    if (not item or affected[api.nvim_win_get_buf(win)]) and vim.bo[api.nvim_win_get_buf(win)].buftype=="" then
      api.nvim_win_call(win,function()vim.cmd("silent CodeOutlineRefresh")end)
    end
  end
end

function M.update(key, line)
  local state = buffers[api.nvim_get_current_buf()]
  -- Edits from the cross-file list may target another loaded buffer.
  for buf, other in pairs(buffers) do
    if other ~= state and other.link:match("^[^#]+") == key and api.nvim_buf_is_valid(buf) then
      vim.b[buf].co_stamp = nil
    end
  end
  if not state or state.link:match("^[^#]+") ~= key then
    vim.cmd("silent CodeOutlineRefresh")
    return
  end
  local draft = require("code_outline.reading").summary(state.link, state.time, line)[line]
  combine(state, line, draft)
  redraw(line)
end

function M.render(entries, link, time)
  local by_line = {}
  local lines = api.nvim_buf_line_count(0)
  local function add(e, line, text, explicit)
    if not line or line < 1 or line > lines then return end
    text = vim.trim(text:gsub("%s+", " "))
    -- A line comment does not inherit the enclosing node's detail marker.
    local has_detail = not explicit and vim.trim(e.detail or "") ~= ""
    if text == "" and not has_detail then return end
    if text == "" then text = "未命名笔记" end
    local row = by_line[line]
    if not row then
      row = { line = line, count = 0 }
      by_line[line] = row
    end
    row.count = row.count + 1
    row.has_detail = row.has_detail or has_detail
    local span = explicit and -1 or e["end"] - e.start
    if not row.span or span < row.span then
      row.text, row.status, row.span = text, e.status, span
    end
  end
  for _, e in ipairs(require("code_outline.library").overlay(entries,link)) do
    for _,r in ipairs(e.ranges or {e}) do add(e, r.start, vim.trim(e.note) ~= "" and e.note or e.title, false) end
    for line, text in pairs(e.lines) do add(e, tonumber(line), text, true) end
  end
  local state = {link=link, time=time, formal=by_line, rows={}}
  buffers[api.nvim_get_current_buf()] = state
  for n, row in pairs(by_line) do state.rows[n] = row end
  for n, draft in pairs(require("code_outline.reading").summary(link, time)) do combine(state, n, draft) end
  redraw()
end

local function jump(direction)
  local state = buffers[api.nvim_get_current_buf()]
  local rows = state and vim.tbl_values(state.rows) or {}
  table.sort(rows, function(a,b) return a.line < b.line end)
  if vim.bo.modified or #rows == 0 then
    vim.notify("当前文件暂无可定位的批注")
    return
  end
  local line = vim.fn.line(".")
  local target = direction == 1 and rows[1] or rows[#rows]
  for i = 1, #rows do
    local row = rows[direction == 1 and i or #rows + 1 - i]
    if (row.line - line) * direction > 0 then target = row; break end
  end
  vim.cmd("normal! " .. target.line .. "Gzv")
end

local function change(style)
  if style ~= "off" then vim.b.co_annotation_last = style end
  vim.b.co_annotation_mode = style
  redraw()
end

function M.setup(opts)
  mode = opts.annotations or "eol"
  max_width = opts.annotation_width or 52
  assert(mode == "off" or mode == "eol" or mode == "above", "Invalid Code Outline annotation mode")
  assert(type(max_width) == "number" and max_width >= 3, "Invalid Code Outline annotation width")
  highlights()
  local group = api.nvim_create_augroup("CodeOutlineAnnotations", { clear = true })
  api.nvim_create_autocmd("BufWipeout", {group=group, callback=function(args) buffers[args.buf] = nil end})
  api.nvim_create_autocmd("ColorScheme", { group = group, callback = highlights })
  api.nvim_create_autocmd({ "WinResized", "BufWinEnter", "WinEnter" }, {
    group = group, callback = function()
      if vim.bo.buftype == "" and api.nvim_win_get_config(0).relative == "" then redraw() end
    end,
  })
  api.nvim_create_user_command("CodeOutlineAnnotations", function(args)
    if args.args == "" then
      local active = vim.b.co_annotation_mode or mode
      change(active ~= "off" and "off" or vim.b.co_annotation_last or (mode ~= "off" and mode or "eol"))
    elseif args.args == "off" or args.args == "above" or args.args == "eol" then
      change(args.args)
    else
      vim.notify("请选择 eol、above 或 off", vim.log.levels.WARN)
    end
  end, { nargs = "?", complete = function() return { "eol", "above", "off" } end })
  api.nvim_create_user_command("CodeOutlineNext", function() jump(1) end, {})
  api.nvim_create_user_command("CodeOutlinePrev", function() jump(-1) end, {})

  for _, map in ipairs(mappings) do
    if vim.fn.maparg(map.key, map.mode) == map.rhs then vim.keymap.del(map.mode, map.key) end
  end
  mappings = {}
  if (vim.b.code_outline_dir or vim.g.code_outline_dir or "") == "" or vim.g.code_outline_keys == 0 then return end
  local keys = vim.tbl_extend("force", {
    edit="<leader>ce", browse="<leader>cb", annotate = "<leader>cn", preview = "<leader>cp", toggle = "<leader>ct", next = "]n", prev = "[n",
  }, opts.annotation_keys or {})
  local function bind(key, m, rhs, desc)
    if key and vim.fn.maparg(key, m) == "" then
      vim.keymap.set(m, key, rhs, { silent = true, desc = desc })
      table.insert(mappings, { key = key, mode = m, rhs = rhs })
    end
  end
  for _,key in ipairs({"edit","browse"}) do
    local command=key=="edit" and "CodeOutlineEdit" or "CodeOutlineBrowse"
    bind(keys[key],"n","<Cmd>"..command.."<CR>",command)
    bind(keys[key],"x",":"..command.."<CR>",command)
  end
  bind(keys.annotate, "n", "<Cmd>CodeOutlineAnnotate<CR>", "记录本轮批注")
  bind(keys.annotate, "x", ":CodeOutlineAnnotate<CR>", "批注选区")
  bind(keys.preview, "n", "<Cmd>CodeOutlinePreview!<CR>", "查看笔记详情")
  bind(keys.preview, "x", ":CodeOutlinePreview!<CR>", "查看选区笔记")
  bind(keys.toggle, "n", "<Cmd>CodeOutlineAnnotations<CR>", "显示或隐藏源码注释")
  bind(keys.next, "n", "<Cmd>CodeOutlineNext<CR>", "下一处笔记")
  bind(keys.prev, "n", "<Cmd>CodeOutlinePrev<CR>", "上一处笔记")
end

return M
