local M={}
local api=vim.api
local lib=require("code_outline.library")
local records=require("code_outline.records")
local store=require("code_outline.reading_store")
local edit=require("code_outline.edit")
local source=require("code_outline.reading_source")
local anno=require("code_outline.annotations")
local ranges=require("code_outline.reading_ranges")
local ns=api.nvim_create_namespace("CodeOutlineTree")
local scopes={"未审核","全部","已归档"}
local views={"源码","阅读主题","理解状态"}
local active,opts
local function safe(fn)return require("code_outline.reading").safe(fn)end
local function stateFile()return records.cache().."/browse.json"end
local function save(t)
  if not api.nvim_win_is_valid(t.win) then return end
  local row=t.rows[api.nvim_win_get_cursor(t.win)[1]]
  t.state.key=row and row.key
  t.state.view=api.nvim_win_call(t.win,vim.fn.winsaveview)
  records.mkdir(t.cache)
  store.write(t.cache.."/browse.json",t.state)
end
local function location(i)
  local v=i.record
  if v and v.source then return v.source end
  if i.target then return i.target.source end
  if i.url then return records.source(i.url) end
  return {repo="待定位",sha="",path=i.file}
end
local function title(i)
  local c=i.record and i.record.content or i.formal or {}
  return (i.target and i.target.line or not c.title or c.title=="") and i.text or c.title
end
local function statusLabel(k)
  return k=="" and "未标记" or select(2,anno.status(k))
end
local function itemLine(i,hit,query)
  local icon,_,color=anno.status(i.status)
  local name=icon.." "..title(i).."  "..ranges.label(i).." · "..i.state
  if i.missing then name=name.." · 父级待定" end
  if i.record and i.record.visibility=="local" and i.state~="仅本机" then name=name.." · 仅本机" end
  if query then
    local c=i.record and records.full(i).content or i.formal or {}
    local detail=c.detail or ""
    local found=detail:lower():find(query,1,true)
    if found then name=name.."  …"..vim.fn.strcharpart(detail:sub(found),0,28) end
  end
  return name,hit and color or "Comment"
end
local function drawLine(t,n,line,text,hl)
  api.nvim_buf_set_lines(t.buf,n-1,n,false,{text})
  api.nvim_buf_clear_namespace(t.buf,ns,n-1,n)
  api.nvim_buf_set_extmark(t.buf,ns,n-1,0,{end_col=#text,hl_group=hl})
  line.line=n
end
local function render(t,wanted,force)
  if not api.nvim_win_is_valid(t.win) then return end
  local state=t.state
  local old=api.nvim_win_get_cursor(t.win)[1]
  local current=t.rows[old]
  local key=(current and current.item and current.item.id==wanted and current.key) or wanted or (current or {}).key or state.key
  local items,byId,db=lib.all(force)
  local hits,groups,total={}, {},0
  if state.mode==2 then
    t.topics={}
    for id,members in pairs(db.members) do
      for origin,rev in pairs(members) do
        t.topics[origin]=t.topics[origin] or {}
        t.topics[origin][id]=rev
      end
    end
  end
  local function match(item)
    local v=item.record
    local archived=item.formal~=nil
    if state.removed then return item.withdrawn or item.state=="忽略" end
    if item.withdrawn or item.state=="忽略" or state.scope==1 and archived or state.scope==3 and not archived then return end
    if state.file and item.file~=t.file and (not t.link or store.key(item)~=t.link) then return end
    if state.question and item.status~="question" then return end
    if state.status and (item.status or "")~=state.status then return end
    if state.important and not (v and v.content.important or item.kind=="important") then return end
    if state.round and item.roundId~=state.round then
      local members=db.members[state.round] or {}
      if not members[item.id] and not vim.tbl_contains(vim.tbl_keys(item.origins or {}),function(id)return members[id]~=nil end,{predicate=true}) then return end
    end
    if state.query then
      local c=v and v.content or item.formal or {}
      local text=table.concat({title(item),item.text,c.note or "",c.detail or "",item.file,location(item).path,
        (db.rounds[item.roundId] or {}).title or ""}," ")
      if not text:lower():find(state.query,1,true) then
        if not (v and v.summary and c.hasDetail and records.full(item).content.detail:lower():find(state.query,1,true)) then return end
      end
    end
    return true
  end
  local function group(id,name,rank)
    if not groups[id] then groups[id]={key=id,text=name,children={},rank=rank or 0} end
    return groups[id]
  end
  local function append(parent,node)
    table.insert(parent.children,node)
    node.up=parent
  end
  local nodes={}
  local function sourceNode(item)
    if nodes[item.id] then return nodes[item.id] end
    local loc=location(item)
    local repo=loc.repo.." · "..loc.sha
    local g=group(repo,loc.repo.." · "..loc.sha:sub(1,8))
    local file=repo.."/"..loc.path
    local f=nodes[file]
    if not f then f={key=file,text=loc.path,children={}};nodes[file]=f;append(g,f) end
    local n={key=item.id,item=item,children={},rank=item.start}
    nodes[item.id]=n
    local parent=item.parent and byId[item.parent]
    if parent and not parent.withdrawn then append(sourceNode(parent),n) else append(f,n) end
    return n
  end
  for _,item in ipairs(items) do
    if match(item) then
      total=total+1
      hits[item.id]=true
      if state.mode==1 then sourceNode(item)
      elseif state.mode==2 then
        local origins=vim.tbl_extend("force",{},item.origins or {})
        if not item.formal then origins[item.id]=item end
        for origin,sourceItem in pairs(origins) do
          for id,rev in pairs(t.topics[origin] or {[sourceItem.roundId]=sourceItem.revision}) do
            local r=db.rounds[id]
            if r and (not state.round or state.round==id) then
              local seq=(db.sequence[id] or {})[origin] or sourceItem.seq
              append(group(id,r.title,-r.createdAt),{key=id..origin,item=item,rank=seq,children={},rev=rev,origin=origin})
            end
          end
        end
        if not item.roundId then append(group("formal","正式笔记"),{key=item.id,item=item,children={},rank=item.start}) end
      else
        local k=item.status or ""
        local rank=({question=1,doing=2,todo=3,done=4,[""]=6})[k] or 5
        append(group(k,statusLabel(k),rank),
          {key=item.id,item=item,rank=-item.updatedAt,children={}})
      end
    end
  end
  local scope=state.removed and "已撤回／忽略" or scopes[state.scope]
  local lines={" 阅读笔记 · "..scope.." "..total," "..views[state.mode].." · "..((db.rounds[state.round] or {}).title or "所有轮次")..
    (state.file and " 当前文件" or "")..(state.question and " 疑问" or "")..
    (state.status and " "..statusLabel(state.status) or "")..(state.important and " 重点" or "")..
    (state.query and " /"..state.query or "").."  g? 帮助"}
  local rows,positions,marks={},{},{}
  local target
  local function draw(list,depth)
    table.sort(list,function(a,b)
      if (a.rank or 0)==(b.rank or 0) then return a.key<b.key end
      return (a.rank or 0)<(b.rank or 0)
    end)
    for _,node in ipairs(list) do
      local i=node.item
      local closed=state.fold[node.key] and not state.query
      local name,hl=node.text,"Directory"
      if i then
        name,hl=itemLine(i,hits[i.id],state.query)
        if node.rev and i.record and node.rev~=i.revision then name=name.." · #"..node.rev.." → #"..i.revision end
      end
      local arrow=#node.children>0 and (closed and "▸ " or "▾ ") or "  "
      node.prefix=string.rep("  ",depth)..arrow
      lines[#lines+1]=node.prefix..name:gsub("[\r\n]"," ")
      node.line=#lines;rows[#lines]=node
      if key==node.key or i and key==i.id then target=#lines end
      if i then positions[i.id]=#lines end
      marks[#lines]=hl
      if not closed and #node.children>0 then draw(node.children,depth+1) end
    end
  end
  draw(vim.tbl_values(groups),0)
  if #lines==2 then table.insert(lines," 无匹配 · gc 清筛选  Tab 全部") end
  t.rows,t.positions,t.items,t.hits,t.match=rows,positions,items,hits,match
  t.near={}
  for _,i in ipairs(items) do
    local link=store.key(i)
    if link and positions[i.id] then
      t.near[link]=t.near[link] or {};table.insert(t.near[link],i)
    end
  end
  for link,list in pairs(t.near) do t.near[link]=ranges.index(list) end
  vim.bo[t.buf].modifiable=true
  api.nvim_buf_set_lines(t.buf,0,-1,false,lines)
  vim.bo[t.buf].modifiable=false
  api.nvim_buf_clear_namespace(t.buf,ns,0,-1)
  for n,hl in pairs(marks) do
    api.nvim_buf_set_extmark(t.buf,ns,n-1,0,{end_col=#lines[n],hl_group=hl})
  end
  if wanted and current and current.item and current.item.id==wanted and not hits[wanted] then
    target=nil
    for n=old,#lines do
      if rows[n] and rows[n].item and hits[rows[n].item.id] then target=n;break end
    end
    if not target then
      for n=math.min(old-1,#lines),3,-1 do
        if rows[n] and rows[n].item and hits[rows[n].item.id] then target=n;break end
      end
    end
  end
  api.nvim_win_set_cursor(t.win,{target or math.min(#lines,math.max(old,3)),0})
  t.stamp=records.stamp()..anno.stamp(t.cache.."/index.json")
end
function M.refresh(id)
  local t=active
  if not t or t.cache~=records.cache() or not api.nvim_win_is_valid(t.win) then return end
  if id and t.state.mode==1 and t.positions[id] then
    local n=t.positions[id]
    local row=t.rows[n]
    local item,prior=lib.replace(id)
    if item and row.item==prior and t.hits[id] and t.match(item) then
      row.item=item
      local name,hl=itemLine(item,true,t.state.query)
      vim.bo[t.buf].modifiable=true
      drawLine(t,n,row,row.prefix..name:gsub("[\r\n]"," "),hl)
      vim.bo[t.buf].modifiable=false
      t.stamp=records.stamp()..anno.stamp(t.cache.."/index.json")
      return
    end
  end
  render(t,id)
end
local function open(args)
  if active and api.nvim_win_is_valid(active.win) then api.nvim_win_close(active.win,true);return end
  assert(store.root(),"请先配置本机联动目录")
  local ok,state=pcall(store.read,stateFile())
  if not ok or type(state)~="table" or not scopes[state.scope] or not views[state.mode] then state={scope=1,mode=1,fold={}} end
  local t={cache=records.cache(),source=api.nvim_get_current_win(),file=api.nvim_buf_get_name(0),link=anno.link(),state=state,rows={}}
  local selected
  if args and args.range>0 then
    local matches,parents=lib.at(args.line1,args.line2,false)
    selected=(matches[1] or parents[1] or {}).id
  end
  vim.cmd(vim.o.columns>=80 and "topleft "..math.min(50,math.floor(vim.o.columns*.35)).."vnew" or "botright 10new")
  t.buf,t.win=api.nvim_get_current_buf(),api.nvim_get_current_win()
  vim.b.code_outline_dir=t.cache
  vim.bo.buftype,vim.bo.bufhidden,vim.bo.swapfile,vim.bo.filetype="nofile","wipe",false,"codeoutline"
  vim.wo.wrap,vim.wo.cursorline,vim.wo.number,vim.wo.relativenumber,vim.wo.signcolumn=false,true,false,false,"no"
  active=t
  api.nvim_create_autocmd("WinClosed",{pattern=tostring(t.win),once=true,callback=function()
    active=nil
    pcall(save,t)
  end})
  local function map(key,fn)
    local lhs=(opts.browse_keys or {})[key]
    if lhs~=false then vim.keymap.set("n",lhs or key,safe(function()
      local row=t.rows[api.nvim_win_get_cursor(t.win)[1]]
      fn(row,row and row.item)
    end),{buffer=t.buf,nowait=true,silent=true}) end
  end
  local function toggle(row)
    if not row then return end
    state.fold[row.key]=not state.fold[row.key]
    render(t)
  end
  local function jump(row,item,kind)
    if not item then return toggle(row) end
    assert(api.nvim_win_is_valid(t.source),"源码窗口已关闭，请重新打开侧栏")
    api.nvim_set_current_win(t.source)
    if kind=="v" then vim.cmd("vsplit") end
    source.jump(item)
    if kind=="a" then
      assert(vim.bo.buftype=="" and lib.parentAllowed(item),
        "请先在对应提交中选择可用父节点。")
      edit.child(item,t.win)
      vim.notify("为「"..title(item).."」选择范围，按 <leader>ce，取消用 :CodeOutlineCancelChild")
    end
  end
  for _,key in ipairs({"<CR>","v","a"}) do map(key,function(r,i)jump(r,i,key)end) end
  local function question(step)
    local start=api.nvim_win_get_cursor(t.win)[1]
    local count=api.nvim_buf_line_count(t.buf)
    for offset=1,count do
      local n=(start-1+offset*step)%count+1
      local row=t.rows[n]
      local i=row and row.item
      if i and t.hits[i.id] and i.status=="question" and not i.withdrawn and i.state~="忽略" then
        api.nvim_win_set_cursor(t.win,{n,0})
        if api.nvim_win_is_valid(t.source) then api.nvim_win_call(t.source,function()source.jump(i)end) end
        return
      end
    end
    vim.notify("已展开的筛选结果中没有未解决的疑问")
  end
  map("]q",function()question(1)end)
  map("[q",function()question(-1)end)
  map("A",function(_,i) if i then edit.adopt(i,t.items) end end)
  map("p",function(r,i)
    if not i then return toggle(r) end
    local c=i.record and records.full(i).content or i.formal or {}
    local text=table.concat({title(i),i.url or i.file,c.note or "",c.detail or ""},"\n")
    vim.lsp.util.open_floating_preview(vim.split(text,"\n",{plain=true}),"markdown",{focusable=false,border="rounded",max_width=78,max_height=24})
  end)
  map("H",function(row,item)
    if not item then return end
    local list={}
    local function add(id,rev)
      for n=rev,1,-1 do
        local v=records.revision(id,n)
        local c=v.content
        local r=records.load().rounds[v.roundId]
        table.insert(list,"## "..(r and r.title or v.roundId).." · #"..n.." · "..v.action..
          (v.withdrawal and " ("..v.withdrawal..")" or "")..(v.recoveredFrom and " · 修复 #"..v.recoveredFrom or ""))
        if c.status~="" then table.insert(list,"状态 · "..c.status) end
        table.insert(list,v.source and v.source.url or v.localHint.file)
        table.insert(list,table.concat({c.title,c.note,c.detail},"\n"))
      end
    end
    if row.origin and row.rev then add(row.origin,row.rev)
    else
      if item.record then add(item.id,item.revision) end
      for id,origin in pairs(item.origins or {}) do if id~=item.id then add(id,origin.revision) end end
    end
    if #list==0 then vim.notify("没有本机修订");return end
    vim.lsp.util.open_floating_preview(vim.split(table.concat(list,"\n\n"),"\n",{plain=true}),"markdown",
      {focusable=true,border="rounded",max_width=90,max_height=28})
  end)
  map("h",function(row)
    if not row then return end
    if #row.children>0 and not state.fold[row.key] then toggle(row)
    elseif row.up then api.nvim_win_set_cursor(t.win,{row.up.line,0}) end
  end)
  map("l",function(row)
    if row and #row.children>0 then
      if state.fold[row.key] then toggle(row) else api.nvim_win_set_cursor(t.win,{row.line+1,0}) end
    end
  end)
  for _,k in ipairs({"e","s","t","d","u","r","gN","gU"}) do map(k,function(r,i)
    if not i then return end
    if k=="d" then
      local children={}
      for _,other in ipairs(t.items) do if other.parent==i.id and not other.withdrawn then table.insert(children,title(other)) end end
      if #children>0 and vim.fn.confirm("子级将待定 "..table.concat(children,"、"),"撤回(&Y)\n取消(&N)",2)~=1 then return end
    end
    if k=="r" then api.nvim_set_current_win(t.source) end
    edit.action(i,k)
  end) end
  for k,flag in pairs({f="file",["?"]="question",["!"]="important",x="removed"}) do map(k,function()
    state[flag]=not state[flag]
    if flag=="question" then state.status=nil end
    render(t)
  end) end
  map("/",function()vim.ui.input({prompt="搜索 ",default=state.query},function(q)
    if q then state.query=q~="" and q:lower() or nil;render(t) end
  end)end)
  map("gr",function()
    local list=vim.tbl_values(records.load().rounds)
    table.insert(list,1,{title="所有轮次"})
    vim.ui.select(list,{prompt="轮次",format_item=function(r)return r.title end},function(r)
      if r then state.round=r.id;render(t) end
    end)
  end)
  map("gs",function()
    vim.ui.select({"all","todo","doing","question","verify","done","","review","supplement","draft","organized"},
      {prompt="筛选理解状态",format_item=function(k)return k=="all" and "全部状态" or statusLabel(k)end},function(k)
        if k then
          state.question=nil
          if k=="all" then state.status=nil else state.status=k end
          render(t)
        end
      end)
  end)
  map("gv",function()state.mode=state.mode%3+1;render(t)end)
  map("<Tab>",function()state.scope=state.scope%3+1;render(t)end)
  map("gc",function()
    for k in pairs(state) do if k~="scope" and k~="mode" then state[k]=nil end end
    state.fold={};render(t)
  end)
  map("R",function()records.load(true);render(t,nil,true)end)
  map("g?",function() vim.notify("h/l 折叠展开  回车 定位  p 预览  H 历史  v 分屏  e 编辑  s 状态  t 类型  a 子项  A 归入已有稿\n"..
    "gN 将行批注另建为独立节点  gU 修复旧行批注异常状态\n"..
    "d 撤回  u 恢复  r 关联  / 搜索  f 当前文件  ? 疑问  ! 重点  x 撤回项\n"..
    "]q/[q 下一条／上一条疑问  gs 筛选状态  Tab 范围  gv 视图  gr 轮次  gc 清筛选  R 刷新  q 关闭") end)
  map("q",function()
    save(t);api.nvim_win_close(t.win,true)
    if api.nvim_win_is_valid(t.source) then api.nvim_set_current_win(t.source) end
  end)
  render(t,selected)
  if state.view and not selected then
    local view=state.view;view.lnum=api.nvim_win_get_cursor(t.win)[1];vim.fn.winrestview(view)
  end
end
local function locate()
  if not active then return end
  local line=vim.fn.line(".")
  if vim.bo.modified then return end
  local link=require("code_outline.annotations").link()
  if not link then return end
  local best=ranges.nearest(active.near[link],line)
  vim.wo[active.win].cursorline=best~=nil
  if best then api.nvim_win_set_cursor(active.win,{active.positions[best],0}) end
end
function M.setup(options)
  opts=options
  api.nvim_create_user_command("CodeOutlineBrowse",safe(open),{range=true})
  api.nvim_create_user_command("CodeOutlineLocate",safe(function()
    local origin=api.nvim_get_current_win()
    if not active then open();api.nvim_set_current_win(origin) end
    locate()
  end),{})
  local g=api.nvim_create_augroup("CodeOutlineBrowse",{clear=true})
  api.nvim_create_autocmd({"CursorHold","FocusGained","BufEnter"},{group=g,callback=function(ev)
    if not active or not active.items or records.cache()~=active.cache then return end
    if api.nvim_get_current_win()==active.win then vim.wo[active.win].cursorline=true end
    if vim.bo.buftype=="" then
      local name=api.nvim_buf_get_name(0)
      if active.state.file and active.file~=name then active.stamp=nil end
      active.source=api.nvim_get_current_win();active.file=name;active.link=anno.link()
    end
    if active.stamp~=records.stamp()..anno.stamp(active.cache.."/index.json") then render(active) end
    if ev.event=="CursorHold" and opts.reading_follow and vim.bo.buftype=="" then locate() end
  end})
end
return M
