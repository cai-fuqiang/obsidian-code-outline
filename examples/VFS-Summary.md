# 缓存项通过验证后，函数在哪里返回？

<!-- co-ref flow v=1 -->
- > 只看 **RCU 快速查找** 中验证成功的路径。
- [[VFS-Call-Chain#^co-lookup|lookup_fast()]]
  - [[VFS-Call-Chain#^co-rcu|if (nd->flags & LOOKUP_RCU)]]
    - [[VFS-Call-Chain#^co-parent-check|校验父目录项]]
      > L1678 检查查找期间父目录项是否发生变化。序列号不再匹配时返回 `-ECHILD`，不能继续使用这次查找结果。
    - [[VFS-Call-Chain#^co-check|d_revalidate()]]
      > L1681 检查命中的子项是否仍有效。[d_revalidate()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L865-L871) 在设置了 DCACHE_OP_REVALIDATE 时调用文件系统的回调，否则返回 1。
    - [[VFS-Call-Chain#^co-valid|if (likely(status > 0))]]
      > 当 `status > 0` 时，L1683 直接返回 `dentry`。
<!-- /co-ref -->
