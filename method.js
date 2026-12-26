'use strict';
// 同じ眼を移動・回転・縮小した例。登録時の基準点は眼の座標系に固定する。
(() => {
 function eye(moved) {
  const id = moved ? 'methodCurrent' : 'methodReference';
  const pose = moved ? 'translate(175 82) rotate(-14) scale(.84)' : 'translate(144 72)';
  const iris = moved ? '68 -18' : '24 -6';
  const lid = 'M-105 6 C-57 -47 43 -60 105 -6 C52 39 -51 44 -105 6Z';
  const description = moved
   ? '顔の傾きに合わせて軸と基準点が移り、虹彩中心が基準点の右上にずれた例'
   : '目頭と目尻の中点から少し右上にある虹彩中心が「前」の基準点になる例';
  return `<svg viewBox="0 0 320 150" role="img" aria-label="${description}">
   <g transform="${pose}" stroke-linecap="round" stroke-linejoin="round">
    <clipPath id="${id}"><path d="${lid}"/></clipPath>
    <path d="${lid}" fill="#fff" stroke="#50697d" stroke-width="2.5"/>
    <g clip-path="url(#${id})">
     <g transform="translate(${iris})">
      <circle r="31" fill="#c6d5df" stroke="#90a9ba" stroke-width="2"/>
      <circle r="13" fill="#668399"/>
     </g>
    </g>
    <path d="M-105 6L105 -6" stroke="#60788d" stroke-dasharray="3 4" fill="none"/>
    <circle cx="-105" cy="6" r="3.5" fill="#183e56"/>
    <circle cx="105" cy="-6" r="3.5" fill="#183e56"/>
    <path d="M0 -6L6 0L0 6L-6 0Z" fill="#183e56" stroke="#fff"/>
    <g transform="translate(24 -6)" stroke="#008275" stroke-width="2" fill="none">
     <path d="M-150 0H130M0 -54V55"/>
     <circle r="17" stroke-width="2.6"/>
     <circle r="3" fill="#008275"/>
    </g>
    ${moved ? `<g transform="translate(24 -6) rotate(-15.26)" fill="#963910">
     <path d="M4 0H30" stroke="#963910" stroke-width="3.5"/>
     <path d="M28 -6L39 0L28 6Z"/>
    </g>` : ''}
    <circle transform="translate(${iris})" r="5.7" fill="#ff8c33" stroke="#42270e" stroke-width="1.8"/>
   </g>
   <g fill="none" stroke-width="1.4">
    <path d="${moved ? 'M124 24L171 76' : 'M97 24L140 66'}" stroke="#183e56"/>
    <path d="${moved ? 'M250 24L231 49' : 'M228 24L175 61'}" stroke="#a3470d"/>
    <path d="${moved ? 'M65 123L89 99 M234 123L197 77' : 'M48 123L24 67 M227 123L174 72'}" stroke="#007067"/>
   </g>
   <g font-size="14" font-weight="600">
    <text x="20" y="19" fill="#183e56">目頭と目尻の中点</text>
    <text x="231" y="19" fill="#973d08">虹彩中心</text>
    <text x="19" y="140" fill="#00685f">顔の横軸</text>
    <text x="196" y="140" fill="#00685f">「前」の基準点</text>
   </g>
  </svg>`;
 }
 window.GazeMethod = {html: `<div class="gazeMethod">
  <h3>「前」の基準点と虹彩の動き</h3>
  <p>動画から取り出した各フレームを MediaPipe Face Landmarker で個別に解析し、目頭・目尻・虹彩中心と顔の姿勢を推定します。顔の変換行列で標準顔の横軸を画像上に投影し、両眼に共通の横軸とします。</p>
  <div class="methodPair">
   <figure>
    <figcaption>1　「前」を登録したとき</figcaption>
    ${eye(false)}
    <p>目頭と目尻の中点を原点に、虹彩中心の横・縦の位置を目幅に対する割合で左右の眼ごとに記録します。</p>
   </figure>
   <figure>
    <figcaption>2　顔が移動し、傾いたとき</figcaption>
    ${eye(true)}
    <p>登録値と現在の中点・目幅・顔の傾きから円の中心を求めます。頭の左右・上下の回転は補正しません。この計算に現在の虹彩中心は使いません。</p>
   </figure>
  </div>
  <p>図は片眼の例です。<b>基準点から虹彩中心までのずれ（矢印）</b>を各眼の目幅に対する割合で表し、横・縦の成分をそれぞれ両眼で平均して方向を推定します。</p>
 </div>`};
})();
