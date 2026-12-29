import {hash} from "./share-pages";
import type {Article} from "./share-data";
declare const SHARE_READER:string, SHARE_HASH:string, SHARE_CSS:string;

export function shareHTML(article:Article){
  const data=JSON.stringify(article).replaceAll("<","\\u003c");
  const title=article.title.replaceAll("&","&amp;").replaceAll("<","&lt;");
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${SHARE_HASH}'; base-uri 'none'; form-action 'none'">
<meta name="code-outline-release" content="${hash(data+SHARE_HASH+SHARE_CSS)}">
<meta name="referrer" content="no-referrer">
<title>${title} · Code Outline</title><style>${SHARE_CSS}</style></head>
<body><noscript>请启用 JavaScript 阅读这份离线分析。</noscript>
<script type="application/json" id="article">${data}</script><script>${SHARE_READER}</script></body></html>`;
}
