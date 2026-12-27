# 1.2.1 源码关系可靠性与验收补全

基线为 main cce14f7、plugin 0f9c6ed，工作树干净。保留[原计划](2026-12-27-code-relationships.md)和旧版证据。每组先用对应测试复现，再实现并复测。实测细节见[验收记录](../../reader-acceptance.md)。

## 0 · 对照审计

- [x] 0.1 核对 AGENTS.md、README、格式、示例、历史证据、两个分支与可复用的隔离环境。
- [x] 0.2 按原 4 + 4 + 5 + 8 项核查实现和证据，区分代码缺口与尚无实测的项目。

## 1 · 审核数据一致性

- [x] 1.1 tests/editor-candidates.test.cjs 先复现只有关系行的旧回执、删除或改绑目标、提交及赋值变化、预览后变化、重复点击和部分重投。
- [x] 1.2 src/editor-candidates.ts、candidate-review.ts、relations.ts 记录可复核的写入意图。按批次、角色、节点与固定范围、行、条件、依据内容和关系唯一性核对，显示及点击补回执时均复查。旧版无法证明时人工复核。
- [x] 1.3 src/editor-bridge.ts、candidate-review.ts、main.ts 核对磁盘与回执的顺序，验证两窗冲突、选择保留、单事务撤销、旧回执不重写与失效草稿。

## 2 · 字段级结构关系

- [x] 2.1 tests/structure-graph.test.cjs 添加字段起点、同卡方向、共享目标、菱形、环、多条件、不同版本及独立折叠测试。
- [x] 2.2 src/structure-graph.ts、structure-graph-view.ts、relation-modal.ts、modal.css 分开卡片归属和展开选择，从根重算可达节点。保留筛选、布局、键盘、只读声明和依据入口。

## 3 · 诊断与恢复

- [x] 3.1 tests/call-tree.test.cjs、structure-graph.test.cjs、lifecycle.test.cjs、editor-candidates.test.cjs 区分重号、可能移动、缺失、读取失败、窗口冲突、提交、证据、歧义与索引不完整。
- [x] 3.2 src/reference-catalog.ts、vault-index.ts、relations.ts、call-tree.ts、reading-map.ts 复用定位原因，禁止猜测绑定，复查调用证据与刷新路径。
- [x] 3.3 审核、关系图、生命周期与源码预览显示可执行的重新检查、重选或配置提示。检查 src/source.ts 对内部仓库的隔离。

## 4 · 对象时间线

- [x] 4.1 tests/lifecycle.test.cjs 添加动态宽度、筛选、键盘入口、失效访问及普通注解往返用例。
- [x] 4.2 src/lifecycle-view.ts、lifecycle.ts、reference-view.ts、reference.css 保留宽屏表格，窄屏按对象纵排，保留原步骤号、状态、条件、证据与复核提示，可回来源、访问和声明。co-life v=1 无迁移。

## 5 · 隔离实机验收

- [x] 5.1 使用独立 HOME、临时库、示例副本与固定提交，核对六个 Linux 字段、调用及操作表。保留可见窗口截图与步骤。
- [x] 5.2 Vim 与 Neovim 可见终端逐步选择 quickfix 和手动范围，核对角色、跳过、暂存、取消与投递。另以真实 clangd 验证定义和实现。
- [x] 5.3 Obsidian 实测删目标、换提交、两个窗口改来源、部分完成、重复投递、一次撤销和磁盘比较。
- [x] 5.4 在笔记实际落盘与回执完成间中断临时进程，重启并复核。无映射内部仓库统计插件 GitHub 请求。
- [x] 5.5 回归调用树、字段独立展开、共享折叠、导航与只读原文。深浅主题 420 CSS 像素复核长文本、时间线切换、保存、取消、关闭重开与撤销。

## 6 · 回归与本地发布

- [x] 6.1 manifest.json、package.json、README.md 使用指南、CHANGELOG.md、docs/reader-acceptance.md 记录版本、兼容边界、实测及限制。
- [x] 6.2 运行 npm test、两个 Python 测试、Neovim Lua、专项、vault-performance.cjs 和 git show 固定提交输入 tests/vfs.cjs，记录失败、跳过、读数和耗时。
- [x] 6.3 发布准备。核对 git worktree list、发布脚本、版本标签可用性及三个文件与临时实例的字节一致性。实测摘要随验收输出保存。

**提交后的发布检查**　提交 main 后再次检查工作树列表。plugin 未检出时执行 npm run release，已检出时按 AGENTS.md 仅同步三个文件。发布状态由下列命令根据本地 Git 对象生成，避免在源码提交内预先标记发布成功。最后还要用 cmp 对比实测安装目录，两个完整提交号随交付报告提供。

```sh
set -e
source_commit=$(git rev-parse refs/tags/1.2.1)
install_commit=$(git rev-parse refs/tags/plugin/1.2.1)
git log -1 --format=%B "$install_commit" | grep -Fx "Source: $source_commit"
test "$(git ls-tree --name-only "$install_commit")" = "$(printf '%s\n' main.js manifest.json styles.css)"
for file in main.js manifest.json styles.css; do
  git show "$install_commit:$file" | cmp - "$file"
done
printf '[x] 6.3 本地发布核对通过 %s %s\n' "$source_commit" "$install_commit"
```

## 原计划逐项审计

| 原阶段 | 逐项核对结果（1.2.0） |
| --- | --- |
| 调用树 | ① 路径键含调用点、目标及记录。② 双向、独立展开和回环已实现。③ 已有条件、候选、跳转和返回，但导航校验只查原文存在，未充分区分角色变化、重复与失效原因。④ 分页复用快照，方向键有实现，旧测试覆盖可见分支和扇出。 |
| 结构图 | ① 声明归属有范围保护，关系按类型卡索引。② 字段被替换为类型起点，卡内方向无法按字段区分，原两项测试没有共享菱形折叠。③ 拖动、列表、缩放和预览已实现，无效关系只报总数。④ 样例已有六个字段，需重新核源码及独立入口。 |
| 生命周期 | ① 按步骤绑定，歧义返回空。② 标记连续解析、独立编码。③ 旧版有同一步覆盖风险，已有历史验证，保持兼容警告。④ 窄屏只预选首列，未改列表、未响应尺寸、缺来源跳转。⑤ 调序和删除有测试，失效原因笼统，失效访问编辑有丢弃输入风险。 |
| 编辑器 | ① 起点查看替换清空、② 选区、quickfix 和 LSP、③ 缓冲区及固定版本检查已有代码，菜单缺逐键证据。④ 原子队列、⑤ 严格解码和本机边界已实现。⑥ 重叠与未归档有入口，无匹配原因混合。⑦ 差异与单事务已有，未绑定预览的源码内容。⑧ 恢复仅比对来源键及关系行哈希，点击不再复核，编辑事务后未等待磁盘，重绘会重置行号和忽略选项。旧恢复测试为构造回执。 |
| 共用验收 | 上轮实机有调用路径、类型卡、表格和部分审核；目标删除、换提交、双窗、内部无映射仅模拟，未实际中断。运行时对象身份、释放时机及线程先后不在静态证据范围。 |

## 验收中追加的检查

- [x] 5.6 可见 Vim 用 vim -u NONE 启动时，cpoptions 的 C 位导致候选命令续行报 E15。tests/vim_archive_test.py 加载前显式设置、加载后检查不变，editors/code-outline-local.vim 只在定义函数时移除此位。再次走完两款编辑器菜单。
- [x] 5.7 tests/editor-candidates.test.cjs 模拟磁盘已改但编辑窗口仍是旧文本，以及同长度、同时间戳的跨笔记改绑。在事务前直接读盘，验证拒写、草稿保留及正常保存。
