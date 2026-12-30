# 同一个调用点，为什么有时需要慢路径？

两条路线都从普通路径分量的 L2418 进入，在 L2049 尝试快速查找。它们共用下面这段路径。

[[Flows/linux/缓存命中|link_path_walk() → walk_component() → lookup_fast()]]<!-- co-ref cite v=1 flow=flow-hit from=step-hit-path to=step-hit-lookup -->

分歧出现在 [[Flows/linux/缓存未命中|lookup_fast()]]<!-- co-ref cite v=1 flow=flow-miss from=step-miss-lookup --> 的返回值。找到候选项后还要校验，返回空指针时才走慢路径。

- [[Flows/linux/缓存命中]] 追踪校验成功时怎样直接返回目录项。
- [[Flows/linux/缓存未命中]] 追踪空指针如何触发 L2053 的慢路径。

两次推导都假设查找最终成功，因此都到达 L2059。若快速查找返回的是错误指针，L2050–2051 就会提前返回。可以在 [[Code/linux/fs/namei.c]] 对照分支条件。

## 未命中时的完整路径

[[Flows/linux/缓存未命中|缓存未命中的完整路径]]<!-- co-ref cite v=1 flow=flow-miss -->
