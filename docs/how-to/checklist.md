# 我的 Code Outline 试用清单

把本页复制到自己的练习库。每次挑一条路线做，核对到结果再勾。文件名省略 `.md`。用 Ctrl+P（Mac 用 ⌘P）搜命令，书本在实时预览的行号旁。复制后链接失效可用篇号在仓库 `docs/how-to/` 查找。

- 我的版本和设备 ____
- 已按[四文件练习](flows.md)放好 Code、Flows 和专题 ____。第 06–13、18 篇另用[进阶库](../../examples/advanced/README.md)。
- 最后停在第 ____ 篇「____」第 ____ 步，笔记 ____，源码文件和行号 ____
- 下次打开 ____，先试 ____
- 最短路线 00 → 01 → 05　字段路线 00 → 07 → 08 → 11　总结路线 00 → 02 → 03 → 09 → 10 → 12

## 第一次只读

打开 Code/linux/fs/namei.c.md，切到编辑视图并取消「源码」。在 link_path_walk() 行尾点书本，依次点 L2418、L2049、L1682 的判断。看到 L1683 后，点顶部 walk_component() 回 L2049。要继续第 05 篇，关闭阅读器，再从 link_path_walk() 的书本进入。

## 逐项核对

- [ ] 00 Code/linux/fs/namei.c.md · 进入函数阅读 · 左边两处 walk_component，右边有代码
- [ ] 01 Code/linux/fs/namei.c.md · 书本 → 第二个 walk_component · L1683 返回 dentry，能回 L2049
- [ ] 02 空笔记「返回条件」 · 添加源码 · 函数覆盖 L1656–1702
- [ ] 03 Multiple-Outlines · 折叠到顶层 · 能分别折叠两组并恢复
- [ ] 04 Code/linux/fs/namei.c.md · L1686 → F · 建议到 L1688，撤销后分支消失
- [ ] 05 Code/linux/fs/namei.c.md · 打开分析目录与调用关系 · 收起 L2415 后另一条仍有 L2049
- [ ] 06 Code/linux/fs/namei.c.md · 源码关系 → 依据 · L4217 把 lookup 指向 ext4_lookup
- [ ] 07 Code/linux/fs/namei.c.md · 已记录访问 → 校验 · 只剩 parent 的 L1678
- [ ] 08 dcache.h 的 d_seq → Code/linux/include/linux/fs.h.md 的 struct file · 源码关系 → 展开关系图 · 完整展开有五张卡和六条关系
- [ ] 09 VFS-Summary · 插入源码引用 · 行内卡片可原地开合
- [ ] 10 Code/linux/fs/namei.c.md · 选择步骤 → 打开摘录篮 · 生成总结后篮里还有五步
- [ ] 11 VFS-Sequence · 按对象查看 → 父目录项 · 第 6 步可回 L1678 和 L85
- [ ] 12 Code/linux/fs/namei.c.md · 继续全库上次阅读 · 从另一篇回到父目录项
- [ ] 13 VFS-Summary · 白板流程图 → 预览追加 · 补一张，旧四张位置不变
- [ ] 14 Code/linux/fs/namei.c.md · 恢复上次跨笔记转移 · 目标恢复为空，原双链能跳
- [ ] 15 check.c · 按源码文件批量迁移分析 · twice 共享，allowed 待复审
- [ ] 16 check.c · 配置本机 Git 仓库与编辑器 · 从旧链接读到阈值 70
- [ ] 17 check.c · :CodeOutlineCopy · 链接含 HEAD 和正确行号
- [ ] 18 fs/namei.c · 审核编辑器候选 · ext4 恢复后有三项
- [ ] 19 Code/linux/fs/namei.c.md · 检查笔记格式版本 · 可核实 3 个已标记大纲

## 续读记录

先在 Code/linux/fs/namei.c.md 选「校验父目录项」，关闭阅读器。换到 VFS-Summary，运行「继续全库上次阅读」。当天和次日分开记录。

- 当天重开，日期和时间 ____　是否回到 L1678 ____　是否还记得来路 ____
- 隔日再试，日期和时间 ____　是否回到 L1678 ____　用了多少步 ____
- 我的解释，为什么这里用 nd->seq 而不用 nd->next_seq ____

## 可选环境

逐项填「通过 / 不适用 / 未试 / 卡在第几步」，跳过不影响前面练习。

- 原生白板 ____
- 本地 Git 公开仓库 ____
- 内部仓库与离线 ____
- Vim ____
- Neovim ____
- LazyVim ____
- URI 打开 ____
- 本机联动与反向跳转 ____
- quickfix ____
- Neovim LSP ____
- 隔日续读 ____

## 反馈模板

- 日期、系统、Obsidian / Code Outline / 编辑器版本 ____
- 教程篇号、步骤、文件、提交和行号 ____
- 我依次点了什么，焦点和选区在哪里 ____
- 预期 ____　实际 ____　去除私人信息后的截图 ____
- 重新打开或重复操作后的结果，出现次数 ____
- 是否改了文件，怎样恢复 ____
- 下次想继续的问题 ____

[回到路线](README.md) · [排查故障](19-troubleshooting.md)
