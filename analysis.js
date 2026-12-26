'use strict';
// 通常画面と比較画面の区間解析。グラフ・抽出・CSVは同じ測定行から作る。
(() => {
 const names={closed:'閉眼候補',added:'10%から追加',missed:'100 ms間隔で未検出',blink:'瞬目候補',long:'持続閉眼候補',uncertain:'未確定'};
 const angle=n=>Number.isFinite(n)?(n.toFixed(1)==='360.0'?'0.0':n.toFixed(1))+'°':'—';
 const set=(id,s)=>{if($(id).textContent!==s)$(id).textContent=s};
 const showTime=t=>t==null?'—':sec(t)+' 秒';
 const definitions=document.createElement('dialog');
 definitions.id='definitions';
 definitions.setAttribute('aria-labelledby','definitionTitle');
 definitions.innerHTML=`
 <div class="defTitle"><h2 id="definitionTitle">測定値と解析方法</h2><button id="dismissDefs" autofocus>閉じる</button></div>
 <div class="defBody">
  ${GazeMethod.html}
  <div class="defLead"><strong>相対値の基準（目幅＝100%）</strong>
  <p>左眼と右眼それぞれの目頭から目尻までの直線距離を100%とします。この幅は動画の各時点で測り直します。</p>
  <p>例　目幅が50 pxのとき、まぶたの間隔が10 pxなら開きは20%。半径8%の円はその目では半径4 pxです。</p></div>
  <h3>基準位置と視線方向の推定</h3>
  <p><b>測定するのは、頭に対する眼の向きです。</b>見ている物や場所は求めません。顔の移動、大きさの変化、画像面内の傾きには基準点が追従しますが、頭の左右・上下の回転は補正しません。</p>
  <dl>
   <dt>前の基準</dt><dd>「前」と決めた時点の虹彩中心の位置を左右別に登録。各眼の両端の中点を原点とし、顔の向きから求めた共通の横軸と縦軸を使います。</dd>
   <dt>横・縦のずれ<br>（%）</dt><dd>虹彩中心の座標をその時点の目幅で割り、同じ方法で求めた登録時の値を引いて100倍します。本人の左と上がプラス。元動画の左右反転の有無を反映します。</dd>
   <dt>距離と半径<br>（%）</dt><dd>左右眼のずれを成分ごとに平均し、<b>距離 ＝ √（横の平均² ＋ 縦の平均²）</b>。距離が半径以下なら「前」です。半径は判定に使う円の大きさです。</dd>
   <dt>方向角（°）</dt><dd>基準からのずれの向きです。本人の左が0°、上90°、右180°、下270°。眼球の実際の回転角は測れません。「前」の参考角はCSVの別列だけに記録し、ずれがゼロなら空欄です。</dd>
   <dt>推定方向</dt><dd>「8方向の境界」で各方向と次の方向の境界角を指定します。「一括」は上下左右の4方向を同じ幅にします。「上下・左右別」は左右の幅と上下の幅を別々に調整します。どちらも軸から片側の角度を指定します。「個別」は隣り合う方向ごとに調整できます。初期値は8等分。境界上は角度が増える側に含めます。<span id="angleDef"></span>顔を検出できない場合、複数の顔を検出した場合や、特徴点または姿勢が無効な場合は「保留」です。</dd>
  </dl>
  <h3>測定の確認に使う値</h3>
  <dl>
   <dt>頭の回転と傾き（°）</dt><dd>MediaPipeの顔の変換行列から求めた推定値です。左右回転と傾きは本人の左、上下回転は上が正。「前」の登録時との差も保存します。差が「詳細設定」の角度（初期値15°）を超えた行があると知らせます。仮の目安で、行は除外しません。</dd>
   <dt>左右眼の変位の差（%）</dt><dd>左眼の変位から右眼の変位を引いた値です。差が大きい行では、片眼の検出のずれや遮蔽がないか確認してください。</dd>
  </dl>
  <h3>注視の推定（初期設定ではオフ。「詳細設定」で選びます）</h3>
  <dl>
   <dt>注視</dt><dd>視線がほぼ同じ所にとどまった区間です。横・縦のずれが、区間の中心から許容範囲（目幅に対する%）以内にある状態が、最短時間以上続くことを条件とします。初期値の3%と200 msは仮の値です。何を見ていたかは求めません。方向集計の対象外の行は使いません。</dd>
   <dt>頭の回転の補正</dt><dd>同じ物を見続けていても、頭が回ると横・縦のずれは変わります。頭の角度の正弦の差に係数を掛けて足し、その分を戻します（係数15%なら10°で約2.6%）。初期値の15%は目の寸法を仮定した値で、個人差は補正しません。左右と上下を別々に選べます。推定方向や距離には影響しません。</dd>
   <dt>短い乱れ</dt><dd>決めた時間（初期値100 ms）以内だけ許容範囲を外れて戻った場合は、1つの区間としてつなぎます。</dd>
   <dt>瞬目</dt><dd>決めた時間（初期値400 ms）以下の閉眼候補の前後で視線が同じ所にあれば、1つの区間としてつなぎます。</dd>
   <dt>推定の限界</dt><dd>頭の位置が大きく動いたときや、動く物を目で追ったときは、注視にならないことがあります。頭の回転は10°程度までが目安です。</dd>
  </dl>
  <h3>閉眼候補の抽出と時間による分類</h3>
  <dl>
   <dt>眼瞼開度（%）</dt><dd><b>上まぶたと下まぶたの間隔 ÷ その目の幅 × 100</b>。上下各1点の直線距離を使います。普段の開きに対する割合ではありません。</dd>
   <dt>抽出条件<br>（暫定）</dt><dd id="blinkDefinition"></dd>
   <dt>継続時間で分類</dt><dd>初期設定では時間で分けません。分類する場合は、設定した時間以下を「瞬目候補」、超える区間を「持続閉眼候補」とします。初期値の400 msは仮の値です。開度と時間だけでは完全に閉じたか、まばたきかは確定できません。</dd>
   <dt>未確定</dt><dd>区間の端や欠測で、閉じる前と再び開いた後の両方を確認できない場合です。継続時間は空欄にします。</dd>
   <dt>目視での確認</dt><dd>顔を下に向けたり、下を見たりするときも開きが小さくなり得ます。片眼だけ閉じた場合は抽出対象外です。候補の前後を映像で確認してください。閉眼中にも推定された視線は、元のCSVに残します。</dd>
  </dl>
  <h3>全測定値CSVから視線方向を集計する方法</h3>
  <p>「推定方向」は各時点での元の推定値です。「方向集計対象」が1の行を選んで「集計用方向」を数えます。除外行でも推定値と測定値は保持します。件数はフレーム数または測定時点数で、区間の数や継続時間とは異なります。</p>
  <dl>
   <dt>閉眼候補</dt><dd>1は候補区間内、0は候補区間外です。未確定、保留、欠測、抽出できない場合は空欄です。0は開眼を保証しません。</dd>
   <dt>方向集計対象</dt><dd>候補区間外で推定方向が得られた行は1、それ以外は0です。閉眼の開始行を除外し、再開眼の行から集計に戻します。時間分類や表示の絞り込みによらず、全候補を除外します。</dd>
   <dt>集計用方向</dt><dd>対象行は推定方向と同じ値、除外行は空欄です。「方向集計除外理由」と、抽出に使った開始・再開眼の閾値も保存します。</dd>
   <dt>ELAN用CSV</dt><dd>開始、終了、値の3列だけのCSVです。対象行は「集計用方向」、除外行は「方向集計除外理由」を値とします。左右は映っている本人から見た向きです。初期設定では、同じ値が続く間を1つの注釈にまとめます。まとめるかどうかで、注釈の件数と平均時間は変わります。</dd>
   <dt>詳細設定の値</dt><dd>初期値から変えたかどうかによらず、使った値をCSVの末尾の列に保存します。</dd>
  </dl>
  <h3>間隔を空けて解析した場合との比較</h3>
  <p>解析開始から一定の間隔（初期値100 ms）ごとに、その時刻に表示されるフレームの測定値を取り出し、同じ条件で閉眼候補を再抽出します。時間で分類したときは瞬目候補を比較します。全フレームの候補区間に、その間隔で抽出した候補の開始点がない場合を「未検出」とします。開始時刻や抽出条件を変えると結果も変わります。</p>
  <h3>解析に使ったプログラムと動画</h3>
  <dl>
   <dt>アプリと計算方法</dt><dd>アプリ ${analysisVersion}（CSVの「解析版」）／ 解析アルゴリズム ${GazeProvenance.algorithmVersion}。画面や保存形式だけの変更では、アルゴリズムの版は変わりません。</dd>
   <dt>GitコミットID</dt><dd style="overflow-wrap:anywhere">未取得</dd>
   <dt>動画SHA-256</dt><dd>動画ファイル全体から計算した値です。同じ名前の別ファイルを区別できます。ファイル名だけを変更しても値は同じです。</dd>
   <dt>解析開始・終了日時</dt><dd>解析した端末の日時です。途中停止時は停止までを記録します。閉眼条件を変更して保存し直しても、元の解析日時は変わりません。</dd>
  </dl>
  <h3>測定時刻と再現性</h3>
  <p>開始時刻を含み、終了時刻を含みません。1秒は1,000 msです。「解析の間隔」がフレームの場合は、動画の表示順に0から番号を付け、表示時刻（PTS）と照合した画像を解析します。1なら全フレーム、2なら2フレームに1枚です。間のフレームは使わず、平均もしません。PTSは動画内での表示開始時刻で、撮影機器の時計とは異なります。</p><p>「解析の間隔」がミリ秒の場合は、ブラウザに指定した時刻を記録します。間隔とフレームの長さが合わないと、同じフレームを2回使うことや、使わないフレームが出ることがあります。どちらの単位でも、間隔を空けると短い動作を見逃すことがあります。</p><p>CSVの時刻は整数のミリ秒です。フレームの正確な時刻は「表示時刻_PTS_us」（100万分の1秒単位）にあります。</p>
  <p>MediaPipe Face Landmarkerの点番号は0始まり。目幅は33–133と362–263、虹彩中心は468と473、開きは159–145と386–374です。CSVの「pct」は百分率で、8は8%を表します。計算には丸める前の値を使います。</p>
 </div>`;
 document.body.append(definitions);
 // 詳細設定。初期値は各入力欄の value・checked 属性に置き、変更の有無と復元はそこから求める。
 const amount=(value,unit)=>value+(unit.startsWith('ms')?' ':'')+unit;
 const title=(id,text)=>'<label for="'+id+'">'+text+'</label>';
 const row=(id,name,unit,value,attrs,label=title(id,name))=>`<div class="setRow"><span>${label}</span>
   <span><input id="${id}" type="number" value="${value}" ${attrs} required data-name="${name}" data-unit="${unit}" aria-label="${name}（${unit}）"> ${unit}</span><small>初期値 ${amount(value,unit).replace(/以[上下内]$/,'')}</small></div>`;
 const tick=(id,text,name=text,on='')=>`<label><input id="${id}" type="checkbox" ${on} data-name="${name}">${text}</label>`;
 const whole='min="1" max="60000" step="1"',percent='min="0" max="1000" step="any"';
 const panel=document.createElement('dialog');
 panel.id='settings';
 panel.setAttribute('aria-labelledby','settingsTitle');
 panel.innerHTML=`
 <div class="defTitle"><h2 id="settingsTitle">詳細設定</h2><div class="grow"></div><button id="resetAll">すべて初期値に戻す</button><button id="closeSettings" autofocus>閉じる</button></div>
 <div class="defBody">
  <p class="setNote">変更はすぐに反映します。解析の範囲は、次に解析したときに反映します。</p>
  <p class="setNote">解析に使った「前」の半径、8方向の境界、詳細設定の値は、「CSVを保存」で測定値と一緒に保存されます。</p>
  <div id="conditions">
   <h3>閉眼候補（集計から除く条件）</h3>
   ${row('closePct','閉じたとみなす開度','%以下',10,percent)}
   ${row('reopenPct','再び開いたとみなす開度','%以上',15,percent)}
   ${row('maxMs','瞬目候補の上限','ms',400,whole,tick('classify','継続時間で分類')+title('maxMs','瞬目候補の上限'))}
   <p id="closureNote" class="setNote" role="status"></p>
   <h3>注視の推定 ${tick('fixOn','推定する','注視の推定')}</h3>
   ${row('fixRadius','注視の許容範囲','%以内',3,'min="0.1" max="40" step="any"',title('fixRadius','中心からの許容範囲'))}
   ${row('fixMin','注視の最短時間','ms以上',200,whole,title('fixMin','最短時間'))}
   ${row('fixGapMs','短い乱れの上限','ms以内',100,whole,tick('fixGap','短い乱れをまたぐ','短い乱れをまたぐ','checked'))}
   ${row('fixBlinkMs','またぐ瞬目の上限','ms以下',400,whole,tick('fixBlink','瞬目をまたぐ','瞬目をまたぐ','checked'))}
   ${row('fixShift','頭の回転の補正係数','%',15,'min="0" max="100" step="any"',tick('fixYaw','頭の左右回転','頭の左右回転の補正','checked')+tick('fixPitch','上下回転を補正','頭の上下回転の補正','checked')+title('fixShift','係数'))}
   <h3>確認の目安（判定は変わりません）</h3>
   ${row('headLimit','頭の回転の目安','°',15,'min="0" max="180" step="any"',title('headLimit','頭の回転がこの角度を超えたら知らせる'))}
   ${row('longSec','長い閉眼候補の目安','秒',1,'min="0" max="3600" step="any"',title('longSec','閉眼候補がこの長さを超えたら知らせる'))}
   <h3>時刻と比較</h3>
   ${row('splitMs','時刻の途切れ','ms',100,whole,title('splitMs','時刻がこれより空いたら区間を切る'))}
   ${row('baseClose','比べる開始条件','%',10,percent,title('baseClose','閉眼の開始条件を比べる基準'))}
   ${row('compareMs','比べる間隔','ms',100,whole,title('compareMs','間隔を空けて解析した場合と比べる間隔'))}
   <h3>ELAN用CSV</h3>
   ${tick('elanMerge','同じ方向が続く間を1つの注釈にまとめる','ELAN用CSVのまとめ','checked')}
   <p class="setNote">オフにすると、解析した時点ごとに1つの注釈にします。合計時間は同じですが、注釈の件数と平均時間は変わります。どちらで保存したかは、ファイル名と注釈層の名前に入ります。</p>
  </div>
  <h3>解析の範囲</h3>
  <div id="rangeHost"></div>
  <p class="setNote">開始時刻以上、終了時刻未満を解析します。顔を検出できない時点も行を残します。</p>
  <h3>画面に追加する表示</h3>
  <div id="views">${tick('viewEyes','左右眼の測定値')}${tick('viewAngle','方向角のグラフ')}${tick('viewOpening','眼瞼開度のグラフ')}${tick('viewEvents','閉眼候補の一覧')}${tick('viewFrames','フレーム番号')}</div>
 </div>`;
 document.body.append(panel);
 $('rangeHost').append($('rangeFields'));
 $('save').insertAdjacentHTML('afterend','<button id="saveElan" disabled>ELAN用CSVを保存</button>');
 $('pick').insertAdjacentHTML('beforebegin','<button id="openSettings" aria-haspopup="dialog">詳細設定</button><button id="openDefs" aria-haspopup="dialog">測定値と解析方法</button>');
 $('openSettings').onclick=()=>{panel.showModal();panel.scrollTop=0};
 $('closeSettings').onclick=()=>panel.close();
 // 無効な入力は NaN とし、それを使う計算だけを止める。
 const val=id=>$(id).value&&$(id).checkValidity()?$(id).valueAsNumber:NaN;
 const altered=e=>e.type==='checkbox'?e.checked!==e.defaultChecked:e.valueAsNumber!==+e.defaultValue;
 const conditionInputs=[...$('conditions').querySelectorAll('input')],viewInputs=[...$('views').querySelectorAll('input')];
 const wholeRange=()=>ms($('start').value)===0&&ms($('end').value)===duration;
 window.GazeSettings={isInitial:()=>![...conditionInputs,...viewInputs].some(altered)&&!frameMode()&&wholeRange()&&$('interval').value==='100'};
 const restore=list=>{for(const e of list)if(e.type==='checkbox')e.checked=e.defaultChecked;else e.value=e.defaultValue};
 $('dismissDefs').onclick=()=>definitions.close();
 function readSettings(){
  const classify=$('classify').checked;
  const close=val('closePct'),reopen=val('reopenPct'),splitMs=val('splitMs'),maxMs=classify?val('maxMs'):null;
  return close<reopen&&splitMs>0&&(!classify||maxMs>0)?{close,reopen,maxMs,splitMs}:null;
 }
 function define(){
  const [a,b]=boundaries();
  set('angleDef','現在の「左上」は'+a+'°以上'+b+'°未満です。');
  const cfg=readSettings();
  set('blinkDefinition',cfg?
   '両眼がそれぞれ'+cfg.reopen+'%以上になった後、両眼とも'+cfg.close+'%以下になった時点から、両眼とも'+cfg.reopen+'%以上に戻る直前まで。途中の値では直前の状態を保ちます。'+(cfg.maxMs===null?'現在は時間で分けません。':'現在の瞬目候補の上限は'+cfg.maxMs+' msです。')+'「解析の間隔」がミリ秒の場合は、'+cfg.splitMs+' msを超えると抽出しません。フレームの場合は、隣接時刻の差が'+cfg.splitMs+' msを超える箇所で連続性を区切ります。2フレームごと以上では、指定した間隔の1.5倍までは区切りません。':
   '抽出条件が無効です。「詳細設定」で、閉じる値より開く値を大きくし、時間は正の整数にしてください。');
  definitions.showModal();definitions.scrollTop=0;
 }
 $('openDefs').onclick=define;
 document.querySelector('.export').insertAdjacentHTML('beforeend',`
 <div id="changedInfo" hidden><span id="changedText"></span><button id="resetChanged">初期値に戻す</button></div>
 <div id="different" hidden>解析条件が変更されました。表・グラフ・CSVは前回の解析結果です。新しい条件で解析するには「解析する」を選択してください。</div>
 <div id="qualityInfo" hidden><strong>測定の確認</strong><span id="headInfo"></span><span id="closureInfo"></span></div>
 <div id="analysisHint">解析すると、方向ごとの集計と時間ごとの変化を表示します。</div>
 <div id="history" hidden>
  <div class="results">
   <div id="directionCounts"><h2>方向ごとの集計</h2>
    <table><thead><tr><th scope="col">方向</th><th scope="col" id="countUnit"></th><th scope="col">割合</th></tr></thead><tbody id="countRows"></tbody></table>
    <p id="csvCount"></p>
    <p id="elanNote"></p>
   </div>
   <div class="trendBox">
    <div class="traceHead"><h2>時間ごとの変化</h2></div>
    <div id="sampleAt"></div>
    <div class="chartScroll"><canvas id="trend" tabindex="0" aria-label="上から距離、推定方向などの時間変化。クリックまたは左右キーで動画を移動"></canvas></div>
    <div class="traceLegend">
     <span id="legendTitle">背景</span><span class="swatch blink" id="legendClosed">閉眼候補</span><span class="swatch long">持続閉眼候補</span><span class="swatch uncertain">未確定</span>
     <div class="grow"></div><span>クリックか左右キーで映像を移動できます。</span><button id="goVideo">映像を見る ↑</button>
    </div>
   </div>
  </div>
  <div id="fixPanel" hidden>
   <div class="traceHead"><h2>注視の推定</h2><span id="fixTotals" role="status"></span><div class="grow"></div><button id="prevFix">← 前の注視</button><button id="nextFix">次の注視 →</button><button id="saveFixations">注視区間をCSVで保存</button></div>
   <b id="fixTitle"></b>
   <p id="fixHint">視線がほぼ同じ所にとどまった区間を推定します。何を見ていたかは分かりません。補正の効果は計算で確かめた段階です。</p>
  </div>
  <div id="blinkPanel" hidden>
   <div class="traceHead"><h2>閉眼候補の一覧</h2><span id="blinkTotals" role="status"></span><div class="grow"></div><button id="showTrend">グラフへ ↑</button></div>
   <div class="directionTools">
    <details id="directionBreakdown"><summary id="directionTotals"></summary>
     <table><thead><tr><th scope="col">推定方向</th><th scope="col">除外前</th><th scope="col">除外</th><th scope="col">集計対象</th></tr></thead><tbody id="directionRows"></tbody></table>
     <p>閉眼候補、未確定、保留、欠測を除外します。表示を絞り込んでも全測定値のCSVにはすべての行を保存します。</p>
    </details>
    <button id="saveAllRows">全測定値をCSVで保存</button>
   </div>
   <p id="blinkHint"></p>
   <div id="eventsBox">
    <div id="closureDiff" hidden></div>
    <div class="traceHead">
     <div class="eventFilters" role="group" aria-label="背景と一覧に表示する区間">
      <button id="addedBlinks" aria-pressed="false" data-kind="added" hidden></button>
      <button id="onlyBlinks" aria-pressed="false" data-kind="blink">瞬目候補のみ</button>
      <button id="onlyLong" data-kind="long" aria-pressed="false">持続閉眼候補</button>
      <button data-kind="uncertain" aria-pressed="false">未確定</button>
      <button id="missedBlinks" data-kind="missed" aria-pressed="false" hidden></button>
      <button id="allEvents"  data-kind="all" aria-pressed="true">すべて</button>
     </div>
     <div class="grow"></div><button id="saveEvents">抽出区間をCSVで保存</button>
    </div>
    <div id="compareInfo" hidden></div>
    <div id="eventReview" hidden>
     <div class="traceHead"><b id="eventTitle"></b><div class="grow"></div><label id="sixLabel"><input id="sixFrames" type="checkbox">最小開度の前後を6コマで表示</label><button id="prevEvent">← 前の区間</button><button id="nextEvent">次の区間 →</button></div>
     <div id="eyeStrip"></div>
     <p id="stripNote">画像を押すと、解析画面でその時刻の映像を確認できます。</p>
    </div>
    <div id="eventList"></div>
    <p class="eventFoot">表示条件はグラフの背景、一覧、区間CSVに適用します。全測定値のCSVは「方向集計対象」が1の行で集計してください。</p>
   </div>
  </div>
 </div>`);
 const scrollToPanel=node=>node.scrollIntoView({block:'start'});
 const showViewer=()=>scrollToPanel(document.querySelector('.viewer'));
 $('goVideo').onclick=showViewer;
 $('showTrend').onclick=async()=>{
  const event=visible[selected];
  if(event&&!busy&&!playing){hover=-1;await goRow(rows[nearest(event.minTime)])}
  scrollToPanel($('history'));
 };
 let comparison=null,delta=null;
 const context=document.createElement('div');
 context.id='estimateContext';context.hidden=true;
 document.querySelector('.analysis .radius').before(context);
 let snapshot=null,settings=null,events=[],visible=[],filter='all',hover=-1,selected=-1;
 const labelFor=kind=>kind==='all'?'すべて':names[kind];
 function nearest(t){
  let a=0,b=rows.length;
  while(a<b){const k=(a+b)>>>1;if(rows[k][0]<t)a=k+1;else b=k}
  if(a===0)return 0;
  if(a===rows.length||t-rows[a-1][0]<rows[a][0]-t)return a-1;
  return a;
 }
 const isNative=()=>rows[0]?.[38]==='フレーム';
 const tooCoarse=()=>!isNative()&&rows[0][12]>val('splitMs');
 const goRow=r=>jump(r[0],r[35]??null,r[38]==='時間間隔');
 const withSeconds=t=>t===null?'—':sec(t);
 const elapsed=e=>e.duration==null?'—':e.duration+' ms';
 const filterBtns=document.querySelectorAll('.eventFilters button');

 // 別の動画要素に指定時刻を読み込み、グラフの選択や本体の再生を変えずに目元を比較する。
 let previewVideo=null,previewKey='';
 function releaseStrip(){
  if(previewVideo){
   previewVideo.removeAttribute('src');previewVideo.load();previewVideo=null;
  }
  $('eyeStrip').replaceChildren();previewKey='';
 }
 async function renderStrip(e){
  releaseStrip();
  const clip=document.createElement('video');
  clip.muted=true;clip.playsInline=true;clip.preload='auto';previewVideo=clip;
  const byFrame=isNative(),atMin=nearest(e.minTime);
  let before=e.i0-1;
  while(before>=0&&rows[before][1]!=='保留'&&
   !(rows[before][23]>=settings.reopen&&rows[before][29]>=settings.reopen))before--;
  const six=byFrame&&rows.length>=6&&$('sixFrames').checked;
  const first=Math.max(0,Math.min(rows.length-6,before===atMin-2?atMin-3:atMin-2));
  const positions=six?Array.from({length:Math.min(6,rows.length)},(_,j)=>first+j):[before,atMin,e.end==null?-1:e.i1+1];
  const rightFirst=rows[0][11]==='なし';
  const tiles=positions.map((idx,j)=>{
   const r=rows[idx],title=six?(idx===atMin?'開度最小':idx>=e.i0&&idx<=e.i1?'区間内':''):['直前の開眼','開度最小','再開眼'][j];
   const button=document.createElement('button');
   button.disabled=true;button.textContent=(r&&byFrame?'#'+r[35]+'　':'')+title+'　確認できず';$('eyeStrip').append(button);
   if(!r||r[1]==='保留')return;
   const values=['左眼 '+fmt(r[23]),'右眼 '+fmt(r[29])];
   if(rightFirst)values.reverse();
   if(idx===atMin)button.className='minOpening';
   button.innerHTML='<span>'+(title?title+'　':'')+(byFrame?'#'+r[35]+' · ':'')+showTime(r[0])+'</span><canvas width="640" height="168"></canvas><small>'+values.map(v=>'<b>'+v+'</b>').join('')+'</small>';
   button.onclick=async()=>{if(busy||playing)return;await goRow(r);showViewer()};
   return {r,button};
  });
  const currentNote='画像を押すと、その時刻に移動します。左右は本人基準です。緑の枠は区間内で両眼の平均開度が最小の時点です。';
  set('stripNote','目元の映像を読み込み中…');
  function waitFor(event,act){
   return new Promise((resolve,reject)=>{
    const dispose=()=>{clearTimeout(timer);clip.removeEventListener(event,done);clip.removeEventListener('error',fail);clip.removeEventListener('emptied',fail)};
    const done=()=>{dispose();resolve()},fail=()=>{dispose();reject(Error('映像の読み込みに失敗しました'))};
    const timer=setTimeout(fail,12000);
    clip.addEventListener(event,done);clip.addEventListener('error',fail);clip.addEventListener('emptied',fail);
    act();
   })
  }
  try{
   if(!byFrame)await waitFor('loadeddata',()=>{clip.src=url});
   for(const {r,button} of tiles.filter(Boolean)){
    if(clip!==previewVideo)return;
    const t=r[0]/1000;
    const image=byFrame?(await timeline.get(r[35])).canvas:clip;
    if(!byFrame&&Math.abs(clip.currentTime-t)>1e-7)await waitFor('seeked',()=>clip.currentTime=t);
    if(clip!==previewVideo)return;
    const c=button.querySelector('canvas').getContext('2d'),{width:w,height:h}=c.canvas;
    const x=(r[20]+r[26])/2,y=(r[21]+r[27])/2,eye=Math.max(r[22],r[28]);
    const scale=Math.min(w/(Math.abs(r[20]-r[26])+2.3*eye),h/(Math.abs(r[21]-r[27])+1.25*eye));
    c.fillStyle='#132c41';c.fillRect(0,0,w,h);c.drawImage(image,w/2-x*scale,h/2-y*scale,r[16]*scale,r[17]*scale);
    button.disabled=false;
   }
   set('stripNote',currentNote);
  }catch{if(clip===previewVideo)set('stripNote','目元を取得できませんでした。グラフから該当時刻の映像を確認してください。')}
 }
 function choose(i){
  if(!visible[i])return;
  selected=i;
  const e=visible[i];
  $('prevEvent').disabled=i===0;$('nextEvent').disabled=i===visible.length-1;
  set('eventTitle',(i+1)+' / '+visible.length+'　'+names[e.kind]+(isNative()?'　#'+rows[e.i0][35]+(e.i0===e.i1?'':'〜#'+rows[e.i1][35]):'')+'　'+showTime(e.start)+' 〜 '+showTime(e.end)+'　'+(e.reason||elapsed(e)));
  $('eventReview').hidden=false;
  for(const b of $('eventList').querySelectorAll('button'))b.setAttribute('aria-pressed',+b.dataset.index===i);
  $('sixLabel').hidden=!isNative()||rows.length<6;
  const key=[e.start,e.end,e.minTime,settings.reopen,isNative()&&$('sixFrames').checked].join('/');
  if(previewKey!==key){renderStrip(e);previewKey=key}
 }
 const pageSize=30;
 function listPage(target=0){
  const host=$('eventList');host.replaceChildren();
  if(!visible.length){
   host.textContent='この条件に該当する区間はありません。';
   selected=-1;$('eventReview').hidden=true;releaseStrip();return;
  }
  const first=Math.floor(target/pageSize)*pageSize;
  const head=document.createElement('div');head.className='intervalRow intervalHead';
  head.innerHTML='<span>区分</span><span>開始（秒）</span><span>再開眼（秒）</span><span>時間（ms）</span><span>最小開度</span><span>標本数・備考</span>';host.append(head);
  for(let i=first;i<Math.min(visible.length,first+pageSize);i++){
   const e=visible[i],btn=document.createElement('button');
   btn.className='intervalRow';btn.dataset.index=i;
   for(const text of [names[e.kind],sec(e.start),withSeconds(e.end),e.duration??'—',fmt(e.min),(e.i1-e.i0+1)+(isNative()?' フレーム　':' 点　')+e.reason]){
    const s=document.createElement('span');s.textContent=text;btn.append(s)
   }
   btn.onclick=()=>{choose(i);scrollToPanel($('eventReview'))};
   host.append(btn);
  }
  if(visible.length>pageSize){
   for(const [start,title] of [[first-pageSize,'前の30件'],[first+pageSize,'次の30件']]){
    const b=document.createElement('button');b.textContent=title;b.disabled=!visible[start];
    b.onclick=()=>{listPage(start);scrollToPanel($('eventList'))};host.append(b);
   }
  }
  choose(target);
 }
 function move(offset){
  const i=selected+offset;
  if(Math.floor(i/pageSize)!==Math.floor(selected/pageSize))listPage(i);else choose(i)
 }
 $('sixFrames').onchange=()=>choose(selected);
 $('prevEvent').onclick=()=>move(-1);$('nextEvent').onclick=()=>move(1);
 function eventAt(i){
  let a=0,b=events.length;
  while(a<b){const k=(a+b)>>>1;if(events[k].i1<i)a=k+1;else b=k}
  return events[a]?.i0<=i?events[a]:null;
 }
 function updateContext(){
  if(!snapshot||running||!settings){context.hidden=true;return}
  const i=nearest(at),e=eventAt(rows[i][0]>at?i-1:i);
  const active=e&&at>=e.start&&at<(e.end??(rows[e.i1][0]+.0001))?e:null;
  context.hidden=!active;
  if(active)context.textContent=names[active.kind]+'の区間です。閉眼中も虹彩中心が推定されるため、方向の解釈には原画像の確認が必要です。';
 }
 function applyFilter(){
  visible=filter==='all'?events:filter==='added'?delta.added:filter==='missed'?comparison.missed:events.filter(e=>e.kind===filter);
  filterBtns.forEach(btn=>btn.setAttribute('aria-pressed',filter===btn.dataset.kind));
  $('saveEvents').disabled=!visible.length;
  set('showTrend',visible.length?'最小開度の時点を表示 ↑':'グラフへ ↑');
  if(views.events)listPage();
  draw();updateContext();
 }
 filterBtns.forEach(btn=>btn.onclick=()=>{filter=btn.dataset.kind;applyFilter()});
 function syncSettings(){
  const classify=$('classify').checked,cfg=readSettings();
  $('maxMs').disabled=!classify;
  $('fixGapMs').disabled=!$('fixGap').checked;$('fixBlinkMs').disabled=!$('fixBlink').checked;
  $('fixShift').disabled=!$('fixYaw').checked&&!$('fixPitch').checked;
  $('closureNote').classList.toggle('invalid',!cfg);
  set('closureNote',cfg?'各眼の目幅を100%とします。両眼の開眼を確認後に抽出します。'+
    (classify?'上限以下は瞬目候補、超えると持続閉眼候補です。':''):
    '閉眼候補を抽出できません。閉じる値は0%以上、開く値はそれより大きくし、時間は1 ms以上の整数にしてください。');
 }
 // 詳細設定のうち、測定や判定に使う値が初期値と違うことを基本の画面でも分かるようにする。
 function showChanged(){
  const list=conditionInputs.filter(altered).map(e=>e.dataset.name+' '+(e.type==='checkbox'?(e.checked?'オン':'オフ'):Number.isNaN(val(e.id))?'無効な値':amount(e.value,e.dataset.unit)));
  const range=[$('start'),$('end')].every(e=>e.value&&e.checkValidity())?wholeRange()?'動画全体':sec(ms($('start').value))+'〜'+sec(ms($('end').value))+' 秒':'範囲が無効';
  set('rangeInfo',duration?range:'');
  if(duration&&!wholeRange())list.push('解析の範囲');
  $('changedInfo').hidden=!list.length;
  set('changedText','詳細設定が初期値から変わっています　'+list.slice(0,4).join('、')+(list.length>4?'、ほか '+(list.length-4)+' 件':''));
 }
 let views={splitMs:100};
 function applyViews(){
  const {splitMs}=views,on=id=>$(id).checked;
  views={splitMs,angle:on('viewAngle'),opening:on('viewOpening'),events:on('viewEvents')};
  document.querySelector('.frameRow').hidden=!on('viewFrames');
  if($('eyeValues'))$('eyeValues').open=on('viewEyes');
  $('blinkPanel').hidden=!views.events;
  if(!views.events){filter='all';releaseStrip()}
  if(snapshot)applyFilter();
 }
 $('viewEyes').parentElement.hidden=!$('eyeValues');
 if($('eyeValues'))$('eyeValues').addEventListener('toggle',()=>{$('viewEyes').checked=$('eyeValues').open});
 $('views').addEventListener('input',applyViews);
 function resetConditions(){
  restore(conditionInputs);
  $('start').value=0;if(duration)$('end').value=sec(duration);
  filter='all';extract();updateFixation();updateHistory();
 }
 $('resetChanged').onclick=resetConditions;
 $('resetAll').onclick=()=>{restore(viewInputs);applyViews();resetConditions()};
 // 注意を示すだけで、測定値・抽出・集計対象は変えない。
 function showQuality(unit){
  const h=headSummary(rows,val('headLimit')),f=settings?GazeBlink.reviewFlags(events,val('longSec')*1000):null;
  const measured=h.total-h.missing;
  set('headInfo',!measured?'頭の角度を取得できませんでした。':h.turned?'頭の回転が「前」の登録時から'+h.limit+'°を超えた行　'+h.turned+' / '+measured+' '+unit+'（最大　左右 '+h.yaw.toFixed(1)+'°・上下 '+h.pitch.toFixed(1)+'°）'+(h.missing?'　頭の角度なし '+h.missing+' '+unit:'')+'　虹彩の変位に頭の回転の影響が混ざります。集計からは除外していません。':'');
  const notes=[];
  if(f?.long)notes.push(f.longMs/1000+'秒を超える閉眼候補 '+f.long+' 件（'+f.longRows+' '+unit+'）');
  if(f?.open)notes.push('再開眼を確認できない区間 '+f.open+' 件（'+f.openRows+' '+unit+'）');
  set('closureInfo',notes.length?notes.join('、')+'を方向の集計から除外しています。下を見ている場面や目を細めた表情でないか、映像で確認してください。':'');
  $('qualityInfo').hidden=!(h.turned||!measured||notes.length);
 }
 // 表示中の候補一覧とは独立に、全測定値のCSVと集計に同じ判定結果を使う。
 let aggregation=null;
 function updateAggregation(){
  const splitMs=val('splitMs');
  aggregation=GazeBlink.directionSummary(rows,events,settings,splitMs>0?splitMs:undefined);
  const {included,closed,byDirection}=aggregation;
  const unit=isNative()?'フレーム':'時点',other=rows.length-included-closed;
  const cell=(row,text,tag='td')=>{const c=document.createElement(tag);c.textContent=text;if(tag==='th')c.scope='row';row.append(c)};
  set('countUnit',unit+'数');
  $('countRows').replaceChildren(...['前',...dirs].map(label=>{
   const row=document.createElement('tr'),kept=byDirection.get(label)?.kept??0;
   cell(row,label,'th');cell(row,settings?kept:'—');cell(row,settings&&included?(100*kept/included).toFixed(1)+'%':'—');
   return row;
  }));
  set('csvCount',settings?included+' / '+rows.length+' '+unit+'を集計。'+[closed?'閉眼候補 '+closed:'',other?'その他（保留・未確定など） '+other:''].filter(Boolean).join('、')+(closed||other?' は除外。':''):
    (tooCoarse()?'間隔 '+rows[0][12]+' msが、「詳細設定」の「時刻がこれより空いたら区間を切る」'+splitMs+' msより長いため、集計できません。':'「詳細設定」の閉眼候補か時刻の値が無効なため、集計できません。')+'元の測定値はCSVに保存できます。');
  set('directionTotals','除外前後の内訳');
  showQuality(unit);
  updateFixation();
  updateElan();
  const host=$('directionRows');
  host.replaceChildren();
  for(const label of ['前',...dirs,'保留']){
   const count=byDirection.get(label);
   if(!count)continue;
   const row=document.createElement('tr');
   cell(row,label,'th');
   for(const value of [count.all,count.all-count.kept,count.kept])cell(row,value);
   host.append(row);
  }
 }
 // ELANに読み込む注釈。集計と同じ判定結果から作る。見出しはELANで注釈層の名前になる。
 let elan=[];
 function updateElan(){
  const merge=$('elanMerge').checked,splitMs=val('splitMs');
  elan=settings&&aggregation?GazeBlink.annotations(rows,aggregation,merge,splitMs):[];
  $('saveElan').disabled=!elan.length;
  set('elanNote',!elan.length?'':merge?'ELAN用CSVは、同じ方向が続く間を1つの注釈にまとめます（'+elan.length+' 件）。「詳細設定」で、まとめずに保存することもできます。':
   'ELAN用CSVは、解析した時点ごとに1つの注釈にします（'+elan.length+' 件）。まとめる場合と合計時間は同じですが、件数と平均時間は変わります。');
 }
 $('saveElan').onclick=()=>{
  if(!runInfo||snapshot!==rows||running||!elan.length)return;
  const merge=$('elanMerge').checked,text=[['開始_ms','終了_ms','自動判定_半径'+rows[0][4]+'%'+(merge?'':'_まとめなし')],...elan].map(r=>r.join(',')+'\r\n');
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff',...text],{type:'text/csv;charset=utf-8'}));
  link.download='ELAN用_'+(merge?'まとめあり':'まとめなし')+'_'+saveAs.replace(/\.csv$/,aggregation.suffix+'.csv');link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
 };
 // 注視の推定。測定済みの行から求め直すので、条件や補正を変えても再解析は要らない。
 let fixation=null,fixIndex=-1;
 function readFixation(){
  if(!$('fixOn').checked)return null;
  const [yaw,pitch,gap,blink]=['fixYaw','fixPitch','fixGap','fixBlink'].map(id=>$(id).checked);
  return {radius:val('fixRadius'),minMs:val('fixMin'),yaw,pitch,gap,blink,gapMs:val('fixGapMs'),blinkMs:val('fixBlinkMs'),shiftPct:val('fixShift'),splitMs:val('splitMs')};
 }
 function updateFixation(){
  const options=readFixation();
  $('fixPanel').hidden=!options;
  if(!aggregation)return;
  fixation=GazeBlink.fixations(rows,events,aggregation,options,!!settings);
  fixIndex=-1;
  const unit=isNative()?'フレーム':'時点',{state,list,kept,total}=fixation;
  set('fixTotals',state==='なし'?'':state==='不可'?(settings?'「詳細設定」の注視の値を確認してください。':'閉眼候補を抽出できるときに推定できます。「詳細設定」を確認してください。'):
   list.length+' 区間　｜　方向集計の対象 '+total+' '+unit+'のうち '+kept+'（'+(total?100*kept/total:0).toFixed(1)+'%）');
  showFixation();
 }
 function showFixation(){
  const list=fixation?.list??[],f=list[fixIndex];
  $('prevFix').disabled=fixIndex<1;$('nextFix').disabled=fixIndex>=list.length-1;$('saveFixations').disabled=!list.length;
  set('fixTitle',f?(fixIndex+1)+' / '+list.length+'　'+sec(f.start)+' 〜 '+sec(f.end)+' 秒　'+f.duration.toFixed(0)+' ms　'+f.direction+(f.edge?'　'+f.edge:''):list.length?'区間を選ぶと、その中ほどの映像に移動します。':'');
 }
 async function moveFixation(offset){
  const f=fixation?.list[fixIndex+offset];
  if(!f||busy||playing)return;
  fixIndex+=offset;showFixation();hover=-1;
  await goRow(rows[(f.i0+f.i1)>>1]);
 }
 $('prevFix').onclick=()=>moveFixation(-1);$('nextFix').onclick=()=>moveFixation(1);
 // 詳細設定で変えられる値のうち、これまでの列にないもの。使った値を3種類のCSVの末尾に残す。
 const conditionFields=['時刻の途切れ_ms','注視_短い乱れの上限_ms','注視_瞬目の上限_ms','注視_頭の回転の補正係数_pct','頭の回転の目安_deg','長い閉眼候補の目安_秒','閉眼開始条件の比較基準_pct','比較用の間隔_ms'];
 function conditionValues(){
  const on=fixation?.state==='あり',checked=id=>on&&$(id).checked;
  return [['splitMs',true],['fixGapMs',checked('fixGap')],['fixBlinkMs',checked('fixBlink')],['fixShift',checked('fixYaw')||checked('fixPitch')],['headLimit',true],['longSec',true],['baseClose',true],['compareMs',true]]
   .map(([id,used])=>used&&Number.isFinite(val(id))?val(id):null);
 }
 $('saveFixations').onclick=()=>{
  if(!runInfo||snapshot!==rows||running||!fixation?.list.length)return;
  const r=rows[0],fields=['注視区間番号','開始_ms','終了_ms','継続_ms','行数','またいだ行数','開始フレーム_0始まり','最終フレーム_0始まり','中心_本人左正_pct','中心_上正_pct','中心からのばらつき_pct','最多の推定方向','頭の左右回転の幅_deg','頭の上下回転の幅_deg','端の状態',...fixation.fields.slice(6),'閉じる上限_pct','再開眼下限_pct','半径_pct','動画名','元動画反転','基準時刻_ms','解析単位','間隔_ms','解析開始_ms','指定終了_ms','解析状態','解析版'];
  const common=[...fixation.conditions,settings.close,settings.reopen,r[4],r[15],r[11],r[10],r[38],r[12],r[13],r[14],rows.length===processedTotal?'完了':'途中まで',r[32],...runInfo,...conditionValues(),r[60]];
  const data=fixation.list.map((f,i)=>[i+1,wholeMs(f.start),wholeMs(f.end),f.duration,f.i1-f.i0+1,f.bridged,rows[f.i0][35],rows[f.i1][35],f.x,f.y,f.spread,f.direction,f.yawRange,f.pitchRange,f.edge,...common]);
  const blob=new Blob(['\ufeff',...[[...fields,...GazeProvenance.fields,...conditionFields,'フレーム間隔'],...data].map(row=>row.map(cell).join(',')+'\r\n')],{type:'text/csv;charset=utf-8'});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);
  link.download='fixation_'+saveAs.replace(/\.csv$/,aggregation.suffix+fixation.suffix+'.csv');link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
 };
 $('save').onclick=()=>{
  // 継続上限は抽出区間のCSVと同じ列名・同じ意味。時間で分類しないときは空欄。
  if(snapshot===rows&&aggregation&&!running)saveMeasurements(aggregation,fixation,{fields:[...conditionFields,'継続上限_ms','フレーム間隔'],values:[...conditionValues(),settings?.maxMs??null,rows[0][60]]});
 };
 $('saveAllRows').onclick=()=>$('save').click();
 function extract(){
  syncSettings();
  if(!snapshot)return;
  if(document.title.includes('・閉眼候補'))document.title='視線解析 ｜ 区間解析';
  const splitMs=val('splitMs'),coarse=tooCoarse(),plan=isNative()?GazeBlink.framePlan(rows,splitMs>0?splitMs:100):null;
  const step=plan?plan.span(rows[0]):rows[0][12];
  views={...views,splitMs:plan?plan.limit:splitMs>0?splitMs:100};
  settings=coarse?null:readSettings();
  $('eventsBox').hidden=!settings;
  if(!settings){
   events=[];visible=[];comparison=null;delta=null;releaseStrip();context.hidden=true;
   selected=-1;set('showTrend','グラフへ ↑');
   set('blinkTotals','抽出対象外');
   set('blinkHint',coarse?'間隔が'+step+' msです。「解析の間隔」を'+splitMs+' ms以下にするか、単位をフレームにして再解析してください。':'閉眼候補の条件を確認してください。');
   updateAggregation();$('saveEvents').disabled=true;draw();return
  }
  const classify=settings.maxMs!==null,category=classify?'瞬目候補':'閉眼候補';
  $('onlyBlinks').hidden=$('onlyLong').hidden=!classify;
  if(!classify&&['blink','long'].includes(filter))filter='all';
  set('legendClosed',category);
  events=GazeBlink.detect(rows,settings);
  updateAggregation();
  const counts={closed:0,blink:0,long:0,uncertain:0};
  events.forEach(e=>counts[e.kind]++);
  const total=events.length-counts.uncertain;
  set('blinkTotals','計 '+total+' 件'+(classify?'　瞬目候補 '+counts.blink+' 件　持続閉眼候補 '+counts.long+' 件':'')+'　未確定 '+counts.uncertain+' 件');
  set('blinkHint',classify&&settings.maxMs<step?'上限が測定間隔より短いため、瞬目候補は抽出されません。':'下を見たときにも開度は小さくなります。前後の目元を確認してください。時間は開始から再開眼までの観測値です。');
  const base=val('baseClose'),every=val('compareMs');
  names.added=base+'%から追加';names.missed=every+' ms間隔で未検出';
  delta=base>=0&&settings.close!==base&&settings.reopen>base?GazeBlink.compareThreshold(rows,events,settings,base):null;
  $('addedBlinks').hidden=!delta?.added.length;
  $('closureDiff').hidden=!delta;
  if(delta){
   set('closureDiff','開始条件だけを変更　'+base+'%で '+delta.baselineCount+' 件 → '+settings.close+'%で '+total+' 件　｜　追加 '+delta.added.length+' 件　消失 '+delta.removed.length+' 件　時刻変更 '+delta.changed.length+' 件（未確定を除く）');
   set('addedBlinks',names.added+'（'+delta.added.length+'件）');
  }
  if(filter==='added'&&!delta?.added.length)filter='all';
  comparison=isNative()&&processedTotal===rows.length?GazeBlink.compareInterval(rows,events,settings,every):null;
  $('missedBlinks').hidden=$('compareInfo').hidden=!comparison;
  if(comparison){
   set('missedBlinks',names.missed+'（'+comparison.missed.length+'件）');
   set('compareInfo',every+' msごとに再抽出　'+comparison.steps+' 時点・'+category+' '+comparison.count+' 件。全フレームで検出した'+category+'のうち '+comparison.missed.length+' 件は、この間隔では対応する開始点がありません。');
  }else if(filter==='missed')filter='all';
  applyFilter();
 }
 $('conditions').addEventListener('input',e=>{
  if(e.target.id==='elanMerge')updateElan();
  else if(e.target.id.startsWith('fix')){syncSettings();updateFixation();draw()}else extract();
  showChanged();
 });
 syncSettings();applyViews();
 $('saveEvents').onclick=()=>{
  if(!runInfo||!settings||!visible.length||snapshot!==rows||running)return;
  const r=rows[0],partial=rows.length!==processedTotal,base=val('baseClose'),every=val('compareMs'),extra=conditionValues();
  const found=e=>comparison&&['blink','closed'].includes(e.kind)?(comparison.missed.includes(e)?'未検出':'検出'):null;
  const against=e=>!delta||e.kind==='uncertain'?null:delta.added.includes(e)?'追加':delta.changed.includes(e)?'時刻変更':'共通';
  const fields=['区分','観測開始_ms','再開眼_ms','継続_ms','最終対象時刻_ms','時点数','最小時刻_ms','最小両眼平均_pct','最小時の左眼_pct','最小時の右眼_pct','未確定理由','閉じる上限_pct','再開眼下限_pct','継続上限_ms','間隔_ms','解析開始_ms','指定終了_ms','最終測定時刻_ms','解析状態','表示条件','動画名','元動画反転','基準時刻_ms','半径_pct','解析版','モデル','実行環境','解析単位','開始フレーム_0始まり','最小時フレーム_0始まり','再開眼フレーム_0始まり',...boundFields,'基準フレーム番号_0始まり','100ms再抽出_対応','継続時間で分類','開始10%との比較'];
  const data=visible.map(e=>{
   const j=nearest(e.minTime);
   return [names[e.kind],wholeMs(e.start),wholeMs(e.end),e.duration,wholeMs(rows[e.i1][0]),e.i1-e.i0+1,wholeMs(e.minTime),e.min,rows[j][23],rows[j][29],e.reason,settings.close,settings.reopen,settings.maxMs,r[12],r[13],r[14],wholeMs(rows.at(-1)[0]),partial?'途中まで':'完了',labelFor(filter),r[15],r[11],r[10],r[4],r[32],r[33],r[34],r[38],rows[e.i0][35],rows[j][35],e.end==null?null:rows[e.i1+1]?.[35],...r.slice(39,47),r[47],every===100?found(e):null,
    settings.maxMs===null?'なし':'あり',base===10?against(e):null];
  });
  const blob=new Blob(['\ufeff',...[[...fields,...GazeProvenance.fields,...conditionFields,'開始条件の比較','比較用の間隔での再抽出_対応','フレーム間隔'],...data.map((d,i)=>[...d,...runInfo,...extra,against(visible[i]),found(visible[i]),r[60]])].map(r=>r.map(cell).join(',')+'\r\n')],{type:'text/csv;charset=utf-8'});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);
  link.download='closure_'+filter+'_'+saveAs.replace(/\.csv$/,aggregation.suffix+'.csv');link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
 };


 function draw(){
  if(!snapshot||snapshot!==rows||running)return;
  const first=rows[0],i=hover>=0?hover:(at<first[0]||at>rows.at(-1)[0]?-1:nearest(at)),r=rows[i];
  const fixed=fixation?.state==='あり'?fixation.list:null;
  GazeTrend.draw($('trend'),rows,visible,settings,i,fixed,views);
  const shades=new Set(visible.map(e=>e.kind==='closed'?'blink':e.kind));
  document.querySelectorAll('.swatch').forEach(el=>el.hidden=!settings||![...shades].some(k=>el.classList.contains(k)));
  set('legendTitle',settings&&visible.length?'背景':'背景表示なし');
  if(!r){set('sampleAt','表示中の時刻は解析した範囲の外です。');return}
  const current=eventAt(i),still=fixation?.details[i]?.[2];
  const text=hover>=0?'選択時点':r[0]===at?'表示時点':'直近の測定時刻';
  set('sampleAt',text+'　'+(isNative()?'#'+r[35]+' · ':'')+showTime(r[0])+'　｜　'+r[1]+(current?'（'+names[current.kind]+'）':'')+(still?'　注視 '+still:'')+'　'+(r[2]||'距離 '+fmt(r[3])+(views.angle?'　方向角 '+angle(r[7]):'')+(views.opening?'　｜　開き　左眼 '+fmt(r[23])+'　右眼 '+fmt(r[29]):'')));
 }
 function updateHistory(){
  const ready=rows.length>0&&!running,first=rows[0];
  context.hidden=true;
  showChanged();
  if(!ready){filter='all';$('qualityInfo').hidden=true}
  $('history').hidden=!ready;$('analysisHint').hidden=ready||running;
  const changed=ready&&(!ref||!['start','end','interval'].every(id=>$(id).value&&$(id).checkValidity())||first[4]!==rad()||first[10]!==ref.t||first[47]!==ref.index||!$('mirror').value||first[11]!==($('mirror').value==='yes'?'あり':'なし')||first[frameMode()?60:12]!==Number($('interval').value)||boundaries().some((a,i)=>first[39+i]!==a)||first[13]!==ms($('start').value)||first[14]!==ms($('end').value)||Math.abs(first[18]-ref.f.x*sign()*100)>1e-9||Math.abs(first[19]+ref.f.y*100)>1e-9);
  $('different').hidden=!changed;
  $('save').classList.toggle('stale',changed);set('save',changed?'前回のCSVを保存':'CSVを保存');
  $('saveElan').classList.toggle('stale',changed);set('saveElan',changed?'前回のELAN用CSVを保存':'ELAN用CSVを保存');
  if(!ready){
   $('saveElan').disabled=true;
   if(snapshot){
    snapshot=null;aggregation=null;fixation=null;syncSettings();hover=-1;releaseStrip();events=[];visible=[];selected=-1;
    GazeTrend.draw($('trend'),[],[],null,-1);
   }
   return;
  }
  if(snapshot!==rows){snapshot=rows;hover=-1;extract()}else draw();
  updateContext();
 }
 const indexAt=e=>nearest(rows[0][0]+(e.offsetX-51)/($('trend').clientWidth-70)*(rows.at(-1)[0]-rows[0][0]));
 $('trend').onpointermove=e=>{hover=indexAt(e);draw()};
 $('trend').onpointerleave=()=>{hover=-1;draw()};
 $('trend').onclick=e=>{const r=rows[indexAt(e)];if(r&&!busy&&!playing){hover=-1;goRow(r)}};
 $('trend').onkeydown=e=>{
  if(!snapshot||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();if(busy||playing)return;
  const i=hover>=0?hover:nearest(at);
  hover=-1;
  const j=e.key==='Home'?0:e.key==='End'?rows.length-1:i+(e.key==='ArrowLeft'?-1:1);
  goRow(rows[Math.max(0,Math.min(rows.length-1,j))]);
 };
 const original=window.render;
 window.render=()=>{original();updateHistory()};
 for(const id of ['interval','start','end'])$(id).addEventListener('input',updateHistory);
 new ResizeObserver(draw).observe($('trend'));
 new MutationObserver(updateHistory).observe($('summary'),{childList:true});
 window.addEventListener('resize',draw);
})();

