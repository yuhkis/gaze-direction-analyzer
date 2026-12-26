'use strict';
// 復号器に渡す設定の補完と、フレームの照合を合成データで確かめる。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'frames.js'),'utf8');
function load(extra={}){
 const env={...extra};env.window=env;vm.createContext(env);vm.runInContext(source,env);return env.GazeFrames;
}
const {reorderDepth,withReorder}=load();
const bytes=h=>new Uint8Array(Buffer.from(h,'hex')),hex=a=>Buffer.from(a).toString('hex');

// SPSの検査用。アプリの読み取り処理とは別に、末尾の並べ替え情報だけを読む。
function tail(avcC){
 const n=avcC[6]<<8|avcC[7],nal=[...avcC.slice(8,8+n)];
 const raw=Buffer.from(hex(Uint8Array.from(nal)).replace(/../g,x=>x+' ').replace(/00 00 03 /g,'00 00 ').replaceAll(' ',''),'hex');
 return [...raw].map(b=>b.toString(2).padStart(8,'0')).join('').replace(/10*$/,'');
}
const golomb=x=>{const b=(x+1).toString(2);return '0'.repeat(b.length-1)+b};
const restriction=(depth,buffer)=>'11'+[2,1,15,15,depth,buffer].map(golomb).join('');

// 顔や音声を含まない合成映像のヘッダー(avcC)。
const samples={
 none:'0164001fffe1000b2764001fac565014016e4001000428ee3cb0fdf8f800',            // VUIなし、High 3.1、1280x720
 hd:'01640028ffe1000c27640028ac56501e0089f95001000428ee3cb0fdf8f800',            // VUIなし、High 4.0、1920x1080
 vui:'0164001fffe1001d6764001facc85014016ec05a810100a00000030020000006008000000001000668ebe3cb22c0fdf8f800', // VUIあり、記載なし、開始符号の回避バイトを含む
 filled:'0164001fffe100186764001facd9405005bb011000003e90000ea600f183196001000668ebe3cb22c0fdf8f800', // 記載済み
};

test('display order gives the exact reorder depth',()=>{
 assert.equal(reorderDepth([0,1,2,3]),0);
 assert.equal(reorderDepth([0,2,1,4,3]),1);
 assert.equal(reorderDepth([0,4,2,1,3,8,6,5,7]),2);
 assert.equal(reorderDepth([0,8,4,2,1,3,6,5,7]),3);
 assert.equal(reorderDepth([-20,20,0,60,40]),1,'表示しない負の時刻も並べ替えに数える');
 assert.equal(reorderDepth([]),0);
});

test('a missing reorder limit is appended and the rest of the header is kept',()=>{
 for(const [name,depth,buffer] of [['none',1,5],['none',2,5],['hd',2,4],['vui',2,5]]){
  const src=bytes(samples[name]),before=hex(src),out=withReorder(src,depth);
  assert.ok(out,name);assert.equal(hex(src),before,'元の設定は変えない');
  const a=tail(src),b=tail(out);
  assert.ok(b.endsWith(restriction(depth,buffer)),name+' '+b);
  const kept=b.slice(0,-restriction(depth,buffer).length);
  assert.equal(kept,name==='vui'?a.slice(0,-1):a.slice(0,-1)+'1'+'0'.repeat(8),name);
  const n=src[6]<<8|src[7],m=out[6]<<8|out[7];
  assert.equal(hex(out.slice(8+m)),hex(src.slice(8+n)),'PPS以降');
  assert.equal(hex(out.slice(0,6)),hex(src.slice(0,6)));
  assert.doesNotMatch(hex(out.slice(8,8+m)).replace(/../g,x=>x+' '),/00 00 0[0-2] /,'開始符号と紛れない');
  assert.equal(withReorder(out,depth),null,'二重に補わない');
 }
});

test('headers that need no change or cannot be read are left alone',()=>{
 assert.equal(withReorder(bytes(samples.filled),2),null);
 for(const depth of [0,-1,17,NaN])assert.equal(withReorder(bytes(samples.none),depth),null);
 assert.equal(withReorder(bytes(samples.none),6),null,'規格の上限を超える枚数');
 for(const h of ['','01','0164001fffe2000b2764001fac565014016e40','0164001fffe100ff2764001fac56','0164001fffe100032764001f','0264001fffe1000b2764001fac565014016e40'])assert.equal(withReorder(bytes(h),1),null,h);
 const view=new Uint8Array([9,9,...bytes(samples.none)]).subarray(2);
 assert.equal(hex(withReorder(view,1)),hex(withReorder(bytes(samples.none).buffer,1)));
});

// 復号の代用品。設定に枚数がなければ、先頭の並べ替えの1枚を落とす。
function fake(order,{codec='avc1.64001f',description=bytes(samples.none),drops=false}={}){
 const shown=[...order].sort((a,b)=>a-b),seen=[];
 const track={canDecode:async()=>true,getDecoderConfig:async()=>({codec,description,codedWidth:1280})};
 const frames=async()=>{
  const c=await track.getDecoderConfig();seen.push(c);
  const ok=!drops&&(!/^avc/.test(codec)||tail(c.description).endsWith(restriction(1,5)));
  return ok?shown:shown.filter((_,i)=>i!==1);
 };
 const canvas={width:1280,height:720};
 class CanvasSink{
  async getCanvas(t){const f=(await frames()).filter(x=>x<=t);return f.length?{timestamp:f.at(-1),canvas}:null}
  async*canvases(a,b){const f=await frames(),from=f.findLastIndex(x=>x<=a);for(const x of f.slice(from))if(x<b)yield {timestamp:x,canvas}}
 }
 class EncodedPacketSink{async*packets(){for(const timestamp of order)yield {timestamp,duration:1/30}}}
 class Input{async getPrimaryVideoTrack(){return track}dispose(){}}
 return {seen,api:load({VideoDecoder:class{},Mediabunny:{Input,BlobSource:class{},ALL_FORMATS:[],CanvasSink,EncodedPacketSink}})};
}
const ntsc=[0,2,1,4,3,6,5].map(i=>i*1001/30000);

test('every frame is read once when the reorder limit is supplied',async()=>{
 const {api,seen}=fake(ntsc),t=await api.open(null,1280,720),got=[];
 for await(const x of t.decode(0,t.list.length))got.push(x.meta.index);
 assert.deepEqual(got,[0,1,2,3,4,5,6]);
 for(let i=0;i<7;i++)assert.equal((await t.get(i)).meta.index,i,'最後のフレームも個別に開ける');
 assert.ok(seen.every(c=>c.codedWidth===1280&&c.codec==='avc1.64001f'));
});

test('every Nth frame is taken from the start of the range and all frames are still checked',async()=>{
 const t=await fake(ntsc).api.open(null,1280,720);
 const read=async(...range)=>{const got=[];for await(const x of t.decode(...range))got.push(x.meta.index);return got};
 assert.deepEqual(await read(0,7,2),[0,2,4,6]);
 assert.deepEqual(await read(1,7,3),[1,4]);
 assert.deepEqual(await read(2,5,1),[2,3,4]);
 assert.deepEqual(await read(0,7,100),[0]);
 // 飛ばすフレームが欠けていても、番号をずらさずに止まる。
 const broken=await fake(ntsc,{drops:true}).api.open(null,1280,720);
 await assert.rejects(async()=>{for await(const _ of broken.decode(0,7,2));},/対応を確認できません/);
});

test('other codecs keep their configuration',async()=>{
 const {api,seen}=fake(ntsc,{codec:'hvc1.1.6.L93.B0',description:bytes('01')});
 await api.open(null,1280,720);
 assert.ok(seen.length&&seen.every(c=>hex(c.description)==='01'));
});

test('a frame that is still missing stops the reading instead of shifting the numbers',async()=>{
 const {api}=fake(ntsc,{drops:true}),t=await api.open(null,1280,720),got=[];
 await assert.rejects(async()=>{for await(const x of t.decode(0,t.list.length))got.push(x.meta.index)},/対応を確認できません/);
 assert.deepEqual(got,[0]);
 await assert.rejects(t.get(1),/対応を確認できません/);
});

test('the 0.1-second buttons choose the nearest frame and do not fall behind',async()=>{
 const make=async(n,step)=>(await fake(Array.from({length:n},(_,i)=>i*step)).api.open(null,1280,720));
 const t=await make(300,1001/30000),at=i=>t.list[i].pts/1000;
 let i=t.atTime(2700);const from=i;
 for(let k=0;k<10;k++)i=t.shift(at(i),100);
 assert.ok(Math.abs(at(i)-at(from)-1000)<17,'10回で1秒');
 for(let k=0;k<10;k++)i=t.shift(at(i),-100);
 assert.equal(i,from,'戻すと同じフレーム');
 assert.equal(t.shift(0,-100),0);assert.equal(t.shift(at(299),100),299);
 const slow=await make(5,.25);
 assert.deepEqual([slow.shift(500,100),slow.shift(500,-100)],[3,1],'間隔の長い動画でも1つ動く');
});
