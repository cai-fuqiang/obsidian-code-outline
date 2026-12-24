# Code Outline 0.1.4

用于 Obsidian 桌面版的源码阅读笔记插件。一个条目可以指向函数、调用点、循环、分支或单行返回值。使用者自己决定注释的层级。

此版本按 HTML 原型的三列、引导线、紫色高亮、行号和源码面板排版。配色跟随 Obsidian 明暗模式。按实际编辑器宽度自适应，620 像素及以下将简注放到标题下一行。插件不改动 Obsidian 原生文件树、标签页和其他笔记的布局。离线对照页为便于试读会预先展开一个分支，正式插件默认收起所有源码。

0.1.4 修复了详情里的 Obsidian 标注与下方子节点在实时预览中重复显示的问题。旧笔记无需迁移。隐藏详情后不再显示标注，折叠父节点时也会隐藏子节点的源码和行批注。

## 用 Git 安装和更新

`main` 保存源码和测试，`plugin` 只保存 Obsidian 需要的 `manifest.json`、`main.js` 和 `styles.css`。安装分支可直接运行，无需 Node.js。两个分支的历史独立，不要互相合并。

从本机的源码仓库根目录执行以下命令。把 `vault` 改成笔记库的实际路径。若已用 ZIP 安装，先关闭 Obsidian，把原来的 `code-outline` 目录移到笔记库外备份。克隆完成后，如有 `data.json`，可从备份复制回来。

```sh
vault="/你的笔记库路径"
git clone --single-branch --branch plugin "$PWD" "$vault/.obsidian/plugins/code-outline"
```

安装目录的 `origin` 指向本机源码仓库。保留该目录，迁移仓库后可以在安装目录用 `git remote set-url origin 新仓库路径` 修改。以后在安装目录执行以下命令，然后在 Obsidian 中关闭再启用插件。

```sh
git pull --ff-only
```

例如临时回退到 0.1.1，使用 `git switch --detach plugin/0.1.1`。回到最新版本时执行 `git switch plugin && git pull --ff-only`。如果笔记库本身已经使用 Git 管理，建议在笔记库的 `.gitignore` 中忽略 `.obsidian/plugins/code-outline/`，避免把安装目录作为嵌套仓库提交。

## ZIP 安装与第一次试读

1. 将安装包中含有 `manifest.json`、`main.js`、`styles.css` 的 **code-outline** 目录放入目标笔记库的 `.obsidian/plugins/`。最终路径为 `.obsidian/plugins/code-outline/main.js`，注意避免多套一层目录。在 macOS Finder 可用 ⌘⇧. 显示隐藏目录。
2. 重新加载 Obsidian，在设置的「第三方插件」中启用 Code Outline。最低声明版本为桌面版 1.8.7。建议先在测试库试读。
3. 将 `examples/VFS-Path-Walk.md` 单独复制到笔记库的普通目录，打开笔记并切换到编辑视图中的「实时预览」。源码模式和阅读视图使用原始 Markdown。
4. 展开 `if (LOOKUP_RCU)`。首次查看需要访问 raw.githubusercontent.com，显示 Linux v6.12 的 fs/namei.c 第 1666 至 1672 行。点 `lookup_fast()` 左侧箭头隐藏后代，重新展开后之前的预览会保留。
5. 双击简注进行编辑，保存后可用系统撤销快捷键回退。悬停在节点上，点击行尾加号，默认将新节点放在该节点下。点击各大纲上方的按钮可批量控制源码、层级和详情，也可通过命令面板搜索 Code Outline。

## 录入

在实时预览的空白行粘贴下面这条完整链接。也可以用侧边栏按钮或「添加源码」命令。

```text
https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1684
```

链接只需指定开始行。预览会显示附近的代码，点击行号 1688 即可选中 L1684 至 L1688。也可以拖动行号选取新范围，或按住 Shift 点击行号调整终点。已经选中多行时，单击行号重新选起点。用「上方 +30」「下方 +30」向外查看更多行。保存时写入最终选区的永久链接，已有的范围链接也可以直接使用。

预览会尝试给出标题，可以修改。使用「保存并继续」可连续录入。无法连接 GitHub 时仍可填写标题并保存。已有文本、代码围栏、文档属性和非固定链接使用原生粘贴。

- 点击「大纲 / Markdown」可切换紧凑列表和只读 Markdown 对照，切换时保留折叠状态。点击节点名切换预览。大纲内点击行号打开 GitHub。点击对话图标查看详情。
- 点源码框右侧的「…」展开上下文选项。「上方」和「下方」每次调整十行上下文，只影响预览。「复制原始源码」只复制锚定区间。
- 工具栏和命令面板可批量折叠层级、展开层级、收起源码、显示或隐藏详情。工具栏只作用于当前大纲，命令面板中的批量命令作用于当前笔记。
- 同一父节点下如需自定义兄弟顺序，可切到源码模式重排 Markdown 列表。移动时保留块 ID。重复 ID 只有首项会转换为组件。

## 独立大纲、Markdown 和样式

- 同一笔记中用空行、段落或标题分隔不同大纲。点击工具栏的「新建独立大纲」在本组之后插入一组，也可以从命令面板在正文处插入。父节点只从本组选择。参考 `examples/Multiple-Outlines.md`。
- 简注是单行 Markdown，详细注释保留原始换行和缩进。保存后通过 Obsidian 的 MarkdownRenderer 展示，可写粗体、行内代码、双链、高亮，以及多行列表、引用、标注和代码围栏。编辑窗口是 Markdown 文本输入框。旧版子列表详情仍可读取。
- 编辑窗口中点击色点和图标设置节点标题样式，选「默认」与「无图标」恢复。配色适应深浅主题。样式保存在标题行块 ID 前的 HTML 注释中，多行详情由缩进的 HTML 注释标记边界。笔记不保存引用的源码。
- 源码模式可以手动编辑。请保留插件生成的 `co-style`、`co-detail` 注释及块 ID。同一大纲的节点之间不要插入空行。

## 父节点、删除和行批注

- 新增和编辑窗口都可以选择「父节点」。点击行尾加号时默认选中该行，选择它的上级即可新增同级。选择「顶层」可取消父节点。长列表可以搜索标题、路径或块 ID。保存并继续沿用上次选定的父节点。
- 编辑节点时选择新父节点，原节点、详细注释、行批注和全部后代一起移动。自己和自己的后代不出现在候选项里。保存会展开通向目标节点的路径，其他分支的折叠状态不受影响。
- 点击行尾垃圾桶，或者在编辑窗口点击「删除节点…」。确认框默认只删除该节点及它自己的注释，子节点提升一级。勾选「同时删除」才删除整棵子树。确认前会显示数量。一次操作可用一次撤销恢复。移动和删除遇到归属不清的混排内容时会先停止，避免误改其他节点。
- 展开源码，鼠标移到目标行，点击行号左侧的批注图标。输入一条想法，按 Enter 或点击「保存批注」。Esc 取消。点击现有批注可以修改或确认删除。在添加或编辑节点的弹窗内，需要再保存节点才能写进笔记。
- 行批注只跟随当前节点的源码显示，收起源码或只点「显示详情」都不会显示。每个引用区间内的原始行可保存一条单行批注。临时扩展的上下文只供阅读。已有批注时改换文件、提交或缩小范围导致原行不再包含在内，会提示先处理这些批注。
- 样例中展开 `if (LOOKUP_RCU)`，在 L1671 下可以直接试读。批注保存为普通 Markdown 子列表。例如下列一项对应此节点中的一条批注，复制源码时不会混进批注文字。

```md
  - [L1671](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1671) 💬 这里返回 NULL，调用方才会继续走 lookup_slow()。
```

## Vim 与 Neovim 选区

此项可选。将 `editors` 里的两个文件放在同一目录。例如放在 `~/.config/code-outline/`，然后把以下配置加入 vimrc 或 init.vim。依赖 Python 3 和 Git。未自动改动你的编辑器配置。

```vim
source ~/.config/code-outline/code-outline.vim
nnoremap <silent> <leader>cl :CodeOutlineCopy<CR>
xnoremap <silent> <leader>cl :CodeOutlineCopy<CR>
```

普通模式复制当前行，Visual 模式复制选区。调用的是本地 Git，默认读取 origin，使用其他 GitHub 远端时设置 `let g:code_outline_remote = 'upstream'`。仅允许磁盘内容和 HEAD 一致的已提交文件。脚本不联网，无法确认该提交已推送到指定远端。没有系统剪贴板提供器时，macOS 尝试 pbcopy，其余环境可从 Vim 无名寄存器取出。

VS Code 或网页端生成的链接只要符合相同格式也可粘贴。此版本没有专用 VS Code 扩展。

## 网络、缓存和限制

- 只识别 github.com 上带完整 40 位提交 SHA 和行号的链接。没有私有仓库认证。插件只向 raw.githubusercontent.com 请求公开源文件，不上传笔记和注释。
- 第一次主动预览时获取整个文件，同仓库、同 SHA、同路径共用缓存。缓存存入内存和 IndexedDB，最多 32 个文件、合计约 2400 万个 UTF-16 码元。IndexedDB 不可用时回退到内存缓存。用「清除源码缓存」命令清理，已显示的片段可通过「收起全部源码」关闭。
- 本地缓存与笔记分离，其他设备首次预览需联网。大范围选择可能使预览变慢。高亮使用宿主 Prism，缺少语言定义时退回纯文本。标题使用启发式规则，复杂宏或跨行定义请手工校正。
- 只增强桌面 Live Preview。拖动重排、结构化编辑快捷键、阅读视图增强、Canvas 和 Dataview 等生态适配尚未交付。

## 构建与验证

开发使用 Node.js 22.13+，本次实际使用 Node.js 26。进入 `main` 分支中含 package.json 的目录运行以下命令。

```sh
npm install
npm test
python3 -B tests/permalink_test.py
```

`npm test` 先执行 TypeScript 检查和 esbuild 构建，然后运行 Node 测试。单独构建可用 `npm run build`。Obsidian 与 CodeMirror 模块由宿主提供，不随插件打包。

测试覆盖选区调整、独立大纲、渲染接口调用、节点样式、父子关系与移动、删除、行批注、长片段滚动恢复、插件加载、撤销与重做、请求合并、失败重试、离线缓存及 1,000 节点 20 层样例。

测试替代了 Obsidian 宿主、Prism、网络与 IndexedDB。未在实际 Obsidian 窗口验证布局、联网和跨重启缓存，不代表已通过 100 ms 交互延迟目标。未改动任何已有笔记库。

## 发布到本机 Git 仓库

1. 在 `main` 修改源码，并将 `manifest.json` 和 `package.json` 中的版本一起递增。若更新了 README 中的版本说明，一起提交。检查 `git status` 确认工作区干净。
2. 运行 `npm run release`。脚本执行构建、Node 和 Python 测试，成功后更新本地 `plugin` 分支，并创建对应的源码标签和安装标签。它不会联网推送，也不会改动笔记库。
3. 在各笔记库的安装目录运行 `git pull --ff-only` 并重新加载插件。

历史版本 0.1.0 至 0.1.2 从存档导入。用 `git diff 0.1.1 0.1.2 -- src` 查看源码差异，用 `git ls-tree --name-only plugin/0.1.2` 查看可安装文件。开发仓库若从其他仓库克隆且仅有远端安装分支，首次发布前运行 `git branch --track plugin origin/plugin`。
