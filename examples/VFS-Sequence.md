# 查找期间，哪一个目录项发生了变化？

<!-- co-ref flow v=1 -->
- > 按对象核对序列计数的用途。下面的读写可能发生在不同线程。
- [[VFS-Call-Chain#^co-dseq|dentry.d_seq]]
  > 父目录项和候选子项都包含这个字段，各自维护序列号。
- [[VFS-Call-Chain#^co-seq-init|初始化序列计数]]
- [[VFS-Call-Chain#^co-lookup|lookup_fast()]]
  - [[VFS-Call-Chain#^co-rcu|RCU 快速查找]]
    - [[VFS-Call-Chain#^co-seq-child|读取候选子项]]
      > 子项的序列号通过输出参数交给调用者，保存在 `nd->next_seq`。
    - [[VFS-Call-Chain#^co-parent-check|校验父目录项]]
      > L1678 的 `nd->seq` 对应父目录项。用子项的序列号代替它，会把两个对象的读侧检查混在一起。
- [[VFS-Call-Chain#^co-seq-write|写入序列计数]]
  > 如果另一个线程移动的正好是这里的父目录项，读者需要重新检查自己的观察是否仍然有效。
<!-- /co-ref -->

## 待核对

目录项释放前，哪段代码保证读者不会继续访问已经回收的内存？目前只记录了移动时的写入依据。
