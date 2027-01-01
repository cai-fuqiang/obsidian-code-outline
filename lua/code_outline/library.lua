local M={}
local records=require("code_outline.records")
local ranges=require("code_outline.reading_ranges")
local store=require("code_outline.reading_store")
local stamp=require("code_outline.annotations").stamp
local snapshot,token
function M.snapshot()
  local path=records.cache().."/index.json"
  local nextToken=path..stamp(path)
  if nextToken~=token then
    local ok,data=pcall(store.read,path)
    snapshot=ok and data.format==1 and data.files and data or {files={},updated=0}
    token=nextToken
  end
  return snapshot
end
M.key=records.targetKey
function M.formal(key,e,line,db)
  local repo,path=key:match("^([^/]+/[^/]+)/(.*)")
  local base=repo:gsub("^local:","co-git://")
  if base==repo then base="https://github.com/"..repo end
  local url=e.url or base.."/blob/"..e.sha.."/"..path.."#L"..e.start..(e.start~=e["end"] and "-L"..e["end"] or "")
  local src=records.source(url)
  src.ranges=e.ranges or src.ranges
  local target={path=e.path,blockId=e.id,line=line,source=src}
  local file=e.file or (M.snapshot().roots or {})[repo] and M.snapshot().roots[repo].."/"..src.path or ""
  if file=="" then
    db=db or records.load()
    for _,v in pairs(db.files[url:match("^[^#]+")] or {}) do file=v.file;break end
  end
  local id=M.key(target)
  local text=line and e.lines[tostring(line)] or e.title
  return {formal=e,id=id,target=target,file=file,url=url,start=line or e.start,["end"]=line or e["end"],
    text=text or "",state="已归档",status=not line and e.status or "",updatedAt=0,
    parent=line and M.key({path=e.path,blockId=e.id}) or e.parentId and M.key({path=e.path,blockId=e.parentId})}
end
-- Fold receipts over an older index. Once a complete newer snapshot arrives
-- its omissions (including deleted nodes) are authoritative.
local function waiting(db)
  local out={}
  local snap=M.snapshot()
  for id,r in pairs(db.receipts) do
    if r.entry and ((snap.updated or 0)<r.writtenAt or (snap.failed or 0)>0) then
      local key=M.key({path=r.path,blockId=r.blockId})
      if not out[key] or out[key].writtenAt<r.writtenAt then out[key]=r end
    end
  end
  return out
end
local function archived(item,db)
  local chosen
  for id,r in pairs(db.receipts) do
    if M.key(r)==item.id and db.latest[id] and (not chosen or chosen.writtenAt<r.writtenAt) then
      chosen=r
      item.original=db.latest[id]
    end
  end
  if item.original and item.file=="" then item.file=item.original.file end
end
function M.editable(item)
  if not item.formal then return vim.deepcopy(records.full(item)) end
  local db=records.load()
  local empty
  for id in pairs(db.targets[item.id] or {}) do
    local other=db.latest[id]
    local target=other.record.targetRef
    if target and M.key(target)==item.id and records.state(db,other)~="已归档" then
      if not other.withdrawn then return vim.deepcopy(records.full(other)) end
      -- Resume a cancelled net change on a fresh snapshot. A manually
      -- withdrawn draft remains intact and can still be restored with u.
      if #(other.record.changedFields or {})==0 and (not empty or other.updatedAt>empty.updatedAt) then
        empty=other
      end
    end
  end
  archived(item,db)
  local e=item.formal
  assert(e.editable and e.structure,"旧索引、共享版本或异常节点仅供阅读，请先在 Obsidian 核对。")
  local t=item.target
  local c={title=e.title,note=e.note,detail=e.prose or e.detail,status=e.status or ""}
  if t.line then c={title="",note=e.lines[tostring(t.line)] or "",detail="",status=""} end
  local v=records.new({file=item.file,url=item.url,start=item.start,["end"]=item["end"]},vim.deepcopy(c))
  v.content.kind,v.content.important=e.kind,false
  v.targetRef,v.intent,v.source=t,"update",t.source
  v.base={fields=c,structure=e.structure,generation=M.snapshot().generation}
  if e.prose and not t.line then v.base.reference=e.detail end
  local original=empty or item.original
  if original and (not original.withdrawn or original==empty) then
    local old=original.record
    v.origin=old.origin
    v.id,v.rev,v.createdAt=old.id,old.rev,old.createdAt
    v.base.receipt=db.receipts[v.id] and db.receipts[v.id].writeId
  end
  return v
end
local function drafts(link)
  if not store.root() then return {} end
  local db=records.load()
  local items={}
  for _,item in pairs(db.files[link:match("^[^#]+")] or {}) do
    local state=records.state(db,item)
    if state~="已归档" and state~="忽略" then
      item.state=state
      table.insert(items,item)
    end
  end
  table.sort(items,function(a,b)
    if a["end"]-a.start~=b["end"]-b.start then return a["end"]-a.start<b["end"]-b.start end
    if a.roundId==b.roundId then return a.seq<b.seq end
    return a.updatedAt>b.updatedAt
  end)
  return items
end
function M.overlay(entries,link)
  if not store.root() then return entries end
  local db=records.load()
  local byId={}
  local file=link:match("^[^#]+")
  for _,e in ipairs(entries) do byId[M.key({path=e.path,blockId=e.id})]=e end
  for key,r in pairs(waiting(db)) do
    if r.entry.url:match("^[^#]+")==file then byId[key]=r.entry end
  end
  for _,i in ipairs(drafts(link)) do
    local t=i.record.targetRef
    if t and not i.withdrawn then
      local key=M.key({path=t.path,blockId=t.blockId})
      local e=byId[key]
      if e then
        e=vim.deepcopy(e)
        if t.line then e.lines[tostring(t.line)]=nil
        else e.title,e.note,e.detail,e.hidden="","","",true end
        byId[key]=e
      end
    end
  end
  local out=vim.tbl_values(byId)
  table.sort(out,function(a,b)return a["end"]-a.start<b["end"]-b.start end)
  return out
end
function M.summary(link,line)
  local rows={}
  for _,item in ipairs(drafts(link)) do
    local c=item.record.content
    for _,r in ipairs(ranges.spans(item)) do
      local n=r.start
      if not item.withdrawn and (not line or n==line) then
        local icon=c.status~="" and require("code_outline.annotations").status(c.status).." " or ""
        local row=rows[n] or {line=n,status="reading",span=-2,count=0,text=icon..(c.important and "★ " or "")..item.text}
        row.count=row.count+1
        row.has_detail=row.has_detail or c.hasDetail or c.detail~=""
        rows[n]=row
      end
    end
  end
  return rows
end
function M.details(data)
  local rows={}
  for _,item in ipairs(drafts(data.link)) do
    if ranges.matches(item,data.first,data.last,true) then
      if item.record.summary then item.record=records.full(item) end
      local c=item.record.content
      local _,label=require("code_outline.annotations").status(c.status)
      table.insert(rows,{item=item,text=item.text,label=item.state.." · "..label,editable=true})
    end
  end
  return rows
end
local legacy={}
local function oldRounds(force)
  local root=store.root()
  local token=stamp(root)
  if force or token~=legacy.token then legacy={token=token,rounds=store.rounds(root)} end
  local changed=false
  for _,r in ipairs(legacy.rounds) do
    local path=root.."/"..r.id
    local key=stamp(path.."/round.json")..stamp(path.."/items")..stamp(path.."/receipts.json")
    if not legacy[r.id] or legacy[r.id].token~=key then
      local ok,s=pcall(store.open,root,r)
      legacy[r.id]={token=key,session=ok and s}
      if not ok then vim.notify(tostring(s),vim.log.levels.WARN) end
      changed=true
    end
  end
  if changed then legacy.version={} end
  return legacy
end
local view
local function describe(item,db)
  item.state,item.status=records.state(db,item),item.record.content.status
end
-- The source tree, aliases and reference edges are unchanged by ordinary
-- text/status edits. Replace one immutable item and keep the other branches.
function M.replace(id)
  local db=records.load()
  local change=db.change
  if not view or view.db~=db or not change or change.id~=id or change.generation~=view.generation
      or view.snapshot~=M.snapshot() or not view.positions[id] then return end
  local old,nextItem=change.old,db.latest[id]
  if not old or old~=view.byId[id] or old.withdrawn~=nextItem.withdrawn
      or old.url~=nextItem.url or old.file~=nextItem.file or old.start~=nextItem.start or old["end"]~=nextItem["end"]
      or not vim.deep_equal(old.record.parentRef,nextItem.record.parentRef)
      or not vim.deep_equal(old.record.targetRef,nextItem.record.targetRef) then return end
  describe(nextItem,db)
  if old.state=="忽略" or nextItem.state=="忽略" then return end
  nextItem.parent,nextItem.missing,nextItem.origins=old.parent,old.missing,old.origins
  if nextItem.origins and nextItem.origins[id] then nextItem.origins[id]=nextItem end
  view.items[view.positions[id]],view.byId[id],view.generation=nextItem,nextItem,db.generation
  return nextItem,old
end
function M.all(force)
  local db=records.load()
  local old=oldRounds(force)
  local snap=M.snapshot()
  if not force and view and view.db==db and view.generation==db.generation and view.snapshot==snap
      and view.legacy==old and view.legacyVersion==old.version then
    return view.items,view.byId,db
  end
  local items,byId,aliases={},{},{}
  local function add(item)
    table.insert(items,item)
    byId[item.id]=item
  end
  local pending=waiting(db)
  for key,entries in pairs(snap.files) do
    for _,entry in ipairs(entries) do
      if not pending[M.key({path=entry.path,blockId=entry.id})] then
      add(M.formal(key,entry,nil,db))
      for line in pairs(entry.lines or {}) do add(M.formal(key,entry,tonumber(line),db)) end
      end
    end
  end
  for _,r in pairs(pending) do
    local e=r.entry
    local src=records.source(e.url)
    local key=src.repo.."/"..src.path
    local item=M.formal(key,e)
    item.state="已写入待刷新";add(item)
    for line in pairs(e.lines or {}) do
      local child=M.formal(key,e,tonumber(line),db)
      child.state=item.state
      add(child)
    end
  end
  for id,r in pairs(db.receipts) do
    if byId[M.key(r)] and db.latest[id] then
      local i=byId[M.key(r)]
      if i.file=="" then i.file=db.latest[id].file end
      i.origins=i.origins or {}
      i.origins[id]=db.latest[id]
      if not i.writtenAt or i.writtenAt<r.writtenAt then
        i.roundId,i.seq,i.writtenAt=db.latest[id].roundId,db.latest[id].seq,r.writtenAt
      end
    end
    aliases[id]=M.key(r)
  end
  for id,item in pairs(db.latest) do
    local state=records.state(db,item)
    local v=item.record
    if state~="已归档" then
      item.missing,item.origins=nil,nil
      describe(item,db)
      local p=v.parentRef
      item.parent=p and (p.id or M.key(p))
      if v.targetRef and not item.withdrawn and state~="忽略" then
        local key=M.key(v.targetRef)
        if byId[key] then
          byId[key].hidden=true
          item.parent=byId[key].parent
          item.origins=byId[key].origins
        end
        aliases[key]=id
      end
      add(item)
    end
  end
  for _,r in ipairs(old.rounds) do
    local s=old[r.id].session
    if s then
      local receipts=store.receipts(s)
      db.rounds[r.id]=r
      for _,item in ipairs(s.items) do
        if not receipts[item.id] and not db.continued[r.id..":"..item.id] then
          item.legacy=true
          item.state=item.withdrawn and "已撤回" or "旧稿"
          item.status=item.kind=="question" and "question" or ""
          add(item)
        end
      end
    end
  end
  for _,item in ipairs(items) do
    if item.parent then
      local parent=aliases[item.parent] or item.parent
      item.parent=aliases[parent] or parent
      local p=byId[item.parent]
      if not p or p.withdrawn or p.state=="忽略" then item.parent=nil;item.missing=true end
    end
  end
  local visible,positions={},{}
  for _,i in ipairs(items) do
    if not i.hidden then table.insert(visible,i);positions[i.id]=#visible end
  end
  view={items=visible,byId=byId,positions=positions,generation=db.generation,db=db,snapshot=snap,
    legacy=old,legacyVersion=old.version}
  return visible,byId,db
end
function M.path(item,byId)
  local path,seen={},{}
  while item and not seen[item.id] do
    seen[item.id]=true
    local title=item.record and item.record.content.title or ""
    table.insert(path,1,(title~="" and title or item.text).." · "..ranges.label(item))
    if item.formal and not item.parent then table.insert(path,1,item.formal.path) end
    item=byId[item.parent]
  end
  return table.concat(path," › ")
end
function M.parentAllowed(item)
  local t=item.target or item.record and item.record.targetRef
  return not item.withdrawn and item.state~="忽略" and not item.legacy and not (t and t.line)
    and (item.formal or item.record and item.record.form=="node")
end
function M.sameRange(v)
  if not v.source or v.targetRef then return end
  local items,byId=M.all()
  for _,i in ipairs(items) do
    local a=i.record or i.target
    local t=i.target or i.record and i.record.targetRef
    local same
    if t and t.line then
      same=store.key(i)==store.key(v.localHint) and i.start==v.localHint.start and i["end"]==v.localHint["end"]
    else same=a and records.contains(a,v) and records.contains(v,a) end
    if i.id~=v.id and not i.withdrawn and same then
      return (i.formal and "正式节点" or "草稿").." · "..M.path(i,byId)
    end
  end
end
function M.at(a,b,exact)
  local link=require("code_outline").permalink(a,b,nil,"lookup"):match("^[^#]+")
  local matches,parents={},{}
  for _,item in ipairs(M.all()) do
    if not item.withdrawn and item.state~="忽略" and store.key(item)==link and ranges.matches(item,a,b) then
      table.insert(item.start==a and (item["end"]==b or not exact and item.record and item.record.form=="quick") and matches or parents,item)
    end
  end
  table.sort(parents,function(a,b)return a["end"]-a.start<b["end"]-b.start end)
  return matches,parents
end
return M
