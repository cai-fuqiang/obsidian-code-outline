# fs/dcache.c

<!-- code-outline format=1 -->
## __d_alloc() · adc21867
- [__d_alloc()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L1630-L1703) <!-- co-type function --> ^co-seq-init-function
  - [初始化序列计数](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L1677) 绑定目录项的锁 <!-- co-type block --> ^co-seq-init
    <!-- co-detail -->
    <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c dentry.d_seq --> L1677 初始化 `dentry` [[Code/linux/include/linux/dcache.h#^co-dseq|dentry.d_seq]] · 分配目录项时初始化。
    <!-- /co-detail -->

<!-- code-outline format=1 -->
## __d_lookup_rcu() · adc21867
- [__d_lookup_rcu()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2184-L2250) <!-- co-type function --> ^co-seq-child-function
  - [读取候选子项](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2237-L2247) 命中后把序列号写入输出参数 <!-- co-type block --> ^co-seq-child
    <!-- co-detail -->
    <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c dentry.d_seq --> L2237 读取 `dentry` [[Code/linux/include/linux/dcache.h#^co-dseq|dentry.d_seq]] · 查找候选子项，记录其序列号。
    <!-- /co-detail -->

<!-- code-outline format=1 -->
## __d_move() · adc21867
- [__d_move()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2779-L2862) 移动或交换目录项 <!-- co-type function --> ^co-dmove
  - [IS_ROOT(dentry)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2794) 判断目录项是否指向自己 <!-- co-type block --> ^co-is-root-use
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c%23L2794 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L31 --> L2794 宏定义 [[Code/linux/include/linux/dcache.h#^co-is-root|IS_ROOT]] · 检查移动前目录项的父指针。
    <!-- /co-detail -->
  - [写入序列计数](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/dcache.c#L2817-L2851) 在写入区间内更新父指针 <!-- co-type block --> ^co-seq-write
    <!-- co-detail -->
    <!-- co-access https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c dentry.d_seq --> L2817 写入 `dentry` [[Code/linux/include/linux/dcache.h#^co-dseq|dentry.d_seq]] · 移动目录项时开始写入，L2827 修改父指针，L2851 结束。
    <!-- /co-detail -->
