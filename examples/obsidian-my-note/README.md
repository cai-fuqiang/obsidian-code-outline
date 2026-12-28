# OverlayFS 跨笔记引用与流程图

把本目录复制到临时位置，用 Obsidian 作为独立仓库打开。示例保留了原笔记库提交 `7e98ec8` 中的配置和 Code Outline 0.7.0 快照。要验证新版，请在副本中用当前构建的三个安装文件替换 `.obsidian/plugins/code-outline/` 下的同名文件，再启用插件。

1. 打开 [test.md](01-project/00-overlayfs%20学习/test.md)，从 `dentry->d_flags` 跳到字段定义。
2. 沿着 `d_move()`、`__d_move()` 调用点和定义查看 [VFS 摘录](01-project/00-overlayfs%20学习/01-vfs.md)。
3. 打开 [源码流程图 2](01-project/00-overlayfs%20学习/test%20-%20源码流程图%202.canvas)，对照三张卡片的包含和调用关系。另两份 Canvas 保留了创建时的空白状态。

这里仅收录本次变更及引用所需的源码笔记。工作区历史列出的其他文件和插件未随示例分发。
