// 目の開きから両眼の閉じた区間を抽出する。元の測定値と方向判定は変更しない。
(() => {
  'use strict';
  const number = v => typeof v === 'number' ? v :
    typeof v === 'string' && v.trim() ? Number(v) : NaN;

  // 隣り合う時刻がこれより離れていたら連続とみなさない（ms）。詳細設定で変更できる。
  const splitDefault = 100, slack = 0.000001;

  // app.js の record() が出力する間隔を使う。間隔の列がない場合のみ時刻から補う。
  function sampleStep(rows) {
    let smallest = Infinity, previous = NaN;
    for (const row of rows) {
      const step = number(row?.[12]);
      if (Number.isFinite(step) && step > 0) return step;
      const t = number(row?.[0]);
      if (t > previous) smallest = Math.min(smallest, t - previous);
      previous = t;
    }
    return smallest;
  }

  // フレーム単位の行の並び。every は何フレームごとに解析したか、span は1行が受け持つ時間、
  // limit は隣の行がこれより離れていたら連続とみなさない時間（ms）。
  // 2フレームごと以上では、指定した間隔どおりの並びが途切れにならないよう、典型的な間隔の1.5倍までを連続とみなす。
  // 全フレームでは、これまでどおり splitMs だけで決める。
  function framePlan(rows, splitMs = splitDefault) {
    const every = number(rows[0]?.[60]) || 1;
    if (every === 1) return {every, limit:splitMs, span:r => r[37] / 1000};
    const gaps = rows.slice(1).map((r, i) => r[0] - rows[i][0]).filter(d => d > 0).sort((a, b) => a - b);
    const typical = gaps.length ? gaps[gaps.length >> 1] : every * rows[0][37] / 1000;
    return {every, limit:Math.max(splitMs, 1.5 * typical), span:() => typical};
  }

  function detect(rows, {close = 10, reopen = 15, maxMs = 400, splitMs = splitDefault} = {}) {
    if (![close, reopen, splitMs].every(Number.isFinite) || close < 0 || reopen <= close || splitMs <= 0 ||
        (maxMs !== null && (!Number.isFinite(maxMs) || maxMs <= 0)))
      throw new RangeError('閉じる閾値は0以上、開く閾値はそれより大きく、時間で分類する場合の上限と、時刻の途切れとみなす間隔は正の値にしてください。');
    const events = [], native = rows[0]?.[38] === 'フレーム', step = native ? null : sampleStep(rows);
    const plan = native ? framePlan(rows, splitMs) : null;
    let previous = null, active = null, before = '解析開始後の開眼を未確認';

    // どちらかの端を観測できなければ継続時間を推定しない。
    function finish(end, after = '') {
      if (!active) return;
      const reason = [before, after].filter(Boolean).join('・');
      const duration = reason ? null : Math.round((end - active.start)*1000)/1000;
      const kind = reason ? 'uncertain' : maxMs === null ? 'closed' : duration <= maxMs ? 'blink' : 'long';
      events.push({...active, kind, end, duration, reason});
      active = null;
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], t = number(row?.[0]);
      const left = number(row?.[23]), right = number(row?.[29]);
      const validTime = Number.isFinite(t) && t >= 0;
      const validEyes = row?.[1] !== '保留' && [left, right].every(v => Number.isFinite(v) && v >= 0);
      const gap = previous !== null && (native
        ? number(row?.[35]) !== number(rows[i-1]?.[35])+plan.every || t<=previous || t-previous>plan.limit+slack
        : Math.abs(t-previous-step)>0.000001);
      if (!validTime || !validEyes || gap) {
        const cause = !validTime ? '時刻欠測' : !validEyes ? '開きの欠測' : '時刻の不連続';
        finish(null, cause);
        before = cause + '後の開眼を未確認';
        previous = null;
        if (!validTime || !validEyes) continue;
      }
      previous = t;

      // 中間の開きでは直前の状態を維持する。再び開いた行は区間に含めない。
      if (left >= reopen && right >= reopen) {
        finish(t);
        before = '';
        continue;
      }
      const mean = (left + right) / 2;
      if (!active && left <= close && right <= close)
        active = {start:t, minTime:t, min:mean, i0:i, i1:i};
      if (active) {
        active.i1 = i;
        if (mean < active.min) {
          active.min = mean;
          active.minTime = t;
        }
      }
    }
    finish(null, '解析終了までに再開眼を未確認');
    return events;
  }


  // 再開眼条件が同じなので、重なりのある確定区間は一対一。再開眼の行は含めない。
  function compareThreshold(rows, events, settings, baseline = 10) {
    const base = detect(rows, {...settings, close:baseline}).filter(e => e.kind !== 'uncertain');
    const added = [], removed = [], changed = [];
    let j = 0;
    for (const event of events) {
      if (event.kind === 'uncertain') continue;
      while (j < base.length && base[j].i1 < event.i0) removed.push(base[j++]);
      if (j === base.length || event.i1 < base[j].i0) {
        added.push(event);
        continue;
      }
      const previous = base[j++];
      if (event.start !== previous.start || event.end !== previous.end) changed.push(event);
    }
    while (j < base.length) removed.push(base[j++]);
    return {added, removed, changed, baselineCount:base.length};
  }

  // 解析開始を起点とする一定間隔（初期値100 ms）での再標本化。最初の対象フレームより前は使わない。
  // 全フレームの結果がある場合だけ比べる。
  function compareInterval(rows, events, settings, everyMs = 100) {
    const every=Math.round(everyMs*1000), split=(settings?.splitMs??splitDefault)*1000;
    if (!rows.length || rows[0][38]!=='フレーム' || !(every>=1)) return null;
    const first=rows[0],last=rows[rows.length-1];
    if (rows.some((r,i)=>i && (r[35]!==rows[i-1][35]+1 || r[36]-rows[i-1][36]>split))) return null;
    const base=Math.round(first[13]*1000), end=Math.min(Math.round(first[14]*1000),last[36]+last[37]);
    const sampled=[],indices=[];
    let k=0;
    for(let us=base+every*Math.ceil((first[36]-base)/every);us<end;us+=every){
      while(k+1<rows.length&&rows[k+1][36]<=us)k++;
      const r=rows[k],item=[];
      item[0]=us/1000;item[12]=every/1000;
      item[1]=us>=r[36]+r[37]?'保留':r[1];
      item[23]=r[23];item[29]=r[29];
      sampled.push(item);indices.push(k);
    }
    if(!sampled.length)return null;
    const kind=settings?.maxMs===null?'closed':'blink';
    const matches=detect(sampled,settings).filter(e=>e.kind===kind).map(e=>indices[e.i0]);
    const missed=[];
    let j=0;
    for(const e of events){
      if(e.kind!==kind)continue;
      while(j<matches.length&&matches[j]<e.i0)j++;
      if(j===matches.length||matches[j]>e.i1)missed.push(e)
    }
    return {missed,steps:sampled.length,count:matches.length};
  }
  // 下方視や細めた目を閉眼とみなした可能性のある区間。抽出・集計の結果は変えない。
  // 長さは確認を促すための目安（初期値1秒）。
  function reviewFlags(events, longMs = 1000) {
    const long = events.filter(e => e.kind !== 'uncertain' && e.duration > longMs);
    const open = events.filter(e => e.kind === 'uncertain' && e.end === null);
    const rows = list => list.reduce((n, e) => n + e.i1 - e.i0 + 1, 0);
    return {longMs, long:long.length, longRows:rows(long), open:open.length, openRows:rows(open)};
  }

  // 元の測定行を保持する。表示の絞り込み前の全区間を、解析配列の行番号で対応付ける。
  // 区間には再開眼の一つ前（i1）までを含める。途中で開度が上がった行も対象。
  function directionSummary(rows, events, settings, splitMs = settings?.splitMs ?? splitDefault) {
    const fields=['閉眼候補','方向集計対象','集計用方向','方向集計除外理由','閉じる上限_pct','再開眼下限_pct'];
    const details=[],byDirection=new Map();
    const coarse=rows[0]?.[38]!=='フレーム' && number(rows[0]?.[12])>splitMs;
    const enabled=!!settings&&!coarse;
    const close=enabled?settings.close:null, reopen=enabled?settings.reopen:null;
    const suffix=enabled?'_close'+close+'_reopen'+reopen:'_unassessed';
    let included=0,closed=0,j=0;
    for(let i=0;i<rows.length;i++){
      const r=rows[i],direction=r[1];
      while(j<events.length && events[j].i1<i)j++;
      const e=events[j]?.i0<=i?events[j]:null;
      let flag=null,reason='';
      if(!direction||direction==='保留')reason='推定保留';
      else if(![number(r[23]),number(r[29])].every(v=>Number.isFinite(v)&&v>=0))reason='開度欠測';
      else if(!enabled)reason=coarse?'測定間隔が'+splitMs+' ms超':'閉眼条件が無効';
      else if(e?.kind==='uncertain')reason='閉眼区間が未確定';
      else if(e){flag=1;closed++;reason='閉眼候補'}
      else{flag=0;included++}
      details.push([flag,flag===0?1:0,flag===0?direction:null,reason,close,reopen]);
      const counts=byDirection.get(direction)||{all:0,kept:0};
      counts.all++;
      if(flag===0)counts.kept++;
      byDirection.set(direction,counts);
    }
    return {fields,details,included,closed,byDirection,suffix};
  }

  // ELANに読み込む注釈の一覧 [開始,終了,値]。集計対象の行は推定方向、除外した行は除外理由を値にする。
  // 行は次の行の時刻まで続くとみなす。時刻が途切れる所と最後の行は、1行が受け持つ時間で終える。
  // ELANは小数を含む時刻を秒と解釈するため、整数のミリ秒にそろえる。
  function annotations(rows, aggregation, merge = true, splitMs = splitDefault) {
    const native = rows[0]?.[38] === 'フレーム', step = native ? null : sampleStep(rows), list = [];
    const plan = native ? framePlan(rows, splitMs) : null;
    const apart = i => native ? rows[i][35] !== rows[i-1][35] + plan.every || rows[i][0] - rows[i-1][0] > plan.limit + slack :
      Math.abs(rows[i][0] - rows[i-1][0] - step) > slack;
    let joined = false;
    rows.forEach((r, i) => {
      const [, kept, direction, reason] = aggregation.details[i], value = kept ? direction : reason;
      const cut = i + 1 === rows.length || apart(i + 1), shown = native ? plan.span(r) : step;
      const span = shown > 0 ? shown : i ? r[0] - rows[i-1][0] : splitMs;
      const until = cut ? Math.min(r[0] + span, rows[i+1]?.[0] ?? Infinity, r[14] ?? Infinity) : rows[i+1][0];
      const a = Math.round(r[0]), b = Math.round(until), last = list.at(-1);
      if (merge && joined && last?.[2] === value) last[1] = b;
      else if (b > a) list.push([a, b, value]);
      joined = !cut;
    });
    return list;
  }

  // 注視（視線がほぼ同じ所にとどまった区間）の推定。元の測定値・方向判定・閉眼候補は変えない。
  // 区間の抽出をまとめたこのファイルに置く。
  // 同じ物を見たまま頭が回ると、目頭と目尻の中点より奥にある眼球の中心が、画像上で頭と逆向きにずれる。
  // shiftPct の15は、その量を目幅30 mm・奥行き4.5 mmと置いて求めた仮の値（目幅%、頭の角度の正弦に掛ける）。
  const fixationFields = ['注視の推定','注視','注視区間番号','注視_またいだ行','注視_補正後_本人左正_pct','注視_補正後_上正_pct',
    '注視_許容範囲_pct','注視_最短時間_ms','注視_頭の左右回転の補正','注視_頭の上下回転の補正','注視_短い乱れをまたぐ','注視_瞬目をまたぐ'];

  // options が null なら推定しない。usable は閉眼条件が有効で、方向集計の対象行を決められるか。
  function fixations(rows, events, aggregation, options, usable = true) {
    const fields = fixationFields, list = [], n = rows.length;
    const off = state => ({state, fields, list, total:0, kept:0, suffix:'',
      details:rows.map(() => [state, ...Array(fields.length - 1).fill(null)])});
    if (!options) return off('なし');
    const {radius, minMs, yaw, pitch, gap, blink, gapMs = 100, blinkMs = 400, shiftPct = 15, splitMs = splitDefault} = options;
    // 使わない補正の値は確かめない。
    const needed = [radius, minMs, splitMs, ...(gap ? [gapMs] : []), ...(blink ? [blinkMs] : [])];
    if (!usable || !needed.every(v => Number.isFinite(v) && v > 0) ||
        ((yaw || pitch) && !(Number.isFinite(shiftPct) && shiftPct >= 0))) return off('不可');

    const native = rows[0]?.[38] === 'フレーム', step = native ? null : sampleStep(rows);
    const plan = native ? framePlan(rows, splitMs) : null;
    const until = i => rows[i][0] + (native ? plan.span(rows[i]) : step);
    const apart = i => native
      ? rows[i][35] !== rows[i-1][35] + plan.every || rows[i][0] <= rows[i-1][0] || rows[i][0] - rows[i-1][0] > plan.limit + slack
      : Math.abs(rows[i][0] - rows[i-1][0] - step) > 0.000001;
    // app.js の quality() が出力する列。52・53は頭の角度、55・56は正面登録時からの差。
    const sine = v => Math.sin(number(v) * Math.PI / 180);
    const shift = (r, k) => shiftPct * (sine(r[k]) - sine(number(r[k]) - number(r[k+3])));
    const points = rows.map((r, i) => {
      if (aggregation.details[i][1] !== 1) return null;
      const p = [r[5] + (yaw ? shift(r, 52) : 0), r[6] + (pitch ? shift(r, 53) : 0)];
      return p.every(Number.isFinite) ? p : null;
    });
    const blinks = new Uint8Array(n);
    for (const e of events) if (e.kind !== 'uncertain' && e.duration <= blinkMs) blinks.fill(1, e.i0, e.i1 + 1);
    const distance = (i, x, y) => Math.hypot(points[i][0] - x, points[i][1] - y);

    // 中心から許容範囲内にある次の行。短い乱れと瞬目は、指定がある場合だけ飛び越える。
    function following(last, x, y) {
      let since = null;
      for (let j = last + 1; j < n && !apart(j); j++) {
        if (since !== null && rows[j][0] - since > gapMs + 0.000001) return -1;
        if (points[j]) {
          if (distance(j, x, y) <= radius) return j;
          if (!gap) return -1;
          since ??= rows[j][0];
        } else {
          if (!blink || !blinks[j]) return -1;
          since = null;
        }
      }
      return -1;
    }
    // 最短時間に達した時点で全点が中心から範囲内にあることを確かめ、その後は1行ずつ延ばす。
    function grow(first) {
      const kept = [first];
      let [sx, sy] = points[first], last = first, settled = false;
      for (;;) {
        const x = sx / kept.length, y = sy / kept.length;
        if (!settled && until(last) - rows[first][0] >= minMs - 0.000001) {
          if (kept.some(i => distance(i, x, y) > radius)) return null;
          settled = true;
        }
        const j = following(last, x, y);
        if (j < 0) return settled ? {kept, x, y} : null;
        kept.push(j); last = j;
        sx += points[j][0]; sy += points[j][1];
      }
    }

    const marks = new Uint8Array(n), numbers = new Uint32Array(n);
    for (let i = 0; i < n;) {
      const found = points[i] && grow(i);
      if (!found) { i++; continue }
      const {kept, x, y} = found, i0 = i, i1 = kept.at(-1), counts = new Map();
      marks.fill(2, i0, i1 + 1); numbers.fill(list.length + 1, i0, i1 + 1);
      for (const k of kept) { marks[k] = 1; counts.set(rows[k][1], (counts.get(rows[k][1]) || 0) + 1) }
      const range = k => {
        const v = kept.map(j => number(rows[j][k])).filter(Number.isFinite);
        return v.length ? v.reduce((a, b) => Math.max(a, b)) - v.reduce((a, b) => Math.min(a, b)) : null;
      };
      // 前後に比較できる行がなければ、実際の注視はもっと長かった可能性がある。
      const edge = [i0 === 0 || apart(i0) || !points[i0-1] ? '開始前を未確認' : '',
        i1 === n - 1 || apart(i1 + 1) || !points[i1+1] ? '終了後を未確認' : ''].filter(Boolean).join('・');
      list.push({i0, i1, start:rows[i0][0], end:until(i1), duration:Math.round((until(i1) - rows[i0][0]) * 1000) / 1000,
        kept:kept.length, bridged:i1 - i0 + 1 - kept.length, x, y,
        spread:Math.sqrt(kept.reduce((s, k) => s + distance(k, x, y) ** 2, 0) / kept.length),
        direction:[...counts].reduce((a, b) => b[1] > a[1] ? b : a)[0], yawRange:range(52), pitchRange:range(53), edge});
      i = i1 + 1;
    }
    const flags = [yaw, pitch, gap, blink], conditions = [radius, minMs, ...flags.map(v => v ? 'あり' : 'なし')];
    return {state:'あり', fields, list, conditions,
      total:points.filter(Boolean).length, kept:list.reduce((s, f) => s + f.kept, 0),
      suffix:'_fix' + radius + 'pct' + minMs + 'ms_' + (['yaw','pitch','gap','blink'].filter((_, i) => flags[i]).join('-') || 'nocorrection'),
      details:points.map((p, i) => ['あり', marks[i] ? 1 : p ? 0 : null, numbers[i] || null,
        marks[i] ? marks[i] - 1 : null, p ? p[0] : null, p ? p[1] : null, ...conditions])};
  }

  if (typeof window !== 'undefined') window.GazeBlink = {detect,compareInterval,compareThreshold,directionSummary,reviewFlags,annotations,fixations,framePlan};
  if (typeof module !== 'undefined' && module.exports) module.exports = {detect,compareInterval,compareThreshold,directionSummary,reviewFlags,annotations,fixations,framePlan};
})();
