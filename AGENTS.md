# Code Outline 开发流程

每次完成代码修改后，主动提交源码并同步本地 `plugin` 分支，无需等用户再次提醒。

1. 在 `main` 工作树更新 `manifest.json`、`package.json` 和 README 中的版本。执行 `npm test` 和 `python3 -B tests/permalink_test.py`，通过后提交本次变更。
2. 用 `git worktree list` 确认 `plugin` 工作树。如果已检出，在该工作树中检查已有修改，仅同步并提交构建生成的 `main.js`、`manifest.json` 和 `styles.css`。提交正文用 `Source: <完整源码提交 SHA>` 标记来源。如果未检出，按 README 使用 `npm run release`。
3. 核对 `plugin` 提交中的三个文件与本次构建逐字节一致，保留无关改动。
4. 每次更新版本并完成上述验证后，自动执行 `git push origin main`，无需再次确认。远端 `plugin` 分支和 Release 由 GitHub Actions 管理。推送后核对远端 `main` 与本地提交一致，报告版本、源码提交、本地 `plugin` 提交和推送结果。若远端有分叉，不要强制推送。
