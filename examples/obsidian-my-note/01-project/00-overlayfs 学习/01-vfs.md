# d_move

<!-- code-outline format=1 -->
- [d_move()](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3339-L3354) 将dentry move 到 target <!-- co-style default square-function --> ^co-1729289834a5
  - [L3344](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3344) 💬 最终会更新dcache
  - [__d_move()](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3351) <!-- co-type call --> [[#^co-3c0d874d593d|函数定义]] ^co-4f5322800e19
    - [__d_move()](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3254-L3337) ^co-3c0d874d593d
      <!-- co-detail -->
      <!-- co-access https%3A%2F%2Fgithub.com%2Fcai%2Dfuqiang%2Flinux%2Fblob%2Fd74658b96e25068f71203c4be3d2c2c827f8b10c%2Ffs%2Fdcache.c dentry.d_seq --> L3291 写入 `dentry` [[Code/linux/include/linux/dcache.h#^co-b85bf6bf80dc84a9|dentry.d_seq]] · 在`__d_move()` 时
      <!-- /co-detail -->
      - [WARN_ON(!dentry->d_inode);](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3261) 源不能是Negative dcache; 见 `do_move()`函数注释 <!-- co-style red layers --> <!-- co-type block --> ^co-b2fdced765b6
      - [if (WARN_ON(dentry == target))](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3262-L3263) 如果 dentry == target 则不需要在处理 <!-- co-type block --> ^co-7336fbf286e4
      - [BUG_ON(d_ancestor(target, dentry));](https://github.com/cai-fuqiang/linux/blob/d74658b96e25068f71203c4be3d2c2c827f8b10c/fs/dcache.c#L3265) 目的不能是源的祖先; 由调用者保证 <!-- co-style default layers --> <!-- co-type block --> ^co-3dd5df07ebdd
