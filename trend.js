// app.js の record() の結果をそのまま使い、現在の半径や基準では再判定しない。
(() => {
  'use strict';
  const cache = new WeakMap();
  const directions = ['前', '左', '左上', '上', '右上', '右', '右下', '下', '左下', '保留'];
  const backgrounds = {closed:'#ffe2b8', blink:'#ffe2b8', long:'#e7dcfa', uncertain:'#dfe5ea'};
  const blue = '#205d8d', sea = '#00796e', rose = '#b02d65', held = '#64748b', gaze = '#6b3fa0';
  const close = '#a24c09', dash = [7, 4], dots = [2, 3];
  const xAt = (i, n, width) => 51 + (width - 70) * (n === 1 ? .5 : i / (n - 1));

  // 方向角と眼瞼開度は、詳細設定で選んだ場合だけ描く。
  const rowGap = 40, categoryHeight = 140, margin = 56;
  const heightFor = ({angle, opening} = {}) => margin + categoryHeight + [150, 260, 370][!!angle + !!opening] + rowGap * (1 + !!angle + !!opening);

  function build(rows, events, settings, fixed, views, width, height, ratio) {
    const labels = fixed ? [...directions, '注視'] : directions;
    const image = document.createElement('canvas');
    image.width = Math.round(width * ratio);
    image.height = Math.round(height * ratio);
    const g = image.getContext('2d');
    g.scale(image.width / width, image.height / height);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, width, height);
    g.textBaseline = 'middle';
    const n = rows.length, left = 51, right = width - 19;
    const x = i => {
      if(n===1)return xAt(0,1,width);
      const p=j=>left+(right-left)*(rows[j][0]-rows[0][0])/(rows[n-1][0]-rows[0][0]);
      if(i<0)return left;
      if(i>=n-1)return right;
      return Number.isInteger(i)?p(i):(p(Math.floor(i))+p(Math.ceil(i)))/2;
    };
    const count = Math.min(n, Math.max(2, Math.floor((right - left) / 110)));
    const ticks = Array.from({length:count}, (_, i) => Math.round((n - 1) * i / Math.max(1, count - 1)));
    const plots = [];
    const others = 1 + !!views.angle + !!views.opening;
    const h = (height - margin - others * rowGap - categoryHeight) / others;
    let top = 30;

    function line(x1, y1, x2, y2, color, weight = 1, pattern = []) {
      g.setLineDash(pattern);
      g.strokeStyle = color;
      g.lineWidth = weight;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }

    // 区間の両端は隣の標本との中点。i1 は最後の閉眼標本で、再開眼を含めない。
    function band(i0, i1, y, size, color) {
      const a = n === 1 ? x(0) - 3 : Math.max(left, x(i0 - .5));
      const b = n === 1 ? x(0) + 3 : Math.min(right, x(i1 + .5));
      g.fillStyle = color;
      g.fillRect(Math.min(a, right - 1), y, Math.max(1, b - a), size);
    }

    function panel(title, legend, max, unit) {
      const categorical = !max, size = categorical ? categoryHeight : h;
      const start = top, end = start + size;
      plots.push([start, end]);
      top = end + rowGap;
      const y = categorical ? i => start + (i + .5) * size / labels.length : v => end - size * v / max;
      g.textAlign = 'left';
      g.font = '600 14px sans-serif';
      g.fillStyle = '#142e41';
      g.fillText(title, 5, start - 20);
      g.font = '12px sans-serif';
      let cursor = 150;
      for (const [text, color, pattern] of legend) {
        line(cursor, start - 20, cursor + 25, start - 20, color, 2, pattern);
        g.fillStyle = '#30495d';
        g.fillText(text, cursor + 31, start - 20);
        cursor += 51 + g.measureText(text).width;
      }
      g.fillStyle = '#f8fafc';
      g.fillRect(left, start, right - left, size);
      for (const e of events) band(e.i0, e.i1, start, size, backgrounds[e.kind]);
      for (const i of ticks) line(x(i), start, x(i), end, '#2448631a');
      const steps = categorical ? labels.length : unit === '°' ? 4 : 2;
      g.textAlign = 'right';
      g.fillStyle = '#425e70';
      for (let i = 0; i <= steps; i++) {
        const py = start + size * i / steps;
        line(left, py, right, py, '#24486320');
        if (!categorical) g.fillText((steps - i) * max / steps + unit, left - 8, py);
        else if (i < steps) g.fillText(labels[i], left - 8, y(i));
      }
      return y;
    }

    function series(col, y, color) {
      g.setLineDash([]);
      g.lineWidth = 1.8;
      g.fillStyle = g.strokeStyle = color;
      g.lineJoin = g.lineCap = 'round';
      g.beginPath();
      let previous = null;
      for (let i = 0; i < n; i++) {
        const row = rows[i], v = row[col];
        if (row[1] === '保留' || !Number.isFinite(v) || (col === 7 && row[1] === '前')) {
          previous = null;
          continue;
        }
        const px = x(i), py = y(v);
        if (previous === null || (col === 7 && Math.abs(previous - v) > 180) ||
            (row[12] > 0 ? Math.abs(row[0] - rows[i - 1][0]-row[12])>1e-6 : row[0]-rows[i-1][0]>views.splitMs+0.000001)) {
          // 線が途切れて孤立した点も、選択線の両側に残す。
          g.fillRect(px - 2, py - 2, 4, 4);
          g.moveTo(px, py);
        } else g.lineTo(px, py);
        previous = v;
        if (i % 1024 === 1023) {
          g.stroke();
          g.beginPath();
          g.moveTo(px, py);
        }
      }
      g.stroke();
      g.lineCap = 'butt';
    }

    const radius = rows[0][4]; // 1回の解析では一定
    let distanceMax = Math.max(10, radius), openMax = Math.max(20, settings?.reopen ?? 0);
    for (const row of rows) {
      if (row[1] === '保留') continue;
      if (Number.isFinite(row[3])) distanceMax = Math.max(distanceMax, row[3]);
      if (Number.isFinite(row[23])) openMax = Math.max(openMax, row[23]);
      if (Number.isFinite(row[29])) openMax = Math.max(openMax, row[29]);
    }
    const distance = panel('基準点からの距離', [['距離', blue], ['半径 ' + radius + '%', sea, dash]],
      Math.ceil(distanceMax / 10) * 10, '%');
    line(left, distance(radius), right, distance(radius), sea, 1.6, dash);
    series(3, distance, blue);

    if (views.angle) series(7, panel('方向角', [['本人の左が 0°、上が 90°（「前」を除く）', blue]], 360, '°'), blue);

    const category = panel('推定方向', [['前・8方向', sea], ['保留', held], ...(fixed ? [['注視', gaze]] : [])]);
    if (fixed) {
      const y = category(labels.length - 1);
      for (const f of fixed) band(f.i0, f.i1, y - 4, 8, gaze);
      // 隣り合う区間の境目を残す。
      fixed.forEach((f, k) => { if (k && fixed[k-1].i1 === f.i0 - 1) line(x(f.i0 - .5), y - 5, x(f.i0 - .5), y + 5, '#fff', 2) });
    }
    for (let i = 0; i < n;) {
      const first = i, label = rows[i][1];
      while (++i < n && rows[i][1] === label) {}
      const k = labels.indexOf(label);
      if (k >= 0) band(first, i - 1, category(k) - 3, 6, label === '保留' ? held : sea);
    }

    if (views.opening) {
      const eyes = [['左眼', blue], ['右眼', rose]];
      if (settings) eyes.push(['閉じる ' + settings.close + '%', close, dash], ['再び開く ' + settings.reopen + '%', sea, dots]);
      const opening = panel('眼瞼開度', eyes, Math.ceil(openMax / 10) * 10, '%');
      if (settings) {
        line(left, opening(settings.close), right, opening(settings.close), close, 1.5, dash);
        line(left, opening(settings.reopen), right, opening(settings.reopen), sea, 1.5, dots);
      }
      series(23, opening, blue);
      series(29, opening, rose);
    }
    g.fillStyle = '#425e70';
    for (const i of ticks) {
      g.textAlign = n === 1 ? 'center' : i === 0 ? 'left' : i === n - 1 ? 'right' : 'center';
      g.fillText((rows[i][0] / 1000).toFixed(3) + ' 秒', x(i), height - 9);
    }
    return {image, plots, rows, events, settings, fixed, views, width, height, ratio, n, eventCount:events.length};
  }

  function draw(canvas, rows, events, settings, index, fixed = null, views = {}) {
    if (rows.length) canvas.style.height = heightFor(views) + 'px';
    const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
    if (!rows.length) {
      cache.delete(canvas);
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    if (!width || !height) return;
    let layer = cache.get(canvas);
    if (!layer || rows !== layer.rows || events !== layer.events || settings !== layer.settings || fixed !== layer.fixed || views !== layer.views ||
        rows.length !== layer.n || events.length !== layer.eventCount ||
        width !== layer.width || height !== layer.height || ratio !== layer.ratio) {
      layer = build(rows, events, settings, fixed, views, width, height, ratio);
      cache.set(canvas, layer);
    }
    const {image, plots} = layer;
    if (canvas.width !== image.width) canvas.width = image.width;
    if (canvas.height !== image.height) canvas.height = image.height;
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(image, 0, 0);
    if (!rows[index]) return;
    const x = rows.length===1?xAt(0,1,width):51+(width-70)*(rows[index][0]-rows[0][0])/(rows.at(-1)[0]-rows[0][0]);
    g.save();
    g.scale(image.width / width, image.height / height);
    g.strokeStyle = '#c34f0d';
    g.lineWidth = 1.8;
    g.beginPath();
    for (const [start, end] of plots) {
      g.moveTo(x, start - 3);
      g.lineTo(x, end + 3);
    }
    g.stroke();
    g.restore();
  }

  window.GazeTrend = {draw};
})();
