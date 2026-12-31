# 17 · 从编辑器复制一条可信的链接

**怎样保证链接指向眼前这份代码？** 先在已提交且未修改的文件里试 `:CodeOutlineCopy`。只复制无需打开 Obsidian。以下命令在项目 `main` 根目录运行，只影响新进程。先将 `file` 改为自己的源码绝对路径。使用 [15 的练习仓库](15-versions.md#准备两个版本) 时，把终端输出的第一行路径接上 `/check.c`。

## Vim

需要 Git、Python 3。保留 `editors/` 下三个脚本的相对位置。

```sh
export CO_ROOT="$PWD"
file="/你的仓库/check.c"
vim -u NONE -i NONE -n -c 'set nocompatible' -c 'source $CO_ROOT/editors/code-outline.vim' "$file"
```

## Neovim

需要 Git 和 Neovim 0.10 以上。也可以用上一节相同入口，把 `vim` 换成 `nvim`。任选一种。

```sh
export CO_ROOT="$PWD"
file="/你的仓库/check.c"
nvim -u NONE -i NONE -n -c 'lua vim.opt.rtp:prepend(vim.env.CO_ROOT); require("code_outline").setup()' "$file"
```

## LazyVim

已经在用 LazyVim 时，先用上面的干净会话试通。要永久接入再在独立测试配置的 `lua/plugins/` 中引入 [lazyvim.lua](../../editors/lazyvim.lua)，保留仓库目录，已有同名文件别覆盖。重启，在 `:Lazy` 确认加载 `code-outline`。普通或可视模式按 `<leader>gy`。见[本地软链接和远端配置](../../README.zh-CN.md#neovim-与-lazyvim)。

## 核对复制结果

1. 在普通模式输入 `4G`，执行 `:CodeOutlineCopy`。也可 `V` 选几行，再按冒号，保留自动出现的选区范围，输入 `CodeOutlineCopy` 回车。
2. 检查完整提交、路径和 `#L4` 或行号区间。15 的例子应得到 `co-git://team/project/blob/<新版完整 SHA>/check.c#L4`，第 4 行是 `if (score < 80)`。第 16 篇读的是旧提交的第 3 行。无系统剪贴板可看消息或无名寄存器，再把链接复制到 [02](02-add-archive.md) 的空行。
3. 试在临时副本插入一个字符，Esc 后再复制应被拒绝。按 `u` 撤销这一字符。未提交文件、磁盘或缓冲区与 HEAD 不符也需先核对。不会检查远端是否已有提交。

![Vim 在 Linux L1732 复制完整提交链接，当前终端使用无名寄存器](../images/how-to/17-copy.png)

**外部变更**　若其他终端刚改过文件或切换提交，缓冲区即使没有修改标志，也可能仍显示旧内容。先核对自己的修改，确认可重新载入后运行 `:edit`。磁盘和 HEAD 不一致时，先确认要阅读哪个版本，避免录到错误行。

**完成标志**　复制出的路径、提交和行号与当前文件一致。要在 Obsidian 打开内部链接，先按 [16](16-local-git.md) 绑定仓库。[未保存时的提示](../images/how-to/17-unsaved.png)。只做复制可用 `:q` 退出。Vim 默认 origin，Neovim 可用 `:4,6CodeOutlineCopy upstream` 指定远端，公开链接可 `:CodeOutlineOpen`。

## 可选联动

- **URI**　桌面已注册 Obsidian 时，在对应行试 `:CodeOutlineFind`，再试 `:CodeOutlineRecord 这里为什么重试`，先核对归档预览，取消或保存。多库先设 `g:code_outline_vault` 或 Neovim 的 `opts.vault`。说明可能留在 URI 和历史。更多命令见[反查表](commands.md#vim-与-neovim)。
- **本机预览**　在目标库运行「启用本机 Vim 联动并复制目录」。Vim 在加载脚本前设 `let g:code_outline_dir = '/复制的目录'`，例如给上方命令加 `--cmd "let g:code_outline_dir='/复制的目录'"`。Neovim 把 `setup()` 改为 `setup({local_dir="/复制的目录"})`。重开执行 `:CodeOutlineRefresh`，到已分析行用 `:CodeOutlinePreview` [看浮窗](../images/how-to/17-preview.png)。
- **Neovim 阅读轮次**　关闭 Obsidian。在源码按 `<leader>cn` 输入 `? 为什么重试`，再去另一文件记一条。用 `:CodeOutlineRead list` 按 `?` 筛选，回车定位。`:CodeOutlineRead finish` 后回到 Obsidian 运行「整理 Neovim 批注」，勾选、预览差异、确认写入。参见[离线阅读和旧稿迁移](../../README.zh-CN.md#用-neovim-读完一轮)。
- **反向跳转**　先按 [16](16-local-git.md) 绑定，普通模式运行 `:CodeOutlineListen`。自定义 `:CodeOutlineListen kernel` 时在「配置本机 Git 仓库与编辑器」填 `kernel` 并「保存会话」。回笔记悬停节点行号点「在编辑器中打开」。HEAD、文件或缓冲区不符会打开[只读快照](../images/how-to/17-snapshot.png)，如旧版条件 70。无响应先「复制源码位置」。
- **退出**　联动目录含明文路径、注释、关联候选和回执，跳转还会暂存源码。只给受信任的本机进程，不同步。结束编辑器会话并运行「停用本机 Vim 联动并清除索引」。独立的阅读原稿和回执保留，已写笔记需另行复原。继续 [18](18-candidates.md) 时先保持联动。

---

[上一篇 16](16-local-git.md) · [按任务查找](README.md) · [试用清单](checklist.md) · [下一篇 18](18-candidates.md)
