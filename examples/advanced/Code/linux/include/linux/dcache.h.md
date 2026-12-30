# include/linux/dcache.h

<!-- code-outline format=1 -->
## struct dentry · adc21867
- [struct dentry](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L82-L119) 目录项 <!-- co-type struct --> <!-- co-decl struct dentry 82 119 --> ^co-dentry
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
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L89 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L632%2DL747 --> L89 指针 [[Code/linux/include/linux/fs.h#^co-inode|struct inode]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L89) · 负目录项的 d_inode 可以为空。
    <!-- /co-detail -->

<!-- code-outline format=1 -->
## IS_ROOT · adc21867
- [IS_ROOT](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/dcache.h#L31) 比较目录项与它的父指针 <!-- co-type macro --> ^co-is-root
