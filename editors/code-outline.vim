" Neovim uses the native Lua plugin. Keep Vim's Python helper below.
if has('nvim-0.10')
  let s:root = fnamemodify(resolve(expand('<sfile>:p')), ':h:h')
  if filereadable(s:root . '/lua/code_outline/init.lua')
    if !exists(':CodeOutlineCopy')
      execute 'set runtimepath^=' . fnameescape(s:root)
      lua require("code_outline").setup()
    endif
    finish
  endif
endif
let s:helper = expand('<sfile>:p:h') . '/permalink.py'
function! s:CodeOutlineCopy(first, last, ...) abort
  if &modified || empty(expand('%:p'))
    echoerr 'Code Outline 需要未修改的已提交文件'
    return
  endif
  let l:remote = get(b:, 'code_outline_remote', get(g:, 'code_outline_remote', 'origin'))
  let l:cmd = 'python3 ' . shellescape(s:helper) . ' ' . shellescape(expand('%:p')) . ' ' . a:first . ' ' . a:last . ' ' . shellescape(l:remote)
  let l:link = substitute(system(l:cmd), '\n\+$', '', '')
  if v:shell_error
    echoerr l:link
    return
  endif
  " The helper checked disk against HEAD. An external checkout can leave a
  " clean buffer displaying the previous revision even when &modified is off.
  let l:file = expand('%:p')
  if getline(1,'$') !=# readfile(l:file) || &endofline != (readfile(l:file,'b',-1)[-1] ==# '')
    echoerr 'Code Outline 缓冲区与磁盘不一致，请核对后重新加载文件'
    return
  endif
  if a:0 && a:1 ==# 'raw' | return l:link | endif
  if a:0 && a:1 ==# 'preview' && !empty(get(b:,'code_outline_dir',get(g:,'code_outline_dir','')))
    call CodeOutlineLocalPreview(a:first,a:last)
    return
  endif
  if a:0
    let l:uri = 'obsidian://code-outline?mode=' . a:1 . '&url=' . s:Encode(l:link)
    if !empty(get(g:, 'code_outline_vault', ''))
      let l:uri .= '&vault=' . s:Encode(g:code_outline_vault)
    endif
    if a:0 > 1 && !empty(a:2)
      let l:uri .= '&note=' . s:Encode(a:2)
    endif
    let l:opener = has('mac') || has('macunix') ? 'open' : 'xdg-open'
    if !executable(l:opener)
      echoerr '未找到可打开 Obsidian 的程序，请用 CodeOutlineCopy'
      return
    endif
    call job_start([l:opener, l:uri])
    return
  endif
  if has('clipboard')
    call setreg('+', l:link, 'v')
  elseif executable('pbcopy')
    call system('pbcopy', l:link)
  else
    call setreg('"', l:link, 'v')
    echom '系统剪贴板不可用，已写入无名寄存器'
  endif
  echom l:link
endfunction
command! -range CodeOutlineCopy call <SID>CodeOutlineCopy(<line1>, <line2>)

function! s:Encode(value) abort
  let l:encoded = ''
  for l:i in range(strlen(a:value))
    let l:c = strpart(a:value, l:i, 1)
    let l:encoded .= l:c =~# '[a-zA-Z0-9._~-]' ? l:c : printf('%%%02X', char2nr(l:c))
  endfor
  return l:encoded
endfunction
command! -range CodeOutlineJump call <SID>CodeOutlineCopy(<line1>, <line2>, 'jump')
command! -range CodeOutlineFind call <SID>CodeOutlineCopy(<line1>, <line2>, 'find')
command! -range CodeOutlinePreview call <SID>CodeOutlineCopy(<line1>, <line2>, 'preview')
command! -range CodeOutlineFunction call <SID>CodeOutlineCopy(<line1>, <line2>, 'function')
command! -range CodeOutlineFile call <SID>CodeOutlineCopy(<line1>, <line2>, 'file')
command! -range CodeOutlineReferences call <SID>CodeOutlineCopy(<line1>, <line2>, 'references')
command! -range CodeOutlineLink call <SID>CodeOutlineCopy(<line1>, <line2>, 'copy')
command! -range -nargs=* CodeOutlineRecord call <SID>CodeOutlineCopy(<line1>, <line2>, 'record', <q-args>)

function! CodeOutlineLocalLink(first,last) abort
  return s:CodeOutlineCopy(a:first,a:last,'raw')
endfunction
let s:local = expand('<sfile>:p:h') . '/code-outline-local.vim'
if filereadable(s:local)
  execute 'source ' . fnameescape(s:local)
endif
