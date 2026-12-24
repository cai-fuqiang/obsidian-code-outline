# VFS 路径查找 · 从调用点进入函数

打开 `link_path_walk()` 的函数阅读模式，点击两处 `walk_component()` 中的任意一处，进入同一份定义。再从 L2049 进入 `lookup_fast()`。顶部路径可以返回之前的函数。

- [link_path_walk()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2343-L2436) 逐级处理路径分量 <!-- co-type function --> ^co-path
  - [for (;;)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2360-L2435) 每轮处理一个路径分量 <!-- co-type flow --> ^co-path-loop
    - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2415) 返回嵌套符号链接之前的路径 <!-- co-type call --> [[#^co-walk|函数定义]] ^co-resume
    - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2418) 后面还有路径分量 <!-- co-type call --> [[#^co-walk|函数定义]] ^co-more

## 共享的函数定义

- [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2036-L2060) 查找并进入当前路径分量 <!-- co-type function --> ^co-walk
  - [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2049) 先尝试命中缓存 <!-- co-type call --> [[#^co-lookup|函数定义]] ^co-fast-call
  - [if (unlikely(!dentry))](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2052-L2056) 未命中时转入慢速查找 <!-- co-type flow --> ^co-slow-path
    - [lookup_slow()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2053) 待关联定义 <!-- co-type call --> ^co-slow-call

- [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656-L1702) 从 dcache 查找并验证结果 <!-- co-type function --> ^co-lookup
  - [初始化查找状态](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1658-L1659) 记录父目录和默认状态 <!-- co-type block --> ^co-init
  - [if (nd->flags & LOOKUP_RCU)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1666-L1689) 在 RCU 读侧尝试快速查找 <!-- co-type flow --> ^co-rcu
    - [d_revalidate()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1681) 验证缓存项，定义可稍后关联 <!-- co-type call --> ^co-check
    - [if (likely(status > 0))](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1682-L1683) 验证通过就返回 <!-- co-type flow --> ^co-valid

## 试读

在 L1686 选中行号按 F，检查建议范围。也可以在 L1667 按 C 记录调用点，选择「稍后分析」。这两个操作都不需要重新复制永久链接。
