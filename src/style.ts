export const colors = {
  default: "默认", purple: "紫色", blue: "蓝色", green: "绿色", orange: "橙色", red: "红色", pink:"玫红", cyan:"青色"
};
export const icons = {
  network:"Trait 图标",braces:"Impl 图标",box:"Rust class 图标",hash:"宏符号",variable:"变量符号",boxes:"数据结构图标","square-function":"函数符号",layers:"层叠","arrow-up-right":"调用箭头",
  none: "无图标", star: "重点", "git-branch": "分支", "circle-help": "疑问",
  "triangle-alert": "注意", lightbulb: "想法", bookmark: "书签", "check-circle": "已确认"
};
export type Style = { color: keyof typeof colors; icon: keyof typeof icons };
export const plain: Style = {color:"default", icon:"none"};

export function styleMarker({color,icon}: Style = plain, force=false): string {
  return !force && color === "default" && icon === "none" ? "" : " <!-- co-style " + color + " " + icon + " -->";
}

export function parseStyle(body: string): {style:Style; note:string} {
  const match = /(?:^| )<!-- co-style ([a-z]+) ([a-z-]+) -->$/.exec(body);
  if (!match || !Object.hasOwn(colors,match[1]) || !Object.hasOwn(icons,match[2]))
    return {style:plain,note:body};
  return {style:{color:match[1],icon:match[2]} as Style,note:body.slice(0,match.index)};
}
