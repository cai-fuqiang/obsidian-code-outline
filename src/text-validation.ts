// Reject ASCII control characters in paths and single-line metadata.
export function hasControlCharacter(text:string) {
  for(let i=0;i<text.length;i++)if(text.charCodeAt(i)<32)return true;
  return false;
}
