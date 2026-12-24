-- Symlink this file into lua/plugins for a local checkout, or copy it for GitHub.
local source = vim.fn.resolve(debug.getinfo(1, "S").source:sub(2))
local root = vim.fn.fnamemodify(source, ":p:h:h")
return {
  {
    "cai-fuqiang/obsidian-code-outline",
    name = "code-outline",
    branch = "main",
    dir = vim.fn.filereadable(root .. "/lua/code_outline/init.lua") == 1 and root or nil,
    main = "code_outline",
    lazy = false,
    opts = { key = "<leader>gy" },
  },
}
