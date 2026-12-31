import {traitExtension} from "../trait-widget";
import { EditorView } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import { literalLines, outlineExtension } from "../outline";
import { hasDispatch } from "../relations";
import { parseRef } from "../source";
import type CodeOutlinePlugin from "../main";

type Context = Pick<CodeOutlinePlugin,
  "add" | "index" | "archives" | "openIndexed" | "archiveOnly" | "app" | "basket" | "edit" | "favorite" | "fieldAccess" |
  "fields" | "forms" | "library" | "linkDefinition" | "nodes" | "noteRevision" |
  "openBasket" | "orders" | "read" | "reader" | "reading" | "references" |
  "refs" | "registerEditorExtension" | "registerMarkdownPostProcessor" | "relations" | "remove" | "store">;

export function registerEditor(ctx: Context) {
  ctx.registerEditorExtension([
    ctx.refs.extension(),
    traitExtension(ctx),
    outlineExtension(ctx.store, (entry, view) => ctx.edit(view, entry), (view, after, top, separate) => ctx.add(view, after, undefined, top ? "" : undefined, separate),
      (entry, view) => ctx.remove(view, entry),
      (entry,view,line,text) => ctx.forms.annotate(view,entry,line,text), ctx.app,
      (entry,view,draft,more,preserve) => ctx.forms.fromSelection(view,entry,draft,more,preserve),
      (entry,view)=>ctx.read(view,entry),
      (owner,view,entry,link)=>{
        if(!link&&!entry.target&&hasDispatch(entry.detail))ctx.relations(view,entry);
        else if(link || !entry.target)ctx.linkDefinition(view,entry);
        else void ctx.read(view,owner).follow(entry);
      },
      (entry,view,title)=>ctx.forms.renameOutline(entry,view,title),ctx.orders,
      (entry,view)=>ctx.references(view,entry),(entry,view)=>ctx.forms.changeStatus(view,entry),(entry,view)=>ctx.nodes.version(view,entry),
      ()=>ctx.library.version,(entry,view,sha)=>ctx.reading.shared(view,entry.id,sha),
      (entry,view,selection)=>ctx.fieldAccess(view,entry,selection),
      {original:ctx.reading.original,basket:ctx.basket,open:ctx.openBasket},(entry,view,selection)=>ctx.relations(view,entry,undefined,selection),
      (entry,view)=>void ctx.favorite(view,entry),
      (entry,view)=>void ctx.fields.jumpToType(view,entry)),
    EditorView.updateListener.of(update=>{
      if (update.docChanged) {ctx.noteRevision++;ctx.refs.changed();ctx.reader?.editorChanged(update.view);ctx.library.changed();}
    }),
    EditorView.domEventHandlers({
      paste: (event, view) => {
        if (!view.state.field(editorLivePreviewField, false)) return false;
        const selection = view.state.selection;
        if (selection.ranges.length !== 1 || !selection.main.empty) return false;
        const line = view.state.doc.lineAt(selection.main.head);
        if (line.text.trim() || view.state.readOnly) return false;
        const raw = event.clipboardData?.getData("text/plain") || "";
        const ref = parseRef(raw.trim());
        if (!ref || literalLines(view.state.doc.toString()).has(line.number - 1)) return false;
        event.preventDefault();
        ctx.add(view, undefined, ref.url);
        return true;
      },
    }),
  ]);
  ctx.registerMarkdownPostProcessor((el,context)=>ctx.refs.reading(el,context));
}
