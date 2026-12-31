-- Only explicit editor actions may map a selection to another Git revision.
-- Background signs, LSP candidates and preview coordinates stay in the source.
local M = {}
local helper = vim.fn.fnamemodify(vim.fn.resolve(debug.getinfo(1, "S").source:sub(2)), ":h:h:h")
  .. "/editors/cargo_source.py"
local remembered = {}

local function check(ok, message)
  if not ok then error(message, 0) end
  return ok
end

local function snapshot(dir)
  if not dir or dir == "" then return "" end
  local file = dir .. "/rust-upstream.json"
  if vim.fn.filereadable(file) == 0 then return "" end
  return table.concat(vim.fn.readfile(file), "\n")
end

local function source(file, rules, name, digest, current)
  check(vim.fn.executable("python3") == 1, "解析 Cargo 依赖需要 Python 3.11+。")
  local request = vim.json.encode({file=file, rules=rules, name=name, current=current})
  local result = vim.system({"python3", "-I", "-B", helper}, {stdin=request}):wait(12000)
  check(result.code == 0, result.code == 124 and "定位上游定义超时。" or vim.trim(result.stderr or "无法读取 Cargo 依赖。"))
  local info = vim.json.decode(result.stdout)
  check(info.digest == digest, "文件与发布包不一致，请重新加载。")
  return info
end

local function attributes(node, text)
  local prev, attrs, start = node:prev_named_sibling(), {}, node:start()
  while prev do
    local kind = prev:type()
    if kind == "attribute_item" then
      table.insert(attrs, 1, vim.treesitter.get_node_text(prev, text))
      start = prev:start()
    elseif (kind == "line_comment" or kind == "block_comment") and prev:field("outer")[1] then
      start = prev:start()
    elseif kind ~= "line_comment" and kind ~= "block_comment" then break end
    prev = prev:prev_named_sibling()
  end
  return table.concat(attrs, "\n"), start+1
end

-- Item kind is part of the identity: types and values can share a name.
local kinds = {
  function_item=true, function_signature_item=true, struct_item=true, enum_item=true,
  union_item=true, trait_item=true, associated_type=true, type_item=true,
  const_item=true, static_item=true, macro_definition=true,
}

local function definitions(text)
  local parser = vim.treesitter.get_string_parser(text, "rust")
  local root = parser:parse()[1]:root()
  local function field(node, key)
    local child = node:field(key)[1]
    return child and vim.treesitter.get_node_text(child, text) or ""
  end
  local rows = {}
  local function visit(n, container)
    local kind = n:type()
    if kinds[kind] then
      if n:has_error() or not n:field("name")[1] then return end
      local item = vim.treesitter.get_node_text(n,text)
      local body = field(n,"body")
      local first,_,last = n:range()
      local name,owner,trait,mods = field(n,"name"),"","",{}
      local context, start = attributes(n,text)
      local parent = n:parent()
      while parent do
        local kind = parent:type()
        if kind == "impl_item" or kind == "trait_item" or kind == "mod_item" then
          local header = vim.treesitter.get_node_text(parent,text)
          local block = field(parent,"body")
          context = attributes(parent,text) .. "\n" .. header:sub(1,#header-#block) .. "\n" .. context
          if kind == "mod_item" then table.insert(mods,1,field(parent,"name"))
          elseif kind == "impl_item" then owner,trait = field(parent,"type"),field(parent,"trait")
          else owner,trait = "Self",field(parent,"name") end
        end
        parent = parent:parent()
      end
      local identity = table.concat({table.concat(mods,"::"),owner,trait,kind,name},"\0")
      local row = {first=first+1,last=last+1,start=start,name=name,identity=identity,context=context,
        signature=vim.trim(item:sub(1,#item-#body)),item=item,container=container}
      table.insert(rows,row)
      -- A trait is selectable both as a whole and by individual member.
      if kind ~= "trait_item" then return end
      container = row
    end
    if kind == "macro_invocation" then return end
    for child in n:iter_children() do if child:named() then visit(child,container) end end
  end
  visit(root)
  return rows
end

local function selected(rows, first, last)
  local def
  for _,row in ipairs(rows) do
    if row.start <= last and row.last >= first then
      if row.container and row.container == def then
        if row.start <= first and row.last >= last and first > def.first then def = row end
      else
        check(not def and row.start <= first and row.last >= last,"选区跨越多个定义，请缩小范围。")
        def = row
      end
    end
  end
  return def
end

local function locate(src, dest, def, target, first, last)
  -- Equal items preserve offsets, even for repeated lines. Outer attributes
  -- and doc comments live outside the node, so verify selected prefixes too.
  local offset = target.first - def.first
  if first < def.first then
    local stop = math.min(last,def.first-1)
    if first+offset < target.start or
        table.concat(src,"\n",first,stop) ~= table.concat(dest,"\n",first+offset,stop+offset) then return end
  end
  if def.item == target.item then return first+offset,last+offset end
  if first <= def.first and last == def.last then return first+offset,target.last end
  if first < def.first then return end
  -- Require both the original text and its immediate surrounding context,
  -- exactly once in each definition. Repeated lines are not coordinates.
  local a,b = math.max(def.first,first-1),math.min(def.last,last+1)
  local part = table.concat(src,"\n",a,b)
  local function unique(lines, f)
    local found
    for i=f.first,f.last-(b-a) do
      if lines[i] == src[a] and table.concat(lines,"\n",i,i+b-a) == part then
        if found then return end
        found = i
      end
    end
    return found
  end
  local pos = unique(dest,target)
  if pos and unique(src,def) == a then return pos+first-a,pos+last-a end
end

local function range(a,b)
  return "#L"..a..(b ~= a and "-L"..b or "")
end

local function candidates(info, text, def, first, last)
  local choices = {}
  local src = vim.split(text,"\n",{plain=true})
  for _,file in ipairs(info.files or {}) do
    file.text = file.text:gsub("\r\n","\n")
    if file.same and file.text == text then return {{url=file.url..range(first,last),exact=true}} end
    if def then
      local rows = definitions(file.text)
      local dest = vim.split(file.text,"\n",{plain=true})
      for _,target in ipairs(rows) do
        if target.identity == def.identity then
          for _,peer in ipairs(rows) do
            check(peer == target or peer == target.container or peer.container == target
              or peer.last < target.first or peer.first > target.last,
              "上游同一行有多个定义，请在 Obsidian 中按限定名选择定义。")
          end
          local a,b = locate(src,dest,def,target,first,last)
          local signature = target.signature == def.signature
          local same = signature and def.context == target.context and def.item == target.item
          local reason = not a and "选区无法逐行对应，将选中完整上游定义"
            or not signature and "签名变化" or not file.same and "文件移动"
            or not same and "实现或属性变化" or "匹配"
          local label = (target.context.." "..target.signature):gsub("%s+"," ")
          table.insert(choices,{url=file.url..range(a or target.first,b or target.last),
            label=file.path..range(a or target.first,b or target.last).." "..label,
            reason=reason,exact=same and a ~= nil,
            remember=signature and file.same and a ~= nil, target=target})
        end
      end
    end
  end
  -- Several cfg branches can have the same name. Only an unambiguous
  -- match of the complete item and its enclosing context can skip review.
  local exact
  for _,choice in ipairs(choices) do
    if choice.exact then
      if exact then return choices end
      exact = choice
    end
  end
  return exact and {exact} or choices
end

local function verification(info)
  return info.verified and "已核对发布包与原提交" or "已核对发布包，原仓库提交内容未核对"
end

local function choose(info, def, first, last, choices, key)
  local dep = info.crate.."@"..info.version
  local from = dep.." · "..info.rel..range(first,last)
  local to = info.target or ""
  if #choices == 0 then
    local why = info.problem or "未找到可定位的上游定义。请选中单个 Rust 定义或手动打开上游源码。"
    local answer=vim.fn.confirm(why.."\n"..from.."\n"..verification(info),"使用当前依赖(&D)\n取消(&C)",2)
    check(answer == 1,"已取消。")
    return
  end
  local choice = choices[1]
  if #choices > 1 then
    local menu = {"多个上游定义，请核对条件编译和路径。输入 0 取消。"}
    for i,c in ipairs(choices) do table.insert(menu, i..". "..c.label) end
    choice = check(choices[vim.fn.inputlist(menu)],"已取消。")
    if choice.exact then return choice.url end
  elseif choice.exact or remembered[key] == choice.url then
    return choice.url, choice.exact
  end
  local old = def.context.."\n"..def.item.."\n"
  local new = choice.target.context.."\n"..choice.target.item.."\n"
  local diff = (vim.text and vim.text.diff or vim.diff)(old,new,{ctxlen=1})
  local allow = #choices == 1 and choice.remember
  local buttons = "使用上游(&U)\n当前依赖(&D)\n取消(&C)"..(allow and "\n本次会话记住上游(&R)" or "")
  local title = from.."\n"..to.." · "..choice.label.."\n"..choice.reason
  if not choice.remember and def.signature ~= choice.target.signature then title=title.." · 原签名 "..def.signature end
  local lines=vim.split(diff,"\n",{plain=true})
  local page=1
  local limit=math.max(5,math.min(18,vim.o.lines-10))
  while true do
    local stop=math.min(page+limit-1,#lines)
    local extra=#lines>limit and "\n更多差异(&M)" or ""
    local answer=vim.fn.confirm(title.."\n"..table.concat(lines,"\n",page,stop),buttons..extra,3)
    if answer == 2 then return end
    if answer == 1 or (answer == 4 and allow) then
      if answer == 4 then remembered[key]=choice.url end
      return choice.url
    end
    check(answer > 3,"已取消。")
    page=stop==#lines and 1 or stop+1
  end
end

function M.resolve(file,data,first,last,current)
  local buf,tick = vim.api.nvim_get_current_buf(),vim.api.nvim_buf_get_changedtick(0)
  local function folder() return vim.b.code_outline_dir or vim.g.code_outline_dir end
  local dir = folder()
  local raw = snapshot(dir)
  local rules = {}
  if raw ~= "" then
    local config = vim.json.decode(raw)
    check(config.format == 1 and type(config.rules)=="table","上游映射无效，请重新保存。")
    rules = config.rules
  end
  local digest = vim.fn.sha256(data)
  local text = data:gsub("\r\n","\n")
  local info = source(file,rules,nil,digest,current)
  local dependency = info.crate.."@"..info.version
  local url, automatic
  if info.target or info.problem then
    local def
    local ok,choices = pcall(function()
      if info.files and not (#info.files==1 and info.files[1].text:gsub("\r\n","\n")==text) then
        def = selected(definitions(text),first,last)
      end
      local found=candidates(info,text,def,first,last)
      if #found==0 and def then
        info=source(file,rules,def.name,digest)
        found=candidates(info,text,def,first,last)
      end
      return found
    end)
    if not ok then
      info.problem="无法定位上游，请检查 Rust Tree-sitter 或手动选择。"..tostring(choices)
      choices={}
    end
    local key=vim.fn.sha256(raw..info.url..range(first,last)..digest)
    url,automatic=choose(info,def,first,last,choices,key)
  end
  check(buf==vim.api.nvim_get_current_buf() and tick==vim.api.nvim_buf_get_changedtick(0)
    and not vim.bo.modified and vim.uv.fs_realpath(vim.api.nvim_buf_get_name(0))==file
    and dir==folder() and raw==snapshot(dir),"缓冲区或映射已变化，请重试。")
  local disk=assert(io.open(file,"rb"))
  local contents=disk:read("*a")
  disk:close()
  check(contents==data,"磁盘文件已变化，请重新加载。")
  local label = url and ("上游参考 · "..dependency.." → "..info.target)
    or ("当前依赖 · "..dependency.." · "..verification(info))
  if not automatic then vim.notify(label) end
  return url or (info.url..range(first,last)), {dependency=dependency,upstream=url~=nil,automatic=automatic}
end

return M
