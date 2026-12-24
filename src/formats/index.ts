import { scanNote, ScannedNote } from "./detect";
import { parseV1 } from "./v1/parser";

export * from "./model";
export * from "./detect";
export { nodeText } from "./v1/serializer";

export function parseScanned(note:ScannedNote) {
  // Unmarked lists are the legacy spelling of Format 1.
  return parseV1(note);
}
export function parseEntries(text:string) {
  return parseScanned(scanNote(text));
}
