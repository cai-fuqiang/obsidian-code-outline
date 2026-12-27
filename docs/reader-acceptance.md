# 阅读与引用验收记录

## 1.2.1 · 审核恢复、字段展开与窄屏时间线

见[逐项审计和实施计划](superpowers/plans/2026-12-28-code-relationships-hardening.md)、[测试输出、投递位置与文件摘要](acceptance/1.2.1.txt)和[截图目录](images/1.2.1/)。历史记录维持原样。

### 实机环境与复现准备

Fedora 45，独立 HOME 和 XDG 目录，Obsidian 1.16.2 AppImage 解包版，中文界面。Playwright 连接专用实例的可见 X11 窗口。临时库只加载 1.2.1 和四篇 VFS 示例副本。Linux 为本机部分克隆的副本，固定在 `adc218676eef25575469234709c2d87185ca223a`。插件映射为仅本地读取。用 `git show <SHA>:<路径>` 与工作文件逐字节比较，10 个文件均通过。

1. 将 `VFS-Call-Chain.md` 中 L1732 的三行 `co-relation` 从副本移除，保留定义，得到 11,306 字节的起点。另保留完整示例用于重投。其余文件为 `VFS-Structures.md`、`VFS-Sequence.md`、`VFS-Summary.md`。
2. 从 `fs/namei.c` L1732 的 `inode->i_op->lookup` 开始，以下每组依次把定义和赋值放入 quickfix。手动核对赋值行，不由插件推断运行时分派。

| 文件系统 | 定义 | 赋值依据 |
| --- | --- | --- |
| ext4 | fs/ext4/namei.c L1788–1841 | 同文件 L4215–4217 |
| XFS | fs/xfs/xfs_iops.c L309–332 | 同文件 L1150–1152 |
| OverlayFS | fs/overlayfs/namei.c L1029–1371 | fs/overlayfs/dir.c L1400–1401 |

### 真实编辑器

GTK/VTE 可见终端，Vim 9.2、Neovim 0.12.5，均使用 `-u NONE -i NONE -n` 和临时启动脚本。通过终端逐键输入，每次等候真实确认菜单。使用隔离联动目录，原样复制投递文件到测试实例的队列。

- 执行 `:1732CodeOutlineRelationStart` 和 `:CodeOutlineCandidates quickfix`。先按 S、C 确认取消未生成文件，再次打开，逐项 D、E、D、E、D、E，最后 Y。两份投递各六项，核对角色、范围、窗口 ID、光标、跳转历史和 quickfix 未变。[Vim 定义](images/1.2.1/vim-quickfix0.png) · [Neovim 依据](images/1.2.1/nvim-quickfix1.png) · [合并送审](images/1.2.1/nvim-send.png)
- 在 ext4/namei.c 用 V 选中定义，执行 `:CodeOutlineCandidates selection`，D 后 A 暂存。再选赋值，E 后 Y，结果与前两项相同。[Vim 选区](images/1.2.1/vim-selection.png) · [Vim 暂存](images/1.2.1/vim-staged.png) · [Neovim 选区](images/1.2.1/nvim-selection.png)。Vim 首次遇到 E15，定位到 `cpoptions` 的 C 位禁止续行。修复后在相同配置复测，脚本加载前后选项一致。
- Neovim 在独立小型 Git 仓库启动真实 clangd 22.1.1。C 文件 L2 调用 `example`，用 `definition` 取到 [L1 函数](images/1.2.1/lsp-definition0.png)。C++ 文件 L1 声明纯虚函数 `A::run`，用 `implementation` 取到 [L2 重写](images/1.2.1/lsp-implementation0.png)。各按 D、Y，生成两份 `co-git://lab/check` 投递。没有建立整个 Linux 的 LSP 索引。

### 真实 Obsidian 审核

- 在[差异预览](images/1.2.1/preview.png)后分别[删除 ext4 目标](images/1.2.1/deleted.png)、[替换提交](images/1.2.1/revision.png)、[将定义起点改为 L1787](images/1.2.1/rebound.png)。保存均被阻止，外部修改保留，条件和选择仍在。各次还原副本并「重新核对」后可再次预览。
- 在主窗口审核，另用[原生弹出窗口](images/1.2.1/popout.png)修改同一调用点的简注并保存。两窗口属于不同 document，Obsidian 将内容同步到两边，长度从 10,001 同步变成 10,010 个字符。主窗口[拒绝旧审核](images/1.2.1/conflict.png)，未覆盖新简注。两份缓冲区长期保持不同内容的情形仅由模拟宿主覆盖。
- **实际中断和重启**。临时实例内在候选批次的 `save` 外包一层等待，仅挂起状态为「部分完成」的最终回执。确认磁盘两条关系、12,322 字节，已有 `writing` 且分项尚空。核对专用进程的用户数据目录后向该进程发 SIGKILL，正常启动同一临时库。第一次[重启](images/1.2.1/restart.png)直接补回执成功。最终构建复测时，在按钮出现后再删 ext4，点击时[转人工复核](images/1.2.1/restart-deleted.png)，刷新后无补回执按钮。恢复原文再重开，点「仅补回执」得到[部分完成](images/1.2.1/partial.png)，内容逐字节未变。这里验证的是应用中断，未模拟整机掉电。
- 将 OverlayFS 明确存为待确认，看到[两条边和一个候选](images/1.2.1/dispatch2.png)。Neovim 重投，前两项已存在，第三项配对赋值后成为[第三条边](images/1.2.1/dispatch3.png)。一次 Ctrl+Z 恢复 12,698 字节原文，同 ID 重投不重写。对完整示例的另一批次[三条均已存在](images/1.2.1/existing.png)，确认后文件仍为原始 12,822 字节。
- 从真实 LSP 队列选取内部仓库，确认本机无映射。对调用点、定义分别预览并重试，均提示[内部仓库未绑定](images/1.2.1/internal.png)，无 GitHub 链接。用计数包装该实例的 `SourceStore.remote`，四次操作共进入 0 次，插件 GitHub 源码请求为 0。未阻断 Obsidian 本身的更新检查。

### 真实 Obsidian 阅读与编辑

- [调用树](images/1.2.1/tree.png)从笔记进入。点击展开 L2415，Enter 展开 L2418，共四行。方向键收起第一条后仍有三行。点 L2049 核对 `dentry = lookup_fast(nd);`，Alt+← 返回后三行保留。
- 从 [dentry.d_seq](images/1.2.1/field.png) 进入只有一条保护关系，点依据核对 fs/dcache.c L2220–2225。分别[展开成员](images/1.2.1/expanded.png)和 [struct file 全路径](images/1.2.1/five.png)，核对 fs.h L1044 的 f_path、path.h L10 的 dentry、dcache.h L85、87、89 的 d_seq、d_parent、d_inode 及 fs.h L645 的 i_sb。整图五卡六边。拖动标题后 SVG 路径改变，缩放、声明返回、列表切换均保留节点。
- 在独立副本临时加入一条明确标注「仅为共享节点布局测试」的 d_seq 到 inode 的依赖。筛选「指出」，[两字段共享 inode](images/1.2.1/shared.png)，收起 d_seq [仍保留 inode](images/1.2.1/kept.png)，切换保护和指针筛选，再收起 d_inode 后仅余根卡。此依赖无内核语义。浏览前后两篇笔记逐字节相同，夹具未并入示例。
- [宽屏表格](images/1.2.1/wide.png)动态缩至 [420 像素](images/1.2.1/narrow.png)，实测为有序列表，方向键切换至父目录项，点击 L1678、Enter 打开 d_seq 声明，回来源步骤聚焦第 6 步。加长标题和连续条件后，[浅色](images/1.2.1/long-light.png)和[深色](images/1.2.1/long-dark.png)内容区可见宽及滚动宽均为 420，列表均为 410。放宽后恢复表格。改访问对象时[待复核](images/1.2.1/stale-life.png)且无旧证据跳转。改别名取消后原文不变，保存后重开可见，一次撤销与磁盘原文一致。结束时四篇副本与仓库示例全部逐字节相同。

### 自动回归与性能

`npm test` 类型检查、构建和 346 项 Node 测试通过，0 失败、0 跳过、0 取消。单跑调用树 7、结构图 6、生命周期 9、候选 23 项，均已包含在总数中。两个 Python 测试文件各通过 1 项，Neovim headless Lua 通过。以指定提交 `fs/namei.c` 输入 `node tests/vfs.cjs`，调用、选区、撤销和返回通过。Node、VFS 脚本和性能测试使用模拟宿主。仅模拟覆盖的项目还包括文件读取故障、缓存时间和长度不变的改绑、旧回执、畸形数据、菱形循环、重复关系和访问歧义。

`node tests/vault-performance.cjs` 使用 1,000 篇模拟笔记、10,000 个节点。下表为一次采样。1.2.0 记录的冷启动为 99.0 和 102.2 ms，本次略高。各阶段展开前后均从 1 行增至 2 行，没有额外读取。耗时没有排除本机负载波动，未测真实大库的磁盘延迟和帧率。

| 场景 | 索引 ms | 查询 ms | 读取篇数 | 展开前后累计读取 |
| --- | ---: | ---: | ---: | --- |
| 冷启动 | 108.8 | 10.7 | 1,000 | 1,000 → 1,000 |
| 缓存刷新 | 4.0 | 8.4 | 0 | 1,000 → 1,000 |
| 修改一篇 | 4.1 | 8.9 | 1 | 1,001 → 1,001 |

未验证第三方主题、其他操作系统、多个独立应用进程并发写入或不同内核配置下的实际分派。示例中的对象身份、释放时机及跨线程先后仍需运行时证据。

## 1.2.0 · 源码关系分析

[四阶段计划](superpowers/plans/2026-12-27-code-relationships.md)中的 21 个任务均已勾选。以下把真实桌面、真实编辑器、旧版代码和模拟宿主分开记录。

### 真实 Obsidian 与 Linux 源码

Fedora 45、Obsidian 1.16.2 AppImage、中文界面、可见的 X11 窗口。Playwright 操作独立实例，使用独立配置与临时库，复制四篇 VFS 示例。固定提交 `adc218676eef25575469234709c2d87185ca223a`，用 Git 部分克隆取得所需对象，以 `git show <SHA>:<路径>` 核对。Obsidian 对 torvalds/linux 的映射关闭公开回退。截图来自实际窗口。

1. **[多层调用树](images/call-tree.png)**　从笔记及阅读器 Alt+G 入口，分别用点击、Enter 和方向键展开 L2415、L2418。收起第一处后第二处仍显示 L2049。点 L2049 核对 `dentry = lookup_fast(nd);`，后退恢复四行。L2053 没有关联定义。另用拆为两篇的调用链副本和加长的根标题，深色主题下把内容区设为 420 CSS 像素，列表可用宽和滚动宽均为 398 像素。跨笔记进入定义，后退恢复四行和 `lookup_fast()` 按钮焦点。
2. **[结构关系图](images/structure-graph.png)**　从 `struct file` 经 `f_path`、`path.dentry`、`d_inode` 和 `i_sb` 到达 `struct super_block`。分别核对 fs.h L1044、path.h L10、dcache.h L89 和 fs.h L645。初测发现双向展开重复计边，修复后为五张卡、六条关系。拖动标题后 SVG 端点跟随，检查适应窗口、复位和 420 像素分层列表。键盘打开 L85、L87，点击 L89 和 fs/dcache.c L2220–2225 核对声明与保护条件。两篇笔记与原文逐字节相同。
3. **[对象时间线](images/object-timeline.png)**　从序列计数专题对照第 5 至 7 步，按父目录项筛选，打开 fs/namei.c L1678。更改别名、上移第六步分别保存，分别按一次 Ctrl+Z，等待落盘后对比完整原文。候选子项、父目录项、被移动项分列，后者是否就是本次父目录项留待验证。释放时机仍是原专题中的问题。
4. **[候选审核](images/editor-candidates.png)**　独立副本只移除 L1732 的三条关系，保留定义。Obsidian 关闭期间由 Vim 送审，重启显示六个位置。预览调用点、定义和操作表，预览差异前后文件不变。确认 ext4 和 XFS 后磁盘有两条边，回执显示部分完成，OverlayFS 的定义和依据仍在本机。显式保存为待确认后树中为两条边加一个候选。改成条件实现后显示三条，Ctrl+Z 一次恢复两条和候选，磁盘原文匹配。切换关系类型会丢失目标选择的问题已修复并复测。向含三条原始关系的示例副本审核 Neovim 的另一次投递，三条均显示已存在，保存后文件逐字节相同。审阅后改动来源会阻止保存，输入仍在，恢复来源并重新核对后可继续。已处理的回执不触发重写。

在仅本地映射下给插件的 SourceStore.remote 入口加计数，重投、源码预览和跨笔记返回期间为 0。计数只反映插件源码请求。Obsidian 自身尝试在线检查更新，未做系统断网实验。

### 真实编辑器和兼容性

- Vim 9.2 和 Neovim 0.12.5 在无界面批处理模式使用真实缓冲区和 quickfix。起点 fs/namei.c L1732，核对 ext4/namei.c L1788–1841 与 L4215–4217、xfs/xfs_iops.c L309–332 与 L1150–1152、overlayfs/namei.c L1029–1371 与 overlayfs/dir.c L1400–1401（均在 fs 下）。以 `:CodeOutlineCandidates quickfix dedede` 选择三组角色，核对窗口、光标、跳转历史和列表保持不变。先用小型多文件 Git 仓库验证跳过脏缓冲区。未逐键测试交互式确认菜单。
- 另用临时安装的 clangd 22.1.1 和 Neovim 验证真实 LSP。小型 C 仓库从 L2 取到 L1 定义，小型 C++ 仓库从虚函数声明取得 L2 实现，均生成内部仓库固定链接并入队。Linux 走读用 quickfix，未建立整个内核的 LSP 索引。
- 用 `git archive d1293fe` 的 1.1.1 代码加载[第六步兼容性样本](../tests/fixtures/format-1/lifecycle.md)。LF、CRLF 均为七步、七条双链。相邻编辑、上移再移回、撤销及跨笔记移动来源时的双链更新均保留标记。旧版替换同一步注解会删除标记。因此保留 v1 并分开编辑对象与普通注解，所有写入端需先升级。未静默迁移。
- OverlayFS 中，[dir.c L1201–1209](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/dir.c#L1201-L1209) 按路径取得 olddentry。[util.c L298–301](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/util.c#L298-L301) 经 overlay inode 取出已保存的 upper dentry，[L586](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/util.c#L586) 可见赋值。[ovl_matches_upper](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/dir.c#L749-L752) 比较两者的 inode。比较通过仍无法断定两个 dentry 是同一个对象。未追踪运行中内核的重命名、硬链接或并发释放。

### 自动回归和性能

`npm test` 完成类型检查和构建，321 项 Node 测试通过，0 失败、0 跳过。四个专项文件分别单跑，调用树 5 项、结构关系图 2 项、对象生命周期 6 项、编辑器候选 8 项。模拟宿主使用 jsdom 与 CodeMirror，另覆盖目标删除、版本变化、双窗口冲突、回执中断恢复、内部引用未映射时下载 0 次、重复步骤和释放访问。中断恢复用构造的回执测试，未强制断电。

`python3 -B tests/permalink_test.py` 和 `python3 -B tests/vim_archive_test.py` 各 1 项通过，无跳过。`nvim --headless -u NONE -i NONE -l tests/nvim_permalinks.lua` 通过。将固定提交的 fs/namei.c 输入 `node tests/vfs.cjs`，调用链、选区、批注、撤销和返回均通过。

`node tests/vault-performance.cjs` 在 1,000 篇模拟笔记、10,000 个节点上测得冷启动 99.0 ms、缓存刷新 4.4 ms、修改一篇后 3.8 ms。对应文件读取数为 1,000、0、1。初始可见边 1 行，展开后 2 行，各轮累计读取数分别保持 1,000 → 1,000、1,000 → 1,000、1,001 → 1,001。另一轮冷启动为 102.2 ms。这些数据不代表大库磁盘耗时或桌面帧率。

未验证第三方主题、其他操作系统及不同内核配置的运行时分派。四阶段内无下一项未勾选任务。

## 1.1.1 · Obsidian 可见窗口端到端验证

在 Fedora 上启动 Obsidian 1.16.2 AppImage 的独立实例，使用默认浅色主题、中文界面、临时配置和空白测试库。用 Playwright 操作桌面窗口，按下述步骤检查界面、编辑器与磁盘文件。先加载本地 `plugin` 分支的 1.1.0，复现长标题误触后换用 1.1.1 构建复测。

1. 通过设置弹窗绑定仅本地读取的 Linux 仓库，指定编辑器会话。分别从 Vim 和 Neovim 将 L1678 疑问、L85 字段入队，从笔记行尾跳回各自会话。编辑器从头文件回到 L1678。另在 Neovim 修改该行且不保存，点击同一按钮后打开只读快照，原缓冲区仍保留修改。
2. 大纲宽约 604 像素时，1.1.0 的行内操作条覆盖了长标题中部。1.1.1 在同一位置点击标题可正常开合源码。将鼠标移到行号后可点收藏和返回编辑器，键盘 Tab 进入操作按钮时工具条也可见。
3. 在 VFS 示例中打开[三条条件实现](images/conditional-lookup.png)，点击来源核对 L1732 的间接调用。按生命周期排序查看 `dentry.d_seq` 的四条访问。两篇专题均能展开 L1678，总结中也能展开 L1681。
4. 在批量整理中勾选 L1681 和 L1682–1683，改为待复审并移动到 `lookup_fast()` 直属层级。核对磁盘变更后按一次 Ctrl+Z，等待保存，三个示例文件与原文逐字节一致。
5. 关闭测试实例，移出示例，保留自动归档的笔记。用 Neovim 重投同一疑问，再新增 L1681 简注。重启后[两处源码均可展开](images/queue-recovery.png)，收藏可打开原节点。两轮往返及关窗投递共生成 10 份回执，疑问、字段和新增简注在磁盘上各一份。

联动目录由测试脚本接收，未写入系统剪贴板。未测试第三方主题、其他操作系统或系统断网。插件采用仅本地读取，Obsidian 自身的在线更新检查失败。

## 1.1.0 · 编辑器往返、本地 Git 与分析复用

在 Fedora 的独立临时库运行 Obsidian 1.15.1 AppImage 无界面测试。通过 Git 部分克隆取得 Linux 提交 `adc218676eef25575469234709c2d87185ca223a`，本地保留 `fs/namei.c` 和 `include/linux/dcache.h` 对象。插件映射为仅本地。没有使用日常笔记库。

### 第一阶段

- 清空插件源码缓存，打开 `lookup_fast()`，L1678 显示 `read_seqcount_retry(&parent->d_seq, nd->seq)`。部分克隆的远端标记 `[blob:none]` 已纳入验证。
- 在空白临时库启动联动，分别用 Vim 和 Neovim 0.12.5 记录 L1678 的同一疑问与头文件 L85 的同一简注。两次投递后只生成一份函数及子节点、一份结构体及字段。两次都从头文件跳回原编辑器会话的 L1678。检查了临时库磁盘内容和四份回执。
- [本地 Git 测试](../tests/local-git.test.cjs)用临时 Git 仓库覆盖已缓存的公开文件、仅本地读取、未推送提交、Git 替换对象、切换提交、同名文件、失效映射、缺失对象、超界、显式回退和内部仓库。用下载计数区分缓存与本地 Git。真实编辑器核对选区、未保存缓冲区、旧版只读快照、排队及确认状态、中断后重放。[队列测试](../tests/editor-local.test.cjs)另覆盖归属不明和手动确认。
- 未验证 Windows、macOS、不同系统剪贴板和强制断电时的文件系统持久性。测试限制了插件的源码访问，没有切断 Obsidian 自身的更新检查。

### 第二阶段

- 逐项核对示例固定提交下 ext4、XFS、OverlayFS 的目录操作表选择、lookup 赋值与定义。真实宿主显示三条条件实现。核对 d_seq 声明、初始化、候选子项读取、父目录项校验和改名写入。释放时机保留为疑问。
- [关系与整理测试](../tests/organize.test.cjs)验证三个实现独立解除与撤销、候选不生成调用边、版本变更隔离、宏与结构关系解析、围栏示例排除以及字段对象与行号。已有直接调用、摘录、白板及跨笔记转移测试继续运行。
- 尚未验证不同内核配置下的运行时分派。插件保存读者核对的源码证据，不执行宏展开或跟踪运行时对象。

### 第三阶段

- 真实宿主在 420 CSS 像素宽的阅读器中打开长函数，工具栏及展开的「更多」菜单无横向溢出。核对收藏写入，批量整理列出示例的全部 28 个节点。用指定提交的文件运行 `tests/vfs.cjs`，验证多级跳转、选行、批注、撤销和返回。
- 在 CodeMirror 测试中核对重复 ID、收藏修复入口、批量调整状态和归属后一次撤销、两个专题的来源和独立注解。版本复制、折叠、快捷键及全库续读由原回归集覆盖。
- 未在可见窗口中检查第三方主题和高倍缩放。跨笔记操作仍按单棵子树预览、转移和恢复。

### 回归结果

`npm test` 通过 300 项，无跳过。Python 永久链接测试、Vim 归档测试和 Neovim 永久链接测试均通过。另在模拟宿主中用本机 Linux 提交 `49c13ed0316d55d73f1c81c66a7e2abd743f9ae6` 运行 `tests/kernel-archive.cjs` 和 `tests/kernel-access.cjs`，验证真实源码归档与字段访问反查。

## 0.8.1

在 Fedora 上用 Obsidian 1.16.2 AppImage 的无界面模式运行。独立配置、临时库、测试插件模拟点击。源码读取接入本地 Linux 提交 `49c13ed0316d55d73f1c81c66a7e2abd743f9ae6` 的 `fs/namei.c`，不依赖在线下载。没有使用日常笔记库。以下均已通过。

1. 分别建立 `link_path_walk`、`walk_component`、`lookup_fast` 三篇函数笔记，在 L2317 和 L1989 关联下一级定义。核对原生块缓存和全库双链，连续进入两层定义，在 L1634 检查源码，通过路径返回第一级。
2. 在专题中引用首尾函数，各写一条注解。「编辑步骤」将第二项上移，核对注解顺序，一次撤销恢复完整原文。0.8.0 在打开弹窗时触发只读属性冲突，0.8.1 已修复。
3. 移动末级函数到另一篇笔记，直接检查磁盘上原文、目标和调用链接。「恢复上次跨笔记转移」后复查原节点、调用和专题原文。
4. 在独立弹出窗口编辑第二篇的标题，保存前从主窗口刷新索引。用不自动改写双链的重命名操作移动第三篇，确认失效调用进入索引，改回文件名后恢复。重启应用核对两项摘录草稿。
5. 自动化测试另覆盖删除节点、两个编辑器对同一文件内容不一致、重号阻止导航、来源或草稿变化拒绝覆写。执行 `node tests/kernel-archive.cjs /path/to/linux` 和 `node tests/kernel-access.cjs /path/to/linux` 验证真实源码归档及字段访问，宿主为模拟环境。

### 性能基线

- `node tests/vault-performance.cjs` 在内存中生成 1,000 篇笔记、10,000 个节点及 1,000 条调用，首次扫描约 108 ms，缓存刷新约 5 ms，查询约 7–22 ms。修改一篇后只读取该篇。
- `node tests/performance.cjs` 在 jsdom 中使用 1,000 个节点，展示 1,000 行源码。缓存打开、选行、跳转的五次中位数分别约为 109、70、37 ms。

结果是本机样本，未测真实大库的磁盘延迟、图形界面帧率或不同主题下的视觉效果。正式版前还应在可见窗口中检查窄栏、焦点、拖动和不同缩放比例。

## 0.9.0

在同一隔离桌面环境复验调序、撤销、落盘和恢复。由末级函数点击首级路径，两次前进恢复到末级。按 Alt+G 打开目录，图中选中 `walk_component` 后，核对上游和下游函数，再点下游卡片打开阅读。将弹窗设为 340 和 720 像素，测得图内宽度为 288 和 668 像素，分别使用一列和三列，均无图内横向溢出。关闭阅读器并重启应用，在专题笔记中成功恢复末级函数，摘录篮两项仍在。自动化用例见 [reader-route.test.cjs](../tests/reader-route.test.cjs)。

## 1.0.0

再次执行前两版桌面检查，以下补充场景均通过。

- 0.1.0、0.1.6、0.3.1 的 [历史样例](../tests/fixtures/format-1/) 分别识别 19、4、13 个节点。打开本篇目录、检查格式、关闭目录、保存，再读回文件，三个样例与原文逐字节一致。
- 在转移成功后另建笔记，加入指向目标块的双链。恢复命令提示新增引用，核对磁盘文件未提前撤销。移除新引用后重试成功。自动回滚途中增加引用、未保存编辑器和目标重号另有 [转移测试](../tests/transfer.test.cjs) 覆盖。恢复记录只在本次插件会话有效。
- 流程编排弹窗在 340 和 720 像素下的步骤列表无横向溢出。调序后焦点跟随步骤，取消后用 Ctrl+Enter 保存注解。退出并重新启动应用后，注解、摘录草稿和跨笔记续读位置均能找回。
- 两份本地 Linux 源码快照分别为 `49c13ed0316d55d73f1c81c66a7e2abd743f9ae6` 和 `32f88d65f01bf6f45476d7edbe675e44fb9e1d58`。用 `node tests/kernel-versions.cjs /path/to/old /path/to/new` 在内存中检查 163 个函数的版本迁移方案，复用范围逐行相同，需复审的副本状态正确，重复执行不重复迁移。
- 本机最终复测 1,000 篇模拟笔记的首次索引为 103.3 ms，缓存刷新为 4.5 ms，变更一篇后只重读一篇。1,000 行源码的缓存打开中位数为 105.9 ms，仍高于 100 ms。以上耗时不用于推断真实大库的响应时间。
