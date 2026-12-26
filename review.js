'use strict';
// このページだけで、既存の判定処理が呼ぶ描画関数を比較表示に差し替える。
(()=>{
 const display=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
 const signed=n=>n==null?'—':(Math.abs(n)<.005?'0.00':(n>0?'+':'−')+Math.abs(n).toFixed(2))+'%';
 const directions=['左','左上','上','右上','右','右下','下','左下'];
 const scale=()=>parseFloat($('scale').value);
 function compass(m){
  const c=$('plot').getContext('2d'),R=154,k=R/scale(),r=Math.min(R,rad()*k);
  c.clearRect(0,0,520,450);c.save();c.translate(260,215);
  circle(c,0,0,R,'#f4f7fa');circle(c,0,0,R,'#bdcdd8',2);
  c.textAlign='center';c.textBaseline='middle';
  directions.forEach((dir,i)=>{
    const a=-Math.PI*i/4,b=-boundaries()[i]*Math.PI/180,active=GazeAngles.isActive(i);
    path(c,0,0,R*Math.cos(b),R*Math.sin(b),active?'#df7500':'#aec2d0',active?4:2);
    c.fillStyle=dir===m?.label?'#006c64':'#375168';c.font=dir===m?.label?'bold 32px sans-serif':'26px sans-serif';
    c.fillText(dir,201*Math.cos(a),191*Math.sin(a));
  });
  if(r>0){circle(c,0,0,r,'#cef0e9');circle(c,0,0,r,'#008579',3)}
  path(c,-R,0,R,0,'#8ba7b3',1.4);path(c,0,-R,0,R,'#8ba7b3',1.4);
  if(m){
   const d=Math.max(1,m.d/scale()),x=m.x*k/d,y=-m.y*k/d;
   path(c,0,0,x,y,'#9b461b',3);
   if(m.d>scale()){
    c.rotate(Math.atan2(y,x));c.beginPath();c.moveTo(R+13,0);c.lineTo(R-6,11);c.lineTo(R-6,-11);c.closePath();c.fillStyle='#c45112';c.fill()
   }else{circle(c,x,y,12,'#fff');circle(c,x,y,9,'#ec701d');circle(c,x,y,9,'#9a3c0f',1.4)}
  }
  c.restore();
  display('over',m&&m.d>scale()?'変位が図の範囲外です':rad()>scale()?'半径が図の範囲外です':'');
 }
 function present(m){
  compass(m);
  const assigned=Boolean($('mirror').value);
  const ready=assigned&&!!frame;
  for(let i=0;i<2;i++){
    const key=i?'r':'l',index=sign()>0?1-i:i;
    const e=ready?frame.eyes[index]:null,base=e&&m?ref.f.eyes[index]:null;
    display(key+'w',e?e.width.toFixed(1)+' px':'—');
    display(key+'o',fmt(e?100*e.open:null));
    display(key+'x',signed(base?100*sign()*(e.horizontal-base.horizontal):null));
    display(key+'y',signed(base?100*(base.vertical-e.vertical):null));
    display('side'+(index+1),ready&&zoom?(i?'本人の右眼':'本人の左眼'):'');
  }
  display('x',signed(m?.x));display('y',signed(m?.y));
  display('clock',duration?sec(at)+' / '+sec(duration)+' 秒':'');
  display('relation',!m?'':Math.abs(m.d-rad())<=1e-10?'円周上':m.label==='前'?'円の内側':'円の外側');
  if(m){
   const near=Math.abs(m.d-rad())<.005;
   display('compare',near?'半径 '+fmt(rad())+' 付近（丸め前に判定）':fmt(m.d)+(m.label==='前'?' ≤ ':' > ')+fmt(rad()));
   display('formula','距離 ＝ √（横の平均² ＋ 縦の平均²）。現在の値は √（('+m.x.toFixed(4)+')² ＋ ('+m.y.toFixed(4)+')²） ≈ '+fmt(m.d)+' です。判定には丸める前の数値を使います。');
  }else{
   display('compare',reason||(!assigned?'左右反転を指定':'基準を登録してください'));
   display('formula','距離 ＝ √（横の平均² ＋ 縦の平均²）。');
  }
  document.title='視線解析 ｜ 測定値の比較';

 }
 const originalRender=window.render;
 window.render=()=>{originalRender();present(measure(frame))};
 $('scale').onchange=()=>compass(measure(frame));
 for(const id of ['eyes','full']) $(id).addEventListener('click',()=>present(measure(frame)));
 present(measure(frame));
})();
