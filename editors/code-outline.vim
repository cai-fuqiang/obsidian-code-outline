" Source this file from vimrc or init.vim. No global mappings unless requested.
let s:helper = expand('<sfile>:p:h') . '/permalink.py'
function! s:CodeOutlineCopy(first, last) abort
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
