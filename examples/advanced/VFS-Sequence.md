# 查找期间，哪一个目录项发生了变化？

<!-- co-ref flow v=2 id=flow-1 -->
- > 按对象核对序列计数的用途。下面的读写可能发生在不同线程。
- [[Code/linux/include/linux/dcache.h#^co-dseq|dentry.d_seq]] <!-- co-step id=step-2 -->
  > 父目录项和候选子项都包含这个字段，各自维护序列号。
- [[Code/linux/fs/dcache.c#^co-seq-init|初始化序列计数]] <!-- co-step id=step-4 -->
- [[Code/linux/fs/namei.c#^co-lookup|lookup_fast()]] <!-- co-step id=step-5 -->
  - [[Code/linux/fs/namei.c#^co-rcu|RCU 快速查找]] <!-- co-step id=step-6 -->
    - [[Code/linux/fs/dcache.c#^co-seq-child|读取候选子项]] <!-- co-step id=step-7 -->
      > <!-- co-life v=1 %7B%22source%22%3A%22https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c%23L2237%2DL2247%22%2C%22line%22%3A2237%2C%22qualified%22%3A%22dentry.d_seq%22%2C%22declaration%22%3A%22https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L85%22%2C%22operation%22%3A%22%E8%AF%BB%E5%8F%96%22%2C%22object%22%3A%22dentry%22%2C%22alias%22%3A%22%E5%80%99%E9%80%89%E5%AD%90%E9%A1%B9%22%2C%22before%22%3A%22%22%2C%22after%22%3A%22%E5%8F%96%E5%BE%97%E5%80%99%E9%80%89%E5%BA%8F%E5%88%97%E5%8F%B7%22%2C%22trigger%22%3A%22%E5%8C%B9%E9%85%8D%E5%80%99%E9%80%89%E9%A1%B9%E5%89%8D%22%2C%22category%22%3A%22%E6%BA%90%E7%A0%81%E6%8E%A8%E6%96%AD%22%7D -->
      > 子项的序列号通过输出参数交给调用者，保存在 `nd->next_seq`。
    - [[Code/linux/fs/namei.c#^co-parent-check|校验父目录项]] <!-- co-step id=step-10 -->
      > <!-- co-life v=1 %7B%22source%22%3A%22https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fnamei.c%23L1678%22%2C%22line%22%3A1678%2C%22qualified%22%3A%22dentry.d_seq%22%2C%22declaration%22%3A%22https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L85%22%2C%22operation%22%3A%22%E6%A0%A1%E9%AA%8C%22%2C%22object%22%3A%22parent%22%2C%22alias%22%3A%22%E7%88%B6%E7%9B%AE%E5%BD%95%E9%A1%B9%22%2C%22before%22%3A%22nd%2D%3Eseq%22%2C%22after%22%3A%22%E9%9C%80%E6%8C%89%E8%BF%94%E5%9B%9E%E5%80%BC%E5%88%A4%E6%96%AD%E6%98%AF%E5%90%A6%E9%87%8D%E8%AF%95%22%2C%22trigger%22%3A%22RCU%20%E8%B7%AF%E5%BE%84%E6%9F%A5%E6%89%BE%22%2C%22category%22%3A%22%E6%BA%90%E7%A0%81%E6%8E%A8%E6%96%AD%22%7D -->
      > L1678 的 `nd->seq` 对应父目录项。用子项的序列号代替它，会把两个对象的读侧检查混在一起。
- [[Code/linux/fs/dcache.c#^co-seq-write|写入序列计数]] <!-- co-step id=step-13 -->
  > <!-- co-life v=1 %7B%22source%22%3A%22https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Ffs%2Fdcache.c%23L2817%2DL2851%22%2C%22line%22%3A2817%2C%22qualified%22%3A%22dentry.d_seq%22%2C%22declaration%22%3A%22https%3A%2F%2Fgithub.com%2Ftorvalds%2Flinux%2Fblob%2Fadc218676eef25575469234709c2d87185ca223a%2Finclude%2Flinux%2Fdcache.h%23L85%22%2C%22operation%22%3A%22%E5%86%99%E5%85%A5%22%2C%22object%22%3A%22dentry%22%2C%22alias%22%3A%22%E8%A2%AB%E7%A7%BB%E5%8A%A8%E9%A1%B9%22%2C%22before%22%3A%22%22%2C%22after%22%3A%22%E5%BC%80%E5%A7%8B%E5%86%99%E5%85%A5%22%2C%22trigger%22%3A%22%E5%8F%AF%E4%B8%8E%E6%9F%A5%E6%89%BE%E5%B9%B6%E5%8F%91%EF%BC%8C%E6%98%AF%E5%90%A6%E4%B8%BA%E7%88%B6%E7%9B%AE%E5%BD%95%E9%A1%B9%E6%9C%AA%E7%9F%A5%22%2C%22category%22%3A%22%E5%BE%85%E9%AA%8C%E8%AF%81%22%7D -->
  > 如果另一个线程移动的正好是这里的父目录项，读者需要重新检查自己的观察是否仍然有效。
<!-- /co-ref -->

## 待核对

目录项释放前，哪段代码保证读者不会继续访问已经回收的内存？目前只记录了移动时的写入依据。
