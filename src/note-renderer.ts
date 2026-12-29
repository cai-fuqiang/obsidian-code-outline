import {App, Component, editorInfoField, MarkdownRenderer} from "obsidian";
import type {EditorView} from "@codemirror/view";

export function noteRenderer(app:App|undefined,view:EditorView|string,newTab=false) {
  const sourcePath = typeof view==="string"?view:view.state.field(editorInfoField,false)?.file?.path || "";
  const openLink = (href:string,e:MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void app?.workspace.openLinkText(href,sourcePath,newTab || e.metaKey || e.ctrlKey);
  };
  let component: Component | undefined;
  const markdown = (el:HTMLElement, text:string) => {
    if (!app || !text) { el.textContent = text; return; }
    if (!component) { component = new Component(); component.load(); }
    el.addClass("markdown-rendered");
    const rendered=MarkdownRenderer.render(app,text,el,sourcePath,component).catch(() => {
      el.textContent = text;
    });
    el.addEventListener("click", e => {
      const link = (e.target as Element).closest<HTMLElement>("a.internal-link");
      const href = link?.dataset.href || link?.getAttribute("href");
      if (!href || e.defaultPrevented) return;
      openLink(href,e);
    });
    return rendered;
  };
  return {app,sourcePath,markdown,openLink:app?openLink:undefined,unload:()=>component?.unload()};
}
