import type { AnalysisStatus } from "../analysis-state";
import type { Semantics } from "../kinds";
import type { Style } from "../style";
import type { Ref } from "../source";

export type Entry = Semantics & {
  id: string;
  rustInfo?: import("../rust-class").RustInfo;
  rustMethod?: string;
  fieldGroup?: string;
  fieldType?: string;
  implementations?: number; // Resolved in the vault snapshot only.
  status?: AnalysisStatus;
  unknownMetadata: string[];
  unsafeMetadata?: boolean;
  title: string;
  note: string;
  style: Style;
  detail: string;
  lineNotes: Map<number,string>;
  ref: Ref;
  indent: string;
  from: number;
  to: number;
};

export const width = (s: string): number => {
  let n = 0;
  for (const ch of s) n += ch === "\t" ? 4 - n % 4 : 1;
  return n;
};
