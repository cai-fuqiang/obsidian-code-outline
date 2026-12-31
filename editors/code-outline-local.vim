" Shared by Vim and Neovim. Only the Obsidian plugin writes Markdown.
if exists('g:loaded_code_outline_local') | finish | endif
let g:loaded_code_outline_local = 1
let s:saved_cpo = &cpoptions
set cpoptions-=C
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

function! s:Link(first,last,...) abort
  if has('nvim')
    let [l:ok,l:result; l:metadata]=luaeval('{pcall(require("code_outline").permalink,_A[1],_A[2],nil,_A[3])}',[a:first,a:last,get(a:000,0,v:null)])
    if !l:ok && l:result==#'已取消。' | return '' | endif
    if !l:ok | throw 'Code Outline: '.l:result | endif
    return l:result
  endif
  return CodeOutlineLocalLink(a:first,a:last)
endfunction

" Obsidian replaces the snapshot atomically. Same-size edits can share a second.
function! s:IndexStamp(path) abort
  if has('nvim-0.10')
    return luaeval('require("code_outline.annotations").stamp(_A)',a:path)
  endif
  return a:path.':'.getftime(a:path).':'.getfsize(a:path)
endfunction

function! s:LoadIndex() abort
  let l:dir = s:Dir()
  let l:path = l:dir.'/index.json'
  if empty(l:dir) || !filereadable(l:path)
    let s:index={} | let s:stamp=""
    throw 'Code Outline: 请先启用本机 Vim 联动并设置 g:code_outline_dir'
  endif
  let l:stamp = s:IndexStamp(l:path)
  if l:stamp !=# s:stamp
    let l:data = json_decode(join(readfile(l:path), "\n"))
    if get(l:data, 'format', 0) != 1 | throw 'Code Outline: 索引格式不支持' | endif
    let s:index = l:data
    let s:stamp = l:stamp
    unlet! s:indexed_repos
  endif
endfunction

" Shared by all Neovim commands with otherwise ambiguous GitHub remotes.
" Never choose between forks that have equally strong evidence in the snapshot.
function! CodeOutlineIndexedRepo(repos,path,sha) abort
  call s:LoadIndex()
  if !exists('s:indexed_repos')
    let s:indexed_repos={}
    for l:file in keys(s:index.files)
      let s:indexed_repos[matchstr(l:file,'^[^/]\+/[^/]\+')]=1
    endfor
  endif
  let l:matches=[{},{},{}]
  for l:repo in a:repos
    let l:key=tolower(l:repo)
    if !has_key(s:indexed_repos,l:key) | continue | endif
    let l:rows=get(s:index.files,l:key.'/'.a:path,[])
    let l:rank=empty(l:rows) ? 2 : 1
    for l:row in l:rows
      if l:row.sha==#a:sha | let l:rank=0 | break | endif
    endfor
    let l:matches[l:rank][l:key]=l:repo
  endfor
  for l:group in l:matches
    if !empty(l:group) | return len(l:group)==1 ? values(l:group)[0] : '' | endif
  endfor
  return ''
endfunction

function! s:Current(link) abort
  call s:LoadIndex()
  let l:normalized = substitute(a:link,'^co-git://','https://github.com/local:','')
  let l:m = matchlist(l:normalized, '^https://github.com/\([^/]\+/[^/]\+\)/blob/\([a-f0-9]\{40}\)/\(.*\)#L')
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
  if has('nvim-0.10')
    lua require("code_outline.annotations").clear()
  endif
  unlet! b:co_stamp
endfunction

function! s:Refresh(force) abort
  if &modified || &buftype !=# '' || empty(expand('%:p')) || empty(s:Dir())
    call s:Clear()
    return
  endif
  let l:file = s:Dir().'/index.json'
  let l:stamp = [s:IndexStamp(l:file),b:changedtick,expand("%:p"),get(b:,'code_outline_remote',get(g:,'code_outline_remote',''))]
  if !a:force && get(b:,'co_stamp',[]) ==# l:stamp | return | endif
  call s:Clear()
  try
    if a:force==1 | let s:stamp='' | endif
    let [l:now,l:old]=s:Current(s:Link(1,1,'lookup'))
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
    if has('nvim-0.10')
      call luaeval('require("code_outline.annotations").render(_A)',l:now)
    endif
    let b:co_stamp=l:stamp
  catch
    if a:force==1 | echohl WarningMsg | echom v:exception | echohl None | endif
  endtry
endfunction

function! CodeOutlineLocalPreview(first,last,...) abort
  let l:link=s:Link(a:first,a:last,'lookup')
  let [l:now,l:old]=s:Current(l:link)
  call filter(l:now,'v:val.start<=a:first && v:val.end>=a:last')
  call sort(l:now,{a,b->(a.end-a.start)-(b.end-b.start)})
  let l:symbols=s:Symbols(l:old)
  let l:names=map(filter(copy(l:now),'v:val.kind==#"function"'),'v:val.title')
  call filter(l:old,'index(l:names,v:val.title)>=0 || get(l:symbols,v:val.title,0)==a:first')
  let l:updated=strftime('%m-%d %H:%M',s:index.updated/1000)
  let l:queue=CodeOutlineDeliveries(s:Dir(),l:link,a:first,a:last)
  if has('nvim-0.10')
    call luaeval('require("code_outline.preview").open(_A)',{
          \ 'now':l:now,'old':l:old,'first':a:first,'last':a:last,'queue':l:queue,
          \ 'updated':l:updated,'failed':s:index.failed,'focus':get(a:000,0,0)})
    return
  endif
  let l:out=['Code Outline · '.l:updated]
  if s:index.failed | call add(l:out,'部分笔记读取失败') | endif
  call extend(l:out,l:queue)
  for l:e in l:now
    let l:status=get({'done':'已理解','todo':'待分析','review':'待复审','doing':'分析中','question':'有疑问','draft':'待整理','supplement':'待补充','verify':'待验证','organized':'已整理'},l:e.status,'笔记')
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
  if empty(l:queue) && empty(l:now) && empty(l:old) | call add(l:out,'该位置暂无记录') | endif
  if exists('*popup_atcursor')
    if exists('s:preview_win') && index(popup_list(),s:preview_win)>=0
      call popup_close(s:preview_win)
    endif
    let s:preview_win=popup_atcursor(l:out,{'padding':[0,1,0,1],'maxwidth':78,'maxheight':18,'border':[],'mapping':0})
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
  let l:id=printf('%d-%d-%d',localtime(),getpid(),rand())
  let l:base=a:dir.'/note-'.l:id
  if writefile([json_encode({'id':l:id,'url':a:link,'note':a:note})],l:base.'.tmp') || rename(l:base.'.tmp',l:base.'.json')
    throw 'Code Outline: 无法保存本机草稿'
  endif
  echom 'Code Outline: 已排队，等待 Obsidian 归档'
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

function! s:Quick(first,last,note,current) abort
  let l:link=s:Link(a:first,a:last,a:current?'current':'choose')
  if empty(l:link) | return | endif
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

command! -range -bang -nargs=* CodeOutlineQuickNote call <SID>Quick(<line1>,<line2>,<q-args>,<bang>0)
command! CodeOutlineRefresh call <SID>Refresh(1)
augroup CodeOutlineLocal
  autocmd!
  autocmd BufEnter,BufWritePost * if !empty(<SID>Dir()) | call <SID>Refresh(0) | endif
  autocmd FocusGained * if !empty(<SID>Dir()) | call <SID>Refresh(has('nvim-0.10') ? 2 : 0) | endif
  autocmd CursorHold * if !empty(<SID>Dir()) | call <SID>Refresh(0) | endif
  autocmd TextChanged,TextChangedI * if exists('b:co_stamp') | call <SID>Clear() | endif
augroup END
for [s:key,s:command] in items({'cn':'QuickNote','co':'Jump','cp':'Preview','cr':'References'})
  if has('nvim-0.10') && s:command ==# 'Preview' | continue | endif
  for s:mode in ['n','x']
    if !empty(s:Dir()) && get(g:,'code_outline_keys',1) && empty(maparg('<leader>'.s:key,s:mode))
      execute s:mode.'noremap <silent> <leader>'.s:key.' :CodeOutline'.s:command.'<CR>'
    endif
  endfor
endfor

function! CodeOutlineDeliveries(dir,link,first,last) abort
  let l:out=[]
  let l:prefix=split(a:link,'#')[0]
  for l:name in reverse(sort(readdir(a:dir, 'v:val =~# "^note-.*\\.json\\%(\\.working\\|\\.done\\|\\.review\\)\\?$"')))
    try
      let l:data=json_decode(join(readfile(a:dir.'/'.l:name),"\n"))
      let l:range=matchlist(l:data.url,'^\(.*\)#L\(\d\+\)\%(-L\(\d\+\)\)\?$')
      if empty(l:range) || l:range[1]!=#l:prefix || str2nr(l:range[2])>a:last || str2nr(empty(l:range[3])?l:range[2]:l:range[3])<a:first | continue | endif
      let l:state=l:name =~# '\.done$'?'已归档':l:name =~# '\.review$'?'待确认 · 处理 Vim 草稿':'已排队'
      call add(l:out,l:state.'  L'.l:range[2].'  '.l:data.note)
    catch
      " A claim or receipt can be renamed between listing and reading.
    endtry
  endfor
  return l:out
endfunction

" Only a named, opt-in session consumes requests. No Ex commands come from the queue.
function! s:OpenSource(req) abort
  let l:r=a:req
  if l:r.expires < localtime()*1000 || l:r.start<1 || l:r.end<l:r.start || l:r.end>len(l:r.lines)
    throw 'Code Outline: 定位请求过期或超出范围'
  endif
  let l:path=l:r.path
  let l:live=l:r.current && filereadable(l:path) && resolve(l:path)==#l:path
  if l:live
    let l:head=systemlist('git -C '.shellescape(l:r.root).' rev-parse HEAD')
    let l:live=!v:shell_error && l:head==#[l:r.sha] && readfile(l:path)==#l:r.lines
  endif
  let l:buf=-1
  if l:live
    for l:b in getbufinfo({'bufloaded':1})
      if resolve(l:b.name)==#l:path
        let l:buf=l:b.bufnr
        if l:b.changed || getbufline(l:buf,1,'$')!=#l:r.lines || getbufvar(l:buf,'&endofline')!=l:r.eol
          let l:live=0
          break
        endif
      endif
    endfor
  endif
  if l:live
    if l:buf<0
      execute 'tabedit '.fnameescape(l:path)
    elseif l:buf!=bufnr()
      execute 'tab sbuffer '.l:buf
    endif
    let l:live=!&modified && resolve(expand('%:p'))==#l:path && getline(1,'$')==#l:r.lines && &endofline==l:r.eol
  endif
  if !l:live
    noautocmd tabnew
    setlocal buftype=nofile bufhidden=wipe noswapfile nomodeline
    call setline(1,l:r.lines)
    let b:code_outline_snapshot=l:r.sha
    let b:code_outline_path=l:path
    setlocal readonly nomodifiable nomodified
  endif
  call cursor(l:r.start,1)
  normal! zvzt
  call setpos("'<",[0,l:r.start,1,0])
  call setpos("'>",[0,l:r.end,2147483647,0])
  if exists('w:co_match') | silent! call matchdelete(w:co_match) | endif
  let w:co_match=matchadd('Visual','\%>'.(l:r.start-1).'l\%<'.(l:r.end+1).'l.*')
  return l:live?'已定位到当前源码':'已打开只读快照 · '.strpart(l:r.sha,0,8)
endfunction

function! s:Listen(dir,name,timer) abort
  if mode(1) !~# '^[nc]' || !isdirectory(a:dir) | return | endif
  for l:name in readdir(a:dir)
    if l:name !~# '^open-'.a:name.'-[a-f0-9-]\{36}\.json$' | continue | endif
    let l:base=a:dir.'/'.strpart(l:name,0,strlen(l:name)-5)
    if rename(l:base.'.json',l:base.'.claimed') | continue | endif
    try
      let l:reply='OK '.s:OpenSource(json_decode(join(readfile(l:base.'.claimed'),"\n")))
    catch
      let l:reply=v:exception
    finally
      call delete(l:base.'.claimed')
    endtry
    call writefile([l:reply],l:base.'.reply')
    call rename(l:base.'.reply',l:base.'.ack')
  endfor
endfunction

function! CodeOutlineListen(name) abort
  let l:name=empty(a:name)?'default':a:name
  if l:name !~# '^[a-zA-Z0-9_-]\{1,48}$' || empty(s:Dir())
    throw 'Code Outline: 请配置联动目录和有效会话名'
  endif
  if exists('s:timer') | call timer_stop(s:timer) | endif
  let s:timer=timer_start(250,function('s:Listen',[s:Dir(),l:name]),{'repeat':-1})
endfunction
command! -nargs=? CodeOutlineListen call CodeOutlineListen(<q-args>)
if !empty(get(g:,'code_outline_session','')) | call CodeOutlineListen(g:code_outline_session) | endif

" Candidate collection never switches buffers, rewrites quickfix or jumps.
let s:helper = expand('<sfile>:p:h') . '/permalink.py'
let s:start = {}
let s:staged = []
function! s:CandidateLink(row) abort
  let l:path=resolve(fnamemodify(a:row.filename,':p'))
  let l:first=a:row.lnum
  let l:last=get(a:row,'end_lnum',0)
  if !l:last | let l:last=l:first | endif
  if l:first<1 || l:last<l:first || !filereadable(l:path)
    throw '无本地文件或范围无效'
  endif
  " Neovim applies opts.remote before the global default in committed_file().
  let l:remote=has('nvim') ? '' : get(g:,'code_outline_remote','')
  for l:b in getbufinfo({'bufloaded':1})
    if empty(l:b.name) || resolve(l:b.name)!=#l:path | continue | endif
    if l:b.changed || getbufvar(l:b.bufnr,'&buftype')!=#'' || getbufline(l:b.bufnr,1,'$')!=#readfile(l:path) ||
          \ getbufvar(l:b.bufnr,'&endofline')!=(readfile(l:path,'b')[-1]==#'')
      throw '未保存或已加载缓冲区与磁盘不一致'
    endif
    let l:remote=getbufvar(l:b.bufnr,'code_outline_remote',l:remote)
  endfor
  if has('nvim')
    return luaeval('require("code_outline").file_link(unpack(_A))',[l:path,l:first,l:last,l:remote])
  endif
  let l:args=['python3',s:helper,l:path,string(l:first),string(l:last),empty(l:remote)?'origin':l:remote]
  let l:result=systemlist(join(map(l:args,'shellescape(v:val)')))
  if v:shell_error || len(l:result)!=1 | throw join(l:result,' ') | endif
  return l:result[0]
endfunction

function! s:Start(first,last,mode) abort
  if a:mode==#'clear'
    let s:start={} | let s:staged=[]
  elseif index(['','show'],a:mode)<0
    throw '请使用 show、clear 或直接选择起点'
  elseif a:mode!=#'show'
    let l:row={'filename':expand('%:p'),'lnum':a:first,'end_lnum':a:last}
    let l:row.url=s:CandidateLink(l:row)
    let s:start=l:row | let s:staged=[]
  endif
  echom empty(s:start)?'未设置起点':'待关联 '.s:start.url.' · 已选 '.len(s:staged)
endfunction
command! -range -nargs=? CodeOutlineRelationStart call <SID>Start(<line1>,<line2>,<q-args>)

function! s:SendCandidates(dir) abort
  if empty(s:staged) | echom '没有选择有效候选' | return | endif
  if empty(a:dir) || !filereadable(a:dir.'/index.json') | throw '请先启用本机 Vim 联动' | endif
  if s:CandidateLink(s:start)!=#s:start.url | throw '起点已变化，请重新选择' | endif
  let l:items=[]
  for l:r in s:staged
    if s:CandidateLink(l:r)!=#l:r.url | throw '选区已变化，请重新核对' | endif
    let l:item={'url':l:r.url,'role':l:r.role}
    if index(l:items,l:item)<0 | call add(l:items,l:item) | endif
  endfor
  let l:id=printf('%d-%d-%d',localtime(),getpid(),rand())
  if empty(filter(copy(l:items),'v:val.role==#"definition"'))
    echom '依据已暂存，请选取目标定义后合并送审'
    return
  endif
  let l:base=a:dir.'/relation-'.l:id
  let l:data=json_encode({'version':1,'id':l:id,'source':s:start.url,'items':l:items})
  if len(l:items)>64 || strlen(l:data)>=65536 | throw '每批最多 64 项、64 KiB，请拆批' | endif
  if writefile([l:data],l:base.'.tmp') || rename(l:base.'.tmp',l:base.'.json')
    throw '无法保存候选'
  endif
  let s:staged=[]
  echom '已送审 '.l:id
endfunction

function! s:Candidates(first,last,args) abort
  let l:mode=get(a:args,0,"selection")
  if l:mode==#'status'
    for l:file in globpath(escape(s:Dir(),','),'relation-*.json',0,1)
      let l:receipt=filereadable(l:file.'.ack')?json_decode(readfile(l:file.'.ack')[0]):{'state':'待审核','results':[]}
      echom fnamemodify(l:file,':t').' · '.l:receipt.state
      let l:items=json_decode(readfile(l:file)[0]).items
      for l:i in range(len(l:items))
        let l:result=get(l:receipt.results,l:i,'')
        echom '  '.(empty(l:result)?'待审核':l:result).' · '.l:items[l:i].role.' '.l:items[l:i].url
      endfor
    endfor
    return
  endif
  if empty(s:start) | throw '请先用 CodeOutlineRelationStart 记录调用点' | endif
  if l:mode==#'send' | return s:SendCandidates(s:Dir()) | endif
  if l:mode==#'quickfix'
    let l:rows=getqflist()
  elseif index(['definition','implementation'],l:mode)>=0 && has('nvim')
    let l:rows=luaeval('require("code_outline").lsp_locations(_A)',l:mode)
  elseif l:mode!=#'selection'
    throw '请选择 selection、quickfix 或 Neovim 的 definition、implementation'
  else
    let l:rows=[{'filename':expand('%:p'),'lnum':a:first,'end_lnum':a:last}]
  endif
  let l:roles=get(a:args,1,'')
  let l:selected=[]
  for l:i in range(len(l:rows))
    let l:r=l:rows[l:i]
    if !empty(l:roles) && strpart(l:roles,l:i,1)!~#'^[de]$' | continue | endif
    try
      if !get(l:r,'valid',1) | throw '无效结果' | endif
      if !has_key(l:r,'filename') | let l:r.filename=bufname(l:r.bufnr) | endif
      if empty(l:r.filename) | throw '无本地路径' | endif
      let l:r.filename=fnamemodify(l:r.filename,':p')
      let l:r.url=s:CandidateLink(l:r)
      if split(l:r.url,'/blob/')[0]!=#split(s:start.url,'/blob/')[0] || matchstr(l:r.url,'/blob/\x\{40}')!=#matchstr(s:start.url,'/blob/\x\{40}')
        throw '仓库或提交不同'
      endif
      let l:role=strpart(l:roles,l:i,1)
      if empty(l:roles)
        let l:preview=readfile(l:r.filename,'',l:r.lnum)[-1]
        let l:n=confirm(l:r.url."\n".l:preview,"目标定义(&D)\n赋值依据(&E)\n跳过(&S)\n取消(&C)",3)
        if l:n==0 || l:n==4 | return | endif
        if l:n==3 | continue | endif
        let l:role=l:n==1?'d':'e'
      endif
      let l:r.role=l:role==#'d'?'definition':'evidence'
      call add(l:selected,l:r)
    catch
      echom '跳过第 '.(l:i+1).' 项 · '.v:exception
    endtry
  endfor
  if empty(l:selected) | echom '没有选择有效候选' | return | endif
  if empty(l:roles)
    let l:n=confirm('本次选择 '.len(l:selected).' 项，已暂存 '.len(s:staged).' 项',"合并送审(&Y)\n暂存(&A)\n取消(&C)",2)
    if l:n!=1 && l:n!=2 | return | endif
  endif
  call extend(s:staged,l:selected)
  if !empty(l:roles) || l:n==1 | call s:SendCandidates(s:Dir()) | endif
endfunction
command! -range -nargs=* CodeOutlineCandidates call <SID>Candidates(<line1>,<line2>,[<f-args>])

let &cpoptions = s:saved_cpo
unlet s:saved_cpo
