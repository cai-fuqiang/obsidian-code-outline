import type {SyntaxNode} from "@lezer/common";

// Resolve only explicit local paths. An identical short name in another
// module, a glob or an external crate is not evidence of type identity.
export function rustReceiver(items:SyntaxNode[],scope:string,text:string){
  const current=scope.split("::").filter(Boolean);
  const local=(path:string[])=>{
    if(!current.length||!["crate","self","super"].includes(path[0]))return;
    const base=path[0]==="crate"?current.slice(0,1):current.slice();
    let i=path[0]==="super"?0:1;
    while(path[i]==="super"){
      if(base.length===1)return;
      base.pop();i++;
    }
    return [...base,...path.slice(i)].join("::");
  };
  const imports=new Set<string>();
  const bindings=new Map<string,string|undefined>();
  const bind=(name:string,target?:string)=>{
    bindings.set(name,bindings.has(name)&&bindings.get(name)!==target?undefined:target);
  };
  const raw=(n:SyntaxNode)=>text.slice(n.from,n.to);
  function collect(node:SyntaxNode,prefix:string[],alias?:string){
    if(node.name==="UseAsClause"){
      const id=node.getChild("BoundIdentifier");
      if(id&&node.firstChild)collect(node.firstChild,prefix,raw(id));
      return;
    }
    if(node.name==="UseDeclaration"||node.name==="UseList"){
      for(let c=node.firstChild;c;c=c.nextSibling)collect(c,prefix);
      return;
    }
    const path=prefix.slice();
    const segment=/^(?:super|self|crate|ScopeIdentifier|BoundIdentifier|Identifier)$/;
    if(segment.test(node.name))path.push(raw(node));
    else if(node.name==="ScopedIdentifier"||node.name==="ScopedUseList"){
      if(node.firstChild?.name==="::")return;
      for(let c=node.firstChild;c;c=c.nextSibling){
        if(segment.test(c.name))path.push(raw(c));
        if(c.name==="UseList")return collect(c,path);
      }
    }else return;
    if(path.length>1&&path.at(-1)==="self")path.pop();
    const name=alias??path.at(-1);
    if(name&&name!=="_"){imports.add(name);bind(name,local(path));}
  }
  for(const item of items){
    if(item.name==="UseDeclaration"&&item.getChild(";")){
      let valid=true;
      item.cursor().iterate(n=>{if(n.type.isError)valid=false;});
      if(valid)collect(item,[]);
    }
    if(["StructItem","EnumItem","TypeItem","TraitItem","UnionItem"].includes(item.name)){
      const id=item.getChild("TypeIdentifier");
      if(id)bind(raw(id));
    }
  }
  const defined=new Set(items.flatMap(item=>{
    const id=item.name==="TraitItem"?item.getChild("TypeIdentifier"):null;
    return id?[raw(id)]:[];
  }));
  const resolve=(name:string)=>{
    if(!current.length)return;
    const parts=name.split("::"),bound=bindings.get(parts[0]);
    return local(parts)??(bound?[bound,...parts.slice(1)].join("::"):
      parts.length===1&&defined.has(name)&&!imports.has(name)?scope+name:undefined);
  };
  return Object.assign((name:string)=>{
    const parts=name.split("::"),bound=bindings.get(parts[0]);
    return local(parts)??(bound?[bound,...parts.slice(1)].join("::"):parts.length===1?scope+name:name);
  },{resolve});
}
