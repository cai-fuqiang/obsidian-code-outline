import type {Ref} from "./source";

export type Round = {
  format:1; id:string; title:string; status:"active"|"paused"|"finished";
  createdAt:number; updatedAt:number;
};
export type Item = {
  id:string; roundId:string; seq:number; revision:number; createdAt:number; updatedAt:number;
  kind:"note"|"question"|"important"; text:string; file:string; start:number; end:number;
  url?:string; reason?:string; withdrawn:boolean; legacyKey?:string; needsReview?:boolean;
};
export type Mode = "line"|"detail"|"block"|"note";
export type Proposal = {ids:string[];ref:Ref;text:string;mode?:Mode;path?:string;target?:string};
export type Suggestion = {
  path:string;paths:string[];target:string;targets:{id:string;title:string;existing:string}[];
  group:string;mode:Mode;reason?:string;source:string;
};
export type Patch = {path:string;before:string;after:string;exists:boolean;blocks:Record<string,string>};
export type Edit = {
  mode?:Mode; path?:string; target?:string; text?:string; url?:string;
  state?:"later"|"ignored"; reviewed?:boolean;
};
export type Progress = {
  drafts?:Record<string,import("./node-draft").SavedDraft>;
  selected:string[]; edits:Record<string,Edit>; merges:string[][];
  filter?:string; query?:string; grouped?:boolean; current?:string;
};
export type Written = {revision:number;path:string;blockId:string;writtenAt:number};
export type RoundData = {
  round:Round; items:Item[]; progress:Progress; receipts:Record<string,Written>;
  issues:string[]; blocked:string[];
};
export type Legacy = {
  key:string; files:string[]; text:string; url:string; status:string; importable:boolean; needsReview:boolean;
};
export type Preview = {patches:Patch[];errors:string[]};
