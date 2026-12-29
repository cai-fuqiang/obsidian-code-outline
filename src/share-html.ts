import type {Article} from "./share-data";
export function shareHTML(article:Article){
  const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;");
  const nodes=new Map(article.nodes.map(n=>[n.nodeId,n]));
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+escape(article.title)+
    '</title><style>body{font:16px/1.65 system-ui;margin:auto;max-width:860px;padding:24px}pre{overflow:auto;background:#f2f6f4;padding:16px}h2{color:#14745d}</style><h1>'+
    escape(article.title)+'</h1>'+escape(article.intro+' '+article.scene)+article.steps.map(s=>{
      const n=nodes.get(s.nodeId)!;
      return '<section style="margin-left:'+s.depth*16+'px"><h2>'+escape(n.title)+'</h2>L'+n.start+'–'+n.end+' · '+
        escape([n.status,n.note,n.detail,s.context,...n.lines.map(l=>l.join(" ")),...n.evidence.map(e=>e.label+" "+e.note+(e.target?"":" 未随本页分享"))].join(" "))+'</section>';
    }).join("")+article.sources.map(s=>'<pre>'+escape(s.path+"\n"+s.segments.map(p=>p.lines.map((l,i)=>(i+p.start)+"  "+l).join("\n")).join("\n…\n"))+'</pre>').join("")+'</html>';
}
