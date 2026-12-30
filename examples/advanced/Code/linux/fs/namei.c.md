# fs/namei.c

<!-- code-outline format=1 -->
## link_path_walk() · adc21867
- [link_path_walk()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2343-L2436) 逐级处理路径分量 <!-- co-type function --> ^co-path
  - [for (;;)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2360-L2435) 每轮处理一个路径分量 <!-- co-type flow --> ^co-path-loop
    - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2415) 返回嵌套符号链接之前的路径 <!-- co-type call --> [[#^co-walk|函数定义]] ^co-resume
    - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2418) 后面还有路径分量 <!-- co-type call --> [[#^co-walk|函数定义]] ^co-more

<!-- code-outline format=1 -->
## walk_component() · adc21867
- [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2036-L2060) 查找并进入当前路径分量 <!-- co-type function --> ^co-walk
  - [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2049) 先尝试命中缓存 <!-- co-type call --> [[#^co-lookup|函数定义]] ^co-fast-call
  - [if (unlikely(!dentry))](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2052-L2056) 未命中时转入慢速查找 <!-- co-type flow --> ^co-slow-path
    - [lookup_slow()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2053) 待关联定义 <!-- co-type call --> ^co-slow-call

<!-- code-outline format=1 -->
## lookup_fast() · adc21867
- [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656-L1702) 从 dcache 查找并验证结果 <!-- co-type function --> ^co-lookup
  - [初始化查找状态](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1658-L1659) 记录父目录和默认状态 <!-- co-type block --> ^co-init
  - [if (nd->flags & LOOKUP_RCU)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1666-L1689) 在 RCU 读侧尝试快速查找 <!-- co-type flow --> ^co-rcu
    - [校验父目录项](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1678) 为什么找到子项后还要校验父目录？ <!-- co-type block --> <!-- co-status question --> ^co-parent-check
      <!-- co-detail -->
      <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c dentry.d_seq --> L1678 校验 `parent` [[Code/linux/include/linux/dcache.h#^co-dseq|dentry.d_seq]] · RCU 快速查找命中后，复核父目录项在查找期间是否发生变化。
      <!-- /co-detail -->
    - [d_revalidate()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1681) 验证缓存项，定义可稍后关联 <!-- co-type call --> ^co-check
    - [if (likely(status > 0))](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1682-L1683) 验证通过就返回 <!-- co-type flow --> ^co-valid

<!-- code-outline format=1 -->
## __lookup_slow() · adc21867
- [__lookup_slow()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1705-L1740) 快速查找失败后处理未命中 <!-- co-type function --> ^co-lookup-slow
  - [inode_operations.lookup](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1732) 按目录 inode 的操作表分派 <!-- co-type call --> ^co-dispatch
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1732 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fext4%2Fnamei.c%23L1788%2DL1841 --> L1732 条件实现 [[Code/linux/fs/ext4/namei.c#^co-ext4|ext4_lookup()]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/ext4/namei.c#L4215-L4217) · ext4 目录使用 ext4_dir_inode_operations
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1732 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fxfs%2Fxfs_iops.c%23L309%2DL332 --> L1732 条件实现 [[Code/linux/fs/xfs/xfs_iops.c#^co-xfs|xfs_vn_lookup()]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/xfs/xfs_iops.c#L1150-L1152) · XFS 目录未开启 ASCII 大小写不敏感模式时使用 xfs_dir_inode_operations
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1732 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Foverlayfs%2Fnamei.c%23L1029%2DL1371 --> L1732 条件实现 [[Code/linux/fs/overlayfs/namei.c#^co-overlay|ovl_lookup()]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/overlayfs/dir.c#L1400-L1401) · OverlayFS 目录使用 ovl_dir_inode_operations
    <!-- /co-detail -->
