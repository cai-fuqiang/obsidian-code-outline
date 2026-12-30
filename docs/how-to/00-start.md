# 00 · 让第一行出现书本图标

[按文件归档，走读两条流程](flows.md)使用独立样例。下方分项教程沿用各自的练习文件，部分截图来自早期版本。

**怎样确认装对了？** 用桌面版 Obsidian 1.8.7 以上，在练习库打开 [VFS-Call-Chain.md](../../examples/VFS-Call-Chain.md)。能从第一条函数右侧的书本打开阅读器，就可以读 [01](01-first-read.md) 了。

## 已经装过

在**练习库**的「设置 → 第三方插件」核对版本。已启用 1.8.1 就直接[放入示例](#放入示例)。旧版先看[升级步骤](#卡住或需要升级)。日常库装过插件，新建的练习库仍需单独安装。

## 第一次安装

1. 在 Obsidian 的仓库切换器点「创建」，选一个空目录，命名为「练习库」。先关闭这个库。
2. 从可信的 1.8.1 安装包解压 `code-outline` 文件夹，放入库根目录的 `.obsidian/plugins/`。看不到点开头的目录时启用文件管理器的「显示隐藏文件」。没有安装包见[用 Git 安装](../../README.zh-CN.md#用-git-安装和更新)。
3. 打开 `.obsidian/plugins/code-outline/`，确认直接看到 `main.js`、`manifest.json` 和 `styles.css`。在 `manifest.json` 核对版本。从同一份安装包或 `plugin` 分支一起取这三个文件。`main` 分支提供教程、示例和编辑器脚本，源码目录里残留的旧构建可能与版本号不符。
4. 重开库，在「设置 → 第三方插件」允许第三方插件，打开 Code Outline 开关。只在确知库和插件来源时信任它们。
5. 新建一篇空笔记，按 Ctrl+P（Mac 用 ⌘P），搜 `Code Outline`。能找到「添加源码」即可按 Esc。下文的「运行」都指在这里搜命令并执行。

## 放入示例

1. 把 `main` 的 [examples](../../examples/) 中六个 **.md 文件**复制到练习库同一个普通文件夹。网页上可逐个打开文件并下载原始文件。保留文件名，不要复制网页渲染后的文字。
2. 确认文件列表中有下列六篇。打开 **VFS-Call-Chain**，第一项应是 `link_path_walk()`。

   - [VFS-Call-Chain](../../examples/VFS-Call-Chain.md) 保存调用点和定义，[VFS-Structures](../../examples/VFS-Structures.md) 补充结构关系。
   - [VFS-Summary](../../examples/VFS-Summary.md) 用五步解释返回条件，[VFS-Sequence](../../examples/VFS-Sequence.md) 用七步区分对象。
   - [Multiple-Outlines](../../examples/Multiple-Outlines.md) 用来练习分组。[VFS-Path-Walk](../../examples/VFS-Path-Walk.md) 也从 `link_path_walk()` 开始，第一次请用上面的调用链示例。

3. 切到编辑视图（Ctrl+E 或 ⌘E 切换阅读和编辑）。检查右上角「⋮」中的[「源码」菜单项](../images/how-to/00-mode.png)。如果已勾选，点它取消，回到**实时预览**。命令面板中同一操作叫「切换源码模式」。也可在「设置 → 编辑器」将默认编辑模式设为实时预览，再重新打开笔记。
4. 将鼠标移到第一条 `link_path_walk()` 右端的 `L2343–2436` 上。L 表示源码行号。沿着同一行向左移到书本，停一下看「进入函数阅读」。点书本，别直接点行号。

![实时预览里，指针停在第一行垃圾桶左侧的书本按钮上](../images/how-to/00-book.png)

窗口窄时可能只显示源码。点左上角「切换大纲」，或加宽窗口。

**完成标志**　左栏有两个 `walk_component()`，右栏显示 `fs/namei.c`。继续 [01](01-first-read.md#沿路径找到返回行) 可留在这里。想退出就点右上角 ×。想核对原文时再勾「源码」，看完取消。大纲内「Markdown」只供对照。

## 卡住或需要升级

- 只有列表文字时，先检查是不是阅读视图或源码模式，再确认下载的是原始 Markdown。命令也搜不到时，检查当前库开关、文件夹是否套了两层和桌面版本。
- 有左栏却没有代码时，首次加载需要能访问 GitHub 的固定提交，或[绑定带该提交的本机 Git](16-local-git.md)。点「重试」。只浏览已有说明无需下载内核。
- 更新前备份，处理完未恢复的转移。关闭库后仅替换三个安装文件，保留 `data.json`。用 Git 安装的在安装目录运行 `git pull --ff-only`。重新启用后运行「检查笔记格式版本」。写对象记录前所有写入端至少升到 1.2.0。

**复原练习库**　写入课一次只做一项。保留库外原件，关闭练习库，替换受影响的文件并移走练习新建的文件，再重开。跨笔记转移要先在原会话用[专用恢复](14-repair-transfer.md)。

---

[项目首页](../../README.md) · [按任务查找](README.md) · [试用清单](checklist.md) · [下一篇 01](01-first-read.md)
