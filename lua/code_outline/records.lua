-- Immutable revisions, shared with the desktop inbox. Only the summary in
-- ~/.cache is disposable. A writer checks the actual revision under the lease.
local M = {}
local store = require("code_outline.reading_store")
local uv, read, write = vim.uv, store.read, store.write
local stamp = require("code_outline.annotations").stamp
local cached
function M.cache() return ((vim.b.code_outline_dir or vim.g.code_outline_dir or ""):gsub("/+$","")) end
function M.root() return (assert(store.root(), "请先配置本机联动目录。"):gsub("/rounds$", "/v2")) end
function M.vault() return vim.fs.basename(M.cache()) end
function M.enabled()
  if not store.root() then return false end
  if uv.fs_stat(M.root().."/rounds") then return true end
  local ok, caps = pcall(read, M.cache().."/reading.json")
  return ok and caps.format == 2 and caps.vaultId == M.vault()
end
local function mkdir(dir)
  vim.fn.mkdir(dir, "p", 448)
  assert((uv.fs_lstat(dir) or {}).type == "directory", "无法打开目录 "..dir)
end
local function names(dir)
  if not uv.fs_stat(dir) then return function() end end
  assert(uv.fs_lstat(dir).type == "directory", "无效目录 "..dir)
  return vim.fs.dir(dir)
end
function M.locked(fn)
  local base = vim.fs.dirname(M.root())
  mkdir(base)
  local s = {lock=base.."/review.lock", short=true}
  store.acquire(s)
  local ok, result = pcall(fn)
  store.release(s)
  if not ok then error(result, 0) end
  return result
end
local function json(file,vault)
  assert((uv.fs_lstat(file) or {}).type == "file", "文件无效 "..file)
  local v = read(file)
  assert(v.format == 2 and v.vaultId == (vault or M.vault()), "格式或库不符 "..file)
  return v
end
local function roundFile(id)
  assert(store.valid(id))
  return M.root().."/rounds/"..id..".json"
end
local roundCache={}
function M.rounds(force)
  local rounds = {}
  for name in names(M.root().."/rounds") do
    local id = name:match("^(%x+)%.json$")
    if store.valid(id) then
      local file=roundFile(id)
      local prior=roundCache[file]
      local token=stamp(file)
      local ok,r
      if not force and prior and prior.stamp==token then ok,r=true,prior.value
      else ok,r=pcall(json,file) end
      if ok and r.id==id and type(r.title)=="string" and type(r.updatedAt)=="number" and
          ({active=true,paused=true,finished=true})[r.status] then
        roundCache[file]={stamp=token,value=r}
        table.insert(rounds,r)
      else vim.notify("轮次异常 "..roundFile(id),vim.log.levels.WARN) end
    end
  end
  table.sort(rounds,function(a,b) return a.updatedAt>b.updatedAt end)
  return rounds
end
local function history(id)
  assert(store.valid(id))
  return M.root().."/records/"..id
end
local function head(id,folder)
  local count, last = 0,0
  local iter=folder and vim.fs.dir(folder) or names(history(id))
  for name in iter do
    if name:match("%.json$") then
      local rev=assert(tonumber(name:match("^([1-9]%d*)%.json$")),"无效修订 "..name)
      last,count = math.max(last,rev),count+1
    end
  end
  assert(count==last,"修订不连续 "..(folder or history(id)))
  return last
end
function M.revision(id,rev,folder,vault)
  local file=(folder or history(id)).."/"..rev..".json"
  local v=json(file,vault)
  assert(v.id==id and v.rev==rev and (rev==1 and v.prevRev==nil or v.prevRev==rev-1)
    and store.valid(v.roundId) and type(v.seq)=="number" and type(v.content)=="table"
    and type(v.localHint)=="table" and type(v.localHint.file)=="string"
    and type(v.savedAt)=="number" and type(v.content.note)=="string"
    and type(v.content.detail)=="string" and type(v.content.title)=="string","损坏的修订 "..file)
  return v
end
function M.source(url)
  if not url then return end
  local repo,sha,path,a,b=url:gsub("^co%-git://","https://github.com/local:"):match(
    "^https://github%.com/([^/]+/[^/]+)/blob/(%x+)/([^#]+)#L(%d+)%-?L?(%d*)$")
  assert(sha and #sha==40,"固定链接无效")
  return {repo=repo,sha=sha,path=vim.uri_decode(path),url=url,ranges={{start=tonumber(a),["end"]=tonumber(b) or tonumber(a)}}}
end
function M.item(v)
  local c,h=v.content,v.localHint
  local text = c.note~="" and c.note or c.title~="" and c.title or c.detail:match("[^\n]+") or ("L"..h.start)
  return {id=v.id,revision=v.rev,roundId=v.roundId,seq=v.seq,createdAt=v.createdAt,updatedAt=v.savedAt,
    withdrawn=v.action=="withdraw",kind=c.status=="question" and "question" or c.important and "important" or "note",
    text=text,file=h.file,start=h.start,["end"]=h["end"],reason=h.reason,cargoKey=h.cargoKey,
    url=v.source and v.source.url,record=v}
end
function M.stamp()
  local dir=M.root()
  return dir..stamp(dir.."/rounds")..stamp(dir.."/records")..stamp(dir.."/change")..
    stamp(dir.."/receipts")..stamp(dir.."/review/queue.json")..stamp(dir.."/intents")
end
local function each(dir,fn,strict)
  local failed=false
  for name in names(dir) do
    if name:match("%.json$") then
      local file=dir.."/"..name
      local ok,err=pcall(function() fn(json(file),name) end)
      if not ok then
        failed=true
        if strict then error(file.." · "..tostring(err)) end
        vim.notify(file.." · "..tostring(err),vim.log.levels.ERROR)
      end
    end
  end
  return failed
end
function M.targetKey(t)
  return table.concat({t.path,t.blockId,t.line or ""},"\n")
end
local function relation(db,v,add)
  local function link(index,key)
    index[key]=index[key] or {}
    index[key][v.id]=add or nil
  end
  if v.targetRef then link(db.targets,M.targetKey(v.targetRef)) end
  if v.parentRef and v.parentRef.id then link(db.children,v.parentRef.id) end
end
local function index(db,v)
  local item=M.item(v)
  db.latest[v.id]=item
  relation(db,v,true)
  local key=store.key(item)
  if key then
    db.files[key]=db.files[key] or {}
    db.files[key][v.id]=item
  end
  if v.origin then db.continued[v.origin.roundId..":"..v.origin.id]=v.id end
end
local function member(db,v)
  local key=v.roundId
  db.members[key]=db.members[key] or {}
  db.sequence[key]=db.sequence[key] or {}
  db.members[key][v.id]=v.rev
  db.sequence[key][v.id]=v.seq
end
-- The summary is an acceleration hint. Writes always compare the on-disk
-- revision, and re-opening an editor always reads the immutable body.
local function generation(root)
  return root..stamp(root.."/change")..stamp(root.."/records")
end
local function summary(db)
  local out={format=2,vaultId=db.vaultId,token=db.generation,members=db.members,sequence=db.sequence,records={}}
  for _,item in pairs(db.latest) do
    local v=item.record
    if not v.summary then
      local first=v.content.detail:match("^[^\n]*") or ""
      if #first>256 then first=vim.fn.strcharpart(first,0,160) end
      v=vim.tbl_extend("force",v,{summary=true,content=vim.tbl_extend("force",v.content,{
        detail=first,hasDetail=v.content.detail~=""})})
      v.base=nil
    end
    table.insert(out.records,v)
  end
  mkdir(db.cache)
  write(db.cache.."/reading-index.json",out)
end
local function schedule(db)
  local key={}
  db.timer=key
  vim.defer_fn(function()
    if cached==db and db.timer==key and db.generation==generation(db.root) then pcall(summary,db) end
  end,600)
end
function M.full(item)
  if item.record.summary then return M.revision(item.id,item.revision) end
  return item.record
end
function M.load(force)
  local token=M.stamp()
  if not force and cached and cached.token==token then return cached end
  local db={token=token,latest={},files={},rounds={},receipts={},blocked={},progress={},continued={},members={},
    sequence={},targets={},children={}}
  for _,r in ipairs(M.rounds(force)) do db.rounds[r.id]=r end
  local root=M.root()
  db.vaultId,db.root,db.cache,db.generation=M.vault(),root,M.cache(),generation(root)
  local previous=not force and cached and cached.root==root and cached
  local ok,data
  if not force and not previous then ok,data=pcall(json,db.cache.."/reading-index.json") end
  if previous and previous.generation==db.generation then
    for _,k in ipairs({"latest","files","members","sequence","targets","children","continued"}) do db[k]=previous[k] end
  elseif ok and data.token==db.generation and type(data.records)=="table" and type(data.members)=="table" then
    local loaded=pcall(function()
      db.members=data.members
      db.sequence=data.sequence or {}
      assert(vim.islist(data.records))
      for _,v in ipairs(data.records) do
        assert(v.summary and store.valid(v.id) and v.vaultId==db.vaultId and v.format==2 and not db.latest[v.id])
        index(db,v)
      end
      for _,members in pairs(db.members) do
        for id,rev in pairs(members) do assert(rev<=db.latest[id].revision) end
      end
    end)
    if not loaded then return M.load(true) end
  else
    -- Existing immutable revisions cannot change. On a peer publication
    -- reuse known bodies, reading just the new suffix for each changed ID.
    local present={}
    for id,kind in names(root.."/records") do
      if store.valid(id) and kind=="directory" then
        local ok,err=pcall(function()
          local folder=root.."/records/"..id
          local rev=head(id,folder)
          local known=previous and previous.latest[id]
          if known and known.revision<=rev then
            present[id]=true
            if known.revision==rev then index(db,known.record);return end
          end
          for n=(present[id] and known.revision or 0)+1,rev do
            local ok,v=pcall(M.revision,id,n,folder,db.vaultId)
            if ok then
              member(db,v)
              if n==rev then index(db,v) end
            else vim.notify(tostring(v),vim.log.levels.ERROR) end
          end
          if not db.latest[id] then
            for key,members in pairs(db.members) do members[id],db.sequence[key][id]=nil,nil end
          end
        end)
        if not ok then vim.notify(history(id).." · "..tostring(err),vim.log.levels.ERROR) end
      end
    end
    if previous then
      for key,members in pairs(previous.members) do
        for id,rev in pairs(members) do
          if present[id] and db.latest[id] and not (db.members[key] or {})[id] then
            member(db,{roundId=key,id=id,rev=rev,seq=(previous.sequence[key] or {})[id]})
          end
        end
      end
    end
    if next(db.latest) then schedule(db) end
  end
  db.invalidReceipt=each(root.."/receipts",function(row,name)
    assert(store.valid(row.writeId) and name==row.writeId..".json","回执 ID 不符")
    for id,r in pairs(row.receipts) do
      assert(store.valid(id) and r.writeId==row.writeId and r.path==row.path and type(r.revision)=="number" and r.blockId,"回执内容不完整")
      assert(not db.receipts[id] or db.receipts[id].revision~=r.revision or db.receipts[id].writeId==r.writeId,
        "同一修订存在多份回执，请核对备份")
      if not db.receipts[id] or r.revision>db.receipts[id].revision then db.receipts[id]=r end
    end
  end)
  each(root.."/intents",function(row)
    for id in pairs(row.receipts) do db.blocked[id]=true end
  end)
  local progress=root.."/review/queue.json"
  if uv.fs_stat(progress) then
    local ok,data=pcall(json,progress)
    if ok then db.progress=data.edits or {} else vim.notify(tostring(data),vim.log.levels.ERROR) end
  end
  cached=db
  return db
end
function M.state(db,item)
  local v=item.record
  local receipt=db.receipts[item.id]
  local progress=db.progress[item.id]
  if db.blocked[item.id] then return "待核对" end
  if receipt and receipt.revision==v.rev then return "已归档" end
  if item.withdrawn then return "已撤回" end
  if M.lineConflict(v) then return "行状态冲突 · gU 修复" end
  if progress and progress.revision==v.rev then
    if progress.state=="ignored" then return "忽略" end
    if progress.state=="later" then return "暂留" end
    if progress.incoming or progress.recheck then return "审核冲突" end
  end
  if not item.url then return "待定位" end
  if v.visibility=="local" then return "仅本机" end
  if v.targetRef then return "修改" end
  return (db.rounds[v.roundId] or {}).status=="finished" and "待审核" or "本地"
end
local function refresh(s)
  local db=M.load()
  s.items,s.seq,s.count,s.questions={},0,0,0
  for id,rev in pairs(db.members[s.round.id] or {}) do
    local item=db.latest[id] and db.latest[id].revision==rev and db.latest[id] or M.item(M.revision(id,rev))
    table.insert(s.items,item)
    s.seq=math.max(s.seq,item.seq)
    if not item.withdrawn then
      s.count=s.count+1
      if item.kind=="question" then s.questions=s.questions+1 end
    end
  end
  table.sort(s.items,function(a,b)return a.seq<b.seq end)
  return s
end
function M.open(root,r)
  return refresh({root=root,round=r,path=M.root().."/rounds",lock=roundFile(r.id)..".lock"})
end
function M.create(root,title)
  mkdir(M.root().."/rounds")
  local r={id=store.id(),format=2,vaultId=M.vault(),title=title,status="active",createdAt=store.now(),updatedAt=store.now()}
  local s=M.open(root,r)
  store.acquire(s)
  local ok,err=pcall(M.locked,function()write(roundFile(r.id),r,true)end)
  if not ok then store.release(s);error(err) end
  if cached then cached.rounds[r.id]=r end
  return s
end
local function transition(s,status)
  if not s.token then store.acquire(s) end
  local ok,err=pcall(M.locked,function()
    local r=json(roundFile(s.round.id))
    assert(r.status~="finished" and read(s.lock).token==s.token,"本轮已结束或占用发生变化")
    r.status,r.updatedAt=status,store.now()
    write(roundFile(r.id),r)
    s.round=r
  end)
  if not ok or status~="active" then store.release(s) end
  if not ok then error(err,0) end
  if status=="active" then refresh(s) end
end
function M.stop(s,status) transition(s,status) end
function M.resume(s) transition(s,"active") end
function M.new(loc,content,form)
  local source=M.source(loc.url)
  return {format=2,vaultId=M.vault(),id=store.id(),rev=0,form=form or "node",source=source,
    localHint=loc,content=content or {title="",note="",detail="",kind="block",status="",important=false},
    intent=form=="quick" and "decide" or "child",visibility="review",action="save"}
end
function M.quick(change)
  return M.new(change,{raw=change.text,category=change.kind,title="",detail="",note=change.text,kind="block",
    status=change.kind=="question" and "question" or "",important=change.kind=="important"},"quick")
end
local function checkParent(v,db)
  local seen={[v.id]=true}
  local child=v
  assert(not v.parentRef or v.content.kind~="function","完整函数需独立归档")
  while child.parentRef and child.parentRef.id do
    local id=child.parentRef.id
    assert(not seen[id],"父子关系形成循环")
    seen[id]=true
    local parent=assert(db.latest[id],"父级缺失")
    local receipt=db.receipts[id]
    if receipt and receipt.revision==parent.revision then
      local e=receipt.entry
      assert(e and not receipt.line,"已归档父级请重新选择正式节点")
      local a=M.source(e.url)
      a.ranges=e.ranges or a.ranges
      assert(M.contains({source=a},child) and not M.contains(child,{source=a}),"父级归档后范围已变化")
      break
    end
    assert(not parent.withdrawn and parent.record.form=="node" and not (parent.record.targetRef and parent.record.targetRef.line)
      and M.state(db,parent)~="忽略","请先指定有效的父节点")
    assert(not M.contains(child,parent.record) and M.contains(parent.record,child),"父级必须包含同一文件、同一版本中的选区。")
    child=parent.record
  end
  for id in pairs(db.children[v.id] or {}) do
    local other=db.latest[id]
    if not other.withdrawn and M.state(db,other)~="已归档" then
      assert(M.contains(v,other.record) and not M.contains(other.record,v),"选区不再包含子级「"..other.text.."」，请先调整子级")
    end
  end
end
function M.contains(parent,child)
  local a,b=parent.source,child.source
  if not a or not b or a.repo~=b.repo or a.sha~=b.sha or a.path~=b.path then return false end
  for _,span in ipairs(b.ranges) do
    local inside=false
    for _,p in ipairs(a.ranges) do
      if p.start<=span.start and p["end"]>=span["end"] then inside=true end
    end
    if not inside then return false end
  end
  return true
end
local fields={"title","note","detail","status"}
local statuses={[""]=true,todo=true,doing=true,question=true,verify=true,done=true,review=true,
  supplement=true,draft=true,organized=true}
function M.lineConflict(v)
  return v.targetRef and v.targetRef.line and v.content.status~=""
end
-- A previous action describes one immutable revision, never the next edit.
-- Only an explicit d/u request is allowed to carry a withdrawal/restoration.
function M.prepare(v,action)
  v.action=action or "save"
  v.withdrawal=action=="withdraw" and "manual" or nil
  local t,c=v.targetRef,v.content
  local a,h=v.source,v.localHint
  assert(h.start>0 and h.start%1==0 and h["end"]>=h.start and h["end"]%1==0 and type(h.file)=="string","本机位置无效")
  if a then
    local ref=M.source(a.url)
    assert(a.repo==ref.repo and a.sha==ref.sha and a.path==ref.path and (t or #a.ranges==1)
      and a.ranges[1].start==ref.ranges[1].start and a.ranges[#a.ranges]["end"]==ref.ranges[1]["end"],
      "固定源码与范围不符")
    local last=0
    for _,span in ipairs(a.ranges) do
      assert(span.start%1==0 and span["end"]%1==0 and span.start>last and span["end"]>=span.start,"区间无效")
      last=span["end"]
    end
  end
  assert(statuses[c.status] and type(c.kind)=="string","无效的节点状态或类型")
  for _,k in ipairs(fields) do assert(type(c[k])=="string","节点字段无效 "..k) end
  if not t then
    assert(v.intent~="update" and vim.tbl_contains({"","block","call","flow","function"},c.kind),"无效的节点类型")
    return
  end
  local b=v.base
  assert(v.form=="node" and v.intent=="update" and t.path and t.path~="" and t.blockId and t.blockId~="" and
    b and b.fields and statuses[b.fields.status] and b.structure and b.structure~="" and
    v.source and vim.deep_equal(t.source,v.source),"正式节点基线无效")
  v.changedFields={}
  for _,k in ipairs(fields) do
    assert(type(b.fields[k])=="string","正式节点基线字段无效 "..k)
    if c[k]~=b.fields[k] then table.insert(v.changedFields,k) end
  end
  if t.line then
    local valid=false
    for _,r in ipairs(t.source.ranges) do
      if r.start<=t.line and t.line<=r["end"] then valid=true end
    end
    assert(valid and t.line%1==0 and t.line>=1,"行批注位置不在所属节点内")
    assert(c.title=="" and c.detail=="" and c.status=="" and b.fields.title=="" and b.fields.detail==""
      and b.fields.status=="" and not c.note:find("[\r\n%z]") and not b.fields.note:find("[\r\n%z]"),
      "行批注只能编辑单行文字，按 gN 升为独立节点")
  end
  if #v.changedFields==0 then
    assert(v.rev>0 and not action,"没有净修改，请编辑正式节点")
    v.action,v.withdrawal="withdraw","empty"
  end
end
function M.save(s,value,action)
  assert(s and s.round.format==2 and value.vaultId==M.vault(),"请先结束旧轮次或切回原库")
  return M.locked(function()
    local v=vim.deepcopy(value)
    assert(s.token and read(s.lock).token==s.token and json(roundFile(s.round.id)).status=="active","请先恢复阅读")
    assert(head(v.id)==v.rev,"已有更新，请对照最新修订或另存副本")
    M.prepare(v,action)
    local db=M.load()
    assert(not db.invalidReceipt,"回执异常，停止发布，请核对备份")
    each(M.root().."/intents",function(intent)
      assert(not intent.receipts[v.id],"上次写入未决，请先在 Obsidian 核对")
    end,true)
    if v.origin and v.rev==0 then
      local o=v.origin
      assert(store.valid(o.roundId) and store.valid(o.id),"无效旧稿")
      local dir=store.root().."/"..o.roundId
      local function optional(path)return uv.fs_stat(dir..path) and read(dir..path) or {} end
      local p=optional("/progress.json")
      local original=read(dir.."/items/"..o.id..".json")
      assert(read(dir.."/round.json").status=="finished" and not original.withdrawn and original.revision==o.revision
        and not original.needsReview and not db.continued[o.roundId..":"..o.id] and not optional("/receipts.json")[o.id]
        and not next(p.drafts or {}) and not (p.edits or {})[o.id] and not vim.tbl_contains(p.selected or {},o.id),
        "请先在收件箱核对旧稿、进度和回执")
      for _,g in ipairs(p.merges or {})do assert(not vim.tbl_contains(g,o.id),"请先拆开合并")end
      for _,row in ipairs(optional("/writing.json"))do assert(not row.receipts[o.id],"存在未决写入")end
    end
    if v.targetRef then
      for id in pairs(db.targets[M.targetKey(v.targetRef)] or {}) do
        local other=db.latest[id]
        assert(id==v.id or other.withdrawn or M.state(db,other)=="已归档","已有同一目标的修改，请打开最新草稿")
      end
    end
    local receipt=db.receipts[v.id]
    assert(not receipt or receipt.revision<=v.rev,"原稿缺少已归档版本，请核对备份")
    assert(not (v.base and v.base.receipt) or receipt,"缺少归档回执，请从备份恢复")
    assert(not receipt or v.targetRef and v.base and v.base.receipt==receipt.writeId and M.targetKey(v.targetRef)==M.targetKey(receipt),
      "已归档，请基于归档结果修改。")
    if receipt and receipt.revision==v.rev then
      assert(v.action=="save","已归档的内容不能撤回或恢复。")
    end
    if v.action~="withdraw" then
      checkParent(v,db)
      if v.parentRef and not v.parentRef.id then
        assert(not v.parentRef.line and M.contains(v.parentRef,v) and not M.contains(v,v.parentRef),"请核对正式父级范围")
      end
    end
    v.prevRev=v.rev>0 and v.rev or nil
    v.rev,v.seq,v.roundId=v.rev+1,s.seq+1,s.round.id
    v.createdAt,v.savedAt=v.createdAt or store.now(),store.now()
    mkdir(history(v.id))
    write(M.root().."/change",store.id())
    write(history(v.id).."/"..v.rev..".json",v,true)
    -- Invalidate readers which sampled the pre-publication marker.
    pcall(write,M.root().."/change",store.id())
    local old=db.latest[v.id]
    if old and store.key(old) then db.files[store.key(old)][v.id]=nil end
    if old then relation(db,old.record,false) end
    index(db,v)
    member(db,v)
    db.token=M.stamp()
    db.change={id=v.id,generation=db.generation,old=old}
    db.generation=generation(db.root)
    schedule(db)
    local item=db.latest[v.id]
    if old and old.roundId==v.roundId then
      for i,prior in ipairs(s.items) do if prior.id==v.id then table.remove(s.items,i);break end end
      if not old.withdrawn then
        s.count=s.count-1
        if old.kind=="question" then s.questions=s.questions-1 end
      end
    end
    s.seq=v.seq
    table.insert(s.items,item)
    if not item.withdrawn then
      s.count=s.count+1
      if item.kind=="question" then s.questions=s.questions+1 end
    end
    return item
  end)
end
M.mkdir,M.names,M.json=mkdir,names,json
return M
