'use strict';
// 「解析版」は既存のアプリ版を保持。計算方法の変更は下記の版で区別する。
const GazeProvenance=(()=>{
 const algorithmVersion='1.0.0';
 const fields=Object.freeze(['解析アルゴリズム版','GitコミットID','解析開始日時','解析終了日時','動画SHA-256']);
 const hash=typeof module==='object'&&module.exports?require('./lib/sha256.js'):GazeHash;
 async function videoHash(blob,stop=()=>false,progress=()=>{}){
  // 長時間の録画も全体をメモリに読み込まず、元ファイルの順に計算する。
  const h=hash.sha256.create(),chunk=4*1024*1024;
  try{
   for(let offset=0;offset<blob.size;offset+=chunk){
    if(stop())return null;
    const bytes=await blob.slice(offset,offset+chunk).arrayBuffer();
    if(stop())return null;
    h.update(new Uint8Array(bytes));
    progress(Math.floor((offset+bytes.byteLength)*100/blob.size));
   }
   return Array.from(h.digest(),v=>v.toString(16).padStart(2,'0')).join('');
  }finally{h.destroy()}
 }
 function timestamp(date){
  const m=-date.getTimezoneOffset(),pad=n=>String(n).padStart(2,'0');
  const local=new Date(date.getTime()+m*60000).toISOString().slice(0,-1);
  return local+(m<0?'-':'+')+pad(Math.floor(Math.abs(m)/60))+':'+pad(Math.abs(m)%60);
 }
 function begin(commit,now=new Date()){
  // 画面を生成したコミットを記録。更新通知や保存時点の最新版は参照しない。
  const id=typeof commit==='string'&&/^[a-f0-9]{40}$/.test(commit)?commit:'未取得';
  const start=timestamp(now);
  return (digest,end=new Date())=>{
   if(!/^[a-f0-9]{64}$/.test(digest))throw Error('動画のSHA-256を確認できません');
   return Object.freeze([algorithmVersion,id,start,timestamp(end),digest]);
  };
 }
 return Object.freeze({algorithmVersion,fields,begin,videoHash});
})();
if(typeof module==='object'&&module.exports)module.exports=GazeProvenance;
