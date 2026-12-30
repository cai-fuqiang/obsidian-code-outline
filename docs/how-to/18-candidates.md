# 18 · 把目标定义和赋值依据一起送审

使用[进阶示例](../../examples/advanced/README.md)，在独立练习库保留 Code 目录和两篇专题的相对位置。

**怎样证明 ext4 使用了这个函数？** 先在编辑器收集两处位置，再回 Obsidian 核对。需要 [17 的本机联动](17-editors.md#可选联动)和检出 `adc218676eef25575469234709c2d87185ca223a` 的独立 Linux 工作树，至少有 `fs/namei.c` 与 `fs/ext4/namei.c`。沿用 17 的编辑器会话时，先用 `:cd /你的内核仓库绝对路径` 切到内核仓库根目录，执行 `:pwd` 核对。没有这个环境可只读 [06](06-conditions.md)。

## 从 L1732 设置起点

1. **只在练习副本操作。** `Code/linux/fs/namei.c.md` 已有三条。先从 L1732「源码关系」核对 ext4 的定义和赋值，把条件抄下，再解除这一条，保留函数定义，等文件保存。确保其他两条还在。
2. 编辑器打开 `:e fs/namei.c`。执行 `:1732CodeOutlineRelationStart`，核对是 `inode->i_op->lookup`。
3. 用 `:CodeOutlineRelationStart show` 查看起点和已选数。`:CodeOutlineRelationStart clear` 或重设起点会清空暂存。下面三条收集路径任选一种，不必重复投递。

## 手动选区

1. 输入 `:e fs/ext4/namei.c`。普通模式按 `1788GV1841G` 选完整定义。按冒号，保留自动填好的范围，输入 `CodeOutlineCandidates selection` 回车。
2. 核对 `ext4_lookup` 和 L1788–1841，按 **D** 选目标定义。下一屏按 **A** 暂存。暂存只留在当前编辑器，尚未送审。
3. 按 `4215GV4217G`，再执行同样选区命令。核对 `ext4_dir_inode_operations` 与 `.lookup = ext4_lookup`，按 **E** 选赋值依据。
4. 此时本次 1 项、已暂存 1 项。按 **Y** 合并送审。若又按 A，可执行 `:CodeOutlineCandidates send`。遇到「Press ENTER」按回车继续。
5. 用 `:CodeOutlineCandidates status` 看批次和分项。**S** 跳过当前条，**C** 取消本轮。只有依据时仍需补选定义。

![分步截图，Vim 在定义菜单选 D 后暂存，选择赋值依据 E 并合并送审，最后查询两项状态](../images/how-to/18-candidates.gif)

[查看原尺寸动图](../images/how-to/18-candidates.gif)

[最后的待审核状态](../images/how-to/18-sent.png)中应有一条 `definition` 和一条 `evidence`。

## quickfix 与可选 LSP

独立会话中设置好起点后执行以下两行。第一行会替换当前 quickfix 列表，请勿在工作会话试。

```vim
:call setqflist([{'filename':'fs/ext4/namei.c','lnum':1788,'end_lnum':1841},{'filename':'fs/ext4/namei.c','lnum':4215,'end_lnum':4217}])
:CodeOutlineCandidates quickfix
```

第一项 D，第二项 E，最后 Y。只练菜单可第二项按 C 取消。[Neovim 实拍的第二项](../images/how-to/18-quickfix.png)。

Neovim 有已附加且支持相应请求的语言服务器时，把光标放在标识符上，执行 `:CodeOutlineCandidates definition` 或 `:CodeOutlineCandidates implementation`。逐项检查，单行和函数指针声明都可能只提供线索。无可信目标就 S 或 C，回到手选。可参考[小型工程的定义结果](../images/1.2.1/lsp-definition0.png)，未验证完整内核索引。

## 审核与保存

1. 在练习库运行「审核编辑器候选」。选批次，核对来源 `co-dispatch`、目标 `co-ext4`、提交及完整范围。无节点先「归档预览」另行确认，有直接调用冲突先回来源检查。
2. 选「确认条件实现」，配对 L4215–4217，点「查看依据」。核对赋值后勾「已核对该赋值与目标函数」，填「ext4 目录使用 ext4_dir_inode_operations」。
3. 点「预览差异」。应只新增这一条。改绑或重新核对后，**手动取消旧勾选**，重新对照来源、目标和赋值再勾，重做预览。
4. 点「保存所选」。回编辑器查状态，再回 L1732 核对三项。一次撤销只撤本次来源修改，旧回执不会随之清空。练完恢复完整示例。

![审核窗口已配对 ext4 的定义与赋值，差异中仅新增一条条件实现](../images/how-to/18-review.png)

**完成标志**　调用树恢复三项，状态显示已处理。证据不足可「记录为待确认」并写疑问，会写笔记但不计入已确认。「留待下次」只保留队列，关窗前另存输入。「忽略」只记回执。中断后重新核对，只有笔记已写且证据仍一致时才用「仅补回执」，不会重写关系。不要在个人库做中断实验。详见[恢复规则](../../README.zh-CN.md#送审定义和赋值依据)。

---

[上一篇 17](17-editors.md) · [按任务查找](README.md) · [试用清单](checklist.md) · [下一篇 19](19-troubleshooting.md)
