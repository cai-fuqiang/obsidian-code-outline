-- Export the immutable history and both ends' journals, never locks or caches.
local M={}
local store=require("code_outline.reading_store")
local records=require("code_outline.records")
local uv=vim.uv
local function allowed(path)
  local area,name=path:match("^(%a+)/([%x]+)%.json$")
  if area then return (area=="rounds" or area=="receipts" or area=="intents") and store.valid(name) end
  if path=="review/queue.json" then return true end
  local id,rev=path:match("^records/(%x+)/([1-9]%d*)%.json$")
  if id then return store.valid(id) end
  local session,record=path:match("^recovery/(%x+)/(%x+)%-%d+%.json$")
  return store.valid(session) and store.valid(record)
end
function M.export()
  return records.locked(function()
    local root=records.root()
    local data={format=2,vaultId=records.vault(),createdAt=store.now(),files=vim.empty_dict()}
    local function collect(prefix)
      for name,kind in records.names(root.."/"..prefix) do
        local path=prefix..name
        if kind=="directory" then collect(path.."/")
        elseif allowed(path) then
          assert(kind=="file",path)
          data.files[path]=records.json(root.."/"..path)
        elseif path:match("%.json$") then error("未知格式，未导出 "..path) end
      end
    end
    for _,area in ipairs({"rounds","records","receipts","review","intents","recovery"}) do collect(area.."/") end
    local dir=vim.fs.dirname(root).."/exports"
    records.mkdir(dir)
    local file=dir.."/reading-v2-"..store.id()..".json"
    store.write(file,data,true)
    return file
  end)
end
function M.restore(file)
  local data=records.json(file)
  return records.locked(function()
    local root=records.root()
    local missing={}
    for path,value in pairs(data.files) do
      assert(allowed(path) and value.format==2 and value.vaultId==records.vault(),"无效备份路径或版本 "..path)
      local id,n=path:match("^records/(%x+)/(%d+)%.json$")
      if id then assert(value.id==id and value.rev==tonumber(n),path) end
      local full=root.."/"..path
      local stat=uv.fs_lstat(full)
      if not stat then table.insert(missing,path)
      elseif not vim.deep_equal(records.json(full),value) then
        assert(path=="review/queue.json" or path:match("^rounds/"),"存在不同的本机版本，未覆盖 "..path)
      end
    end
    -- Publish evidence first, records next, and release rounds last. A crash
    -- cannot expose an archived revision as a new unreviewed note.
    local rank={receipts=1,intents=2,records=3,recovery=4,review=5,rounds=6}
    table.sort(missing,function(a,b)return rank[a:match("^%a+")]<rank[b:match("^%a+")]end)
    records.mkdir(root)
    store.write(root.."/change",store.id())
    for _,path in ipairs(missing) do
      local value=data.files[path]
      local dest=root.."/"..path
      if path:match("^rounds/") and value.status=="active" then value.status="paused" end
      if path=="review/queue.json" then value.selected={} end
      records.mkdir(vim.fs.dirname(dest))
      store.write(dest,value,true)
    end
    return #missing
  end)
end
function M.setup()
  local safe=require("code_outline.reading").safe
  vim.api.nvim_create_user_command("CodeOutlineBackup",safe(function()
    vim.notify("已导出本库 v2 明文笔记和源码路径 · "..M.export())
  end),{})
  vim.api.nvim_create_user_command("CodeOutlineRestore",safe(function(args)
    if vim.fn.confirm("仅补入同库缺少的文件，不覆盖本机进度。确认恢复？","恢复(&Y)\n取消(&N)",2)==1 then
      local n=M.restore(vim.fn.expand(args.args))
      records.load(true)
      require("code_outline.browse").refresh()
      vim.notify("已恢复 "..n.." 个文件")
    end
  end),{nargs=1,complete="file"})
end
return M
