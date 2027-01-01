import type {Ref} from "./source";

export type Round = {
  format:1|2; id:string; title:string; status:"active"|"paused"|"finished";
  createdAt:number; updatedAt:number;
};
export type Item = {
  id:string; roundId:string; seq:number; revision:number; createdAt:number; updatedAt:number;
  kind:"note"|"question"|"important"; text:string; file:string; start:number; end:number;
  record?:import("./reading-v2").Revision; topic?:string; history?:string[]; readHistory?:()=>Promise<string[]>; unavailable?:string;
  url?:string; reason?:string; withdrawn:boolean; legacyKey?:string; needsReview?:boolean; recovery?:string;
};
export type Mode = "line"|"detail"|"block"|"note"|"update";
export type TextFields={title:string;note:string;detail:string;status:import("./analysis-state").AnalysisStatus|""};
export type NodeInput=TextFields & {
  kind:import("./kinds").Kind|"";
  style?:import("./style").Style;
  placement?:import("./tree").Placement;
  middle?:{url:string;title:string;kind:"flow"|"block"};
  middles?:NonNullable<NodeInput["middle"]>[];
  functionTitle?:string; manualDefinition?:string;
  wrap?:string[];
  structure?:string; base?:TextFields;
  line?:number;
  parentRecord?:string;
  relocated?:boolean;
};
export type Proposal = {ids:string[];ref:Ref;text:string;node?:NodeInput;mode?:Mode;path?:string;target?:string};
export type Suggestion = {
  analysis?:import("./archive").Analysis; path:string;paths:string[];target:string;targets:{id:string;title:string;existing:string}[];
  group:string;mode:Mode;reason?:string;source:string;
};
export type Patch = {path:string;before:string;after:string;exists:boolean;lines?:Record<string,number>;blocks:Record<string,string>};
export type Edit = {
  adopted?:boolean; touched?:string[]; recheck?:string;
  prior?:Edit; child?:NodeInput; incoming?:Partial<Record<keyof TextFields|"kind",string>>;
  revision?:number; node?:NodeInput; mode?:Mode; path?:string; target?:string; text?:string; url?:string;
  state?:"later"|"ignored"; reviewed?:boolean;
};
export type Progress = {
  drafts?:Record<string,import("./node-draft").SavedDraft>;
  selected:string[]; edits:Record<string,Edit>; merges:string[][];
  topic?:string; filter?:string; query?:string; grouped?:boolean; current?:string;
};
export type Written = {writeId?:string;line?:number;entry?:import("./reading-v2").Snapshot;revision:number;path:string;blockId:string;writtenAt:number};
export type RoundData = {
  round:Round; items:Item[]; progress:Progress; receipts:Record<string,Written>;
  rounds?:Round[]; issues:string[]; blocked:string[];
};
export type Legacy = {
  key:string; files:string[]; text:string; url:string; status:string; importable:boolean; needsReview:boolean;
};
export type Preview = {patches:Patch[];errors:string[]};
