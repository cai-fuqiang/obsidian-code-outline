# Code Outline 1.8.3 使用指南

先按[四文件练习](flows.md)走读两条流程。部分截图沿用旧文件名，请以正文中的路径为准。

第一次使用，从 [00 安装并打开示例](00-start.md) 开始。已装 1.8.3，在练习库[放入四个文件](00-start.md#放入示例)，再选下面一个问题。前两条路线只读，看到每篇的「完成标志」就可以停。

## 验证通过后，从哪里返回？

[00 找到书本](00-start.md) → [01 沿调用跳转](01-first-read.md) → [05 展开两条路径](05-calls.md#独立展开两条路径)

只用 `Code/linux/fs/namei.c.md`。看到 L1683 的 `return dentry;` 后退回 L2049。再以 `link_path_walk()` 为根打开调用树，收起 L2415，确认 L2418 下仍有 L2049。

## 进阶示例

第 06–13、18 篇的条件实现、字段、对象和五步总结使用[进阶练习库](../../examples/advanced/README.md)。将其中的 Code 目录与两篇专题放在另一个空库根目录。第 03 篇另取 [Multiple-Outlines.md](../../examples/Multiple-Outlines.md)。

## 为什么找到子项还要检查父目录项？

[00](00-start.md) → [07 反查访问](07-fields.md#从已有访问来回走) → [08 看结构图](08-structure-graph.md) → [11 对照对象](11-timeline.md#从对象回证据)

从 `Code/linux/fs/namei.c.md` 的 L1678 追到字段声明，换到 `Code/linux/include/linux/fs.h.md` 看类型。最后在 `VFS-Sequence` 对照第 5、6 步，说出 `nd->next_seq` 和 `nd->seq` 各对应谁。跳过归档、解除和编辑。

## 怎样留下自己的阅读记录？

[00](00-start.md) → [02 保存函数](02-add-archive.md) → [03 整理大纲](03-outline.md) → [09 试三种引用](09-references.md) → [10 生成总结](10-basket.md) → [12 续读](12-resume.md#试一次续读)

这条路线会写文件。第 02、03 篇用空笔记和 `Multiple-Outlines` 练手。做第 10 篇时回到 **原始 `Code/linux/fs/namei.c.md`**，里面已有五个要勾选的节点。对照 `VFS-Summary` 检查新总结，隔天从 L1678 接着读。

[复制试用清单](checklist.md) · [按按钮或命令反查](commands.md) · [排查故障](19-troubleshooting.md) · [项目首页](../../README.md)

[导出源码笔记供浏览器离线阅读](share.md)

## 按任务查找

文件名省略 `.md`。只读指不改示例原文，本机可能记住阅读位置。写入前保留库外原件，每课从干净副本开始。[复原说明](00-start.md#卡住或需要升级)

| 练习 | 打开 | 先准备 | 写入 | 核对结果 |
| --- | --- | --- | --- | --- |
| [00 安装并找到书本](00-start.md) | Code/linux/fs/namei.c.md | 桌面版 | 安装与复制 | 左边两处 walk_component，右边有代码 |
| [01 跟到返回行](01-first-read.md) | Code/linux/fs/namei.c.md | 能加载源码 | 只读 | L1683 返回 dentry，能回 L2049 |
| [02 添加并归档](02-add-archive.md) | 空笔记「返回条件」 | 加载 L1656 | 正文、归档 | 函数覆盖 L1656–1702 |
| [03 整理大纲](03-outline.md) | Multiple-Outlines | 实时预览 | 可写 | 能分别折叠两组并恢复 |
| [04 圈出分支](04-selection.md) | Code/linux/fs/namei.c.md | 打开 lookup_fast | 写后撤销 | 建议到 L1688，撤销后分支消失 |
| [05 展开调用树](05-calls.md) | Code/linux/fs/namei.c.md | 以 link_path_walk 为根 | 只读，改绑会写 | 收起 L2415 后另一条仍有 L2049 |
| [06 核实条件实现](06-conditions.md) | Code/linux/fs/namei.c.md | L1732 | 只读，编辑会写 | L4217 把 lookup 指向 ext4_lookup |
| [07 反查字段访问](07-fields.md) | Code/linux/fs/namei.c.md | 能打开 lookup_fast | 只读，归档或改关联会写 | 只剩 parent 的 L1678 |
| [08 展开结构图](08-structure-graph.md) | dcache.h → fs.h | 进阶库 | 只读 | 完整展开有五张卡和六条关系 |
| [09 比较三种引用](09-references.md) | VFS-Summary | 另建空笔记 | 写正文 | 行内卡片可原地开合 |
| [10 收集五步](10-basket.md) | Code/linux/fs/namei.c.md | 阅读器、空篮 | 本机草稿、新文件 | 生成总结后篮里还有五步 |
| [11 区分三个对象](11-timeline.md) | VFS-Sequence | 进阶库 | 只读，编辑会写 | 第 6 步可回 L1678 和 L85 |
| [12 找回疑问](12-resume.md) | Code/linux/fs/namei.c.md | 打开过 L1678 | 本机，改状态写笔记 | 从另一篇回到父目录项 |
| [13 追加白板](13-canvas.md) | VFS-Summary | 启用白板 | 写白板 | 补一张，旧四张位置不变 |
| [14 转移再恢复](14-repair-transfer.md) | Code/linux/fs/namei.c.md | 备份及空目标 | 跨笔记 | 目标恢复为空，原双链能跳 |
| [15 跟进新版本](15-versions.md) | check.c | Git、两个提交 | 写副本 | twice 共享，allowed 待复审 |
| [16 绑定本地仓库](16-local-git.md) | check.c | 15 的练习仓库 | 本机设置 | 从旧链接读到阈值 70 |
| [17 从编辑器复制](17-editors.md) | check.c | 15 的仓库、Vim 或 Neovim | 复制不写，联动可写 | 链接含 HEAD 和正确行号 |
| [18 配对候选](18-candidates.md) | fs/namei.c | 固定检出、本机联动 | 队列和关系 | ext4 恢复后有三项 |
| [19 定位异常](19-troubleshooting.md) | Code/linux/fs/namei.c.md | 原始示例 | 检查只读 | 可核实 3 个已标记大纲 |

**连做 15–17**　先在 [15 建两个提交](15-versions.md#准备两个版本)，到 [16 绑定仓库](16-local-git.md#绑定内部仓库)，回 [15 做迁移](15-versions.md#单个函数换版本)，保留仓库给 [17 复制链接](17-editors.md)。第 18 篇另用 Linux 工作树。

[逐篇验证记录](verification.md) · [已有格式说明](../markdown-format.md) · [历史实机记录](../reader-acceptance.md)
