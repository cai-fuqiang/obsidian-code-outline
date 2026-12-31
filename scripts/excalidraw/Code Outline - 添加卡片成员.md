// Code Outline 1.19.0+
const view = ea.targetView;
if (view.app.workspace.activeLeaf?.view !== view ||
    !view.app.commands.executeCommandById("code-outline:excalidraw-card-add-members")) {
  ea.getExcalidrawAPI().setToast({message: "请激活当前画布，并确认 Code Outline 已启用且为 1.19.0 或更新版本。"});
}
