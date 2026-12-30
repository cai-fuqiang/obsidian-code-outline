# VFS 字段、关系与条件实现

初次使用请按[四文件练习](../../docs/how-to/flows.md)操作。要练习下列进阶内容，另建一个空练习库，将本目录的 [Code](Code)、[VFS-Summary.md](VFS-Summary.md) 和 [VFS-Sequence.md](VFS-Sequence.md) 原样放在库根目录。两套练习都使用 `Code/linux/fs/namei.c.md`，内容不同，请分别使用。

- 从 [fs/namei.c](Code/linux/fs/namei.c.md) 的 L1678 打开 `parent->d_seq`，查看 [dcache.h](Code/linux/include/linux/dcache.h.md) 的字段声明。对照 [dcache.c](Code/linux/fs/dcache.c.md) 的初始化、读取和写入位置。
- 从 [fs.h](Code/linux/include/linux/fs.h.md) 的 `struct file` 展开关系图。沿 [path.h](Code/linux/include/linux/path.h.md)、`dentry`、`inode` 进入 `super_block`。
- 在 `__lookup_slow()` 的 L1732 检查三条条件实现。分别核对 [ext4](Code/linux/fs/ext4/namei.c.md)、[XFS](Code/linux/fs/xfs/xfs_iops.c.md) 和 [OverlayFS](Code/linux/fs/overlayfs/namei.c.md) 的定义与赋值依据。
- 五步总结解释返回条件，七步流程按对象比较序列计数。两篇均通过原生块双链引用源码。
