# 缓存项通过验证后，函数在哪里返回？

<!-- co-ref flow v=1 -->
- > 只看 **RCU 快速查找** 中验证成功的路径。
- [[VFS-Call-Chain#^co-lookup|lookup_fast()]]
  - [[VFS-Call-Chain#^co-rcu|if (nd->flags & LOOKUP_RCU)]]
    - [[VFS-Call-Chain#^co-check|d_revalidate()]]
      > 留意返回值 `status`，下一步会用它判断缓存项是否有效。
    - [[VFS-Call-Chain#^co-valid|if (likely(status > 0))]]
      > 当 `status > 0` 时，L1683 直接返回 `dentry`。
<!-- /co-ref -->
