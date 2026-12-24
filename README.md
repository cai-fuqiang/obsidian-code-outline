# Code Outline 0.1.1

用于 Obsidian 桌面版的源码阅读笔记插件。一个条目可以指向函数、调用点、循环、分支或单行返回值。使用者自己决定注释的层级。

此版本按 HTML 原型的三列、引导线、紫色高亮、行号和源码面板排版。配色跟随 Obsidian 明暗模式。按实际编辑器宽度自适应，620 像素及以下将简注放到标题下一行。插件不改动 Obsidian 原生文件树、标签页和其他笔记的布局。离线对照页为便于试读会预先展开一个分支，正式插件默认收起所有源码。

## 安装与第一次试读

1. 将安装包中含有 `manifest.json`、`main.js`、`styles.css` 的 **code-outline** 目录放入目标笔记库的 `.obsidian/plugins/`。最终路径为 `.obsidian/plugins/code-outline/main.js`，注意避免多套一层目录。在 macOS Finder 可用 ⌘⇧. 显示隐藏目录。
2. 重新加载 Obsidian，在设置的「第三方插件」中启用 Code Outline。最低声明版本为桌面版 1.8.7。建议先在测试库试读。
3. 将 `examples/VFS-Path-Walk.md` 单独复制到笔记库的普通目录，打开笔记并切换到编辑视图中的「实时预览」。源码模式和阅读视图使用原始 Markdown。
4. 展开 `if (LOOKUP_RCU)`。首次查看需要访问 raw.githubusercontent.com，显示 Linux v6.12 的 fs/namei.c 第 1666 至 1672 行。点 `lookup_fast()` 左侧箭头隐藏后代，重新展开后之前的预览会保留。
5. 双击简注进行编辑，保存后可用系统撤销快捷键回退。悬停在节点上，用行尾出现的加号添加同级或子节点。点击文件第一组大纲上方的按钮可批量控制源码、层级和详情，也可通过命令面板搜索 Code Outline。

## 录入

在实时预览的空白行粘贴下面这条完整链接。也可以用侧边栏按钮或「添加源码」命令。

```text
https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1684-L1688
```

预览会尝试给出标题，可以修改。粘贴后可直接写简注，详细注释按非空行保存为普通子列表。使用「保存并继续」可连续录入。无法连接 GitHub 时仍可填写标题并保存。已有文本、代码围栏、文档属性和非固定链接使用原生粘贴。

- 点击「大纲 / Markdown」可切换紧凑列表和只读 Markdown 对照，切换时保留折叠状态。点击节点名切换预览。点击行号打开 GitHub。点击对话图标查看详情。
- 点源码框右侧的「…」展开上下文选项。「上方」和「下方」每次调整十行上下文，只影响预览。「复制原始源码」只复制锚定区间。
- 工具栏和命令面板可批量折叠层级、展开层级、收起源码、显示或隐藏详情。批量命令作用于当前笔记。
- 移动已有节点、删除或重排子树，请先切到源码模式修改 Markdown。保留原有块 ID。重复 ID 只有首项会转换为组件。
- 笔记仅存列表、完整链接、注释和块 ID。插件将节点之后的普通子列表视为详细注释。混排复杂内容请用空行断开。源码模式可直接编辑所有标记，详情中的双链也可在原生阅读视图使用。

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

源代码包使用 Node.js 22.13+，本次实际使用 Node.js 26。进入含 package.json 的目录运行以下命令。

```sh
npm install
npm test
python3 -B tests/permalink_test.py
```

`npm test` 先执行 TypeScript 检查和 esbuild 构建，然后运行 Node 测试。单独构建可用 `npm run build`。Obsidian 与 CodeMirror 模块由宿主提供，不随插件打包。

本次通过 15 组 Node 测试及 1 组 Python 测试，覆盖发布包生命周期、真实 CodeMirror 6、模拟 DOM 中的录入、独立折叠、上下文、撤销与重做、请求合并、失败重试、缓存接口及 1,000 节点 20 层样例。Vim 和 Neovim 均已验证加载命令。另以 Linux v6.12 原文件作为请求返回值，19 处预览均与原文一致。

测试替代了 Obsidian 宿主、Prism、网络与 IndexedDB。未在实际 Obsidian 窗口验证布局、联网和跨重启缓存，不代表已通过 100 ms 交互延迟目标。未改动任何已有笔记库。
