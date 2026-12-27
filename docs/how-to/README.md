# Code Outline 1.2.1 使用指南

先把 [examples](../../examples/) 的六个原始 Markdown 文件放进练习库同一目录，保留原名。没装插件就从 [00](00-start.md) 开始。选一个问题，走完一条路线就可以停下。

- **验证成功后从哪里返回？** [00](00-start.md) → [01](01-first-read.md) → [05](05-calls.md)。用 `VFS-Call-Chain`，在 L1683 看见 `return dentry;`，回到 L2049。第一遍只读。
- **为什么还要检查父目录项？** [00](00-start.md) → [07](07-fields.md) → [08](08-structure-graph.md) → [11](11-timeline.md)。从同一篇的 L1678 追到字段，配合 `VFS-Structures` 和 `VFS-Sequence`，分清父目录项和候选子项。
- **怎样留下一篇自己的阅读记录？** [00](00-start.md) → [02](02-add-archive.md) → [03](03-outline.md) → [09](09-references.md) → [10](10-basket.md) → [12](12-resume.md)。从一篇空笔记试写，用 `Multiple-Outlines` 整理，最后对照 `VFS-Summary`，隔天接着读。

[复制试用清单](checklist.md) · [按按钮或命令反查](commands.md) · [返回项目首页](../../README.md)

## 按任务查找

文件名省略 `.md`。只读指不改示例原文，本机可能记住阅读位置。写入前保留库外原件，每课从干净副本开始。[复原说明](00-start.md#卡住或需要升级)

| 练习 | 打开 | 先准备 | 写入 | 核对结果 |
| --- | --- | --- | --- | --- |
| [00 安装并找到书本](00-start.md) | VFS-Call-Chain | 桌面版 | 安装与复制 | 左边两处 walk_component，右边有代码 |
| [01 跟到返回行](01-first-read.md) | VFS-Call-Chain | 能加载源码 | 只读 | L1683 返回 dentry，能回 L2049 |
| [02 添加并归档](02-add-archive.md) | 空笔记「返回条件」 | 加载 L1656 | 正文、归档 | 函数覆盖 L1656–1702 |
| [03 整理大纲](03-outline.md) | Multiple-Outlines | 实时预览 | 可写 | 能分别折叠两组并恢复 |
| [04 圈出分支](04-selection.md) | VFS-Call-Chain | 打开 lookup_fast | 写后撤销 | 建议到 L1688，撤销后分支消失 |
| [05 展开调用树](05-calls.md) | VFS-Call-Chain | 以 link_path_walk 为根 | 只读，改绑会写 | 收起 L2415 后另一条仍有 L2049 |
| [06 核实条件实现](06-conditions.md) | VFS-Call-Chain | L1732 | 只读，编辑会写 | L4217 把 lookup 指向 ext4_lookup |
| [07 反查字段访问](07-fields.md) | VFS-Call-Chain | d_seq 声明 | 只读，归档会写 | 只剩 parent 的 L1678 |
| [08 展开结构图](08-structure-graph.md) | VFS-Structures | 同目录有调用链 | 只读 | 完整展开有五张卡和六条关系 |
| [09 比较三种引用](09-references.md) | VFS-Summary | 另建空笔记 | 写正文 | 行内卡片可原地开合 |
| [10 收集五步](10-basket.md) | VFS-Call-Chain | 阅读器、空篮 | 本机草稿、新文件 | 生成总结后篮里还有五步 |
| [11 区分三个对象](11-timeline.md) | VFS-Sequence | 写入端 ≥ 1.2.0 | 只读，编辑会写 | 第 6 步可回 L1678 和 L85 |
| [12 找回疑问](12-resume.md) | VFS-Call-Chain | 打开过 L1678 | 本机，改状态写笔记 | 从另一篇回到父目录项 |
| [13 追加白板](13-canvas.md) | VFS-Summary | 启用白板 | 写白板 | 补一张，旧四张位置不变 |
| [14 转移再恢复](14-repair-transfer.md) | VFS-Call-Chain | 备份及空目标 | 跨笔记 | 目标恢复为空，原双链能跳 |
| [15 跟进新版本](15-versions.md) | check.c | Git、两个提交 | 写副本 | twice 共享，allowed 待复审 |
| [16 绑定本地仓库](16-local-git.md) | check.c | 15 的练习仓库 | 本机设置 | 从旧链接读到阈值 70 |
| [17 从编辑器复制](17-editors.md) | check.c | Vim 或 Neovim | 复制不写，联动可写 | 链接含 HEAD 和正确行号 |
| [18 配对候选](18-candidates.md) | fs/namei.c | 固定检出、本机联动 | 队列和关系 | ext4 恢复后有三项 |
| [19 定位异常](19-troubleshooting.md) | VFS-Call-Chain | 原始示例 | 检查只读 | 可核实 11 个未标记大纲 |

[逐篇验证记录](verification.md) · [已有格式说明](../markdown-format.md) · [历史实机记录](../reader-acceptance.md)
