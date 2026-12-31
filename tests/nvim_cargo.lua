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
vim.g.code_outline_dir=vim.env.CARGO_HOME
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
vim.cmd("2,6CodeOutlineQuickNote test-note")
local function drafts() return vim.fn.glob(vim.env.CARGO_HOME.."/note-*.json",false,true) end
eq(#drafts(),1)
local draft=vim.json.decode(vim.fn.readfile(drafts()[1])[1])
eq(draft.url,copied);eq(draft.note,"test-note")
answer=3
vim.cmd("3CodeOutlineQuickNote cancel")
eq(#drafts(),1)
assert(question:find("选区无法逐行对应"))
local prior=opened
vim.cmd("7CodeOutlineRecord")
eq(opened,prior)
assert(question:find("签名变化") and not buttons:find("记住上游"))
answer=1
vim.cmd("7CodeOutlineCopy")
eq(copied,target.."#L9")
vim.cmd("7CodeOutlineCopy")
eq(calls,5)
vim.cmd("5CodeOutlineCopy")
eq(copied,target.."#L7")
vim.cmd("8CodeOutlineCopy")
eq(copied,"https://github.com/team/mono/blob/"..vim.env.PIN.."/api/src/moved.rs#L2")
assert(question:find("文件移动"))
vim.cmd("10CodeOutlineCopy")
eq(copied,target.."#L12")
vim.cmd("11CodeOutlineCopy")
eq(copied,target.."#L11")
answer=2
vim.cmd("12CodeOutlineCopy")
eq(copied,target.."#L11")
assert(question:find("多个方法"))
local config=vim.env.CARGO_HOME.."/rust-upstream.json"
answer=1
during=function() vim.fn.delete(config) end
vim.cmd("7CodeOutlineCopy")
eq(copied,target.."#L11");assert(notice:find("已变化"))
during=nil
vim.cmd("7CodeOutlineCopy")
eq(copied,original.."#L7")
vim.api.nvim_buf_set_lines(0,0,1,false,{"edited"})
vim.cmd("5CodeOutlineCopy")
eq(copied,original.."#L7")
assert(notice:find("修改"))
print("Cargo copy, record, draft and cancellation checks passed")
