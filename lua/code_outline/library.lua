local M={}
local records=require("code_outline.records")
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
function M.key(ref)
  return table.concat({ref.path,ref.blockId,ref.line or ""},"\n")
end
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
  for _,other in pairs(db.latest) do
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
    local n,c=item.start,item.record.content
    if not item.withdrawn and (not line or n==line) then
      local icon=c.status~="" and require("code_outline.annotations").status(c.status).." " or ""
      local row=rows[n] or {line=n,status="reading",span=-2,count=0,text=icon..(c.important and "★ " or "")..item.text}
      row.count=row.count+1
      row.has_detail=row.has_detail or c.hasDetail or c.detail~=""
      rows[n]=row
    end
  end
  return rows
end
function M.details(data)
  local rows={}
  for _,item in ipairs(drafts(data.link)) do
    if item.start<=data.last and item["end"]>=data.first then
      if item.record.summary then item.record=records.full(item) end
      local c=item.record.content
      local _,label=require("code_outline.annotations").status(c.status)
      table.insert(rows,{item=item,text=item.text,label=item.state.." · "..label,editable=true})
    end
  end
  return rows
end
function M.all()
  local db=records.load()
  local items,byId,aliases={},{},{}
  local function add(item)
    table.insert(items,item)
    byId[item.id]=item
  end
  local pending=waiting(db)
  for key,entries in pairs(M.snapshot().files) do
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
    for line in pairs(e.lines) do add(M.formal(key,e,tonumber(line))) end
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
      item.missing=nil
      item.state,item.status=state,v.content.status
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
  for _,r in ipairs(store.rounds(store.root())) do
    local ok,s=pcall(store.open,store.root(),r)
    if ok then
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
      if not p or p.withdrawn then item.parent=nil;item.missing=true end
    end
  end
  return vim.tbl_filter(function(i)return not i.hidden end,items),byId,db
end
function M.at(a,b,exact)
  local link=require("code_outline").permalink(a,b,nil,"lookup"):match("^[^#]+")
  local matches,parents={},{}
  for _,item in ipairs(M.all()) do
    if not item.withdrawn and store.key(item)==link and item.start<=a and item["end"]>=b then
      local spans=item.formal and not item.target.line and item.formal.ranges or {item}
      for _,r in ipairs(spans) do
        if r.start<=a and r["end"]>=b then
          table.insert(item.start==a and (item["end"]==b or not exact and item.record and item.record.form=="quick") and matches or parents,item)
          break
        end
      end
    end
  end
  table.sort(parents,function(a,b)return a["end"]-a.start<b["end"]-b.start end)
  return matches,parents
end
return M
