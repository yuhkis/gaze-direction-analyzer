'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {detect,compareInterval,compareThreshold} = require('./blink.js');
const row = (t,a,b=a,step=100) => {
  const m = [];
  m[0]=t; m[12]=step; m[23]=a; m[29]=b;
  return m;
};
const rows = (...values) => values.map((v,i) => row(100*i,...[v].flat()));
const kinds = list => detect(list).map(x => x.kind);
test('browser bundle', () => {
  let env={window:{}};
  vm.runInNewContext(fs.readFileSync(require.resolve('./blink.js'),'utf8'),env);
  assert.equal(env.window.GazeBlink.detect(rows(19,9,16))[0].kind,'blink');
  assert.equal(typeof env.window.GazeBlink.compareThreshold,'function');
});
test('empty and open', () => {
  assert.deepEqual(detect([]),[]);
  assert.deepEqual(detect(rows(20,20,19,11,20)),[]);
});
test('close and reopen both inclusive', () => {
  const r = rows(15,10,15);
  r.forEach(Object.freeze); Object.freeze(r);
  assert.deepEqual(detect(r),[{kind:'blink',start:100,end:200,duration:100,minTime:100,min:10,reason:'',i0:1,i1:1}]);
});
test('hysteresis on both eyes, reopening excluded', () => {
  const r = rows(19,13,[9,11],[9,7],[4,3],[15,13],16);
  assert.deepEqual(detect(r),[{kind:'blink',start:300,end:600,duration:300,minTime:400,min:3.5,reason:'',i0:3,i1:5}]);
});
test('an asymmetric closing alone does not count', () => {
  assert.deepEqual(detect(rows(15,[5,13],[12,3],16)),[]);
});
test('duration boundary and earliest minimum', () => {
  const r = rows(20,9,9,9,9,20,9,9,9,9,9,20);
  assert.deepEqual(kinds(r),['blink','long']);
  assert.equal(detect(r)[0].minTime,100);
  assert.equal(detect(r)[1].duration,500);
  assert.deepEqual(detect(r,{maxMs:500}).map(x=>x.kind),['blink','blink']);
});
test('only explicit null disables duration classification, preserving duration and uncertainty', () => {
  const data=rows(9,20,9,20,9,9,9,9,9,20,9);
  assert.deepEqual(detect(data,{maxMs:undefined}),detect(data));
  assert.deepEqual(detect(data,{maxMs:null}).map(e=>[e.kind,e.duration]),[
    ['uncertain',null],['closed',100],['closed',500],['uncertain',null]
  ]);
  for(const maxMs of [false,'',NaN,Infinity,-10]) assert.throws(()=>detect(data,{maxMs}),RangeError);
});
test('threshold comparison keeps event references and ignores duration categories', () => {
  const data=rows(7,20,11,20,11,9,9,9,9,20,8,20,12,20,10);
  const cfg=Object.freeze({close:12,reopen:15,maxMs:400});
  const events=detect(data,cfg);
  events.forEach(Object.freeze);Object.freeze(events);
  const diff=compareThreshold(data,events,cfg);
  assert.equal(events[2].kind,'long');
  assert.deepEqual(diff,{added:[events[1],events[4]],removed:[],changed:[events[2]],baselineCount:2});
  assert.equal(diff.added[0],events[1]);
  assert.equal(diff.changed[0],events[2]);
});
test('lower threshold reports removed baseline intervals, preserving reopen setting', () => {
  const data=rows(20,9,20,9,7,16,7,20,9,20);
  const cfg={close:8,reopen:18,maxMs:null};
  const events=detect(data,cfg), diff=compareThreshold(data,events,cfg);
  assert.deepEqual(diff.removed.map(e=>[e.i0,e.kind]),[[1,'closed'],[8,'closed']]);
  assert.equal(diff.baselineCount,3);
  assert.deepEqual(diff.changed,[events[0]]);
  assert.deepEqual(diff.added,[]);
  assert.deepEqual(compareThreshold(data,events,cfg,8),{added:[],removed:[],changed:[],baselineCount:1});
});
test('threshold comparison detects an end change on overlapping rows and excludes pending intervals', () => {
  const data=rows(8,20,8,13,20,8);
  const events=detect(data);
  const shorter={...events[1],end:300,duration:100,i1:2};
  assert.deepEqual(compareThreshold(data,[events[0],shorter,events[2]]),
    {added:[],removed:[],changed:[shorter],baselineCount:1});
});
test('unknown opening before start, no duration', () => {
  const [event] = detect(rows(12,9,7,16));
  assert.equal(event.kind,'uncertain'); assert.equal(event.end,300);
  assert.equal(event.duration,null); assert.match(event.reason,/解析開始/);
});
test('right truncation', () => {
  const [event] = detect(rows(20,10,2,7,12,12,12));
  assert.equal(event.kind,'uncertain'); assert.equal(event.end,null);
  assert.equal(event.duration,null); assert.equal(event.i1,6);
});
test('missing opening in left or right eye splits event', () => {
  for(const eye of [23,29]) for(const bad of [null,' ','',undefined,NaN,Infinity,-2]) {
    const r = rows(20,7,8,6,19,10,16);r[2][eye]=bad;
    assert.deepEqual(kinds(r),['uncertain','uncertain','blink']);
    const [a,b] = detect(r);
    assert.equal(a.end,null);assert.equal(a.i1,1);assert.equal(b.i0,3);
  }
});
test('retained direction pending overrides valid coordinates', () => {
  const r = rows(20,7,4,7,19);r[2][1]='保留';
  assert.deepEqual(kinds(r),['uncertain','uncertain']);
});
test('missing, non-monotone or duplicate timestamps', () => {
  for (const t of [null, '', 100, 50, 300]) {
    const r = rows(20,9,6,16);
    r[2][0]=t;r[3][0]=Number(t)+100;
    assert.ok(kinds(r).every(x=>x==='uncertain'));
    assert.equal(detect(r)[0].end,null);
  }
});
test('no step column and gap', () => {
  const r=rows(20,9,6,16);
  r.forEach((r,i)=>{delete r[12];if(i>1)r[0]+=100});
  assert.deepEqual(kinds(r),['uncertain','uncertain']);
});
test('invalid options', () => {
  for (const args of [{close:-1},{reopen:10},{reopen:1},{close:NaN},{maxMs:0}])
    assert.throws(()=>detect([],args),RangeError);
});
test('zero opening CSV values', () => {
  assert.deepEqual(kinds(rows('20','0','20')),['blink']);
});
function nativeData(pts,values){
 return pts.map((t,i)=>{
  const r=row(t,values[i]);r[12]=null;r[13]=0;r[14]=pts.at(-1)+35;
  r[35]=i;r[36]=Math.round(t*1000);r[37]=i+1===pts.length?35000:Math.round((pts[i+1]-t)*1000);r[38]='フレーム';
  return r
 });
}
test('frame timing follows PTS with variable durations',()=>{
 const data=nativeData([0,35.17,64.708,128.534,160.200],[20,8,5,8,17]);
 const [e]=detect(data);assert.equal(e.duration,125.03);assert.equal(e.kind,'blink')
});
test('large gap or skipped index cannot confirm a blink',()=>{
 const data=nativeData([0,33.57,67.14,200],[19,9,8,19]);
 assert.equal(detect(data)[0].kind,'uncertain');assert.equal(compareInterval(data,detect(data),{}),null);
 data[2][35]=3;assert(detect(data).every(e=>e.kind==='uncertain'));
});
test('100 ms samples can skip a closed frame',()=>{
 const data=nativeData([0,33.57,67.14,100.71,134.28,167.85,201.42,234.99,268.56,302.13],[20,7,17,19,20,6,19,20,20,20]);
 const events=detect(data),comp=compareInterval(data,events,{});
 assert.deepEqual(comp.missed,[events[0]]);assert.equal(comp.count,1);assert.equal(comp.steps,4)
});
test('100 ms comparison includes long closures only when duration classification is off',()=>{
  const values=[20,7,20,7,7,7,7,7,7,7,7,7,7,20,20,7];
  const data=nativeData(values.map((_,i)=>i*50),values);
  for (const maxMs of [null,400,undefined]) {
    const cfg={maxMs}, events=detect(data,cfg);
    const comp=compareInterval(data,events,cfg);
    assert.deepEqual(comp.missed,[events[0]]);
    assert.equal(comp.count,maxMs===null?1:0);
  }
});

const {directionSummary}=require('./blink.js');
const measured=(...values)=>rows(...values).map(r=>{r[1]='下';return r});
const cfg={close:10,reopen:15,maxMs:null};
const summaryFor=(input,options=cfg)=>directionSummary(input,detect(input,options),options);
test('CSV keeps source values, includes onset and excludes reopening from the candidate',()=>{
 const input=measured(20,10,[13,16],15);
 input[2][1]='前';
 input.forEach(Object.freeze);Object.freeze(input);
 const out=summaryFor(input);
 assert.equal(input[1][1],'下');
 assert.deepEqual(out.details,[
  [0,1,'下','',10,15],[1,0,null,'閉眼候補',10,15],
  [1,0,null,'閉眼候補',10,15],[0,1,'下','',10,15]
 ]);
 assert.equal(out.closed,2);assert.equal(out.included,2);
 assert.deepEqual(out.byDirection.get('下'),{all:3,kept:2});
 assert.deepEqual(out.byDirection.get('前'),{all:1,kept:0});
});
test('CSV reclassifies by threshold without dropping samples, including nonzero frame numbers',()=>{
 const r=measured(22,[11,9],18,23,[11,19],[6,12],24);
 r.forEach((x,i)=>{x[35]=50+i;x[38]='フレーム';x[0]=(i+50)*40;x[12]=null});
 const a=summaryFor(r), b=summaryFor(r,{...cfg,close:12});
 assert.equal(a.included,7);assert.equal(b.included,5);
 assert.deepEqual(b.details.map(d=>d[0]),[0,1,0,0,0,1,0]);
 assert.deepEqual(b.details[1].slice(-2),[12,15]);
});
test('CSV excludes both long and short candidates regardless of optional time classification',()=>{
 const r=measured(28,4,25,4,4,4,4,4,25);
 const out=summaryFor(r,{...cfg,maxMs:400});
 assert.deepEqual(out.details,summaryFor(r).details);
 assert.equal(out.closed,6);
});
test('uncertain ends, unavailable measurements and held directions are not counted as open',()=>{
 const r=measured(9,25,6,19,20,6,17,18,28,5);
 r[3][1]='保留';r[6][23]=null;
 const {details}=summaryFor(r);
 assert.deepEqual(details.map(d=>d[0]),[null,0,null,null,0,null,null,0,0,null]);
 assert.deepEqual(details.map(d=>d[1]),[0,1,0,0,1,0,0,1,1,0]);
 assert.equal(details[3][3],'推定保留');assert.equal(details[6][3],'開度欠測');
 assert.equal(details[9][3],'閉眼区間が未確定');
});
test('invalid or coarse settings never generate a zero closure flag',()=>{
 const r=measured(20,10,20);
 for(const step of [100,200]){
  for(const x of r)x[12]=step;
  const out=directionSummary(r,[],null);
  assert.equal(out.included,0);assert.equal(out.closed,0);
  for(const d of out.details)assert.deepEqual(d,[null,0,null,step>100?'測定間隔が100 ms超':'閉眼条件が無効',null,null]);
 }
});

const {reviewFlags}=require('./blink.js');
// 番号・時刻(ms)・開度から、フレーム単位の1行を作る。
const frame=(i,t,open)=>{const r=new Array(40).fill(null);return Object.assign(r,{0:t,1:'前',13:0,14:1e6,23:open,29:open,35:i,36:Math.round(t*1000),37:10000,38:'フレーム'})};
test('the time gap that separates samples is adjustable and defaults to 100 ms',()=>{
 // 60 msの欠けを1つ含む約30 fpsの列。100 ms以下なので初期値では連続とみなす。
 const at=i=>i*33+(i>5?60:0),data=Array.from({length:12},(_,i)=>frame(i,at(i),i>=4&&i<=7?5:30));
 assert.deepEqual(detect(data),detect(data,{splitMs:100}));
 assert.equal(detect(data)[0].kind,'blink');
  // 閉眼の途中で切れるので、前後どちらの区間も確定しない。
 assert.deepEqual(detect(data,{splitMs:90}).map(e=>e.kind),['uncertain','uncertain']);
 for(const splitMs of [0,-1,NaN])assert.throws(()=>detect(data,{splitMs}),RangeError);
 // 一定間隔の解析では、間隔がこの値を超えると集計しない。
 const coarse=Array.from({length:6},(_,i)=>{const r=frame(i,i*150,30);r[12]=150;r[38]='時間間隔';return r});
 const at100=directionSummary(coarse,[],null),at200=directionSummary(coarse,detect(coarse,{splitMs:200}),{close:10,reopen:15,maxMs:null,splitMs:200});
 assert.equal(at100.details[0][3],'測定間隔が100 ms超');assert.equal(at100.included,0);
 assert.equal(at200.included,6);
 assert.equal(directionSummary(coarse,[],null,120).details[0][3],'測定間隔が120 ms超');
});
test('the comparison interval is adjustable and defaults to 100 ms',()=>{
 const data=Array.from({length:60},(_,i)=>frame(i,i*10,i>=22&&i<=27?5:30));
 const cfg={close:10,reopen:15,maxMs:null},events=detect(data,cfg),every=n=>compareInterval(data,events,cfg,n);
 assert.equal(events.length,1);
 assert.deepEqual(every(100),compareInterval(data,events,cfg));
 assert.deepEqual([every(100).steps,every(100).count,every(100).missed.length],[6,0,1]);
 assert.deepEqual([every(50).steps,every(50).count,every(50).missed.length],[12,1,0]);
 for(const n of [0,NaN])assert.equal(every(n),null);
});
test('review flags report long and never-reopened intervals without changing the result',()=>{
 const rep=(v,n)=>Array(n).fill(v);
 const input=measured(28,4,...rep(13,20),28,4,28,4,...rep(13,5));
 const events=detect(input,cfg);events.forEach(Object.freeze);Object.freeze(events);
 assert.deepEqual(reviewFlags(events),{longMs:1000,long:1,longRows:21,open:1,openRows:6});
 assert.equal(reviewFlags(detect(measured(28,...rep(4,10),28),cfg)).long,0);
 assert.deepEqual(reviewFlags([]),{longMs:1000,long:0,longRows:0,open:0,openRows:0});
});

const {annotations}=require('./blink.js');
// [時刻, 表示時間ms, 対象か, 方向か除外理由] から、行と集計結果を作る。
const elanInput=(list,native=true)=>[list.map(([t,ms],i)=>{const r=frame(i,t,20);r[37]=ms*1000;if(!native){r[12]=100;r[35]=r[37]=null;r[38]='時間間隔'}return r}),
 {details:list.map(([,,kept,name])=>[kept?0:1,kept,kept?name:null,kept?'':name,10,15])}];
test('ELAN annotations are whole milliseconds, contiguous and merged only while the value lasts',()=>{
 const [r,a]=elanInput([[0,33.567,1,'前'],[33.567,33.567,1,'前'],[67.134,33.567,0,'閉眼候補'],[100.701,33.567,0,'閉眼候補'],[134.268,33.567,1,'左'],[167.835,33.567,1,'前']]);
 r.forEach(Object.freeze);
 assert.deepEqual(annotations(r,a),[[0,67,'前'],[67,134,'閉眼候補'],[134,168,'左'],[168,201,'前']]);
 const each=annotations(r,a,false);
 assert.deepEqual(each,[[0,34,'前'],[34,67,'前'],[67,101,'閉眼候補'],[101,134,'閉眼候補'],[134,168,'左'],[168,201,'前']]);
 const total=list=>list.reduce((s,[from,to,name])=>({...s,[name]:(s[name]??0)+to-from}),{});
 assert.deepEqual(total(each),total(annotations(r,a)),'まとめても方向ごとの合計時間は変わらない');
});
test('ELAN annotations stop at time gaps and at the end of the analysed range',()=>{
 const [r,a]=elanInput([[0,40,1,'前'],[40,40,1,'前'],[400,40,1,'前'],[440,0,1,'前']]);
 assert.deepEqual(annotations(r,a),[[0,80,'前'],[400,480,'前']]);
 assert.deepEqual(annotations(r,a,true,500),[[0,480,'前']]);
 r.forEach(x=>{x[14]=450});
 assert.deepEqual(annotations(r,a).at(-1),[400,450,'前']);
 r[2][35]=7;r[3][35]=8;r[2][0]=80;r[3][0]=120;
 assert.deepEqual(annotations(r,a),[[0,80,'前'],[80,160,'前']],'番号が飛んだ所ではまとめない');
});
test('ELAN annotations at a fixed interval use the interval and the requested end',()=>{
 const [r,a]=elanInput([[0,0,1,'前'],[100,0,1,'前'],[200,0,0,'推定保留']],false);
 assert.deepEqual(annotations(r,a),[[0,200,'前'],[200,300,'推定保留']]);
 r.forEach(x=>{x[14]=283});
 assert.deepEqual(annotations(r,a,false),[[0,100,'前'],[100,200,'前'],[200,283,'推定保留']]);
 assert.deepEqual(annotations([],{details:[]}),[]);
});
// 60番の列は、何フレームごとに解析したか。
const everyN=(n,every,ms,open,label=()=>'前')=>Array.from({length:n},(_,i)=>{const r=frame(i*every,i*every*ms,open(i));r[1]=label(i);r[37]=ms*1000;r[60]=every;return r});
test('rows spaced exactly as requested are continuous, even just above 100 ms',()=>{
 const ntsc=1001/30,closed=i=>i>=4&&i<=6?5:30,settings={close:10,reopen:15,maxMs:null};
 // 29.97 fpsの3フレームは100.1 ms。
 for(const [every,duration] of [[2,200.2],[3,300.3],[5,500.5]]){
  const data=everyN(12,every,ntsc,closed),events=detect(data,settings);
  assert.deepEqual(events.map(e=>[e.kind,e.i0,e.i1,e.duration]),[['closed',4,6,duration]]);
  const out=directionSummary(data,events,settings);
  assert.deepEqual([out.included,out.closed],[9,3]);
 }
 // 番号が飛んだ所と、時間が大きく空いた所では、指定した間隔でも区切る。
 const skipped=everyN(12,2,ntsc,closed);for(const r of skipped.slice(5))r[35]+=2;
 assert.deepEqual(detect(skipped,settings).map(e=>e.kind),['uncertain','uncertain']);
 const hole=everyN(12,2,ntsc,closed);for(const r of hole.slice(5))r[0]+=200;
 assert.deepEqual(detect(hole,settings).map(e=>e.kind),['uncertain','uncertain']);
 // 全フレームでは、これまでどおり100 msを超えたら区切る。
 for(const every of [1,undefined]){
  const slow=everyN(12,1,100.1,closed);for(const r of slow)r[60]=every;
  assert.ok(detect(slow,settings).every(e=>e.kind==='uncertain'));
 }
 assert.equal(compareInterval(skipped,[],settings),null,'間隔を空けた比較は全フレームの結果だけで行う');
});
test('ELAN annotations at every third frame cover the skipped frames',()=>{
 const data=everyN(4,3,1001/30,()=>30,i=>i<2?'前':'左'),a=directionSummary(data,[],{close:10,reopen:15});
 assert.deepEqual(annotations(data,a),[[0,200,'前'],[200,400,'左']]);
 assert.deepEqual(annotations(data,a,false),[[0,100,'前'],[100,200,'前'],[200,300,'左'],[300,400,'左']]);
 for(const r of data)r[14]=350;
 assert.deepEqual(annotations(data,a).at(-1),[200,350,'左']);
 const one=everyN(1,3,1001/30,()=>30);
 assert.deepEqual(annotations(one,directionSummary(one,[],{close:10,reopen:15})),[[0,100,'前']]);
});
