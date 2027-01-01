-- The buffer is pure Markdown. Metadata lives in the revision and in virtual
-- lines, never in the user's undo history or in a file in the source checkout.
local M={}
local api,uv=vim.api,vim.uv
local records=require("code_outline.records")
local store=require("code_outline.reading_store")
local lib=require("code_outline.library")
local source=require("code_outline.reading_source")
local ranges=require("code_outline.reading_ranges")
local ns=api.nvim_create_namespace("CodeOutlineEditor")
local statuses={"todo","doing","question","verify","done","","review","supplement","draft","organized"}
local kinds={"","block","flow","call","function"}
local labels={[""]="普通节点",block="逻辑块",flow="控制流",call="函数调用",["function"]="函数定义"}
local session=store.id()
local options={}
local function safe(fn) return require("code_outline.reading").safe(fn) end
local function publish(v,action) return require("code_outline.reading").publish(v,action) end
local function statusName(k)
  if k=="" then return "未标记" end
  return select(2,require("code_outline.annotations").status(k))
end
local function selectValue(field,cb)
  vim.ui.select(field=="status" and statuses or kinds,{prompt=field=="status" and "分析状态" or "节点类型",
    format_item=function(k)return field=="status" and statusName(k) or labels[k] end},
    safe(function(k)if k then cb(k) end end))
end
local function upgrade(v)
  v.form="node"
  if not v.targetRef then v.intent=v.content.kind=="function" and "definition" or "child" end
  return v
end
local function validate(v)
  local c=v.content
  if not v.targetRef and not c.important and c.status=="" and vim.trim(c.title..c.note..c.detail)=="" then
    assert(v.visibility=="local","未保存空白节点。可按 gL 保留本机书签。")
  end
end
local function newCopy(v)
  local hint,c=vim.deepcopy(v.localHint),vim.deepcopy(v.content)
  local t=v.targetRef
  if t then
    c.kind="block"
    if t.line then
      hint.url=t.source.url:match("^[^#]+").."#L"..t.line
      hint.start,hint["end"]=t.line,t.line
    end
  end
  return records.new(hint,c)
end
local function parentRef(item)
  assert(lib.parentAllowed(item),"请先选择节点，行批注和随手记需先升为节点")
  if item.formal then
    assert(not item.target.line,"行批注不能作为父级")
    return item.target
  end
  assert(item.record and not item.withdrawn and not (item.record.targetRef and item.record.targetRef.line),"请选择有效的节点")
  return item.record.targetRef or {id=item.id}
end
local function chooseKind(v,kind)
  local nextValue=vim.deepcopy(v)
  nextValue.content.kind=kind
  upgrade(nextValue)
  ranges.suggest(nextValue,true)
  return nextValue
end
function M.open(value,recovery)
  local v=upgrade(vim.deepcopy(value))
  local needsSave=value.form=="quick" or value.rev==0 and not v.targetRef
  local cache=records.cache()
  local origin=api.nvim_get_current_win()
  local savedView=vim.fn.winsaveview()
  local buf=api.nvim_create_buf(false,true)
  local bo=vim.bo[buf]
  local dir=records.root().."/recovery/"..session
  local file=recovery or dir.."/"..v.id.."-"..buf..".json"
  local win,serial,closing
  local line=v.targetRef and v.targetRef.line
  local body=line and v.content.note or v.content.detail
  api.nvim_buf_set_lines(buf,0,-1,false,vim.split(body,"\n",{plain=true}))
  bo.buftype,bo.bufhidden,bo.swapfile,bo.modeline,bo.undofile="acwrite","wipe",false,false,false
  bo.modified=false
  api.nvim_buf_set_name(buf,"code-outline://reading/"..v.id.."/"..buf..".md")
  vim.b[buf].code_outline_edit=true
  vim.b[buf].code_outline_dir=cache
  local function layout(split)
    local width=math.min(96,vim.o.columns-6)
    local height=math.min(32,math.floor(vim.o.lines*.74))
    if not split and width>=48 and height>=10 then
      win=api.nvim_open_win(buf,true,{relative="editor",border="rounded",style="minimal",
        row=math.floor((vim.o.lines-height-2)/2),col=math.floor((vim.o.columns-width-2)/2),width=width,height=height,
        title=v.targetRef and " 基于正式节点的修改 " or " 编辑阅读笔记 · 本机草稿 ",
        footer=" :w 保存  :wq 返回  g? 帮助 "})
    else
      vim.cmd(vim.o.columns>=140 and "botright vsplit" or "botright split")
      win=api.nvim_get_current_win()
      api.nvim_win_set_buf(win,buf)
    end
    vim.wo[win].wrap,vim.wo[win].linebreak,vim.wo[win].foldenable=true,true,false
  end
  layout(options.reading_split)
  bo.filetype="markdown"
  local duplicate
  local function checkRange()
    duplicate=lib.sameRange(v)
  end
  if not v.targetRef then checkRange() end
  local function header(msg)
    local c,h=v.content,v.localHint
    local scope=v.source and v.source.sha:sub(1,8) or "待定位"
    local meta={vim.fs.basename(h.file).."  "..ranges.label(records.item(v)).." · "..scope.." · "..msg,
      (labels[c.kind] or c.kind).."  "..statusName(c.status)..(c.important and "  ★" or "")..
      (v.visibility=="local" and " · 仅本机" or "")}
    if v.parentRef then
      local p=v.parentRef
      local _,byId=lib.all()
      local parent=byId[p.id or lib.key(p)]
      table.insert(meta,"父级  "..(parent and lib.path(parent,byId) or p.path or "待核对"))
    elseif v.parentHint then
      table.insert(meta,"建议父级  "..v.parentHint.." · gp 确认")
    end
    if duplicate then table.insert(meta,"同范围已有 "..duplicate) end
    if v.base and v.base.reference then table.insert(meta,"gR 关联资料 · 只读") end
    if not line then
      table.insert(meta,"gt 标题  "..c.title)
      table.insert(meta,"gn 简注  "..c.note)
    end
    table.insert(meta,line and "行批注 · 限一行  gN 另建独立节点" or "gs 状态  gk 类型  gp 父级  g? 帮助  ── Markdown")
    local rows={}
    for i,text in ipairs(meta) do table.insert(rows,{{" "..text,i==1 and "Title" or "Comment"}}) end
    api.nvim_buf_clear_namespace(buf,ns,0,-1)
    api.nvim_buf_set_extmark(buf,ns,0,0,{virt_lines=rows,virt_lines_above=true})
    if api.nvim_win_is_valid(win) and api.nvim_win_get_cursor(win)[1]==1 then
      api.nvim_win_call(win,function()vim.fn.winrestview({topfill=#rows})end)
    end
  end
  local function sync()
    local text=table.concat(api.nvim_buf_get_lines(buf,0,-1,false),"\n")
    if line then v.content.note=text else v.content.detail=text end
  end
  local function backup()
    if closing or not api.nvim_buf_is_valid(buf) or not bo.modified then return end
    sync()
    local ok,err=pcall(function()
      records.mkdir(vim.fs.dirname(file))
      store.write(file,v)
    end)
    header(ok and "可恢复" or "恢复副本失败")
    if not ok then vim.notify(tostring(err),vim.log.levels.ERROR) end
    return ok
  end
  local function changed()
    bo.modified=true
    local event={}
    serial=event
    header("未保存")
    vim.defer_fn(function()if serial==event then backup() end end,350)
  end
  local baseline=vim.deepcopy(v)
  local function write()
    sync()
    if needsSave or not vim.deep_equal(v,baseline) or recovery then
      if line then assert(not v.content.note:find("[\r\n]"),"行批注只允许一行") end
      local nextValue=vim.deepcopy(v)
      nextValue.parentHint=nil
      if nextValue.content.kind=="function" and not nextValue.targetRef then ranges.suggest(nextValue) end
      validate(nextValue)
      local item=publish(nextValue)
      v=vim.deepcopy(item.record)
      baseline=vim.deepcopy(v)
      recovery,needsSave=nil,false
    end
    bo.modified=false
    uv.fs_unlink(file)
    header("已保存到本机 · #"..v.rev)
  end
  api.nvim_create_autocmd("BufWriteCmd",{buffer=buf,callback=function()
    local ok,err=pcall(write)
    if not ok then bo.modified=true;backup();header("保存失败 · 可重试");error(err,0) end
  end})
  api.nvim_create_autocmd({"TextChanged","TextChangedI"},{buffer=buf,callback=function()
    if bo.modified then changed() end
  end})
  api.nvim_create_autocmd({"VimLeavePre","BufHidden","BufUnload"},{buffer=buf,callback=function()backup()end})
  api.nvim_create_autocmd("BufWinLeave",{buffer=buf,callback=function()
    vim.schedule(function()
      if api.nvim_win_is_valid(origin) and (not api.nvim_win_is_valid(win) or api.nvim_win_get_buf(win)~=buf) then
        api.nvim_set_current_win(origin)
        if vim.bo.buftype=="" then vim.fn.winrestview(savedView) end
      end
    end)
  end})
  local function map(key,fn)
    local binding=(options.editor_keys or {})[key]
    if binding~=false then vim.keymap.set("n",binding or key,safe(fn),{buffer=buf,nowait=true,silent=true}) end
  end
  map("g?",function()
    vim.notify("gt 标题  gn 简注  gs 状态  gk 类型  g! 重点  gp 父级  gr 范围  gF 建议完整函数或分支  gN 升级行批注\n"..
      "gL 仅本机  gV 切换分屏  gC 另存副本  gD 对照最新  gR 关联资料  q 返回  :wq 保存返回")
  end)
  map("gV",function()
    local cursor=api.nvim_win_get_cursor(win)
    local old=win
    local split=api.nvim_win_get_config(win).relative~=""
    api.nvim_set_current_win(origin)
    layout(split)
    api.nvim_win_close(old,true)
    api.nvim_win_set_cursor(win,cursor)
    header(bo.modified and "未保存" or "本机")
  end)
  map("q",function()
    if bo.modified then
      local choice=vim.fn.confirm("未保存的笔记","保存(&Y)\n保留恢复副本(&K)\n放弃(&D)\n取消(&C)",4)
      if choice==1 then write()
      elseif choice==2 then if not backup() then return end
      elseif choice==3 then uv.fs_unlink(file)
      else return end
    end
    closing=true
    api.nvim_buf_delete(buf,{force=true})
  end)
  map("gR",function()
    local text=v.base and v.base.reference
    if not text then vim.notify("没有附带关联资料");return end
    vim.lsp.util.open_floating_preview(vim.split(text,"\n",{plain=true}),"markdown",{border="rounded",max_width=90,max_height=26})
  end)
  map("gD",function()
    local latest=records.load(true).latest[v.id]
    if latest then vim.notify(vim.inspect(latest.record.content)) end
  end)
  local function copyNode()
    sync()
    M.open(newCopy(v))
    vim.bo.modified=true
  end
  map("gC",copyNode)
  if line then map("gN",copyNode) end
  if not line then
    for key,field in pairs({gt="title",gn="note"}) do
      map(key,function()
        vim.ui.input({prompt=field=="title" and "标题 " or "简注 ",default=v.content[field]},function(text)
          if text and api.nvim_buf_is_valid(buf) then v.content[field]=text;changed() end
        end)
      end)
    end
    map("gs",function()selectValue("status",function(k)v.content.status=k;changed()end)end)
    if not v.targetRef then
      map("g!",function() v.content.important=not v.content.important;changed() end)
      map("gL",function()v.visibility=v.visibility=="local" and "review" or "local";changed()end)
      local function setKind(k)
        v=chooseKind(v,k)
        checkRange();changed()
      end
      map("gk",function()selectValue("kind",setKind)end)
      map("gF",function()
        assert(v.content.kind=="function" or v.content.kind=="flow","请用 gk 选择控制流或函数定义")
        setKind(v.content.kind)
      end)
      map("gp",function()
        local parents={{text="暂不确定"}}
        local items,byId=lib.all()
        for _,p in ipairs(items) do
          local candidate=p.record or p.target
          if candidate and p.id~=v.id and lib.parentAllowed(p) and records.contains(candidate,v) and
            not records.contains(v,candidate) then table.insert(parents,p) end
        end
        table.sort(parents,function(a,b)
          if not a.id or not b.id then return not a.id and b.id~=nil end
          return a["end"]-a.start<b["end"]-b.start
        end)
        vim.ui.select(parents,{prompt="选择父级",format_item=function(i)return i.id and lib.path(i,byId) or i.text end},safe(function(p)
          if not p or not api.nvim_buf_is_valid(buf) then return end
          assert(not p.id or v.content.kind~="function","完整函数需独立归档")
          v.parentHint=nil;v.parentRef=p.id and parentRef(p) or nil;changed()
        end))
      end)
      map("gr",function()
        assert(v.source and not v.localHint.cargoKey,"请从原文件核对位置")
        vim.ui.input({prompt="固定提交行号  起始-结束 ",default=v.localHint.start.."-"..v.localHint["end"]},safe(function(text)
          if not text then return end
          local a,b=text:match("^(%d+)%-(%d+)$")
          a,b=tonumber(a),tonumber(b)
          assert(a and a>0 and b>=a,"范围无效")
          ranges.checkBounds(v,a,b)
          ranges.set(v,a,b)
          checkRange();changed()
        end))
      end)
    end
  end
  if recovery or value.rev==0 and not v.targetRef and (body~="" or v.content.note~="" or v.content.title~="") then changed()
  else header("本机草稿 · #"..v.rev) end
  return buf
end
local function recover()
  local copies={}
  local dir=records.root().."/recovery"
  for sid,kind in records.names(dir) do
    if kind=="directory" and store.valid(sid) then
      for name in records.names(dir.."/"..sid) do
        if name:match("%.json$") then
          local file=dir.."/"..sid.."/"..name
          local ok,v=pcall(records.json,file)
          if ok then table.insert(copies,{file=file,v=v}) else vim.notify(tostring(v),vim.log.levels.ERROR) end
        end
      end
    end
  end
  if #copies==0 then vim.notify("没有恢复副本");return end
  vim.ui.select(copies,{prompt="恢复编辑",format_item=function(i)return i.v.localHint.file.." · "..i.v.content.note.." · #"..i.v.rev end},
    safe(function(i)
      if not i then return end
      local now=records.load(true).latest[i.v.id]
      if now and now.revision~=i.v.rev then vim.notify("原稿已有新修订，按 gD 对照、gC 另存。") end
      M.open(i.v,i.file)
    end))
end
function M.action(item,action)
  if item.legacy then
    if action=="e" and vim.fn.confirm("保留旧稿，只送审接续后的新版本？","接续为新草稿(&Y)\n取消(&N)",2)==1 then
      local v=records.quick({file=item.file,start=item.start,["end"]=item["end"],url=item.url,
        kind=item.kind,text=item.text,reason=item.reason,cargoKey=item.cargoKey})
      v.origin={roundId=item.roundId,id=item.id,revision=item.revision}
      return M.open(v)
    end
    return
  end
  local target=item.target or item.record and item.record.targetRef
  local line=target and target.line
  if action=="gN" then
    assert(line,"仅正式行批注及其修改稿可另建独立节点")
    return M.open(newCopy(lib.editable(item)))
  end
  assert(not item.formal or action=="s" or action=="e","正式节点只能编辑或修改状态。")
  assert(not line or action~="s" and action~="t","行批注没有独立状态，按 gN 另建独立节点，原行批注保留")
  local v=assert(lib.editable(item),"缺少节点基线")
  if action=="gU" then
    assert(records.lineConflict(v) and not item.formal and v.base.fields.status=="","没有可修复的异常行状态")
    assert(not item.withdrawn,"已撤回，请直接编辑正式批注")
    if vim.fn.confirm("保留 #"..v.rev.." 原稿，只恢复单行文字，隔离状态 "..v.content.status.."？\n"..v.content.note,
        "生成修复修订(&Y)\n取消(&N)",2)==1 then
      v.content.status,v.recoveredFrom="",v.rev
      publish(v)
    end
    return
  end
  assert(not records.lineConflict(v),"旧行批注含异常状态，导航栏按 H 核对，gU 修复或 gN 另建独立节点")
  if action=="e" then
    return M.open(v)
  end
  if action=="r" then
    assert(not item.url,"只可关联待定位项")
    local a=vim.fn.line(".")
    local loc=source.capture(a,a+item["end"]-item.start,false)
    assert(loc and loc.url,"无法核对位置")
    if vim.fn.confirm("关联 "..loc.url.."？","关联(&Y)\n取消(&N)",2)==1 then
      v.localHint,v.source=loc,records.source(loc.url)
      if v.content.kind=="function" then ranges.suggest(v) end
      publish(v)
    end
    return
  end
  if action=="s" or action=="t" then
    assert(not v.targetRef or action=="s","正式节点类型请在 Obsidian 调整")
    local field=action=="s" and "status" or "kind"
    return selectValue(field,function(k)
      if k==v.content[field] then return end
      if field=="kind" then v=chooseKind(v,k)
      else v.content[field]=k;upgrade(v) end
      validate(v);publish(v)
    end)
  end
  if action=="d" or action=="u" then
    assert(item.withdrawn==(action=="u") or action=="u" and item.state=="忽略","仅可撤回草稿或恢复已撤回项")
    assert(not v.targetRef or #(v.changedFields or {})>0,"没有净修改，请直接编辑正式节点")
    publish(v,action=="d" and "withdraw" or "restore")
  end
end
function M.adopt(parent,items)
  local candidate=parent.record or parent.target
  assert(candidate and lib.parentAllowed(parent) and candidate.source,"请选择可用的父级")
  local children={}
  for _,i in ipairs(items) do
    if i.record and not i.record.targetRef and not i.withdrawn and not i.record.parentRef and i.record.content.kind~="function" and
        records.contains(candidate,i.record) and not records.contains(i.record,candidate) then
      table.insert(children,i)
    end
  end
  assert(#children>0,"没有可归入的独立草稿")
  table.sort(children,function(a,b)return a.start<b.start end)
  local list={}
  for n,i in ipairs(children) do list[n]=n.."  L"..i.start.."  "..i.text end
  vim.ui.input({prompt=table.concat(list,"\n").."\n将选中草稿归入「"..parent.text.."」，输入编号（逗号分隔） "},safe(function(s)
    if not s or s=="" then return end
    assert(not s:find("[^%d, ]"),"请输入编号")
    local chosen={}
    for n in s:gmatch("%d+") do chosen[tonumber(n)]=assert(children[tonumber(n)],"编号无效") end
    for _,i in pairs(chosen) do
      local v=upgrade(lib.editable(i))
      v.parentRef=parentRef(parent)
      publish(v)
    end
  end))
end
function M.child(parent,origin) M.parent,M.origin=parent,origin end
local function edit(args)
  local first,last=args.line1,args.line2
  local hint
  local function create(parent)
    local loc=source.capture(first,last,args.bang)
    if not loc then return end
    local value=records.new(loc)
    value.parentHint=hint
    if parent then
      local candidate=parent.record or parent.target
      assert(candidate and records.contains(candidate,value) and not records.contains(value,candidate),"请在父级范围内重选")
      value.parentRef=parentRef(parent)
    end
    local origin=M.origin
    M.parent,M.origin=nil,nil
    if origin and api.nvim_win_is_valid(origin) then api.nvim_set_current_win(origin) end
    M.open(value)
  end
  if M.parent then return create(M.parent) end
  local ok,matches,parents=pcall(lib.at,first,last,args.range>0)
  if not ok then return create() end
  if #matches==1 then return M.action(matches[1],"e") end
  if #parents>0 and lib.parentAllowed(parents[1]) and
    (not parents[2] or parents[1]["end"]-parents[1].start<parents[2]["end"]-parents[2].start) then
    local _,byId=lib.all()
    hint=lib.path(parents[1],byId)
  end
  if #matches==0 and (args.range>0 or #parents==0) then return create() end
  local list={{text="本行或选区新建"}}
  vim.list_extend(list,matches);vim.list_extend(list,parents)
  vim.ui.select(list,{prompt="编辑阅读笔记",format_item=function(i)
    return i.id and (ranges.label(i).." · "..i.state.." · "..i.text) or i.text
  end},safe(function(i)if i then if i.id then M.action(i,"e") else create()end end end))
end
function M.setup(opts)
  options=opts
  api.nvim_create_user_command("CodeOutlineEdit",safe(edit),{bang=true,range=true})
  api.nvim_create_user_command("CodeOutlineRecover",safe(recover),{})
  api.nvim_create_user_command("CodeOutlineCancelChild",function()
    if M.origin and api.nvim_win_is_valid(M.origin) then api.nvim_set_current_win(M.origin) end
    M.parent,M.origin=nil,nil
  end,{})
end
return M
