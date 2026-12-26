'use strict';
// 動画トラックの提示時刻を索引化し、復号した各画像の時刻を照合する。
// 並べ替えがある映像では符号化順と表示順が異なるため、フレーム番号は表示順。
(() => {
 const us=s=>Math.round(s*1e6);
 const issue=()=>new Error('映像のフレームと表示時刻の対応を確認できません。');
 function lower(list,t,start=0,end=list.length){
  while(start<end){
   const mid=(start+end)>>>1;
   if(list[mid].pts<t)start=mid+1;else end=mid
  }
  return start;
 }
 // 符号化順の表示時刻から、後に復号されて先に表示されるフレームの最大の並べ替え枚数を求める。
 function reorderDepth(order){
  const rank=new Map([...order].sort((a,b)=>a-b).map((t,i)=>[t,i])),waiting=new Set();
  let next=0,depth=0;
  for(const t of order){
   const r=rank.get(t);let n=0;
   for(const x of waiting)if(x>r)n++;
   depth=Math.max(depth,n);waiting.add(r);
   while(waiting.delete(next))next++;
  }
  return depth;
 }
 // H.264のSPSに並べ替え枚数がないと、ソフトウェア復号が先頭付近の1フレームを落とすことがある。
 // 復号器に渡す設定だけに枚数を補う。ほかの値は、記載がない場合に規格が定める値と同じにする。
 // 記載済みの場合と読み取れない場合は null を返し、元の設定をそのまま使う。
 const dpbMbs={9:396,10:396,11:900,12:2376,13:2376,20:2376,21:4752,22:8100,30:8100,31:18000,32:20480,40:32768,41:32768,42:34816,50:110400,51:184320,52:184320,60:696320,61:696320,62:696320};
 function withReorder(description,depth){
  const src=ArrayBuffer.isView(description)?new Uint8Array(description.buffer,description.byteOffset,description.byteLength):new Uint8Array(description);
  if(!(depth>0&&depth<=16)||src[0]!==1||(src[5]&31)!==1)return null;
  const size=src[6]<<8|src[7],bits=[];
  if(!size||8+size>src.length||(src[8]&31)!==7)return null;
  for(let i=8,zeros=0;i<8+size;i++){
   if(zeros>=2&&src[i]===3){zeros=0;continue}
   for(let b=7;b>=0;b--)bits.push(src[i]>>b&1);
   zeros=src[i]?0:zeros+1;
  }
  let p=8;
  const u=n=>{let x=0;while(n--){if(p>=bits.length)throw Error('SPS');x=x*2+bits[p++]}return x};
  const ue=()=>{let n=0;while(!u(1))if(++n>31)throw Error('SPS');return 2**n-1+u(n)};
  const se=()=>{const k=ue();return k%2?(k+1)/2:-k/2};
  const hrd=()=>{const n=ue()+1;u(8);for(let i=0;i<n;i++){ue();ue();u(1)}u(20)};
  let head,mbs,refs;
  try{
   const profile=u(8),flags=u(8);let level=u(8);
   if(level===11&&flags&16&&[66,77,88].includes(profile))level=9;
   ue();
   if([100,110,122,244,44,83,86,118,128,138,139,134,135].includes(profile)){
    const chroma=ue();if(chroma===3)u(1);
    ue();ue();u(1);
    if(u(1))for(let i=0;i<(chroma===3?12:8);i++)if(u(1)){
     let last=8,next=8;
     for(let j=0;j<(i<6?16:64);j++){if(next)next=(last+se()+256)%256;last=next||last}
    }
   }
   ue();
   const poc=ue();
   if(poc===0)ue();else if(poc===1){u(1);se();se();for(let n=ue();n>0;n--)se()}
   refs=ue();u(1);
   mbs=(ue()+1)*(ue()+1);
   if(!u(1)){mbs*=2;u(1)}
   u(1);if(u(1)){ue();ue();ue();ue()}
   const start=p;
   if(u(1)){
    if(u(1)&&u(8)===255)u(32);
    if(u(1))u(1);
    if(u(1)){u(4);if(u(1))u(24)}
    if(u(1)){ue();ue()}
    if(u(1))u(65);
    const nal=u(1);if(nal)hrd();
    const vcl=u(1);if(vcl)hrd();
    if(nal||vcl)u(1);
    u(1);
    if(u(1))return null;
    head=bits.slice(0,p-1);
   }else head=[...bits.slice(0,start),1,0,0,0,0,0,0,0,0];
   mbs=dpbMbs[level]/mbs;
  }catch{return null}
  const buffer=Math.min(16,Math.floor(mbs));
  if(!(buffer>=Math.max(depth,refs)))return null;
  const put=x=>{const b=(x+1).toString(2);for(const c of '0'.repeat(b.length-1)+b)head.push(+c)};
  head.push(1,1);[2,1,15,15,depth,buffer].forEach(put);
  head.push(1);while(head.length%8)head.push(0);
  const sps=[];
  for(let i=0,zeros=0;i<head.length;i+=8){
   const b=head.slice(i,i+8).reduce((x,y)=>x*2+y,0);
   if(zeros>=2&&b<=3){sps.push(3);zeros=0}
   sps.push(b);zeros=b?0:zeros+1;
  }
  return new Uint8Array([...src.subarray(0,6),sps.length>>8,sps.length&255,...sps,...src.subarray(8+size)]);
 }
 async function open(file,w,h){
  if(!window.VideoDecoder||!window.Mediabunny)throw Error('この環境ではフレーム単位の復号を利用できません。');
  const {Input,BlobSource,ALL_FORMATS,CanvasSink,EncodedPacketSink}=window.Mediabunny;
  const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
  try{
   const track=await input.getPrimaryVideoTrack();
   if(!track||!await track.canDecode())throw Error('この動画の形式をフレーム単位で復号できません。');
   const packets=new EncodedPacketSink(track),list=[],order=[];
   for await(const packet of packets.packets(undefined,undefined,{metadataOnly:true})){
    const pts=us(packet.timestamp);
    order.push(pts);
    if(pts<0)continue;
    list.push({pts,duration:us(packet.duration)});
   }
   list.sort((a,b)=>a.pts-b.pts);
   if(!list.length)throw issue();
   list.forEach((r,i)=>{
    if(!Number.isSafeInteger(r.pts)||(i&&r.pts<=list[i-1].pts))throw issue();
    r.index=i;
   });
   const config=await track.getDecoderConfig();
   if(config?.description&&/^avc[13]\./.test(config.codec)){
    const description=withReorder(config.description,reorderDepth(order));
    if(description)track.getDecoderConfig=async()=>({...config,description});
   }
   const atTime=t=>Math.max(0,lower(list,Math.round(t*1000)+1)-1);
   // t から d ミリ秒動かした時刻に最も近いフレーム。0.1秒より間隔の長い動画でも、少なくとも1つ動かす。
   const shift=(t,d)=>{
    const i=atTime(t),goal=Math.round((t+d)*1000);
    let j=atTime(t+d);
    if(list[j+1]&&list[j+1].pts-goal<goal-list[j].pts)j++;
    return Math.max(0,Math.min(list.length-1,j===i?i+Math.sign(d):j));
   };
   const range=(a,b)=>[lower(list,Math.round(a*1000)),lower(list,Math.round(b*1000))];
   function verify(decoded,index){
    const meta=list[index];
    if(!decoded||!meta||Math.abs(us(decoded.timestamp)-meta.pts)>1||
     decoded.canvas.width!==w||decoded.canvas.height!==h)throw issue();
    return {meta,canvas:decoded.canvas};
   }
   // 表示時刻はマイクロ秒未満を丸めているため、少し後の時刻で取り出す。最後のフレームも同じ。
   const inFrame=i=>(list[i].pts+Math.min(5,Math.max(0,(list[i+1]?.pts??Infinity)-list[i].pts-1)))/1e6;
   async function get(i){
    const sink=new CanvasSink(track);
    return verify(await sink.getCanvas(inFrame(i)),i);
   }
   // every フレームごとに1枚を渡す。間のフレームも復号して時刻を照合し、番号のずれを防ぐ。
   async function* decode(from,to,every=1){
    if(from>=to)return;
    const sink=new CanvasSink(track,{poolSize:2});
    let i=from;
    const end=to===list.length?Infinity:(list[to].pts-.5)/1e6;
    for await(const item of sink.canvases(inFrame(from),end)){
     if(i>=to)throw issue();
     const checked=verify(item,i);
     if((i++-from)%every===0)yield checked;
    }
    if(i!==to)throw issue();
   }
   await get(0);
   return {list,get,atTime,shift,range,decode,close:()=>input.dispose()};
  }catch(e){input.dispose();throw e}
 }
 window.GazeFrames={open,reorderDepth,withReorder};
})();
