interface Window {
 tikdesk: {
  command(name:string,value?:unknown):Promise<{ok:boolean,error?:string,file?:string}>;
  onState(callback:(data:Record<string,any>)=>void):()=>void;
  onProgress(callback:(row:{id:string,bytes:number,percent:number|null})=>void):void;
 };
}
interface WindowEventMap {
 'edit-bookmark':CustomEvent;
 'workspace-state':CustomEvent;
}
declare function command(name:string,value?:unknown):Promise<{ok:boolean,file?:string}>;
declare function toast(text:string):void;
declare function showDialog(id:string):Promise<void>;
declare const latestState:Record<string,any>;
