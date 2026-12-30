# include/linux/fs.h

<!-- code-outline format=1 -->
## struct inode · adc21867
- [struct inode](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L632-L747) <!-- co-type struct --> <!-- co-decl struct inode 632 747 --> ^co-inode
  - [i_sb](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L645) <!-- co-type block --> <!-- co-field inode.i_sb 645 645 --> ^co-inode-i-sb
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L645 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L1253%2DL1393 --> L645 指针 [[#^co-super-block|struct super_block]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L645) · inode 所在文件系统的超级块。
    <!-- /co-detail -->

<!-- code-outline format=1 -->
## struct super_block · adc21867
- [struct super_block](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1253-L1393) <!-- co-type struct --> <!-- co-decl struct super_block 1253 1393 --> ^co-super-block

<!-- code-outline format=1 -->
## struct file · adc21867
- [struct file](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1032-L1069) <!-- co-type struct --> <!-- co-decl struct file 1032 1069 --> ^co-file
  - [f_path](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1044) <!-- co-type block --> <!-- co-field file.f_path 1044 1044 --> ^co-file-f-path
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L1044 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fpath.h%23L8%2DL11 --> L1044 内嵌 [[Code/linux/include/linux/path.h#^co-path|struct path]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1044) · 按值保存路径。
    <!-- /co-detail -->
