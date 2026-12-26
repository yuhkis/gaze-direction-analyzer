'use strict';
// 画面のスクリプトを最小限の代用品の上で実行し、特徴点から CSV の行までを確かめる。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=n=>fs.readFileSync(path.join(__dirname,n),'utf8');
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,a+' ≠ '+b);

function load(){
 const nodes=new Map(),initial={radius:'8',mirror:'no',reopenPct:'15'};
 function node(id){
  if(!nodes.has(id)){
   const any=new Proxy(function(){},{get:(_,k)=>k===Symbol.toPrimitive?()=>'':any,set:()=>true,apply:()=>any});
   nodes.set(id,new Proxy({value:initial[id]??'',checkValidity:()=>true,hidden:false,disabled:false,textContent:''},
    {get:(o,k)=>k in o?o[k]:any}));
  }
  return nodes.get(id);
 }
 const env={console,URL,Blob,performance,setInterval(){},setTimeout(){},clearTimeout(){},addEventListener(){},
  location:{protocol:'file:',pathname:'',hash:''},navigator:{userAgent:'test'},asked:[],answer:false,
  document:{getElementById:node,querySelector:()=>null,addEventListener(){},
   createElement:()=>node('made'),body:node('body')},
  GazeHash:{sha256:{}},Vision:{FaceLandmarker:Object.fromEntries(['LEFT_EYE','RIGHT_EYE','LEFT_IRIS','RIGHT_IRIS'].map(k=>['FACE_LANDMARKS_'+k,[]]))}};
 env.window=env;
 env.confirm=s=>{env.asked.push(s);return env.answer};
 vm.createContext(env);
 for(const n of ['detector.js','angles.js']){
  vm.runInContext(read(n),env);
  if(n==='angles.js')env.GazeAngles.init=()=>{};
 }
 vm.runInContext('const GazeProvenance={fields:[]};'+read('app.js')+`
  render=()=>{};
  v.videoWidth=1000;v.videoHeight=1000;source='test.mp4';
  globalThis.api={features,faceAxis,headPose,centerOnFrame,measure,record,quality,headSummary,fileLabel,fields,qualityFields,
   setRef(f){ref={f,t:0,index:0}},setFrame(f){frame=f},getRef:()=>ref,register:()=>$('register').onclick(),chooseUnit,frameMode,
   save(list,...parts){rows=list;runInfo=[];saveAs='a.csv';saveMeasurements(...parts)}};`,env);
 return {env,node,...env.api};
}

// 画像の右・上・手前を正とする回転。左右回転、上下回転、傾きの順に外側からかける。
function matrix(yaw=0,pitch=0,roll=0,scale=1){
 const [a,b,c]=[yaw,-pitch,roll].map(x=>x*Math.PI/180);
 const mul=(A,B)=>A.map(r=>B[0].map((_,j)=>r.reduce((s,x,k)=>s+x*B[k][j],0)));
 const Y=[[Math.cos(a),0,Math.sin(a)],[0,1,0],[-Math.sin(a),0,Math.cos(a)]];
 const X=[[1,0,0],[0,Math.cos(b),-Math.sin(b)],[0,Math.sin(b),Math.cos(b)]];
 const Z=[[Math.cos(c),-Math.sin(c),0],[Math.sin(c),Math.cos(c),0],[0,0,1]];
 const R=mul(mul(Y,X),Z),data=new Array(16).fill(0);
 for(let j=0;j<3;j++)for(let i=0;i<3;i++)data[j*4+i]=R[i][j]*scale;
 data[12]=3;data[13]=-2;data[14]=-40;data[15]=1;
 return {data};
}
// 目幅100 px。虹彩の変位は画像の右・下を正とする。
function face(L,{iris=[0,0],second=iris,open=30,angle=0,scale=1,move=[0,0],m=matrix(0,0,-angle)}={}){
 const p=Array.from({length:478},()=>({x:.5,y:.5})),t=angle*Math.PI/180;
 const put=(i,x,y)=>{p[i]={x:(500+move[0]+scale*(x*Math.cos(t)-y*Math.sin(t)))/1000,y:(500+move[1]+scale*(x*Math.sin(t)+y*Math.cos(t)))/1000}};
 for(const [cx,a,b,k,u,d,off] of [[-100,33,133,468,159,145,iris],[100,362,263,473,386,374,second]]){
  put(a,cx-50,0);put(b,cx+50,0);put(k,cx+off[0],off[1]);put(u,cx,-open/2);put(d,cx,open/2);
 }
 const f=L.features(p,1000,1000,L.faceAxis(m));
 f.pose=L.headPose(m);
 return f;
}

test('displacement is signed to the person and normalised by eye width',()=>{
 const L=load();
 L.setRef(face(L));
 for(const [iris,x,y,label] of [[[20,0],20,0,'左'],[[-20,0],-20,0,'右'],[[0,-20],0,20,'上'],[[0,20],0,-20,'下'],[[15,-15],15,15,'左上'],[[5,5],5,-5,'前']]){
  const m=L.measure(face(L,{iris}));
  near(m.x,x);near(m.y,y);assert.equal(m.label,label);
 }
 L.node('mirror').value='yes';
 near(L.measure(face(L,{iris:[20,0]})).x,-20);
 L.node('mirror').value='';
 assert.equal(L.measure(face(L)),null);
});
test('translation, scale and in-plane rotation do not change the displacement',()=>{
 const L=load();
 L.setRef(face(L,{iris:[4,-3]}));
 for(const angle of [-25,0,17])for(const scale of [.4,1,1.7]){
  const m=L.measure(face(L,{iris:[24,-13],angle,scale,move:[60,-35]}));
  near(m.x,20);near(m.y,10);
 }
});
test('the reference point follows the eye, not the current iris',()=>{
 const L=load(),r=face(L,{iris:[4,-3]});
 const a=face(L,{iris:[4,-3],angle:12,move:[30,8]}),b=face(L,{iris:[25,9],angle:12,move:[30,8]});
 for(let i=0;i<2;i++){
  const p=L.centerOnFrame(a.eyes[i],a.axis,r.eyes[i]),q=L.centerOnFrame(b.eyes[i],b.axis,r.eyes[i]);
  near(p.x,a.eyes[i].x);near(p.y,a.eyes[i].y);near(p.x,q.x);near(p.y,q.y);
 }
});
test('head pose recovers each rotation, independent of scale, and rejects unusable matrices',()=>{
 const {headPose}=load();
 for(const [y,p,r] of [[0,0,0],[20,0,0],[-35,0,0],[0,18,0],[0,-25,0],[0,0,12],[15,-10,8],[-30,20,-14]]){
  const o=headPose(matrix(y,p,r,1.3));
  near(o.yaw,y);near(o.pitch,p);near(o.roll,r);
 }
 for(const bad of [null,{},{data:new Array(16).fill(0)},{data:[1,2]},{data:new Array(16).fill(NaN)}])assert.equal(headPose(bad),null);
});
test('quality columns follow the original row, use the person\'s left and handle mirrored video',()=>{
 const L=load();
 const run=()=>{
  L.setRef(face(L,{m:matrix(5,-2,1)}));
  const f=face(L,{iris:[10,0],second:[16,-4],m:matrix(25,8,4)});
  L.setFrame(f);
  const row=[...L.record(0,null,0,1)];
  assert.equal(row.length,L.fields.length);
  assert.equal(L.fields.length,52);
  for(const [i,name] of [[0,'解析時刻_ms'],[1,'推定方向'],[23,'左眼_開き_pct'],[29,'右眼_開き_pct'],[35,'フレーム番号_0始まり'],[38,'解析単位'],[47,'基準フレーム番号_0始まり']])assert.equal(L.fields[i],name);
  const q=L.quality(row);
  assert.equal(q.length,L.qualityFields.length);
  return q;
 };
 [25,8,-4,20,10,-3].forEach((x,i)=>near(run()[i],x));
 // 反転なしでは画面の右側が本人の左眼。
 L.setRef(face(L));L.setFrame(face(L,{iris:[10,0],second:[16,-4]}));
 const q=L.quality([...L.record(0,null,0,1)]);
 near(q[6],6);near(q[7],4);
 L.node('mirror').value='yes';
 [-25,8,4,-20,10,3].forEach((x,i)=>near(run()[i],x));
});
test('saved times are whole milliseconds, the exact time stays in PTS and the frame step comes last',()=>{
 const L=load();
 let text='';
 L.env.Blob=class{constructor(parts){text=parts.join('')}};
 L.env.URL={createObjectURL:()=>'',revokeObjectURL(){}};
 L.setRef(face(L));L.setFrame(face(L));
 const rows=[0,66.733,133.467].map((t,i)=>{const r=[...L.record(t,null,0,200)];r[35]=2*i;r[36]=Math.round(t*1000);r.push(...L.quality(r),2);return r});
 const none=fields=>({fields,details:rows.map(()=>[]),suffix:''});
 L.save(rows,none([]),none([]),{fields:['フレーム間隔'],values:[2]});
 const [head,...body]=text.replace('\ufeff','').trim().split('\r\n').map(l=>l.split(','));
 assert.deepEqual(body.map(r=>r[0]),['0','67','133']);
 assert.deepEqual(body.map(r=>r[36]),['0','66733','133467']);
 assert.equal(head.length,L.fields.length+L.qualityFields.length+1);
 for(const r of body){assert.equal(r.length,head.length);assert.equal(r.at(-1),'2')}
 assert.equal(rows[1][0],66.733,'画面と抽出に使う時刻は丸めない');
});
test('each unit of the analysis interval keeps its own last value',()=>{
 const L=load(),box=L.node('interval');
 box.value='100';
 assert.equal(L.frameMode(),false);
 L.chooseUnit(true);assert.equal(L.frameMode(),true);assert.equal(box.value,'1');
 box.value='2';L.chooseUnit(false);assert.equal(box.value,'100');
 L.chooseUnit(true);assert.equal(box.value,'2');
});
test('missing measurements remain blank and are not counted as within the head limit',()=>{
 const L=load();
 L.setRef(face(L));L.setFrame(null);
 const row=[...L.record(0,null,0,1)];
 assert.ok(L.quality(row).every(x=>x===null));
 const make=(yaw,pitch)=>{const r=[];r[L.fields.length+3]=yaw;r[L.fields.length+4]=pitch;return r};
 assert.deepEqual({...L.headSummary([make(15,-15),make(-15.1,0),make(2,16),make(null,null)])},
  {limit:15,turned:2,missing:1,yaw:15.1,pitch:16,total:4});
 assert.equal(L.headSummary([make(15,-15),make(3,0),make(null,null)],2.5).turned,2);
});
test('registering a low opening asks first, and either answer is respected',()=>{
 const L=load();
 L.setFrame(face(L,{open:20}));L.register();
 assert.equal(L.env.asked.length,0);assert.ok(L.getRef());
 L.setRef(null);L.setFrame(face(L,{open:14}));L.register();
 assert.equal(L.env.asked.length,1);assert.equal(L.getRef().f,null);
 L.env.answer=true;L.register();
 assert.ok(L.getRef().f);
});
test('file labels keep the video name and remove path characters',()=>{
 const {fileLabel}=load();
 assert.equal(fileLabel('P01_会話 1.mp4'),'P01_会話_1');
 assert.equal(fileLabel('a/b:c.d.mov'),'a_b_c.d');
 assert.equal(fileLabel('.mp4'),'video');
 assert.equal([...fileLabel('長'.repeat(90)+'.mp4')].length,60);
});
// 目幅30 mmを100 pxとし、眼球の中心を目頭・目尻の線の4.5 mm奥、虹彩までを10 mmと置いた立体の眼を正射影する。
function solid(L,yaw,pitch,gaze=[0,0]){
 const m=matrix(yaw,pitch),R=m.data,p=Array.from({length:478},()=>({x:.5,y:.5}));
 const put=(i,X,Y,Z,add=[0,0])=>{p[i]={x:.5+(R[0]*X+R[4]*Y+R[8]*Z+add[0])/1000,y:.5-(R[1]*X+R[5]*Y+R[9]*Z+add[1])/1000}};
 const look=gaze.map(a=>100/3*Math.sin(a*Math.PI/180));
 for(const [cx,a,b,k,u,d] of [[-100,33,133,468,159,145],[100,362,263,473,386,374]]){
  put(a,cx-50,0,0);put(b,cx+50,0,0);put(u,cx,15,0);put(d,cx,-15,0);put(k,cx,0,-15,look);
 }
 const f=L.features(p,1000,1000,L.faceAxis(m));
 f.pose=L.headPose(m);
 return f;
}
test('a fixed target stays one fixation while the head turns, from landmarks to rows',()=>{
 const L=load(),{detect,directionSummary,fixations}=require('./blink.js');
 const on={radius:1,minMs:200,yaw:true,pitch:true,gap:true,blink:true};
 for(const mirror of ['no','yes'])for(const gaze of [[0,0],[12,-6]]){
  L.node('mirror').value=mirror;
  L.setRef(solid(L,2,-3));
  const rows=Array.from({length:120},(_,i)=>{
   L.setFrame(solid(L,10*Math.sin(i/9),8*Math.cos(i/13),gaze));
   const row=[...L.record(i*33.333,null,0,4000)];
   row[35]=i;row[36]=Math.round(i*33333);row[37]=33333;
   return [...row,...L.quality(row)];
  });
  const run=options=>{
   const events=detect(rows,{close:10,reopen:15,maxMs:null});
   return fixations(rows,events,directionSummary(rows,events,{close:10,reopen:15}),{...on,...options}).list;
  };
  const all=run();
  assert.equal(all.length,1);assert.equal(all[0].kept,120);
  assert.ok(all[0].spread<.4,'spread '+all[0].spread);
  assert.ok(run({yaw:false}).length!==1);
  assert.ok(run({pitch:false}).length!==1);
 }
});
