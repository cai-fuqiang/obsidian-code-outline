local M={}
local source=require("code_outline.reading_source")
local records=require("code_outline.records")

-- Keep local Cargo positions and explicit line annotations separate from
-- the URI of their upstream source or containing formal node.
function M.spans(item)
  local target=item.target or item.record and item.record.targetRef
  if item.cargoKey or target and target.line then return {item} end
  local anchor=item.record and item.record.source or target and target.source
  return anchor and anchor.ranges or item.ranges or {item}
end
function M.matches(item,a,b,overlap)
  for _,r in ipairs(M.spans(item)) do
    if overlap and r.start<=b and r["end"]>=a or r.start<=a and r["end"]>=b then return true end
  end
  return false
end
local function label(a,b)
  return "L"..a..(a==b and "" or "–"..b)
end
function M.label(item)
  local spans=M.spans(item)
  if #spans==1 then return label(spans[1].start,spans[1]["end"]) end
  local parts={}
  for _,r in ipairs(spans) do table.insert(parts,label(r.start,r["end"])) end
  return table.concat(parts,"、")
end
-- One sorted interval index per visible source identity. A midpoint stores
-- the maximum end of its subtree, so following the cursor can prune complete
-- branches, including gaps within a disjoint formal anchor.
function M.index(items)
  local intervals={}
  for _,item in ipairs(items) do
    local target=item.target or item.record and item.record.targetRef
    for _,span in ipairs(M.spans(item)) do
      table.insert(intervals,{a=span.start,b=span["end"],id=item.id,
        rank=target and target.line and -1 or span["end"]-span.start})
    end
  end
  table.sort(intervals,function(a,b)return a.a<b.a or a.a==b.a and a.id<b.id end)
  local function build(left,right)
    if left>right then return 0 end
    local mid=math.floor((left+right)/2)
    local node=intervals[mid]
    node.last=math.max(node.b,build(left,mid-1),build(mid+1,right))
    return node.last
  end
  build(1,#intervals)
  return intervals
end
function M.nearest(intervals,line)
  if not intervals then return end
  local best
  local function visit(left,right)
    if left>right or intervals[left].a>line then return end
    local mid=math.floor((left+right)/2)
    local node=intervals[mid]
    if node.last<line then return end
    if node.a<=line and node.b>=line and (not best or node.rank<best.rank) then best=node end
    visit(left,mid-1)
    visit(mid+1,right)
  end
  visit(1,#intervals)
  return best and best.id
end
function M.set(v,a,b)
  assert(v.source and not v.targetRef and not v.localHint.cargoKey,"请从原文件核对位置")
  assert(a and b and a>0 and b>=a,"范围无效")
  local url=v.source.url:match("^[^#]+").."#L"..a..(a==b and "" or "-L"..b)
  v.parentHint,v.manualDefinition=nil,nil
  v.source=records.source(url)
  v.localHint.url,v.localHint.start,v.localHint["end"]=url,a,b
end

local definitions={function_definition=true,function_item=true,function_declaration=true,method_declaration=true}
local branches={if_statement=true,else_clause=true,for_statement=true,for_range_loop=true,while_statement=true,
  do_statement=true,switch_statement=true,case_statement=true,if_expression=true,for_expression=true,
  while_expression=true,loop_expression=true,match_expression=true,match_arm=true}
local languages={c="c",h="c",cc="cpp",cpp="cpp",hpp="cpp",rs="rust",py="python",go="go",
  js="javascript",ts="typescript",lua="lua"}
local function bounds(n)
  local first,_,last,col=n:range()
  return first+1,col==0 and last or last+1
end
local function enclosing(data,path,a,b,kind)
  local lang=languages[path:match("%.([^./]+)$")]
  if not lang then return end
  local parser=vim.treesitter.get_string_parser(data,lang)
  local root=parser:parse()[1]:root()
  local lines=vim.split(data,"\n",{plain=true})
  local kinds=kind=="function" and definitions or branches
  local row=a
  while row<=b and not lines[row]:find("%S") do row=row+1 end
  if row>b then return end
  local col=lines[row]:find("%S")-1
  local n=root:named_descendant_for_range(row-1,col,row-1,col+1)
  while n do
    if kinds[n:type()] and not n:has_error() then
      local first,last=bounds(n)
      -- A C 'if' or Rust 'if let' with an else arm has two distinct
      -- branches. Prefer the consequence when the selection fits it.
      if kind=="flow" then
        local body=n:field("consequence")[1]
        if body then
          local _,finish=bounds(body)
          if b<=finish then last=finish end
        end
      end
      if kind=="function" or first<=a and b<=last then return first,last end
    end
    n=n:parent()
  end
end
function M.checkBounds(v,a,b)
  local data=source.blob(v)
  if not data then return end
  local _,count=data:gsub("\n","")
  if data:sub(-1)~="\n" then count=count+1 end
  assert(a>=1 and b<=count,"范围超出固定提交，共 "..count.." 行")
  return data
end
function M.suggest(v,interactive)
  local kind=v.content.kind
  if v.targetRef or kind~="function" and kind~="flow" then return end
  local h=v.localHint
  local range=v.source and v.source.ranges[1] or h
  local a,b=range.start,range["end"]
  local data=M.checkBounds(v,a,b)
  local marker=v.source and v.source.url or h.file..":"..a.."-"..b
  local ok,first,last
  if data then ok,first,last=pcall(enclosing,data,v.source.path,a,b,kind) end
  if ok and first then
    if first~=a or last~=b then
      local question=(kind=="flow" and "分支" or "完整函数").."范围  "..label(a,b).." → "..label(first,last)
      if h.cargoKey or vim.fn.confirm(question,"采用建议(&Y)\n保留原范围(&N)",2)~=1 then
        assert(kind=="flow","函数定义需覆盖 "..label(first,last).."，请重新选区或更改类型")
        return
      end
      M.set(v,first,last)
    end
  elseif kind=="function" and marker~=v.manualDefinition then
    assert(vim.fn.confirm("无法自动识别完整函数。已人工核对 "..label(a,b).." 为完整定义？",
      "已核对(&Y)\n重新选择(&N)",2)==1,"请用 gr 调整范围或 gk 更改类型")
    v.manualDefinition=marker
  elseif interactive and kind=="flow" then
    vim.notify("未识别分支，保留原范围。可按 gr 手工调整。")
  end
  if kind=="function" and v.parentRef then
    assert(vim.fn.confirm("完整函数需独立归档，解除当前父级？","解除(&Y)\n取消(&N)",2)==1,"请先核对父级")
    v.parentRef=nil
  end
end
return M
