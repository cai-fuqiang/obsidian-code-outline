# 08 · 从一个字段展开到五张类型卡

使用[进阶示例](../../examples/advanced/README.md)，在独立练习库保留 Code 目录和两篇专题的相对位置。

**为什么出现回环，却没多一张卡？** 先在 `Code/linux/include/linux/dcache.h.md` 中点 `struct dentry` 的书本，找到 L85 的 `d_seq`。第二轮才换到 `Code/linux/include/linux/fs.h.md`。这里的一张卡代表一种类型，多个目录项可以同属一种类型。

## 只展开一个成员

1. 悬停 `d_seq` 行，点「源码关系 → 展开关系图」。若显示「…」，先展开操作。下方「关系与依据」应只有 1 项，`d_seq` 保护 `d_parent`。
2. 点「依据 L2220–2225」看 `fs/dcache.c`，Esc 或 × 回图。
3. 点**成员 d_parent 左侧**的「展开」。第二项是从 `d_parent` 指回 `dentry` 的指针。点「依据 L31」对照根目录项的自指判断。
4. 只收起 `d_parent`，保护关系留下。类型标题下的展开会一次打开该类型的成员。

![分步截图，从一条保护关系展开 d_parent 自引用，再收起该成员](../images/how-to/08-field.gif)

[查看原尺寸动图](../images/how-to/08-field.gif)

**完成标志**　[最后仍是一张卡和一条关系](../images/how-to/08-protection.png)。回环只说明类型相同，不能据此认定所有父指针都指向对象自身。

## 读完整的结构图

1. 打开`Code/linux/include/linux/fs.h.md`，从 `struct file` 的「源码关系 → 展开关系图」开始。保留「双向」「全部关系」。
2. 顺次在 `path`、`dentry`、`inode` 的类型标题下点「展开」。点「适应窗口」。
3. 核对 **5 张卡、6 条关系**。`file.f_path` 内嵌 `path`，`path.dentry` 指向 `dentry`，`d_inode` 指向 `inode`，`i_sb` 指向 `super_block`。另两条就是前面读的保护和自指针。

![完整示例中 file 到 super_block 的五张类型卡](../images/1.2.1/five.png)

「成员」表示声明归属，不计入六条关系。点成员看声明，点下方「来源」或「依据」看证据。筛选「指出」「指入」或「指针」。依赖需要作者显式记录，完整示例没有额外的测试依赖。指针不说明所有权。

拖标题移动卡片，拖空白平移，用 +、− 缩放。「复位」清布局。窄窗选[分层列表](../images/how-to/08-list.png)。若两条路径共享同一目标，只显示一张卡，收起其一时另一条仍可保留它。失效时回来源修复，重新检查或重开图。× 退出，布局不写入笔记。

---

[上一篇 07](07-fields.md) · [按任务查找](README.md) · [试用清单](checklist.md) · [下一篇 09](09-references.md)
