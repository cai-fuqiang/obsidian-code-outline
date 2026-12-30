# Code Outline · F6-R1 修复计划 · 防止 Rust 同行方法关联到错误定义

2026-12-30 · **已完成 · 本地 v1.8.4** · P1 · 基线 `main` v1.8.3（`ec81ff2`），配套 `plugin` 为 `c48706d`。承接 [F6、F7 修复计划](2026-12-30-rust-identity-and-vim-archive.md#L45) 和[源码归档与流程分离设计](2026-12-29-source-notes-and-flows.md)。

## 给实施窗口

在 `code-outline-main` 执行。先读 [AGENTS.md](../../../AGENTS.md)，核对分支、版本和工作树状态。按以下顺序先复现，再修复，最后回归和交付。若基线已更新，先确认哪些用例仍失败。勾选任务并在文末填写实际结果。

**完成标准**　同一行有 A、B 两个 Rust 方法，只录入 A 时，任何入口都不能把 B 的行链接自动转换为 A 的块引用。录入 B 后可以准确关联 B。改显示名、重开、重新索引都不改变目标身份。用户仍可显式选择已有块。

**边界**　只处理定义查找、复用和关联。沿用现有 `co-rust-method` 和原生块引用。保留 F1～F7 已通过的行为及流程 v2。不引入旧格式迁移、全仓语义分析或运行时分派推断。只在测试夹具、临时 Git 仓库和独立 Obsidian 测试库验证。不修改个人笔记、Canvas 或个人库安装目录，不推送远端。

## 1. 先锁定可复现的误关联

在固定提交的 `src/lib.rs` 保留下列七行。不要格式化第 4 行。

```rust
trait A { fn run(); }
trait B { fn run(); }
struct Vm;
impl A for Vm { fn run() {} } impl B for Vm { fn run() {} }
fn caller() {
    <Vm as B>::run();
}
```

1. 通过 Rust Class 拆分 L3–4，只勾选结构体和 A 的实现。确认 A 的来源为 `<crate::Vm as A>::run()`，记录其块 ID。B 尚未录入。
2. 在 `caller()` 下创建 L6 调用点，打开「关联函数定义」，粘贴 L4 永久链接。不要点击已保存的候选。
3. v1.8.3 的测试宿主中，第一次点击「继续」会把输入改成 A 的块引用，第二次点击后调用点实际指向 A。普通归档对同一行已能识别歧义。
4. 重置场景，把 A 的显示标题改成 `<crate::Vm as B>::run()`，重开再试。界面会显示 B，落盘的目标块仍然属于 A。
5. 对照组补录 B，使用明确的 B 块引用进行关联。保存后重新解析调用点的 `target`，按路径和 ID 解析目标并读取 `rustMethod`，核对实际归属。

- [x] 复用 [Rust Class 表单夹具](../../../tests/rust-class.test.cjs#L425) 和[关联操作测试](../../../tests/link-workflow.test.cjs#L77)，在修改实现前先运行测试并记录失败。覆盖按钮、连续点击和 Enter。断言输入不会被替换成 A，调用点、原定义和撤销历史保持不变。
- [x] 对仓库搜索和深入分析分别补测，记录基线的实际表现。前述手工复现针对永久链接入口，另外两处是代码审核发现的风险路径，分别核实后再改。

## 2. 查找与关联共用同一套身份判断

| 入口 | 当前风险 | 修复要求 |
| --- | --- | --- |
| [永久链接与候选](../../../src/definitions.ts#L115)、[继续提交](../../../src/definitions.ts#L203) | 只找到一份相同范围的已存笔记就自动选中，随后再次触发提交 | 先区分源码中有几个可能的方法。需要选择时保留原链接，不预选、不回填、不触发后续提交 |
| [同文件查找](../../../src/definitions.ts#L17) | 方法搜索结果转回行链接后丢失限定名 | 保留可以验证的身份。只有行号时按歧义处理，不用调用点标题补证据 |
| [仓库搜索](../../../src/definition-search.ts#L20) 与[复用按钮](../../../src/definition-picker.ts#L60) | 搜索结果按行范围挂接已有节点，A 的复用按钮可能出现在 B 的实现下 | 每个命中分别匹配。B 尚未录入时提示从 Class 补录，不能经「选择源码」回退到 A |
| [深入分析](../../../src/plugin/definition-actions.ts#L83) | 精确范围和同名候选存在混用风险 | 有确切来源时只展示对应的可复用定义。无确切来源时让用户选择，不能把标题匹配当成已确认的调用 |
| [提交前复核](../../../src/definitions.ts#L220) 与[索引复用](../../../src/archive-service.ts#L109) | 路径、块 ID 和 URL 不变时，方法来源仍可能变化 | 对经过选择的 Rust 目标复核来源和当前索引。目标变化时停止并要求重选，保留原来的调用关系 |

### 决策规则

- [x] 复用 [Rust 符号解析与方法证据](../../../src/rust-class.ts#L130)、[归档歧义判断](../../../src/archive.ts#L117) 和 [identicalRange](../../../src/vault-index.ts#L37)。仓库、完整 SHA、源码路径和行范围用于找候选。同行方法再按解析得到的完整限定名与节点的 `rustMethod` 匹配。避免复制一套容易分歧的 Rust 命名规则。
- [x] 区分行链接、带明确方法身份的源码命中、用户主动指定的块引用三种输入。源码中同行有多个方法时，哪怕只保存了一份也不能因数量为一就自动选中。只保存了 A 仍应允许用户明确选择 A。
- [x] 搜索结果可利用语法节点位置区分同一行的实现，再映射到现有解析器生成的限定名。解析整个固定版本文件后再按查询名筛选，不能用搜索返回的行数推断唯一性。复用已有文件内容，避免为每个候选重复下载或解析。声明与实现保持区分。
- [x] 显示候选时，至少能看到真实限定名、源码路径和范围。显示名与来源不同时同时展示两者。多份分析对应同一方法时补充笔记路径和块 ID，要求明确选择。显示名、同名调用、接收者提示和结果排序只用于展示或查找。
- [x] 对同行歧义、解析失败、证据缺失或互相矛盾的情况，禁止仅凭行链接猜测目标。提示选择明确的已有定义或在 Class 中补录。手动粘贴准确的块引用、从列表主动选择节点仍可用，保留现有目标有效性检查和递归确认。普通单一方法不强制新增来源标记。

### 写入与并发

- [x] 将上述规则贯穿预览、选择和最终写入。不要把程序自动回填的块引用当作用户明确选择。优先使用可等待的提交逻辑，防止重复点击、Enter 或过期异步响应绕过歧义判断。
- [x] 保存前刷新索引，核对调用点快照、原目标、目标笔记路径、块 ID、类型、固定源码范围及方法身份。仅改显示名不应使原有身份失效。目标消失、重复、来源变化或笔记冲突时零写入。异步期间改输入、切换笔记或关闭窗口后，丢弃过期结果。
- [x] 成功关联只写调用点的块引用，保留定义原文、简注、行批注及其他调用关系。跨笔记复用不得复制定义。已关联调用点重新绑定失败时，原链接仍有效。保留同文件一次撤销、重做和既有只读保护。

## 3. 验收矩阵

以测试宿主覆盖真实表单和写入路径。最终断言以重新解析的目标块及其方法来源为准，不能只看按钮文字。建议扩展 [definition-search.test.cjs](../../../tests/definition-search.test.cjs)、[link-workflow.test.cjs](../../../tests/link-workflow.test.cjs)、[rust-class.test.cjs](../../../tests/rust-class.test.cjs) 和 [kinds.test.cjs](../../../tests/kinds.test.cjs)。

| 场景 | 预期结果 |
| --- | --- |
| 未录入任何方法，或仅有 A，粘贴 L4 后连续确认 | 不误绑、不新建模糊定义、不改原文。保留行链接并提示下一步 |
| 只存 A，改名为 B，再通过 L4、同文件查找和深入分析查 B | 不把 A 当作 B。若列出 A 供手选，真实限定名清晰可见 |
| A、B 均已录入，显示名相同，反转索引顺序 | 行链接仍需选择。分别显式选择 A、B 后，实际目标与所选身份一致 |
| 仓库搜索 run，含两个 trait 声明和同行的两个实现 | A、B 的复用按钮互不串用，未录入的方法没有错误复用按钮。声明不冒充实现 |
| 同行不同名的 start、stop，另测同名不同模块或类型 | 只命中一个搜索词也不能仅按 URL 复用另一个方法 |
| 跨笔记显式选 B，或粘贴 B 的块链接，随后重开、反查、撤销和重做 | 准确跳到 B，只增加 B 的调用引用。定义、A 的入链及既有流程不变 |
| 选中 B 后目标仍保留路径、块 ID 与 URL，但来源标记变为 A 或丢失 | 停止写入，要求重选。验证永久链接窗口和深入分析两条提交路径 |
| 离线、解析异常、重复块 ID、多个窗口冲突、候选返回前关闭表单 | 不猜测、不产生过期写入。能安全解析的显式块引用仍按既有规则处理 |
| 普通 Rust 单一方法、C 函数、递归确认、不同 fork 和提交、共享只读映射 | 保留原有可用行为和保护。普通唯一目标不增加无必要的确认步骤 |
| F6 拆分补录、Vim 同行待审、F7 混排归档、流程 v2 跳转 | 全部原有断言继续通过，无重复定义和额外写入 |

## 4. 验证与交付

- [x] 记录修复前失败、修复后通过的测试名及关键断言。按需先运行 `rtk node --test tests/definition-search.test.cjs tests/link-workflow.test.cjs tests/rust-class.test.cjs tests/kinds.test.cjs`。
- [x] 运行 `rtk npm test`、`rtk python3 -B tests/permalink_test.py`、`rtk python3 -B tests/vim_archive_test.py`、`rtk git diff --check` 和 `rtk git diff --cached --check`。基线为 564 项 Node 测试，保留原有回归断言。
- [x] 在独立 Obsidian 测试库用固定提交验证只录 A、A 改名、补录 B、仓库搜索、深入分析、显式关联、重开与反查。至少检查一次跨笔记跳转。记录实际执行环境，区分自动化与桌面实测，未测项注明原因。
- [x] 按 AGENTS.md 更新版本和相关说明，提交源码并同步本地 `plugin` 工作树的 `main.js`、`manifest.json`、`styles.css`。核对三个文件逐字节一致及提交正文的完整 Source SHA，保留无关改动。个人库升级与笔记整理留给后续独立任务。

| 核对项 | 状态 | 证据及遗留项 |
| --- | --- | --- |
| 链接、同文件查找与显式选择 | 通过 | 仅行号时保留原链接，未录入、只录 A、改名、双份同名、反转索引、显式 A / B 和块引用均已验证。 |
| 仓库搜索与深入分析 | 通过 | 两个声明与两个实现分别展示。只在对应实现下复用。另测同行 start / stop、不同模块、不同类型和同方法多份分析。 |
| 保存前复核、撤销与回归 | 通过 | 两条提交路径拒绝来源改变、丢失、重复 ID、类型变化、删除及多窗口冲突。允许只改显示名。610 项 Node 测试和两组 Python 测试通过。 |
| 独立桌面验证与本地交付 | 通过 | Obsidian 1.16.2 的独立 AuditLab 测试库已重启复核。v1.8.4 配套 plugin 提交以完整 Source SHA 标识源码。 |

### 修复前的失败记录

在 main 的 ec81ff2 上先修改测试并运行 `rtk node --test --test-name-pattern=F6-R1 tests/rust-class.test.cjs`。最初 9 项中 8 项失败，显式 B 块引用的对照通过。上述测试在最终构建全部通过。

- `ambiguous permalink keeps input, target and history` 的 click 将 L4 改为 A 的块引用。repeat、Enter、rename 实际写入 A 的 ID。empty 关闭关联窗口并误入归档流程。修复后原链接、调用点、定义原文和撤销历史保持不变，界面提示选择已有定义或从 Class 补录。
- `same-file B lookup cannot turn a renamed A into B` 基线把改名后的 A 写入调用点。`repository offers A only under impl A, never B or declarations` 在 B 下发现 1 个错误按钮。`deep B lookup excludes renamed A` 错列 1 个候选。修复后均为零误关联。
- 补测 `catches target edits while another note is still being indexed` 和 `accepts a display-only rename of a same-note target` 时，首次实现仍有 4 项失败。补上索引返回后的编辑器检查，并验证同篇的并发改动只涉及所选方法标题，关联窗口和深入分析各两项全部通过。

### 实施与自动化验收

复用 Rust Class 的完整文件解析与同行证据。语法偏移只在本次解析中定位方法，笔记仍保存 `co-rust-method` 和原生块引用。仓库、完整 SHA、路径、范围先限定候选，同行实现再核对限定名。行链接不会触发二次提交。手选定义时按路径、块 ID、类型、固定源码范围和来源复核，保留递归确认与只读限制。

- `rtk node --test tests/definition-search.test.cjs tests/link-workflow.test.cjs tests/rust-class.test.cjs tests/kinds.test.cjs` 通过 98 项。使用真实 CodeMirror 和模拟 Obsidian 宿主。跨笔记用例清空索引，重新解析调用点 target，按笔记路径和 ID 查出目标的 rustMethod，核对入链、简注、定义原文及一次撤销和重做。
- `rtk npm test` 包含类型检查和构建。基线 564 项保留，新增 46 项，合计 610 项通过，失败、跳过、取消均为 0。覆盖普通单一 Rust 方法、C 函数、递归、不同 fork 和提交、共享只读映射，以及 F1～F7、Class 补录、Vim 待审、混排归档与流程 v2 跳转。
- `rtk python3 -B tests/permalink_test.py`、`rtk python3 -B tests/vim_archive_test.py` 各 1 项通过。工作区和暂存区分别执行 `rtk git diff --check` 与 `rtk git diff --cached --check`。

### 独立桌面实测

macOS arm64，Obsidian 1.16.2，独立用户目录和 AuditLab 测试库，临时 Git 提交 `cb02a7c75ed054a97499a634d43b5bbff90b096d`。通过仅在该测试库运行的临时测试插件驱动真实表单、CodeMirror 和阅读器，并读回 Markdown 文件。使用上述七行 src/lib.rs，绑定本地 Git，关闭仓库回退。

1. L3–4 只保存结构体与 A，A 的 ID 为 `co-1e6a283a179829d1`。在 Calls.md 的 caller() 下使用 L6 调用点，连续确认及 Enter 都保留 L4 原链接。把 A 的显示名改为 B，增加简注、行批注并重开。再次核对行链接、同文件查找、仓库搜索及深入分析。B 下没有 A 的复用按钮，两个 trait 声明均无复用。
2. 再拆分仅 B 可选，保存后 A 的 ID、简注、行批注均保留。B 的 ID 为 `co-0ecb2fed1e6b839f`。仓库复用 B、粘贴 B 块引用并按 Enter、深入分析显式选 B，三次均指向 `Code/audit/src/lib.rs#^co-0ecb2fed1e6b839f`。阅读器跨笔记跳到 B，定义笔记与关联前逐字节一致。
3. 重启独立实例并清空索引，按调用点路径与块 ID 解析出 `<crate::Vm as B>::run()`。A 的调用入链为 0，B 为 1，反查点击后跳回 Calls.md 的 `co-site`。读取失败为 0。
4. 离线、语法异常、并发改写、窗口冲突、关闭表单、撤销重做及不同索引顺序使用自动化夹具注入，未在桌面重复注入。桌面限定在本地固定提交，未测试联网下载或个人库。测试库的三个插件文件与最终构建逐字节一致。

### 本地交付

版本 1.8.4。此记录随源码提交。plugin 分支仅同步 main.js、manifest.json 和 styles.css，按提交内容逐字节核对，并核对提交正文中的完整 Source SHA。保留无关文件，未修改个人笔记、Canvas 或个人库插件，未推送远端。
