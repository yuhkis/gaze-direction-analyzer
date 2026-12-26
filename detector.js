// オフラインの顔検出器。映像を外部に送らず、各時点を独立に処理する。
let detectorPromise;
function loadDetector() {
  if (!detectorPromise) detectorPromise = (async () => {
    const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const blobURL = (n,type) => URL.createObjectURL(new Blob([bytes(packed[n])], {type}));
    const files = {
      wasmLoaderPath: blobURL(0,'text/javascript'),
      wasmBinaryPath: blobURL(1,'application/wasm')
    };
    try {
      return await Vision.FaceLandmarker.createFromOptions(files, {
        baseOptions:{modelAssetBuffer:bytes(packed[2]),delegate:'CPU'},
        runningMode:'IMAGE', numFaces:2, outputFacialTransformationMatrixes:true
      });
    } finally {
      Object.values(files).forEach(url=>URL.revokeObjectURL(url));
    }
  })().catch(err=>{detectorPromise=null;throw err});
  return detectorPromise;
}

// 両眼で共通の向きを定義する。各眼の原点は両端の中点、単位はその目の幅。
function faceAxis(matrix){
  // 標準顔の横軸は変換行列の第1列。画像座標は下が正なので縦成分の符号を反転。
  const m=matrix?.data;
  if(!m||m.length!==16||!Array.from(m).every(Number.isFinite))return null;
  const dx=m[0],dy=-m[1],length=Math.hypot(dx,dy);
  if(length<1e-6)return null;
  return {ux:dx/length,uy:dy/length,theta:Math.atan2(dy,dx)};
}
// 頭の向きを記録用に求める。方向の計算には使わない（使うのは faceAxis の横軸だけ）。
// 変換行列の第1・第3列は顔の横軸と正面方向。画像の右向き・上向き・反時計回りの傾きが正。
function headPose(matrix){
 const m=matrix?.data;
 if(!m||m.length!==16||!Array.from(m).every(Number.isFinite))return null;
 const unit=i=>{const n=Math.hypot(m[i],m[i+1],m[i+2]);return n<1e-6?null:[m[i]/n,m[i+1]/n,m[i+2]/n]};
 const side=unit(0),front=unit(8);
 if(!side||!front)return null;
 const deg=180/Math.PI,yaw=Math.atan2(front[0],front[2]),pitch=Math.asin(Math.max(-1,Math.min(1,front[1])));
 // 左右・上下の回転を除いた後に、顔の正面方向の軸まわりに残る回転。
 const h=[Math.cos(yaw),0,-Math.sin(yaw)];
 const u=[front[1]*h[2]-front[2]*h[1],front[2]*h[0]-front[0]*h[2],front[0]*h[1]-front[1]*h[0]];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 return {yaw:yaw*deg,pitch:pitch*deg,roll:Math.atan2(dot(side,u),dot(side,h))*deg};
}
function features(points,w,h,axis) {
  if (!points || points.length < 478) return null;
  const point=i=>[points[i].x*w,points[i].y*h];
  function eye(i,j,k,u,d) {
    const [a,b]=point(i),[c,e]=point(j),[x,y]=point(k);
    const [ux,uy]=point(u),[dx,dy]=point(d);
    const X=(a+c)/2,Y=(b+e)/2,A=c-a,B=e-b,L=A*A+B*B;
    // まぶたはモデルに含まれる接続情報をそのまま使う。
    const mesh=Vision.FaceLandmarker;
    const edges=(k===468?mesh.FACE_LANDMARKS_RIGHT_EYE:mesh.FACE_LANDMARKS_LEFT_EYE);
    const irisEdges=(k===468?mesh.FACE_LANDMARKS_RIGHT_IRIS:mesh.FACE_LANDMARKS_LEFT_IRIS);
    const lid=edges.map(({start,end})=>[point(start),point(end)]);
    const rim=irisEdges.map(({start})=>point(start));
    return {X,Y,A,B,x,y,lid,rim,width:Math.sqrt(L),open:Math.hypot(ux-dx,uy-dy)/Math.sqrt(L)};
  }
  const eyes=[eye(33,133,468,159,145),eye(362,263,473,386,374)];
  if(eyes.some(e=>!Number.isFinite(e.width)||e.width<4)) return null;
  if(!axis)return null;
  const {ux,uy}=axis;
  for(const e of eyes){
    const x=e.x-e.X,y=e.y-e.Y;
    e.horizontal=(x*ux+y*uy)/e.width;
    e.vertical=(y*ux-x*uy)/e.width; // 画像座標の下を正とする。measureで上向きに変換。
  }
  const mean=key=>(eyes[0][key]+eyes[1][key])/2;
  return {x:mean('horizontal'),y:mean('vertical'),open:mean('open'),eyes,
    axis,cloud:points.map((_,i)=>point(i)),pointCount:points.length};
}

// 正面を指定したときに記録した各眼の位置を、現在の共通軸に戻す。
function centerOnFrame(e,axis,r){
 const {ux,uy}=axis;
 return {x:e.X+e.width*(ux*r.horizontal-uy*r.vertical),
         y:e.Y+e.width*(uy*r.horizontal+ux*r.vertical)};
}
