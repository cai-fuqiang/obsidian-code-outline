// Separate from the plugin release and Markdown format. v0.3.1 used the same
// payload under unversioned keys. Keep it readable without rewriting on open.
const LOCAL_VERSION = 1;
const prefix = "code-outline:v"+LOCAL_VERSION+":";

export function readState(storage:Storage|undefined,key:string) {
  return storage?.getItem(prefix+key) ?? storage?.getItem("code-outline:"+key);
}

export function writeState(storage:Storage|undefined,key:string,data:string) {
  // An explicit empty array must shadow an older, nonempty preference.
  storage?.setItem(prefix+key,data);
}
