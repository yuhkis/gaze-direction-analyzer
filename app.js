'use strict';
const $=s=>document.getElementById(s),v=$('video'),dirs=['左','左上','上','右上','右','右下','下','左下'];
const fmt=n=>n==null?'—':n.toFixed(2)+'%',sec=t=>(t/1000).toFixed(Number.isInteger(t)?3:6),ms=s=>Math.round(Number(s)*1e6)/1000;
const analysisVersion='0.9.4'; // 既存CSVの「解析版」はアプリの版
let inputVideo=null,inputDigest=null,runInfo=null;
const versionBadge=document.querySelector('.bar .subtitle,.bar .brand small');
if(versionBadge)versionBadge.textContent='研究用　'+analysisVersion;
let model,url,source='',duration=0,at=0,frame=null,ref=null,zoom=true,busy=true,running=false,cancel=false,rows=[],dirty=false,reason='',playing=false,seq=0;
let timeline=null,pausedImage=null,frameMeta=null,processedTotal=0;
const radiusChoices=[3,8,18]; // 「前」の半径の候補（%）
// 「前」を登録する前だけ、次の操作を添える。CSVの保留理由は変えない。
const faceHints={'複数の顔':'複数の顔が映っています。1人だけの場面に移動してください','顔未検出':'顔を検出できません。顔が大きく映る場面に移動してください'};
// 解析の間隔は1つの数値と単位で決める。単位を切り替えたら、その単位で最後に使った値に戻す。
let byFrames=false;
const amounts={time:'100',frame:'1'};
const frameMode=()=>byFrames;
function chooseUnit(frames){
 if(frames===byFrames)return;
 if($('interval').value&&$('interval').checkValidity())amounts[byFrames?'frame':'time']=$('interval').value;
 byFrames=frames;$('interval').value=amounts[frames?'frame':'time'];
}
function showStep(){
 const n=+$('interval').value,list=timeline?.list;
 $('unitMs').setAttribute('aria-pressed',!byFrames);$('unitFrame').setAttribute('aria-pressed',byFrames);
 if(!byFrames||!list||!(n>=1)||!$('interval').checkValidity()){$('stepAbout').textContent='';return}
 const one=(list.length>1?(list.at(-1).pts-list[0].pts)/(list.length-1):list[0].duration)/1000;
 $('stepAbout').textContent=(n===1?'全フレーム・':'')+'約'+Math.round(n*one)+'ミリ秒';
}
const boundaries=()=>GazeAngles.values();
const boundFields=dirs.map((d,i)=>'境界_'+d+'_'+dirs[(i+1)%8]+'_deg');
GazeAngles.init();
function frameStatus(){
 const i=frameMeta?.index,eligible=!!timeline&&!busy&&!playing;
 for(const id of ['prevFrame','nextFrame','seekFrame','frameNo'])$(id).disabled=!eligible;
 if(eligible){
  const pos=i??timeline.atTime(at);
  $('prevFrame').disabled=pos===0;$('nextFrame').disabled=pos===timeline.list.length-1;
 }
 $('unitMs').disabled=busy||playing||!duration;$('unitFrame').disabled=busy||playing||!timeline;
 showStep();
 $('run').disabled||=frameMode()&&!timeline;
 GazeAngles.lock(busy||playing);
}
const sign=()=>$('mirror').value==='yes'?-1:1,rad=()=>Number($('radius').value);
const status=(s,w=false)=>{$('state').textContent=s;$('state').className=w?'warn':''};
function controls(){
 const off=busy||playing,ready=!!duration;
 for(const id of ['prev','next','jump','time','scrub','mirror','register','back','start','end','interval','run'])$(id).disabled=off||!ready;
 $('register').disabled||=!frame||!$('mirror').value;
 $('back').disabled||=!ref;
 $('run').disabled||=!ref||!$('mirror').value;
 if(running)$('run').disabled=false;
 $('run').textContent=running?'停止':'解析する';
 $('play').disabled=busy||!ready;$('play').textContent=playing?'Ⅱ 停止':'▶ 再生';
 $('file').disabled=off;$('pick').classList.toggle('disabled',off);
 $('radius').disabled=$('r').disabled=busy;
 for(const n of radiusChoices){$('radius'+n).disabled=busy;$('radius'+n).setAttribute('aria-pressed',rad()===n)}
 for(const id of ['resetAll','resetChanged'])if($(id))$(id).disabled=busy||playing;$('save').disabled=busy||!rows.length;
 $('reference').textContent=ref?(ref.index!=null?'#'+ref.index+' · ':'')+sec(ref.t)+' 秒':'未登録';
 frameStatus();
}
function measure(f){
 if(!ref||!f||!$('mirror').value)return null;
 const x=100*sign()*(f.x-ref.f.x), y=100*(ref.f.y-f.y), d=Math.hypot(x,y);
 const a=d>1e-10?(Math.atan2(y,x)*180/Math.PI+360)%360:null;
 return {x,y,d,a,label:d<=rad()+1e-10?'前':GazeAngles.label(a)};
}
function detect(input=v){
 const result=model.detect(input),faces=result.faceLandmarks||[];
 frame=null;reason='';
 if(faces.length!==1){reason=faces.length?'複数の顔':'顔未検出';return}
 const matrix=result.facialTransformationMatrixes?.[0],axis=faceAxis(matrix);
 const f=features(faces[0],v.videoWidth,v.videoHeight,axis);
 if(!f||!f.eyes.every(e=>[e.horizontal,e.vertical,e.width,e.open].every(Number.isFinite))){reason='特徴点または姿勢が無効';return}
 f.pose=headPose(matrix);
 frame=f;
}
function path(c,x,y,X,Y,color,w){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=w;c.stroke()}
function circle(c,x,y,r,color,w=0){c.beginPath();c.arc(x,y,r,0,2*Math.PI);if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke()}else{c.fillStyle=color;c.fill()}}
function videoView(){
 const c=$('image').getContext('2d'),W=c.canvas.width,H=c.canvas.height;
 c.fillStyle='#101e2b';c.fillRect(0,0,W,H);
 if(!duration||(!pausedImage&&v.readyState<2))return;
 let cx=v.videoWidth/2,cy=v.videoHeight/2,s=Math.min(W/v.videoWidth,H/v.videoHeight);
 if(frame&&zoom){
 const [a,b]=frame.eyes,l=Math.max(a.width,b.width);cx=(a.X+b.X)/2;cy=(a.Y+b.Y)/2;
 s=Math.min(W/(Math.abs(b.X-a.X)+1.94*l),H/(Math.abs(b.Y-a.Y)+1.45*l));
 }
 c.save();c.translate(W/2,H/2);c.scale(s,s);c.translate(-cx,-cy);c.drawImage(pausedImage||v,0,0);
 if(frame)frame.eyes.forEach((e,i)=>{
  if($('lines').checked&&ref){
   const p=centerOnFrame(e,frame.axis,ref.f.eyes[i]),r=e.width*rad()/100;
   c.save();c.translate(p.x,p.y);c.rotate(frame.axis.theta);
   for(let j=0;j<8;j++){
    const q=boundaries()[j]*Math.PI/180,a=sign()>0?-q:Math.PI+q,t=e.width*.46,active=GazeAngles.isActive(j);
    path(c,r*Math.cos(a),r*Math.sin(a),t*Math.cos(a),t*Math.sin(a),active?'#ffab37':'#acf8ecbd',(active?4:2)/s);
   }
   path(c,-e.width*.62,0,e.width*.62,0,'#39efdd',2.4/s);
   path(c,0,-e.width*.28,0,e.width*.28,'#39efdd',2.4/s);
   circle(c,0,0,r,'#081e29',5/s);circle(c,0,0,r,'#36f5de',3/s);c.restore();
  }
  if($('points').checked){
   for(const [a,b] of e.lid)path(c,...a,...b,'#ffffffe0',2.4/s);
   circle(c,e.x,e.y,9/s,'#102637');circle(c,e.x,e.y,6.7/s,'#ff913f');
  }
 });
 c.restore();
}
function plot(m){
 const c=$('plot').getContext('2d'),R=132,K=R/Math.max(25,rad()*1.22,(m?.d||0)*1.14);
 c.clearRect(0,0,660,400);c.save();c.translate(330,198);
 circle(c,0,0,R,'#f2f6f8');circle(c,0,0,R,'#c8d7df',2);
 c.font='bold 24px sans-serif';c.textAlign='center';c.textBaseline='middle';
 dirs.forEach((label,i)=>{
  const a=-Math.PI*i/4,b=-boundaries()[i]*Math.PI/180,active=GazeAngles.isActive(i);
  path(c,0,0,R*Math.cos(b),R*Math.sin(b),active?'#df7500':'#b1c4cf',active?4:1.8);
  c.fillStyle=label===m?.label?'#087267':'#425e70';c.fillText(label,176*Math.cos(a),164*Math.sin(a));
 });
 circle(c,0,0,K*rad(),'#d1f1ea');circle(c,0,0,K*rad(),'#128c83',3);
 path(c,-R,0,R,0,'#85a2ad',1.5);path(c,0,-R,0,R,'#85a2ad',1.5);
 if(m){path(c,0,0,m.x*K,-m.y*K,'#ad5017',3);circle(c,m.x*K,-m.y*K,11,'white');circle(c,m.x*K,-m.y*K,8,'#e96b1c')}
 c.restore();c.fillStyle='#506979';c.font='20px sans-serif';c.fillText('外周 '+(R/K).toFixed(1)+'%',6,385)
}
function render(){
 const m=measure(frame);videoView();plot(m);
 document.title='視線解析 ｜ '+analysisVersion;
 if(document.activeElement!==$('frameNo'))$('frameNo').value=frameMeta?.index??'';
 $('pts').textContent=frameMeta?'PTS '+(frameMeta.pts/1e6).toFixed(6)+' 秒':playing?'再生中':timeline?'時刻指定':'';
 $('time').value=sec(at);$('scrub').value=at;
 $('label').textContent=m?.label||(reason?'保留':'—');
 $('distance').textContent=fmt(m?.d);$('x').textContent=fmt(m?.x);$('y').textContent=fmt(m?.y);
 $('open').textContent=frame?'目幅 '+frame.eyes.map(e=>e.width.toFixed(1)).join(' / ')+' px':'';
 if(!running)status((!ref&&faceHints[reason])||reason||(!$('mirror').value?'元動画の反転を指定してください':!ref?'「前」を登録してください':playing?'再生中':'一時停止'),!!reason);
 controls()
}
function once(event,action){
 return new Promise((resolve,reject)=>{
  const done=()=>{clearTimeout(timer);v.removeEventListener(event,ok);v.removeEventListener('error',fail)};
  const ok=()=>{done();resolve()},fail=()=>{done();reject(Error('動画の読み込みに失敗しました'))},timer=setTimeout(fail,20000);
  v.addEventListener(event,ok);v.addEventListener('error',fail);
  try{action()}catch(e){done();reject(e)}
 })
}
function setDecoded({canvas,meta}){
 pausedImage=canvas;frameMeta=meta;at=meta.pts/1000;detect(canvas);
}
async function seek(t,index=null,byTime=false){
 if(index!=null||(timeline&&frameMode()&&!byTime)){
  setDecoded(await timeline.get(index??timeline.atTime(t)));return
 }
 t=Math.max(0,Math.min(duration-0.001,t));
 if(v.seeking||Math.abs(v.currentTime-t/1000)>1e-7)await once('seeked',()=>v.currentTime=t/1000);
 pausedImage=frameMeta=null;at=t;detect()
}
async function jump(t,index=null,byTime=false){
 if(busy||playing||!Number.isFinite(t)||!duration)return;
 busy=true;controls();
 try{await seek(t,index,byTime);render()}catch(e){frame=null;reason=e.message;render()}finally{busy=false;controls()}
}
function jumpFrame(i){
 if(!timeline||!Number.isInteger(i)||!timeline.list[i])return status('フレーム番号の範囲を確認してください',true);
 $('frameNo').value=i;
 return jump(timeline.list[i].pts/1000,i)
}
$('prevFrame').onclick=()=>jumpFrame((frameMeta?.index??timeline.atTime(at))-1);
$('nextFrame').onclick=()=>jumpFrame((frameMeta?.index??timeline.atTime(at))+1);
$('seekFrame').onclick=()=>jumpFrame($('frameNo').valueAsNumber);
$('frameNo').onkeydown=e=>{if(e.key==='Enter')$('seekFrame').click()};
for(const [id,frames] of [['unitMs',false],['unitFrame',true]])$(id).onclick=()=>{if(frames!==byFrames){chooseUnit(frames);controls();jump(at)}};
$('interval').addEventListener('input',showStep);
function clearRows(){
 runInfo=null;rows=[];processedTotal=0;dirty=false;$('summary').textContent=''
}
const canReplace=()=>!dirty||confirm('未保存の解析結果があります。保存せずに置き換えますか？');
async function openVideo(file){
 if(!canReplace())return;
 inputVideo=inputDigest=null;
 timeline?.close();timeline=pausedImage=frameMeta=null;
 $('frameState').textContent='';$('frameState').hidden=true;$('frameNo').value='';
 $('radius').value=$('r').value=8;
 busy=true;duration=0;frame=ref=null;at=0;reason='';clearRows();controls();status('動画とモデルを準備中…');videoView();plot(null);
 try{
  source=file.name;
  $('filename').textContent=source;$('info').textContent='';$('mirror').value='';
  model=await loadDetector();
  inputVideo=file;
  if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(file);
  await once('loadeddata',()=>{v.src=url;v.load()});
  if(!Number.isFinite(v.duration)||v.duration<=0)throw Error('再生時間を取得できません');
  duration=Math.ceil(v.duration*1000);$('scrub').max=duration-1;$('start').value=0;$('end').value=sec(duration);
  status('映像トラックの表示時刻を取得中…');
  try{
   timeline=await GazeFrames.open(file,v.videoWidth,v.videoHeight);
   const last=timeline.list.at(-1);
   duration=Math.max(duration,Math.ceil((last.pts+last.duration)/1000));
   $('end').value=sec(duration);$('scrub').max=Math.ceil(last.pts/1000);
   $('frameNo').max=last.index;
  }catch(e){
   $('frameState').textContent='この動画はフレーム単位で読み取れません。「解析の間隔」を「ミリ秒」にすると解析できます。';
   $('frameState').hidden=false;
  }
  $('info').textContent=v.videoWidth+' × '+v.videoHeight+'　/　'+sec(duration)+' 秒';
  await seek(0);
  render()
 }catch(e){duration=0;frame=ref=null;reason=e.message;render();status(reason,true)}
 finally{busy=false;controls()}
}
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)openVideo(f)};
$('jump').onclick=()=>jump(ms($('time').value));$('time').onkeydown=e=>{if(e.key==='Enter')$('jump').click()};
// フレーム単位の表示時刻は指定より手前になり、足し引きすると目的の0.1秒に届かない。最も近いフレームを番号で選ぶ。
const shiftTime=d=>timeline&&frameMode()?jumpFrame(timeline.shift(at,d)):jump(at+d);
$('prev').onclick=()=>shiftTime(-100);$('next').onclick=()=>shiftTime(100);
$('scrub').oninput=e=>$('time').value=sec(+e.target.value);$('scrub').onchange=e=>jump(+e.target.value);
// 閉眼中や細めた目を基準にすると、全行の値がずれる。確認を求めるが登録は禁止しない。
function lowOpening(f){
 const field=$('reopenPct'),limit=field?.value&&field.checkValidity()?+field.value:15;
 return f.eyes.some(e=>e.open*100<limit)?limit:null;
}
$('register').onclick=()=>{if(frame){
 const limit=lowOpening(frame);
 if(limit!=null&&!confirm('目の開きが '+limit+'% 未満です。閉眼中や下を見ている時点を「前」にすると、解析全体がずれます。この時点を「前」として登録しますか？'))return;
 ref={f:frame,t:at,index:frameMeta?.index};render()}};
$('back').onclick=()=>jump(ref.t,ref.index);
$('mirror').onchange=()=>render();
$('radius').oninput=()=>{$('r').value=rad();render()};
$('r').onchange=()=>{$('radius').value=$('r').value||'0';$('radius').oninput()};
for(const n of radiusChoices)$('radius'+n).onclick=()=>{$('radius').value=n;$('radius').oninput()};
for(const id of ['eyes','full'])$(id).onclick=()=>{zoom=id==='eyes';$('eyes').setAttribute('aria-pressed',zoom);$('full').setAttribute('aria-pressed',!zoom);videoView()};
for(const id of ['points','lines'])$(id).onchange=videoView;
function stop(){seq++;playing=false;v.pause();jump(ms(v.currentTime))}

$('play').onclick=async()=>{
 if(playing){stop();return}
 const target=(at>=duration-1||frameMeta?.index===timeline?.list.length-1)?0:at/1000;
 if(v.seeking||Math.abs(v.currentTime-target)>1e-7){
  busy=true;controls();
  try{await once('seeked',()=>v.currentTime=target)}
  catch(e){status(e.message,true);return}finally{busy=false;controls()}
 }
 pausedImage=frameMeta=null;
 const token=++seq;playing=true;controls();
 function tick(now,meta){
  if(token!==seq)return;
  at=ms(meta.mediaTime);detect();render();v.requestVideoFrameCallback(tick)
 }
 try{await v.play();v.requestVideoFrameCallback(tick)}catch(e){playing=false;controls();status(e.message,true)}
};
v.onended=()=>{if(playing)stop()};
const eyeCols=['虹彩X_px','虹彩Y_px','目幅_px','開き_pct','横_pct','縦_pct'];
const fields=['解析時刻_ms','推定方向','保留理由','距離_pct','半径_pct','本人左正_pct','上正_pct','方向角_deg','前の参考角_deg','顔の横軸_deg','基準時刻_ms','元動画反転','間隔_ms','開始_ms','終了_ms','動画名','横_px','縦_px','基準横_pct','基準縦_pct',...['左眼','右眼'].flatMap(s=>eyeCols.map(k=>s+'_'+k)),'解析版','モデル','実行環境','フレーム番号_0始まり','表示時刻_PTS_us','フレーム表示時間_us','解析単位',...boundFields,'基準フレーム番号_0始まり','左眼_基準X_px','左眼_基準Y_px','右眼_基準X_px','右眼_基準Y_px'];
function record(t,step,start,end){
 const m=measure(frame),eyes=frame?(sign()>0?[frame.eyes[1],frame.eyes[0]]:frame.eyes):[null,null];
 return [t,m?.label??'保留',reason,m?.d,rad(),m?.x,m?.y,m?.label!=='前'?m?.a:null,m?.label==='前'?m.a:null,frame?frame.axis.theta*180/Math.PI:null,ref.t,sign()>0?'なし':'あり',step,start,end,source,v.videoWidth,v.videoHeight,ref.f.x*sign()*100,-ref.f.y*100,...eyes.flatMap((e,i)=>{
  if(!e)return Array(6).fill(null);
  const a=ref.f.eyes[sign()>0?1-i:i];
  return [e.x,e.y,e.width,e.open*100,(e.horizontal-a.horizontal)*sign()*100,(a.vertical-e.vertical)*100]
 }),analysisVersion,'Face Landmarker float16 v1 / Tasks Vision 0.10.22-rc.20250304 / IMAGE CPU 2',navigator.userAgent,frameMeta?.index,frameMeta?.pts,frameMeta?.duration,
  step==null?'フレーム':'時間間隔',...boundaries(),ref.index,...eyes.flatMap((e,i)=>{
   if(!e)return [null,null];
   const p=centerOnFrame(e,frame.axis,ref.f.eyes[sign()>0?1-i:i]);
   return [p.x,p.y]
  })]
}
// 測定の質を確かめる列。保存時は既存63列の後ろに置き、既存の列番号を変えない。
// 行の最後（60番）には、何フレームごとに解析したかを置く。CSVでは末尾の「フレーム間隔」になる。
const qualityFields=['頭の左右回転_本人左正_deg','頭の上下回転_上正_deg','頭の傾き_本人左正_deg','基準からの頭の左右回転_deg','基準からの頭の上下回転_deg','基準からの頭の傾き_deg','左右眼の横変位の差_左眼引く右眼_pct','左右眼の縦変位の差_左眼引く右眼_pct'];
function quality(row){
 const pose=f=>f?.pose?[f.pose.yaw*sign(),f.pose.pitch,-f.pose.roll*sign()]:[null,null,null];
 const now=pose(frame),base=pose(ref.f),turn=a=>((a+180)%360+360)%360-180;
 const minus=(a,b)=>a==null||b==null?null:a-b;
 return [...now,...now.map((a,i)=>a==null||base[i]==null?null:turn(a-base[i])),minus(row[24],row[30]),minus(row[25],row[31])];
}
// limit は確認を促すための目安（初期値15°）。行の除外や方向の判定には使わない。
function headSummary(list,limit=15){
 const at=fields.length+3;
 let turned=0,missing=0,yaw=0,pitch=0;
 for(const r of list){
  if(r[at]==null||r[at+1]==null){missing++;continue}
  const a=Math.abs(r[at]),b=Math.abs(r[at+1]);
  yaw=Math.max(yaw,a);pitch=Math.max(pitch,b);
  if(a>limit||b>limit)turned++;
 }
 return {limit,turned,missing,yaw,pitch,total:list.length};
}
const fileLabel=s=>[...s.normalize('NFC').replace(/\.[^.]*$/,'').replace(/[\s\\/:*?"<>|\x00-\x1f\x7f]+/g,'_')].slice(0,60).join('')||'video';
let saveAs;
$('run').onclick=async()=>{
 if(running){cancel=true;return}
 const a=ms($('start').value),b=ms($('end').value),byFrame=frameMode(),amount=+$('interval').value,step=byFrame?null:amount,every=byFrame?amount:null;
 if(!['start','end','interval'].every(id=>$(id).value&&$(id).checkValidity())||a<0||b>duration||a>=b||!Number.isInteger(amount)||amount<1||(byFrame&&!timeline)){status('開始・終了・間隔を確認してください',true);return}
 const [from,to]=byFrame?timeline.range(a,b):[0,Math.ceil((b-a)/step)];
 const count=byFrame?Math.ceil((to-from)/every):to-from;
 if(!count){status('指定区間内に表示開始時刻を持つフレームがありません',true);return}
 if(count>100000){status('1回10万件までです。区間を分けてください',true);return}
 if(!canReplace())return;
 const finishRun=GazeProvenance.begin();
 clearRows();processedTotal=count;running=busy=true;cancel=false;controls();
 const describe='基準 '+sec(ref.t)+' 秒　半径 '+rad()+'%　反転'+(sign()>0?'なし':'あり')+'　'+(!byFrame?'間隔 '+step+' ms':every===1?'全フレーム':every+' フレームごと');
 let missing=0,err='',last=0;
 async function storeRow(){
  const row=record(at,step,a,b);row.push(...quality(row),every);
  if(!frame)missing++;rows.push(row);
  if(performance.now()-last>110||rows.length===1){
   render();status('解析中　'+rows.length+' / '+count);$('summary').textContent=describe;
   await new Promise(resolve=>setTimeout(resolve,0));last=performance.now();
  }
 }
 try{
  if(!inputDigest){
   try{
    inputDigest=await GazeProvenance.videoHash(inputVideo,()=>cancel,pct=>status('動画のSHA-256を計算中　'+pct+'%'));
   }catch{throw Error('動画を読み取れません。元のファイルを開き直してください。')}
   if(cancel)return;
  }
  if(byFrame){
   for await(const item of timeline.decode(from,to,every)){
    if(cancel)break;
    setDecoded(item);await storeRow();
   }
  }else for(let i=0;i<count&&!cancel;i++){
   await seek(Math.round((a+i*step)*1000)/1000);await storeRow();
  }
 }catch(e){err=e.message;frame=null;reason=err}
 finally{
  if(rows.length)runInfo=finishRun(inputDigest);
  busy=running=false;dirty=!!rows.length;
  const partial=rows.length!==count||!!err;
  if(partial&&rows.length===count)processedTotal=-1;
  saveAs='gaze_'+fileLabel(source)+'_'+(!byFrame?step+'ms_':every===1?'frames_':every+'frames_')+a+'-'+b+'ms_r'+rad()+'_'+(partial?'partial_':'')+new Date().toISOString().replace(/[:.]/g,'-')+'.csv';
  $('summary').textContent=(partial?'解析中断　':'解析完了　')+rows.length+' / '+count+' 件（保留 '+missing+' 件）　解析条件　'+describe+(err?'　'+err:'');
  render()
 }
};
function cell(v){
 if(v==null)return '';
 if(typeof v==='number')return String(v);
 const s=String(v);return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
}
// ELANは時刻に小数があると秒と解釈する。CSVの時刻は整数のミリ秒にし、正確な時刻は「表示時刻_PTS_us」に残す。
const wholeMs=t=>t==null?t:Math.round(t);
function saveMeasurements(aggregation,fixation,conditions){
 if(running||!runInfo||!rows.length||[aggregation,fixation].some(a=>a.details.length!==rows.length))return;
 const line=r=>r.map(cell).join(',')+'\r\n';
 const blob=new Blob(['\ufeff',line([...fields,...aggregation.fields,...GazeProvenance.fields,...qualityFields,...fixation.fields,...conditions.fields]),
  ...rows.map((r,i)=>line([wholeMs(r[0]),...r.slice(1,fields.length),...aggregation.details[i],...runInfo,...r.slice(fields.length,fields.length+qualityFields.length),...fixation.details[i],...conditions.values]))],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);
 a.download=saveAs.replace(/\.csv$/,aggregation.suffix+fixation.suffix+'.csv');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);dirty=false
};
addEventListener('beforeunload',e=>{if(dirty||running){e.preventDefault();e.returnValue=''}});
busy=false;controls();status('動画を開いてください');plot(null);
