# VFS 路径查找

<!-- code-outline format=1 -->
## 路径分量
- [link_path_walk()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2343-L2436) **逐级解析**，留下最后一个分量 <!-- co-style blue git-branch --> ^co-path
  - [walk_component()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L2036-L2060) 进入下一个目录 ^co-walk

这里可以自由写正文。先看 [[#^co-walk|调用位置]]，再看第二组中的缓存校验。

<!-- code-outline format=1 -->
## 缓存命中之后
- [lookup_fast()](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656-L1702) 查询 `dcache` <!-- co-style green star --> ^co-fast
  - [if (LOOKUP_RCU)](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1666-L1672) ==未命中== 时如何回退？ <!-- co-style orange circle-help --> ^co-rcu
    <!-- co-detail -->
    > [!question] 阅读时对比
    > 什么情况下返回 `NULL`，什么情况下返回 `-ECHILD`？

    - 观察 **RCU-walk** 到 **REF-walk** 的切换。
    - 回到 [[#^co-walk|调用位置]] 查看后续操作。
    <!-- /co-detail -->
    - [L1671](https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1671) 💬 注意这里的返回值。
