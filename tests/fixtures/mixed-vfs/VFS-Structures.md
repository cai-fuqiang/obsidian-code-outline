# 从打开的文件到超级块

与 VFS-Call-Chain.md 一同放入库中。从 struct file 展开关系图，依次展开 path、dentry 和 inode。指针只表示声明类型，不能据此判断所有权或对象寿命。

- [struct file](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1032-L1069) <!-- co-type block --> <!-- co-decl struct file 1032 1069 --> ^co-file
  - [f_path](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1044) <!-- co-type block --> <!-- co-field file.f_path 1044 1044 --> ^co-file-f-path
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Ffs.h%23L1044 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fpath.h%23L8%2DL11 --> L1044 内嵌 [[#^co-path|struct path]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/fs.h#L1044) · 按值保存路径。
    <!-- /co-detail -->

- [struct path](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/path.h#L8-L11) <!-- co-type block --> <!-- co-decl struct path 8 11 --> ^co-path
  - [dentry](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/path.h#L10) <!-- co-type block --> <!-- co-field path.dentry 10 10 --> ^co-path-dentry
    <!-- co-detail -->
    <!-- co-relation https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fpath.h%23L10 https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L82%2DL119 --> L10 指针 [[VFS-Call-Chain#^co-dentry|struct dentry]] [依据](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/include/linux/path.h#L10) · 路径中的目录项指针。
    <!-- /co-detail -->
