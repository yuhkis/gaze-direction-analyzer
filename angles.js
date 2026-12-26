// 本人の左を0°、上を90°とし、各基準方向から次の方向までの間に1本ずつ境界を置く。
(() => {
  'use strict';
  const names = ['左','左上','上','右上','右','右下','下','左下'];
  const defaults = names.map((_, i) => i * 45 + 22.5);

  function boundary(index, offset) {
    if (!Number.isInteger(index) || index < 0 || index >= names.length || !Number.isFinite(offset))
      throw new RangeError('境界の番号と角度を確認してください。');
    return index * 45 + Math.max(1, Math.min(44, Math.round(offset * 2) / 2));
  }

  function direction(degrees, angles = defaults) {
    if (!Number.isFinite(degrees)) return '保留';
    const a = degrees % 360;
    const value = a < 0 ? a + 360 : a;
    // 境界上は次の方向に含む。最後の境界から360°までは「左」。
    const i = angles.findIndex(limit => value < limit);
    return names[i < 0 ? 0 : i];
  }

  const groups = {
    all: [{label: '上下左右', indices: names.map((_, i) => i)}],
    pair: [{label: '左右', indices: [0,3,4,7]}, {label: '上下', indices: [1,2,5,6]}],
    single: names.map((name, i) => ({label: name + '→' + names[(i+1)%8], indices: [i]}))
  };

  // 奇数番の区間は斜めから軸へ向かう。一括・上下左右別では軸側から測る。
  function offsetFromAxis(i, value, mode) {
    return mode !== 'single' && i % 2 ? 45 - value : value;
  }

  function readGroup(angles, mode, row) {
    const offsets = groups[mode][row].indices.map(i => offsetFromAxis(i, angles[i] - 45*i, mode));
    return offsets.every(a => a === offsets[0]) ? offsets[0] : null;
  }

  function adjust(angles, mode, row, value) {
    const next = angles.slice();
    const offset = boundary(0, value);
    for (const i of groups[mode][row].indices) next[i] = 45*i + offsetFromAxis(i, offset, mode);
    return next;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {boundary, direction, readGroup, adjust};
  if (typeof window === 'undefined') return;

  let angles = defaults.slice(), panel, mode = 'all', selected = 0;
  const activeIndices = () => groups[mode][selected].indices;

  function init() {
    if (panel) return;
    panel = document.createElement('details');
    panel.id = 'angles';
    panel.open = true;
    panel.innerHTML = `
      <summary>8方向の境界<span id="angleState"></span></summary>
      <fieldset aria-label="8方向の境界角">
        <div class="angleModes" role="group" aria-label="調整方法">
          <button type="button" data-mode="all">一括</button>
          <button type="button" data-mode="pair">上下・左右別</button>
          <button type="button" data-mode="single">個別</button>
        </div>
        <div class="angleHint" id="angleHint"></div>
        <div id="angleRows"></div>
        <div class="angleHint" id="angleNote"></div>
        <div class="anglePresets">
          <button type="button" data-offset="15">15°</button>
          <button type="button" data-offset="22.5">22.5°</button>
          <button type="button" data-offset="30">30°</button>
          <button type="button" id="angleUndo">元に戻す</button>
          <button type="button" id="angleReset">8等分に戻す</button>
        </div>
      </fieldset>`;
    const find = selector => panel.querySelector(selector);
    const modes = panel.querySelectorAll('button[data-mode]');
    const presets = panel.querySelectorAll('button[data-offset]');
    const undo = find('#angleUndo'), rows = find('#angleRows'), history = [];
    let controls, editing;

    function sync() {
      const count = angles.filter((value, j) => value !== defaults[j]).length;
      find('#angleState').textContent = count ? count + 'か所変更' : '8等分';
      undo.disabled = !history.length;
      const offsets = controls.map((_, row) => readGroup(angles, mode, row));
      controls.forEach(({element, range, number, output}, row) => {
        const value = offsets[row];
        element.classList.toggle('selected', row === selected);
        element.classList.toggle('mixed', value === null);
        range.value = value ?? 22.5;
        range.setAttribute('aria-valuetext', value === null ? '混在' : value + '度');
        number.placeholder = value === null ? '混在' : '';
        if (number !== editing && number.valueAsNumber !== value) number.value = value ?? '';
        if (output) output.textContent = angles[row].toFixed(1) + '°';
      });
      const note = find('#angleNote');
      if (offsets.includes(null)) {
        note.textContent = '「混在」は角度が異なる状態です。操作した行だけ同じ角度に揃います。';
      } else if (mode === 'single') {
        note.textContent = '本人の左が0°、上が90°。右端は左からの絶対角です。';
      } else {
        const [h, v = h] = offsets;
        note.textContent = '各方向の幅　' + (h === v ? '上下左右 ' + 2*h + '°' : '左右 ' + 2*h + '°　上下 ' + 2*v + '°') + '　斜め ' + (90-h-v) + '°';
      }
      for (const button of presets) {
        button.setAttribute('aria-pressed', offsets[selected] === Number(button.dataset.offset));
        button.setAttribute('aria-label', groups[mode][selected].label + 'を' + button.textContent + 'にする');
      }
    }

    // 連続ドラッグや数値の入力途中は、開始前の設定だけを履歴に保存する。
    function apply(next, source) {
      if (next.some((a, i) => a !== angles[i])) {
        if (!source || source !== editing) {
          history.push(angles);
          if (history.length > 50) history.shift();
        }
        angles = next;
        editing = source;
      }
      sync();
      window.render();
    }

    function show(nextMode) {
      mode = nextMode;
      selected = 0;
      editing = null;
      for (const button of modes) button.setAttribute('aria-pressed', button.dataset.mode === mode);
      const individual = mode === 'single';
      find('#angleHint').textContent = (individual ? '矢印の始点からの角度' : '各軸から両側に取る角度') + '（1〜44°、0.5°刻み）';
      rows.innerHTML = groups[mode].map(({label}, row) => `
        <div class="angleAdjust">
          <label for="angleRange${row}">${label}</label>
          <input id="angleRange${row}" type="range" min="1" max="44" step="0.5" aria-describedby="angleHint">
          <span><input type="number" min="1" max="44" step="0.5" aria-label="${label}の角度" aria-describedby="angleHint">°</span>
          ${individual ? '<output aria-label="本人の左からの絶対角"></output>' : ''}
        </div>`).join('');
      controls = Array.from(rows.children, (element, row) => {
        const [range, number] = element.querySelectorAll('input');
        function select() {
          if (selected === row) return;
          selected = row;
          sync();
          window.render();
        }
        function update(input) {
          selected = row;
          apply(adjust(angles, mode, row, input.valueAsNumber), input);
        }
        function finish() { editing = null; sync(); }
        element.addEventListener('focusin', select);
        element.onclick = select;
        range.oninput = () => update(range);
        range.onchange = range.onblur = finish;
        number.oninput = () => {
          if (number.validity.valid && Number.isFinite(number.valueAsNumber)) update(number);
        };
        number.onchange = () => {
          if (Number.isFinite(number.valueAsNumber)) update(number);
          finish();
        };
        number.onblur = finish;
        return {element, range, number, output: element.querySelector('output')};
      });
      sync();
    }

    for (const button of modes) button.onclick = () => {
      if (button.dataset.mode === mode) return;
      show(button.dataset.mode);
      window.render();
    };
    for (const button of presets) button.onclick = () => apply(adjust(angles, mode, selected, Number(button.dataset.offset)));
    find('#angleReset').onclick = () => apply(defaults.slice());
    undo.onclick = () => {
      if (!history.length) return;
      angles = history.pop();
      editing = null;
      sync();
      window.render();
    };
    panel.ontoggle = () => window.render();
    show(mode);
    document.querySelector('.radiusChoices').after(panel);
  }

  window.GazeAngles = {
    values: () => angles.slice(),
    label: degrees => direction(degrees, angles),
    active: () => panel?.open ? activeIndices()[0] : -1,
    isActive: i => !!panel?.open && activeIndices().includes(i),
    lock: disabled => { if (panel) panel.querySelector('fieldset').disabled = disabled; },
    init
  };
})();
