# Code Outline 1.26.0

Code Outline helps you read source code and write notes alongside it in Obsidian. Paste a GitHub permalink to see the exact lines from a specific commit. Group related ranges into a collapsible outline, annotate a branch, and follow a call to its definition. Your notes stay in Markdown.

[中文使用指南](README.zh-CN.md) · [中文安装说明](README.zh-CN.md#安装与更新) · [Four-file example](#trace-two-scenarios-through-one-source-file)

## Read offline and review in Obsidian

Use `<leader>ce` to edit a node in a Markdown buffer and `<leader>cb` to browse drafts across reading rounds. In Obsidian, open **整理 Neovim 批注** and click an entry to edit it directly, or preview all unambiguous items in the filtered list. The local tree shows the projected Markdown hierarchy. **仅预览本条** includes the current source and required parents. Other selections and saved edits stay in the queue. In the Neovim sidebar, use `]q` and `[q` to visit unresolved questions and `gs` to filter by status. [Full guide in Chinese](docs/neovim-reading.md).

## Browse Rust traits across files

Select one complete declaration or implementation and choose **Rust Trait 定义** or **Rust Impl 实现**. Review direct supertraits, including explicit import aliases and `where Self` bounds. For an implementation, choose its **所属 Class** and **实现的 Trait** independently. Open either definition in the compact outline to follow the same method block back to its original file.

Right-click a Rust node and choose **新建 Trait** to save a thought before finding the source. Open the record under **待关联定义** to bind an archived declaration or preview a pinned permalink. Browsing uses the note index and available cache. See the [Chinese walkthrough](README.zh-CN.md#跨文件浏览-rust-trait-和-impl).

## Select separate Rust class ranges

Drag the first range by its line numbers. Hold **Cmd** on macOS or **Ctrl** on Windows and Linux while dragging another range, or click **追加选区** before the next drag. Choose **Rust class · 自动拆分** in the outline to review one class with members from the selected ranges. In the class editor, you can also enter several ranges at once, such as `10-25, 48-60`.

Analysis blocks can be nested under any node, including a structure, a field or a class. Selecting documentation inside an existing node keeps it there. New line notes default to the most specific available node. Existing notes stay with their original owner.

Choose **Rust class** and use **按定义分段** to select a type declaration and its implementations in the same file and commit. Add, edit or remove individual ranges under **源码范围**. Preview and copy only the selected lines, with the original line numbers preserved in the preview. The Markdown permalink still spans the first through last line. [See the editing guide](README.zh-CN.md#把一段-rust-代码拆成-class-节点).

## Review a batch before writing

Choose **审核节点** in a finished Neovim round or when splitting a Rust class. The left pane shows the resulting outline. Use **节点类型** and **父节点** at the top of the editor to change the type and parent of a new draft. Converting a new function to a fragment keeps the function as its parent. Select lines to add a block or call, edit notes and Markdown, or drag a subtree. Hold Shift to change parents. Use **上一项** and **下一项** to move between selected nodes. With one selected node, go straight to **预览差异**. Review the changes before choosing **确认写入**. Use **暂存并退出** to save locally and exit. Open **节点草稿箱** from the command palette to resume a Rust class or Neovim review after restarting Obsidian. Unsubmitted line annotations reopen as editable text. Save or cancel them before previewing. See the [workbench guide](README.zh-CN.md#节点草稿工作台).

## Quick start

1. In Obsidian Desktop 1.8.7 or later, open **Settings → Community plugins → Browse**. Search for **Code Outline**, install it, and enable it.
2. Open a Markdown note in **Live Preview** and paste the following link on an empty line.

   ```text
   https://github.com/torvalds/linux/blob/adc218676eef25575469234709c2d87185ca223a/fs/namei.c#L1656
   ```

3. Click **选择当前函数** (Select current function). The preview should highlight lines 1656–1702 of `lookup_fast()`. Add a note, review the archive path and choose whether to insert a block link, and click **保存** (Save).
4. To explore both branches, follow the [four-file exercise](#trace-two-scenarios-through-one-source-file) in a separate practice vault.

## Trace two scenarios through one source file

Copy [Code](examples/Code), [Flows](examples/Flows) and [VFS-缓存查找.md](examples/VFS-缓存查找.md) into the root of an empty vault, preserving paths. Open the topic and follow the two links. Both routes use the same three definitions in [namei.c.md](examples/Code/linux/fs/namei.c.md). One returns a validated cache entry. The other takes the slow path.

In the reader, follow L2418 and L2049, then choose **保存当前阅读路径为流程**. Review the call sites and definitions before saving. **新建流程笔记** starts a new scenario. **加入已有流程** adds selected steps to a note. Each occurrence owns its own notes. Use **打开源码知识库 → 流程** to search scenarios, or **查看反向引用 → 全部引用** on a node to find an exact step.

Source archives are organized by repository and file. Different commits keep separate analyses. A flow is a Markdown list of block links with stable flow and step IDs. The plugin writes flow format v2 and does not migrate older flows on open.

To cite a saved flow in a blog post, place the cursor in a paragraph and run **插入流程引用**. Search for the flow and choose one step, an inclusive range or the entire chain. Click a line number for the call site or a function for its definition. **完整分析** opens the corresponding occurrence in the original flow. **更改引用** changes only this citation. Live Preview and Reading view follow edits to the source flow. With the plugin disabled, the citation remains a link to the flow note.

## Excalidraw cards

Choose **复制… → Excalidraw 卡片** on a function, call site, data structure or Rust class. Functions paste as a name. For a type, choose recorded members or copy only the name. Paste onto an Obsidian Excalidraw canvas with Cmd+V or Ctrl+V. Select a type card and run **为 Excalidraw 卡片添加成员** to append missing members. Enter an optional group name to keep that batch together under a small heading, or select a field group from the note. Leave room below the card. Existing shapes and notes stay unchanged.

Run **查看 Excalidraw 卡片详情** on a card or a single member inside the group. Fields show their recorded types. Use **查看类型** to read a missing type from the pinned source. For toolbar shortcuts, copy the [two optional scripts](scripts/excalidraw) into the vault’s configured Excalidraw scripts folder and pin them. Cards with members pasted before 1.19.0 retain whole-card details. Copy them again for row selection and appending.

## Floating source navigation

The reader starts at full width. Click **浮动大纲** or bind **切换浮动大纲** to a hotkey. Select a type to see its methods, click the chevron beside a function to preview its direct calls, or click its name to jump and dismiss the panel. **Esc** clears a search before closing the panel. Use **更多 → 固定左侧大纲** to keep the original reading outline visible.

**源码知识库** opens with definitions, files and entry points. Rust visibility comes from cached source at the selected revision. Use **文件** or search to find private functions and entries whose visibility is unknown. The filter menu offers **完整浏览** for the original views.

In the docked **源码** sidebar, click a method, field or search result to reveal and highlight its row in the note. Click the book icon to open the reader. On a type page, **定位定义** jumps to the type itself.

## Reading and annotating code

Right-click a Rust type or method and choose **Rust 成员与归属** to check a range, reuse an existing block or find missing implementations. Save a new definition in its source file's archive, then confirm the block link in the original note. When the receiver cannot be resolved, record your reason for a manual association. A known conflict blocks the link. Use **批量建议** to review multiple candidates, or **检查成员归属** to inspect and repair existing links. Right-click a plain Rust node and choose **识别并转换 Rust 节点…** to convert it in place.

Each reference stores the repository, commit, file path and line range. Click the line range to expand the source. Select a smaller range to add a child note. You can keep a short explanation next to the code and put longer Markdown notes in the detail editor.

To use a local checkout, paste a permalink in **按源码归档**. On the **本地目录** row, click **配置**, enter the absolute path to the Git working tree root and click **验证并绑定**. The preview refreshes automatically. This row shows the current path and lets you change it with **更改**. The binding applies to this vault on this device.

For Rust, paste a permalink and choose **Rust class**. From a single line you can select the enclosing declaration or implementation. Review the fields and methods by block, then save. Each child keeps its own source range. For methods sharing a line, select the qualified names in the Class preview. For a saved Rust data structure, open the pencil menu and choose **转换为 Rust class…** to preview the conversion. Edit **声明行号** to correct a declaration range separately.

Use **隐藏未分析方法** in the outline toolbar to hide bare leaf methods of a Rust class. Methods with notes, status, child nodes, open previews, or incoming block links stay visible. Click the hidden count to restore them. This preference is local to each outline and leaves the Markdown unchanged.

## Offline reading rounds in Neovim

**Upgrade in this order.** Quit all older Obsidian instances first. They can still consume old queue files. Update the three Obsidian plugin files and reload, then update both `editors/` and `lua/code_outline/` from `main` and restart the editor. The QuickNote command and background delivery have been removed from both editors. Existing summaries, line annotations, details and block IDs remain intact. Vim releases `<leader>cn` and keeps manual `:CodeOutlineRecord`, navigation and relation review.

1. In your vault run **启用本机 Vim 联动并复制目录**. Put this checkout on the Neovim runtime path and run `require("code_outline").setup({local_dir="/copied/directory", vault="Vault name"})`. After the first binding you can close Obsidian.
2. Start with `:CodeOutlineRead start Cache validation` or press `<leader>cn` in Normal or Visual mode. Enter saves a local annotation. Escape or empty input cancels. Prefix questions with `? ` and important observations with `! `. Multiple annotations can share a line. Use `:CodeOutlineAnnotate!` for the current Cargo dependency.
3. Open `<leader>cp` or `:CodeOutlineRead list`. Edit with `e`, withdraw with `d`, restore with `u`. In the cross-file list use `/` to search, `f` for this file, `?` for questions, `!` for important notes, `x` for withdrawn items, `a` to reset, Enter to jump and `q` to return. Quickfix stays intact. Unverified locations keep their text without a commit. After checking the source, place the cursor at the correct start line and use `r` in the list to confirm a new link.
4. Use `:CodeOutlineRead pause`, `resume`, `last`, `rounds` or `finish`. A single editor owns a round. Resume after a restart or start a separate round. Use `retry` before quitting if saving failed. Finishing freezes the originals without launching Obsidian or writing Markdown. Set `annotation_keys.annotate` to remap or disable capture. For a custom status line use `require("code_outline.reading").status`.
5. Use Ctrl-G during native quick entry or press `<leader>ce` to edit a Markdown draft. Set the title with `gt`, summary with `gn`, status with `gs`, kind with `gk` and parent with `gp`. Save locally with `:wq`. Editing an archived node creates a field-level proposal. Revisions can continue in later rounds.
6. Press `<leader>cb` to browse pending drafts. Tab switches scope, `gv` cycles source, topic and status views, `p` previews, Enter jumps, `H` shows history and `g?` lists keys. Use `:CodeOutlineRecover` to reopen interrupted edits.
7. In Obsidian open **整理 Neovim 批注**. Click an item to adjust the highlighted range, parent and fields or choose **预览无冲突项**. Review the proposed tree and Markdown before confirming the listed notes. Unfinished rounds are read-only. New revisions invalidate old previews. Each note has its own receipt. An interrupted write only receives a receipt automatically if the saved result matches exactly.

Originals, review progress and receipts live in `~/.local/share/code-outline/reading/<vault-id>/`. Keep this plaintext directory private. Use `:CodeOutlineBackup` and `:CodeOutlineRestore path` for v2 history. The disposable index lives under `~/.cache/code-outline/`. Previous rounds remain available under **全部轮次**, with their original JSON export and cleanup controls. Use **查看旧草稿 → 导入本机收件箱** for older queue files. After downgrade, older clients cannot see new revisions or continuation links.

**Neovim annotations.** Update the editor scripts from `main` and [enable the local bridge](README.zh-CN.md#本机联动与草稿). Neovim 0.10+ shows summaries or titles beside matching source lines without editing the file. A 📖 marks a line where a note with details starts. Use `<leader>cp` for the Markdown preview, `Tab` to cycle through notes, `o` to open the selected note and `q` to close. Jump with `]n` and `[n`, toggle with `<leader>ct`, or use `:CodeOutlineAnnotations above` for long lines. [Display and key settings](README.zh-CN.md#neovim-虚拟注释与详情浮窗).

**Multiple GitHub remotes.** All Neovim commands now use the same repository selection. When no explicit remote, GitHub `origin` or GitHub `upstream` resolves a tie, the local index can identify a unique repository by file and commit, file history or repository membership. If the choice is still ambiguous, set `vim.b.code_outline_remote` to the intended remote name.

**Rust dependencies in Neovim.** After `gd` opens a Cargo registry file, select a Rust definition or place the cursor inside it and run `:CodeOutlineCopy` or `:CodeOutlineRecord`. Python 3.11+ checks the local source and release metadata against the cached `.crate`. For shared upstream notes, enable the local Vim bridge, bind a GitHub checkout and expand **Rust 固定分析版本**. Enter a revision and one source repository, crate and target directory per line, for example `rust-vmm/kvm-ioctls kvm-ioctls kvm/kvm-ioctls`. Verify and save the resolved commit. The bridge writes a per-vault `rust-upstream.json` containing local checkout paths and rules. Install the Rust Tree-sitter parser to match functions, structs, enums, traits and their members, type aliases, constants, statics, unions and named macros. A unique unchanged definition and matching attributes and scope allow automatic mapping, even if lines moved. Review changes or ambiguous matches before using the upstream reference. Append `!` to Copy, Open, Record or Annotate to use the current dependency for that operation. [Setup and version checks](README.zh-CN.md#neovim-中按固定上游版本读-rust-依赖).

Keep distant `impl` blocks in separate ranges. Use **查找其他文件的实现** to find implementations in the same crate at the pinned commit and copy their permalinks for separate archiving. The floating outline and knowledge panel group recorded methods by receiver and trait, preserving each source location. Explicit local imports, including grouped imports and aliases, can connect modules. Glob imports, macros and custom module paths may need manual review.

When several Rust methods share a line, choose the saved definition by its qualified name and block ID, or paste its block link. Repository search offers reuse only for the matching implementation. If it is missing, add the method from the Class preview. Renaming a saved method keeps its source identity.

Rust definitions use qualified titles in Markdown. Compact outlines show `save()` under its class and `MachineState::save()` elsewhere. Use **补全本篇 Rust 节点标题** to preview and selectively update old titles in the current note. It reads the pinned source files and supports a single undo.

Use **按所属 Class 整理 Rust 方法** to group nested method definitions in the current note by their Rust implementation. Preview the destination for each type, then confirm to move the selected subtrees to an existing class in the vault or a new one in this note. Duplicates are skipped by default. When a call cannot be identified, a definition reference preserves the reading position.

Click the chevron beside a linked call in Live Preview, source annotations or the reader to expand the definition in place. Click the book beside an expanded child’s line number to read the enclosing function with the selected line highlighted. When a call and its definition share a row, click the function name for the call site, **定义** or the destination filename for the definition source, and the adjacent line range for the original node. Use regular undo for a single note or **恢复上次跨笔记转移** for the latest multi-note operation in the current session.

Use **保存并继续** to keep inserting links or to keep archiving without links. Each archive belongs to one repository and source path. Keep calls and branches under their function. Use a link, card or flow step to show them in a topic. The [advanced exercises](examples/advanced/README.md) cover field access, type graphs and conditional calls in a separate practice vault.

## Data and permissions

- **GitHub**. Use **配置本机 Git 仓库与编辑器** to bind a trusted checkout. Previews, archives, definition searches and Rust implementation searches prefer the linked commit in that checkout. An explicit binding takes priority over other matching GitHub fetch remotes, such as a fork and its upstream. A bound repository uses GitHub only when you allow fallback and a local operation fails. Opening an uncached, unbound public reference can send its repository, commit and file path to GitHub.
- **Local files and processes**. Local Git reads files and runs Git with an argument list to look up commits and definitions. Optional Vim and Neovim integration exchanges an index, relation candidates and navigation requests under `~/.cache/code-outline/`. These files can contain note paths and annotations.
- **Vault and clipboard**. The plugin lists and reads Markdown files to index references across notes. Copy actions write to your clipboard.
- **Sharing**. Preview your selection before exporting a standalone HTML file. The file contains readable code and notes. Publishing to your own public GitHub Pages repository requires confirmation and the authenticated GitHub CLI. The plugin checks the public page against the uploaded content. [Sharing guide in Chinese](docs/how-to/share.md)

## Manual installation and development

Download `main.js`, `manifest.json` and `styles.css` from the same [release](https://github.com/cai-fuqiang/obsidian-code-outline/releases/latest). Put them in `.obsidian/plugins/code-outline/` inside your vault. Reload Obsidian and enable Code Outline.

The `main` branch contains the source. Run `npm ci`, `npm test` and `python3 -B tests/permalink_test.py` to build and test it. The `plugin` branch contains the installable files.

[Changelog](CHANGELOG.md) · [Markdown format](docs/markdown-format.md) · [MIT license](LICENSE)
