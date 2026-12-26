'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {detect,directionSummary,fixations}=require('./blink.js');
const on={radius:3,minMs:200,yaw:true,pitch:true,gap:true,blink:true};
const settings={close:10,reopen:15,maxMs:null};
const FRAME=33.333;

// 実際の行と同じ列番号に、必要な値だけを置く。
function row(i,{x=0,y=0,open=30,yaw=0,pitch=0,label='前',t=i*FRAME}={}){
 const r=new Array(60).fill(null);
 Object.assign(r,{0:t,1:label,5:x,6:y,23:open,29:open,35:i,36:Math.round(t*1000),37:33333,38:'フレーム',52:yaw,53:pitch,54:0,55:yaw,56:pitch,57:0});
 return r;
}
const make=(n,f)=>Array.from({length:n},(_,i)=>row(i,f(i)));
function run(rows,options={},usable=true){
 const events=detect(rows,settings);
 return fixations(rows,events,directionSummary(rows,events,usable?settings:null),options&&{...on,...options},usable);
}
const spans=f=>f.list.map(e=>[e.i0,e.i1]);

test('a steady gaze is one interval and a jump separates two',()=>{
 const f=run(make(60,i=>({x:i<30?10:-10,y:i%2?.5:-.5,label:i<30?'左':'右'})));
 assert.deepEqual(spans(f),[[0,29],[30,59]]);
 assert.equal(f.list[0].duration,999.99);
 assert.deepEqual(f.list.map(e=>e.direction),['左','右']);
 assert.ok(Math.abs(f.list[0].x-10)<1e-9&&Math.abs(f.list[0].spread-.5)<1e-9);
 assert.deepEqual(f.list.map(e=>e.edge),['開始前を未確認','終了後を未確認']);
 assert.equal(f.kept,60);
});
test('continuous movement and stops shorter than the minimum are not intervals',()=>{
 assert.equal(run(make(60,i=>({x:i*2}))).list.length,0);
 const step=make(60,i=>({x:20*Math.floor(i/5)}));
 assert.equal(run(step).list.length,0);
 assert.equal(run(step,{minMs:160}).list.length,12);
});
test('head corrections act on their own axis only',()=>{
 // 見る先を変えずに頭が±10°回ると、変位は頭と逆向きに15%×sinだけ動く。
 const swing=i=>10*Math.sin(i/9),moved=a=>-15*Math.sin(a*Math.PI/180);
 const side=make(120,i=>({x:moved(swing(i)),yaw:swing(i)})),up=make(120,i=>({y:moved(swing(i)),pitch:swing(i)}));
 for(const [rows,key,other] of [[side,'yaw','pitch'],[up,'pitch','yaw']]){
  const f=run(rows,{radius:1,[other]:false});
  assert.deepEqual(spans(f),[[0,119]]);
  assert.ok(f.list[0].spread<1e-9);
  assert.ok(run(rows,{radius:1,[key]:false}).list.length!==1);
 }
 assert.ok(Math.abs(run(side).list[0].yawRange-20)<.1);
});
test('the correction is relative to the pose at registration',()=>{
 const rows=make(20,()=>({x:4,yaw:12}));
 for(const r of rows)r[55]=0;
 assert.ok(Math.abs(run(rows).list[0].x-4)<1e-9);
});
test('short excursions are bridged only when selected and only up to 100 ms',()=>{
 const rows=k=>make(40,i=>({x:i>=20&&i<20+k?12:0}));
 assert.deepEqual(spans(run(rows(2))),[[0,39]]);
 assert.equal(run(rows(2)).list[0].bridged,2);
 assert.deepEqual(run(rows(2)).details[20].slice(1,4),[1,1,1]);
 assert.deepEqual(spans(run(rows(2),{gap:false})),[[0,19],[22,39]]);
 assert.deepEqual(spans(run(rows(4))),[[0,19],[24,39]]);
});
test('blinks are bridged only when selected, short and followed by the same position',()=>{
 const rows=(k,after=0)=>make(60,i=>({open:i>=20&&i<20+k?5:30,x:i>=20+k?after:0}));
 assert.deepEqual(spans(run(rows(6))),[[0,59]]);
 assert.deepEqual(spans(run(rows(6),{blink:false})),[[0,19],[26,59]]);
 assert.deepEqual(spans(run(rows(6,10))),[[0,19],[26,59]]);
 assert.deepEqual(spans(run(rows(13))),[[0,19],[33,59]]);
 assert.equal(run(rows(6)).kept,54);
 assert.equal(run(rows(6),{blink:false}).details[22][1],null);
});
test('every correction value is adjustable, and the previous fixed values are the defaults',()=>{
 const fixed={gapMs:100,blinkMs:400,shiftPct:15,splitMs:100};
 const turning=i=>10*Math.sin(i/9),turned=make(120,i=>({x:-15*Math.sin(turning(i)*Math.PI/180)+(i%40===20?12:0),yaw:turning(i),open:i%50>=30&&i%50<33?3:30}));
 assert.ok(run(turned).list.length>0);
 assert.deepEqual(run(turned),run(turned,fixed));
 // 短い乱れ: 2フレーム(約67 ms)は100 msならつなぎ、60 msでは切る。
 const jump=make(40,i=>({x:i>=20&&i<22?12:0}));
 assert.equal(run(jump).list.length,1);assert.equal(run(jump,{gapMs:60}).list.length,2);
 // 瞬目: 6フレーム(約200 ms)は150 msまでなら切る。
 const blinkRows=make(60,i=>({open:i>=25&&i<31?3:30}));
 assert.equal(run(blinkRows).list.length,1);assert.equal(run(blinkRows,{blinkMs:150}).list.length,2);
 // 頭の回転の係数: 変位をちょうど打ち消す値のときだけ、中心からのばらつきがなくなる。
 const swing=make(120,i=>({x:-20*Math.sin(turning(i)*Math.PI/180),yaw:turning(i)}));
 assert.ok(run(swing,{radius:1,shiftPct:20}).list[0].spread<1e-9);assert.ok(run(swing,{radius:1}).list[0].spread>.1);
 // 時刻の途切れ: 80 msの空きは、初期値ではつながり、50 msでは区間を分ける。
 const late=Array.from({length:40},(_,i)=>row(i,{t:i*FRAME+(i>=20?47:0)}));
 assert.equal(run(late).list.length,1);
 assert.deepEqual(spans(fixations(late,[],directionSummary(late,[],settings),{...on,splitMs:50})),[[0,19],[20,39]]);
});
test('values are checked only for corrections in use',()=>{
 const rows=make(40,()=>({}));
 for(const [flag,value] of [['gap','gapMs'],['blink','blinkMs']]){
  assert.equal(run(rows,{[value]:NaN}).state,'不可');
  assert.equal(run(rows,{[value]:NaN,[flag]:false}).state,'あり');
 }
 assert.equal(run(rows,{shiftPct:NaN,yaw:false}).state,'不可');
 assert.equal(run(rows,{shiftPct:NaN,yaw:false,pitch:false}).state,'あり');
 assert.equal(run(rows,{splitMs:NaN}).state,'不可');
});
test('held rows, missing head angles and time gaps end an interval',()=>{
 const held=make(40,i=>i===20?{label:'保留'}:{});
 assert.deepEqual(spans(run(held)),[[0,19],[21,39]]);
 const pose=make(40,()=>({}));pose[20][52]=pose[20][55]=null;
 assert.deepEqual(spans(run(pose)),[[0,19],[21,39]]);
 assert.deepEqual(spans(run(pose,{yaw:false})),[[0,39]]);
 const gap=make(40,i=>({t:i*FRAME+(i>=20?200:0)}));
 assert.deepEqual(spans(run(gap)),[[0,19],[20,39]]);
});
test('off and unusable states keep the row count and column layout',()=>{
 const rows=make(12,()=>({}));
 for(const [f,state] of [[run(rows,null),'なし'],[run(rows,{},false),'不可'],[run(rows,{radius:NaN}),'不可'],[run(rows),'あり']]){
  assert.equal(f.state,state);
  assert.equal(f.details.length,12);
  assert.ok(f.details.every(d=>d.length===f.fields.length&&d[0]===state));
  assert.equal(f.list.length,state==='あり'?1:0);
 }
 assert.equal(run(rows,null).suffix,'');
 assert.equal(run(rows,{yaw:false}).suffix,'_fix3pct200ms_pitch-gap-blink');
});
test('fixed-interval sampling uses the interval as the row duration',()=>{
 const rows=make(20,i=>({t:i*50}));
 for(const r of rows){r[12]=50;r[35]=r[36]=r[37]=null;r[38]='時間間隔'}
 assert.equal(run(rows).list[0].duration,1000);
});
test('every second frame gives the same intervals as every frame',()=>{
 const all=make(60,i=>({x:i<30?10:-10,label:i<30?'左':'右'})),half=all.filter((_,i)=>i%2===0).map(r=>Object.assign([...r],{60:2}));
 const a=run(all),b=run(half);
 assert.deepEqual(spans(b),[[0,14],[15,29]]);
 assert.deepEqual(b.list.map(e=>[Math.round(e.start),Math.round(e.end)]),a.list.map(e=>[Math.round(e.start),Math.round(e.end)]));
});
