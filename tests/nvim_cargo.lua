-- Invoked by permalink_test.py with a disposable Cargo home and local Git repo.
local copied, opened, notice, question, buttons, during
local answer, calls = 1, 0
local function record(lines) copied = table.concat(lines,"\n") end
local function paste() return {{copied or ""},"v"} end
vim.g.clipboard={name="test",copy={["+"]=record,["*"]=record},paste={["+"]=paste,["*"]=paste},cache_enabled=0}
vim.ui.open=function(uri) opened=vim.uri_decode(uri);return {} end
vim.notify=function(msg) notice=msg end
vim.fn.confirm=function(text,options)
  question,buttons=text,options
  calls=calls+1
  if during then during() end
  return answer
end
vim.env.HOME=vim.env.CARGO_HOME
vim.g.code_outline_dir=vim.env.CARGO_HOME.."/"..string.rep("a",32)
vim.fn.mkdir(vim.g.code_outline_dir,"p")
local config=vim.g.code_outline_dir.."/rust-upstream.json"
vim.fn.rename(vim.env.CARGO_HOME.."/rust-upstream.json",config)
vim.cmd.source("editors/code-outline.vim")
local file=vim.env.CARGO_HOME.."/registry/src/mirror/test-api-1.0.0/src/lib.rs"
vim.cmd.edit(vim.fn.fnameescape(file))
local target="https://github.com/team/mono/blob/"..vim.env.PIN.."/api/src/lib.rs"
local original="https://github.com/old/api/blob/"..string.rep("a",40).."/old/api/src/lib.rs"
local function eq(actual,expected)
  assert(actual==expected,vim.inspect({actual=actual,expected=expected,notice=notice,question=question}))
end
vim.cmd("2,6CodeOutlineCopy!")
eq(copied,original.."#L2-L6")
eq(calls,0)
local ok=pcall(vim.treesitter.get_string_parser,"fn f() {}","rust")
if not ok then
  answer=3
  vim.cmd("2,6CodeOutlineCopy")
  eq(copied,original.."#L2-L6")
  assert(question:find("Tree%-sitter"))
  print("No Rust parser, tested fallback only")
  return
end
answer=4
vim.cmd("2,6CodeOutlineCopy")
eq(copied,target.."#L4-L8")
assert(question:find("实现或属性变化") and buttons:find("记住上游"))
vim.cmd("2,6CodeOutlineRecord checked")
assert(opened:find(copied,1,true) and opened:find("upstream=1") and opened:find("dependency=test%-api@1.0.0"))
eq(calls,1)
assert(vim.fn.exists(":CodeOutlineQuickNote")==0)
vim.cmd("2,6CodeOutlineAnnotate test-note")
local store=require("code_outline.reading_store")
local function items()
  local root=store.root()
  return store.open(root,store.rounds(root)[1]).items
end
local function marks()
  return vim.api.nvim_buf_get_extmarks(0, vim.api.nvim_get_namespaces().CodeOutlineAnnotations, 0, -1, {})
end
eq(items()[1].url,copied)
eq(items()[1].text,"test-note")
eq(marks()[1][2],1)
answer=3
vim.cmd("3CodeOutlineAnnotate cancel")
eq(#items(),1)
eq(copied,target.."#L4-L8")
assert(question:find("选区无法逐行对应"))
local prior=opened
vim.cmd("7CodeOutlineRecord")
eq(opened,prior)
assert(question:find("签名变化") and not buttons:find("记住上游"),vim.inspect({notice,question,buttons}))
answer=1
vim.cmd("7CodeOutlineCopy")
eq(copied,target.."#L9")
vim.cmd("7CodeOutlineCopy")
eq(calls,5)
vim.cmd("5CodeOutlineCopy")
eq(copied,target.."#L7")
local before = calls
vim.cmd("8CodeOutlineCopy")
eq(copied,"https://github.com/team/mono/blob/"..vim.env.PIN.."/api/src/moved.rs#L2")
eq(calls,before)
vim.cmd("10CodeOutlineCopy")
eq(copied,target.."#L12")
vim.cmd("11CodeOutlineCopy")
eq(copied,target.."#L11")
answer=2
vim.cmd("12CodeOutlineCopy")
eq(copied,target.."#L11")
assert(question:find("多个定义"))

-- No prompts or extra upstream notices for unique unchanged definitions.
local function exact(selection,range)
  local count=calls
  notice=nil
  vim.cmd(selection.."CodeOutlineCopy")
  eq(calls,count)
  eq(copied,target.."#L"..range)
  eq(notice,nil)
end
exact("15","16")          -- struct header
exact("13,17","14-L18")   -- doc, attribute and fields
exact("14,17","15-L18")
exact("16","17")          -- field
exact("18","19")          -- enum
exact("19,24","20-L25")   -- trait with nested members
for i=19,31 do exact(tostring(i),tostring(i+1)) end
exact("33","34")          -- impl associated type
exact("34","35")          -- impl associated const
exact("39","41")          -- type and const with the same name
exact("40","40")
exact("47","51")          -- only one matching cfg branch
exact("42","43")          -- unchanged member, changed enclosing trait
local count=calls
vim.cmd("15,17CodeOutlineRecord builder")
assert(opened:find(target.."#L16-L18",1,true) and opened:find("upstream=1"))
eq(calls,count)
eq(notice,nil)
local menu
vim.fn.inputlist=function(options) menu=options; return 0 end
vim.cmd("45CodeOutlineCopy")
eq(#menu,3)
eq(copied,target.."#L43")
eq(calls,count)
answer=2
vim.cmd("36CodeOutlineCopy")
eq(calls,count+1)
assert(question:find("field: u16",1,true))
eq(copied,original.."#L36")
vim.cmd("38CodeOutlineCopy")
eq(calls,count+2)
assert(question:find("cfg(windows)",1,true))
eq(copied,original.."#L38")
vim.cmd("15CodeOutlineCopy!")
eq(copied,original.."#L15")
eq(calls,count+2)
vim.cmd("11CodeOutlineCopy")
eq(copied,target.."#L11")

answer=1
during=function() vim.fn.delete(config) end
vim.cmd("7CodeOutlineCopy")
eq(copied,target.."#L11");assert(notice:find("已变化"))
during=nil
vim.cmd("doautocmd CursorHold")
eq(#marks(),0)
vim.cmd("7CodeOutlineCopy")
eq(copied,original.."#L7")
vim.api.nvim_buf_set_lines(0,0,1,false,{"edited"})
vim.cmd("5CodeOutlineCopy")
eq(copied,original.."#L7")
assert(notice:find("修改"))
print("Cargo copy, record, annotation and cancellation checks passed")
