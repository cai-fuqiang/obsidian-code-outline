# 15 · 用两次提交练习迁移

**新版本只移了行号，还要再写一遍分析吗？** 只想看代码就从阅读器「更多 → 并排源码对照」选另一节点，关闭即退出。下面用独立本机 Git 仓库练习实际写入，全程无需推送。

## 准备两个版本

在 Linux 或 macOS 的终端执行。用新临时目录，Git 姓名和邮箱仅设置在这个练习仓库。若练习库已有 `local:team/project` 绑定，请另建空库。

```sh
(
set -e
lab=$(mktemp -d)
cd "$lab"
git init -q
git config --local codeoutline.id team/project
git config user.name Demo
git config user.email demo@example.invalid
cat > check.c <<'C'
int allowed(int score)
{
    if (score < 70)
        return 0;
    return 1;
}

int twice(int x)
{
    return x * 2;
}
C
git add check.c
git commit -qm first
old=$(git rev-parse HEAD)
{ echo '// v2'; sed 's/< 70/< 80/' check.c; } > new.c
mv new.c check.c
git commit -qam second
echo "$lab"
echo "co-git://team/project/blob/$old/check.c#L1-L6"
echo "co-git://team/project/blob/$old/check.c#L8-L11"
git rev-parse HEAD
)
```

1. 保留终端输出。命令结束后会回到原目录。第一行是临时仓库路径，中间两行是旧版链接，末行是新版完整 SHA（提交编号）。你的编号会不同。
2. 按 [16](16-local-git.md) 绑定 `local:team/project` 到第一行路径。
3. 新建「评分」，粘第一条链接，选当前函数，选「按源码归档，插入引用」并保存。保留这条旧双链作对照。
4. 运行「按源码归档」，粘第二条链接，选当前函数，选「仅归档」保存。打开 `Code/project/check.c.md`，确认有 `allowed()` L1–6 和 `twice()` L8–11。先备份这两篇。

## 单个函数换版本

1. 悬停 `allowed()` 行号点「对比源码版本」。填终端最后一行，点「查找目标源码」。文件改名时用新文件的完整永久链接。
2. 核对候选 L2–7。可手填 `2-7`，点「生成差异与迁移预览」。旧 L3 的 70 在新 L4 变成 80。子项和批注逐一核对，批注填 `-` 只留原版。
3. 点「确认新建迁移大纲」。末尾新 ID 对应「待分析」，「评分」仍指旧版。一次撤销回到原本两个函数，再练批量。

![单函数对比里旧条件为小于 70，新条件为小于 80](../images/how-to/15-diff.png)

## 按文件处理

1. 在归档笔记运行「按源码文件批量迁移分析」，选择旧版 `check.c`，填新版 SHA，可加别名，点「预览文件迁移」。
2. 看 `twice()`，逐行不变，偏移 +1，默认「共享分析」。展开下拉可改「独立副本」获得新 ID。练习保留共享。
3. 看 `allowed()`，默认跳过。展开差异核对后选「复制待复审」，也可点「包含可复审副本」。无法唯一定位就跳过，另做单函数对比。
4. 点「确认迁移」。用版本标签切换，点「共享」看映射后行号。编辑原分析会影响所有共享版本。用知识库筛「待复审」核对变化。

![批量预览默认共享 twice，跳过发生变化的 allowed](../images/how-to/15-batch.png)

**完成标志**　新版 `twice` 在 L9–12，新版 `allowed` 待复审，旧版双链仍指 L1–6。右键顶层函数「管理函数版本组…」可整理旧笔记。组内每个提交一个快照，需独立分析时分组。选「全部版本」恢复浏览。继续 [16](16-local-git.md) 或 [17](17-editors.md) 时，保留终端输出、绑定和临时仓库。全部练完再用备份复原笔记，解除练习绑定，移走临时仓库。见[批量限制](../../README.zh-CN.md#按文件批量迁移与共享)。

---

[上一篇 14](14-repair-transfer.md) · [按任务查找](README.md) · [试用清单](checklist.md) · [下一篇 16](16-local-git.md)
