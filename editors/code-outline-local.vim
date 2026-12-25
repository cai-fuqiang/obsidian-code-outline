" Shared by Vim and Neovim. Only the Obsidian plugin writes Markdown.
if exists('g:loaded_code_outline_local') | finish | endif
let g:loaded_code_outline_local = 1
let s:index = {}
let s:stamp = ''
let s:colors = {'Done':'#47ac74','Question':'#d79830','Note':'#548ddc','History':'#a575d2'}
for [s:name, s:glyph] in items({'Done':'✓','Question':'?','Note':'●','History':'◇'})
  execute 'highlight default Co'.s:name.' guifg='.s:colors[s:name].' ctermfg='.get({'Done':2,'Question':3,'Note':4,'History':5},s:name)
  call sign_define('Co'.s:name, {'text':s:glyph,'texthl':'Co'.s:name})
endfor

function! s:Dir() abort
  return get(b:, 'code_outline_dir', get(g:, 'code_outline_dir', ''))
endfunction

function! s:Link(first,last) abort
  if has('nvim')
    return luaeval('require("code_outline").permalink(_A[1],_A[2])',[a:first,a:last])
  endif
  return CodeOutlineLocalLink(a:first,a:last)
endfunction

function! s:Current(link) abort
  let l:dir = s:Dir()
  let l:path = l:dir.'/index.json'
  if empty(l:dir) || !filereadable(l:path)
    let s:index={} | let s:stamp=""
    throw 'Code Outline: 请先启用本机 Vim 联动并设置 g:code_outline_dir'
  endif
  let l:stamp = l:path.':'.getftime(l:path).':'.getfsize(l:path)
  if l:stamp !=# s:stamp
    let l:data = json_decode(join(readfile(l:path), "\n"))
    if get(l:data, 'format', 0) != 1 | throw 'Code Outline: 索引格式不支持' | endif
    let s:index = l:data
    let s:stamp = l:stamp
  endif
  let l:m = matchlist(a:link, '^https://github.com/\([^/]\+/[^/]\+\)/blob/\([a-f0-9]\{40}\)/\(.*\)#L')
  if empty(l:m) | throw 'Code Outline: 无法确认源码位置' | endif
  let l:key = tolower(l:m[1]).'/'.l:m[3]
  let l:rows = get(s:index.files,l:key,[])
  let l:now = filter(copy(l:rows),'v:val.sha ==# l:m[2]')
  let l:old = filter(copy(l:rows),'v:val.sha !=# l:m[2] && v:val.kind ==# "function"')
  return [l:now,l:old]
endfunction

" Historical ranges must never be used as coordinates in the current buffer.
function! s:Symbols(old) abort
  let l:wanted = {}
  for l:e in a:old
    let l:name = matchstr(l:e.title,'^\h\w*\ze()$')
    if !empty(l:name) | let l:wanted[l:name] = 1 | endif
  endfor
  let l:found = {}
  if empty(l:wanted) | return l:found | endif
  let l:i = 0
  for l:line in getline(1,'$')
    let l:i += 1
    let l:name = &filetype ==# 'rust' || expand('%:e') ==# 'rs'
          \ ? matchstr(l:line,'^\s*\%([[:alnum:]_()]\+\s\+\)*fn\s\+\zs\h\w*')
          \ : matchstr(l:line,'^\h\w*\%([ \t*]\+\h\w*\)*[ \t*]\+\zs\h\w*\ze\s*([^;]*$')
    if has_key(l:wanted,l:name)
      let l:found[l:name.'()'] = has_key(l:found,l:name.'()') ? 0 : l:i
    endif
  endfor
  return l:found
endfunction

function! s:Clear() abort
  call sign_unplace('CodeOutline',{'buffer':bufnr()})
  unlet! b:co_stamp
endfunction

function! s:Refresh(force) abort
  if &modified || &buftype !=# '' || empty(expand('%:p')) || empty(s:Dir())
    call s:Clear()
    return
  endif
  let l:file = s:Dir().'/index.json'
  let l:stamp = [l:file,getftime(l:file),getfsize(l:file),b:changedtick,expand("%:p")]
  if !a:force && get(b:,'co_stamp',[]) ==# l:stamp | return | endif
  call s:Clear()
  try
    if a:force | let s:stamp='' | endif
    let [l:now,l:old]=s:Current(s:Link(1,1))
    let l:marks={}
    let l:symbols=s:Symbols(l:old)
    for l:line in values(l:symbols)
      if l:line>0 | let l:marks[l:line]=1 | endif
    endfor
    for l:e in l:now
      let l:rank=l:e.status==#'question'?4:l:e.status==#'done'?3:2
      for l:line in [l:e.start]+map(keys(l:e.lines),'str2nr(v:val)')
        let l:marks[l:line]=max([get(l:marks,l:line,0),l:rank])
      endfor
    endfor
    for [l:line,l:rank] in items(l:marks)
      call sign_place(0,'CodeOutline',['','CoHistory','CoNote','CoDone','CoQuestion'][l:rank],bufnr(),{'lnum':str2nr(l:line),'priority':6})
    endfor
    let b:co_stamp=l:stamp
  catch
    if a:force | echohl WarningMsg | echom v:exception | echohl None | endif
  endtry
endfunction

function! CodeOutlineLocalPreview(first,last) abort
  let [l:now,l:old]=s:Current(s:Link(a:first,a:last))
  call filter(l:now,'v:val.start<=a:first && v:val.end>=a:last')
  call sort(l:now,{a,b->(a.end-a.start)-(b.end-b.start)})
  let l:symbols=s:Symbols(l:old)
  let l:names=map(filter(copy(l:now),'v:val.kind==#"function"'),'v:val.title')
  call filter(l:old,'index(l:names,v:val.title)>=0 || get(l:symbols,v:val.title,0)==a:first')
  let l:out=['Code Outline · '.strftime('%m-%d %H:%M',s:index.updated/1000)]
  if s:index.failed | call add(l:out,'部分笔记读取失败') | endif
  for l:e in l:now
    let l:status=get({'done':'已理解','todo':'待分析','review':'待复审','doing':'分析中','question':'有疑问'},l:e.status,'笔记')
    call add(l:out,printf('%s  %s  L%d–%d',l:status,l:e.title,l:e.start,l:e.end))
    for l:n in sort(keys(l:e.lines),'n')
      if str2nr(l:n)>=a:first && str2nr(l:n)<=a:last | call add(l:out,'  💬 '.l:e.lines[l:n]) | endif
    endfor
    call extend(l:out,split(l:e.note."\n".l:e.detail,"\n"))
    call add(l:out,'  '.l:e.path.' · '.strpart(l:e.sha,0,8))
  endfor
  for l:e in l:old
    call add(l:out,'◇ 历史版本 · '.l:e.title.' · '.strpart(l:e.sha,0,8).'  '.l:e.note)
  endfor
  if empty(l:now) && empty(l:old) | call add(l:out,'该位置暂无记录') | endif
  if has('nvim')
    call luaeval('require("code_outline").preview(_A)',l:out)
  elseif exists('*popup_atcursor')
    call popup_atcursor(l:out,{'padding':[0,1,0,1],'maxwidth':78,'maxheight':18,'border':[],'mapping':0})
  else
    echo join(l:out,"\n")
  endif
endfunction

function! CodeOutlineEnqueue(dir,link,note) abort
  if empty(trim(a:note)) | return 0 | endif
  if strchars(a:note)>2048 || a:note =~# '[\r\n]\|<!--\s*co-'
    throw 'Code Outline: 简注限 2048 字，不能包含换行或插件标记'
  endif
  if empty(a:dir) || !filereadable(a:dir.'/index.json') | throw 'Code Outline: 请先启用本机 Vim 联动' | endif
  let l:base=printf('%s/note-%d-%d-%d',a:dir,localtime(),getpid(),rand())
  if writefile([json_encode({'url':a:link,'note':a:note})],l:base.'.tmp') || rename(l:base.'.tmp',l:base.'.json')
    throw 'Code Outline: 无法保存本机草稿'
  endif
  echom 'Code Outline: 已加入本机队列，等待 Obsidian 归档'
  return 1
endfunction

function! s:Input(id,key) abort
  if a:key=="\<Esc>" || a:key=="\<C-C>" | call popup_close(a:id) | return 1 | endif
  if a:key=="\<CR>"
    try
      if CodeOutlineEnqueue(s:input.dir,s:input.link,s:input.text) | call popup_close(a:id) | endif
    catch
      echoerr v:exception
    endtry
    return 1
  endif
  if a:key=="\<BS>" || a:key=="\<C-H>"
    let s:input.text=strcharpart(s:input.text,0,max([0,strchars(s:input.text)-1]))
  elseif a:key =~# '^[[:print:]]$'
    let s:input.text.=a:key
  endif
  call popup_settext(a:id,s:input.text.'▏')
  return 1
endfunction

function! s:Quick(first,last,note) abort
  let l:link=s:Link(a:first,a:last)
  let l:dir=s:Dir()
  if !empty(a:note)
    call CodeOutlineEnqueue(l:dir,l:link,a:note)
  elseif has('nvim')
    call luaeval('require("code_outline").quick(_A[1],_A[2])',[l:dir,l:link])
  elseif exists('*popup_create')
    let s:input={'dir':l:dir,'link':l:link,'text':''}
    call popup_create('▏',{'title':' 简注 · Enter 保存 · Esc 取消 ','border':[],'minwidth':40,'maxwidth':72,'filter':function('s:Input'),'mapping':0})
  else
    call CodeOutlineEnqueue(l:dir,l:link,input('简注：'))
  endif
endfunction

command! -range -nargs=* CodeOutlineQuickNote call <SID>Quick(<line1>,<line2>,<q-args>)
command! CodeOutlineRefresh call <SID>Refresh(1)
augroup CodeOutlineLocal
  autocmd!
  autocmd BufEnter,BufWritePost,FocusGained * if !empty(<SID>Dir()) | call <SID>Refresh(0) | endif
  autocmd CursorHold * if !empty(<SID>Dir()) | call <SID>Refresh(0) | endif
  autocmd TextChanged,TextChangedI * if exists('b:co_stamp') | call <SID>Clear() | endif
augroup END
for [s:key,s:command] in items({'cn':'QuickNote','co':'Jump','cp':'Preview','cr':'References'})
  for s:mode in ['n','x']
    if !empty(s:Dir()) && get(g:,'code_outline_keys',1) && empty(maparg('<leader>'.s:key,s:mode))
      execute s:mode.'noremap <silent> <leader>'.s:key.' :CodeOutline'.s:command.'<CR>'
    endif
  endfor
endfor
