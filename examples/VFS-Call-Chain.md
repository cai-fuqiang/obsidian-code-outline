# VFS 路径查找 · 从调用点进入函数

打开 `link_path_walk()` 的函数阅读模式，点击两处 `walk_component()` 中的任意一处，进入同一份定义。再从 L2049 进入 `lookup_fast()`。顶部路径可以返回之前的函数。

- [link_path_walk()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2343-L2436) 逐级处理路径分量 <!-- co-type function --> ^co-path
  - [for (;;)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2360-L2435) 每轮处理一个路径分量 <!-- co-type flow --> ^co-path-loop
    - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2415) 返回嵌套符号链接之前的路径 <!-- co-type call --> [[#^co-walk|函数定义]] ^co-resume
    - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2418) 后面还有路径分量 <!-- co-type call --> [[#^co-walk|函数定义]] ^co-more

## 共享的函数定义

- [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2036-L2060) 查找并进入当前路径分量 <!-- co-type function --> ^co-walk
  - [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2049) 先尝试命中缓存 <!-- co-type call --> [[#^co-lookup|函数定义]] ^co-fast-call
  - [if (unlikely(!dentry))](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2052-L2056) 未命中时转入慢速查找 <!-- co-type flow --> ^co-slow-path
    - [lookup_slow()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2053) 待关联定义 <!-- co-type call --> ^co-slow-call

- [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656-L1702) 从 dcache 查找并验证结果 <!-- co-type function --> ^co-lookup
  - [初始化查找状态](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1658-L1659) 记录父目录和默认状态 <!-- co-type block --> ^co-init
  - [if (nd->flags & LOOKUP_RCU)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1666-L1689) 在 RCU 读侧尝试快速查找 <!-- co-type flow --> ^co-rcu
    - [校验父目录项](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1678) 为什么找到子项后还要校验父目录？ <!-- co-type block --> <!-- co-status question --> ^co-parent-check
      <!-- co-detail -->
      <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c dentry.d_seq --> L1678 校验 `parent` [[#^co-dseq|dentry.d_seq]] · RCU 快速查找命中后，复核父目录项在查找期间是否发生变化。
      <!-- /co-detail -->
    - [d_revalidate()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1681) 验证缓存项，定义可稍后关联 <!-- co-type call --> ^co-check
    - [if (likely(status > 0))](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1682-L1683) 验证通过就返回 <!-- co-type flow --> ^co-valid

## 试读

在 L1686 选中行号按 F，检查建议范围。也可以在 L1667 按 C 记录调用点，选择「稍后分析」。这两个操作都不需要重新复制永久链接。

## 父目录项和候选子项

- [struct dentry](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L82-L119) 目录项 <!-- co-type block --> <!-- co-decl struct dentry 82 119 --> ^co-dentry
  - [d_seq](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L85) 每个目录项各有自己的序列计数 <!-- co-type block --> <!-- co-field dentry.d_seq 85 85 --> ^co-dseq
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L85 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L87 --> L85 保护 [[#^co-dparent|d_parent]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2220-L2225) · 并发改名时，读者需要验证父指针是否仍然有效。
    <!-- /co-detail -->
  - [d_parent](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L87) 指向父目录项 <!-- co-type block --> <!-- co-field dentry.d_parent 87 87 --> ^co-dparent
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L87 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L82%2DL119 --> L87 指针 [[#^co-dentry|struct dentry]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L31) · 根目录项的父指针指向自己。
    <!-- /co-detail -->
  - [d_inode](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L89) <!-- co-type block --> <!-- co-field dentry.d_inode 89 89 --> ^co-dentry-d-inode
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L89 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L632%2DL747 --> L89 指针 [[#^co-inode|struct inode]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L89) · 负目录项的 d_inode 可以为空。
    <!-- /co-detail -->

- [初始化序列计数](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L1677) 绑定目录项的锁 <!-- co-type block --> ^co-seq-init
  <!-- co-detail -->
  <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c dentry.d_seq --> L1677 初始化 `dentry` [[#^co-dseq|dentry.d_seq]] · 分配目录项时初始化。
  <!-- /co-detail -->
- [读取候选子项](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2237-L2247) 命中后把序列号写入输出参数 <!-- co-type block --> ^co-seq-child
  <!-- co-detail -->
  <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c dentry.d_seq --> L2237 读取 `dentry` [[#^co-dseq|dentry.d_seq]] · 查找候选子项，记录其序列号。
  <!-- /co-detail -->

- [__d_move()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2779-L2862) 移动或交换目录项 <!-- co-type function --> ^co-dmove
  - [IS_ROOT(dentry)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2794) 判断目录项是否指向自己 <!-- co-type block --> ^co-is-root-use
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c%23L2794 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L31 --> L2794 宏定义 [[#^co-is-root|IS_ROOT]] · 检查移动前目录项的父指针。
    <!-- /co-detail -->
  - [写入序列计数](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2817-L2851) 在写入区间内更新父指针 <!-- co-type block --> ^co-seq-write
    <!-- co-detail -->
    <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c dentry.d_seq --> L2817 写入 `dentry` [[#^co-dseq|dentry.d_seq]] · 移动目录项时开始写入，L2827 修改父指针，L2851 结束。
    <!-- /co-detail -->

- [IS_ROOT](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L31) 比较目录项与它的父指针 <!-- co-type block --> ^co-is-root

## 慢速查找中的间接调用

- [__lookup_slow()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1705-L1740) 快速查找失败后处理未命中 <!-- co-type function --> ^co-lookup-slow
  - [inode_operations.lookup](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1732) 按目录 inode 的操作表分派 <!-- co-type call --> ^co-dispatch
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1732 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fext4%2Fnamei.c%23L1788%2DL1841 --> L1732 条件实现 [[#^co-ext4|ext4_lookup()]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/ext4/namei.c#L4215-L4217) · ext4 目录使用 ext4_dir_inode_operations
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1732 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fxfs%2Fxfs_iops.c%23L309%2DL332 --> L1732 条件实现 [[#^co-xfs|xfs_vn_lookup()]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/xfs/xfs_iops.c#L1150-L1152) · XFS 目录未开启 ASCII 大小写不敏感模式时使用 xfs_dir_inode_operations
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1732 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Foverlayfs%2Fnamei.c%23L1029%2DL1371 --> L1732 条件实现 [[#^co-overlay|ovl_lookup()]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/dir.c#L1400-L1401) · OverlayFS 目录使用 ovl_dir_inode_operations
    <!-- /co-detail -->

- [ext4_lookup()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/ext4/namei.c#L1788-L1841) [目录操作表选择](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/ext4/inode.c#L4962-L4964) · ext4 目录使用 ext4_dir_inode_operations <!-- co-type function --> ^co-ext4
- [xfs_vn_lookup()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/xfs/xfs_iops.c#L309-L332) [目录操作表选择](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/xfs/xfs_iops.c#L1357-L1361) · XFS 目录未开启 ASCII 大小写不敏感模式时使用 xfs_dir_inode_operations <!-- co-type function --> ^co-xfs
- [ovl_lookup()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/namei.c#L1029-L1371) [目录操作表选择](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/inode.c#L920-L922) · OverlayFS 目录使用 ovl_dir_inode_operations <!-- co-type function --> ^co-overlay

## 目录项指向的 inode 与超级块

- [struct inode](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L632-L747) <!-- co-type block --> <!-- co-decl struct inode 632 747 --> ^co-inode
  - [i_sb](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L645) <!-- co-type block --> <!-- co-field inode.i_sb 645 645 --> ^co-inode-i-sb
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L645 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L1253%2DL1393 --> L645 指针 [[#^co-super-block|struct super_block]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L645) · inode 所在文件系统的超级块。
    <!-- /co-detail -->

- [struct super_block](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1253-L1393) <!-- co-type block --> <!-- co-decl struct super_block 1253 1393 --> ^co-super-block
