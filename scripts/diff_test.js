// 回归测试（在浏览器控制台里跑）：把当前规则直白转写成一个独立的参考模型，
// 随机驱动应用几千步，每一步比对存储、历史和界面。规则若有变，先改这里的参考模型。
//
// 用法：
//   1. 本地起服务，打开 http://127.0.0.1:8899/?nosw （nosw = 不走 Service Worker，保证是最新代码）
//   2. 把本文件整个贴进控制台回车 → 返回 'ready'
//   3. __T.scenarios() → 上面的规则逐条用真实点击走一遍，返回 "场景 N 条全部通过" 或失败明细
//   4. __T.run(600) → 随机差分，返回 "N 步 / 失败 0" 即通过；有失败看 __T.fails。换种子：__T.reseed(7)
//   5. 可选自检：__T.R.sync ^= 1; __T.cmp('canary')  → 应该多出 1 条失败（确认比对器不是空转），
//      然后 __T.fails.pop(); __T.R.sync ^= 1
//
// 它会改写当前页面的 localStorage（键 suji.v4），想保留自己的数据就先备份。
//
// 当前规则（2026-12-12，用户确认的）：
//   - 四麻三个牌架常驻（上家/对家/下家），三麻两个（上家/下家）；不用点座位，谁立直直接在他牌架上按
//   - 按 4/5/6 → 两端亮；按外侧牌 → 自己亮；4/5/6 自己永远不亮
//   - 按键幂等：只亮不熄，没变化不进历史；撤销/重做/清空按模式各记一份
//   - 同步开着 → 一下记到按的这一家和所有"牌架上已经有记录"的家（空牌架 = 还没立直，不记）；
//     同步开关本身不进历史，始终显示
(() => {
  const SEATS = { '4p': ['k', 't', 's'], '3p': ['k', 's'] }, SUITS = { '4p': ['m', 'p', 's'], '3p': ['p', 's'] };
  const NAME = { k: '上家', t: '对家', s: '下家' };
  const OUTER = [0, 1, 2, 6, 7, 8], FLANK = [[0, 6], [1, 7], [2, 8]], MAX = 60;
  const blankLit = m => Object.fromEntries(SUITS[m].map(s => [s, Array(9).fill(0)]));
  const blank = m => Object.fromEntries(SEATS[m].map(id => [id, blankLit(m)]));
  const any = rack => Object.values(rack).some(row => row.includes(1));
  const J = o => JSON.stringify(o);

  // ── 参考模型: 规则的直白转写 ──
  // 按 4/5/6 → 两端亮; 按外侧 → 自己亮; 只亮不熄 (幂等)
  // 同步开 → 一下记到按的这一家 + 所有已经有记录的牌架 (按之前的样子算); 同步开关不进历史
  // 历史按模式各存 past/future, 只在状态真变了时记
  const R = { mode: '4p', sync: 0, data: { '4p': blank('4p'), '3p': blank('3p') }, past: { '4p': [], '3p': [] }, future: { '4p': [], '3p': [] } };
  const edit = (m, change) => {
    const before = J(R.data[m]); change(R.data[m]);
    if (J(R.data[m]) === before) return;
    R.past[m].push(before); if (R.past[m].length > MAX) R.past[m].shift(); R.future[m] = [];
  };
  const A = {
    press(seat, s, n) {
      const m = R.mode, seen = id => any(R.data[m][id]);
      edit(m, d => {
        for (const id of R.sync ? SEATS[m].filter(id => id === seat || seen(id)) : [seat]) {
          const row = d[id][s];
          if (n >= 4 && n <= 6) { const [a, b] = FLANK[n - 4]; row[a] = 1; row[b] = 1; } else row[n - 1] = 1;
        }
      });
    },
    sync() { R.sync ^= 1; },
    clear() { const m = R.mode; edit(m, d => { for (const id of SEATS[m]) d[id] = blankLit(m); }); },
    mode(m) { R.mode = m; },
    undo() { const m = R.mode; if (!R.past[m].length) return; R.future[m].push(J(R.data[m])); R.data[m] = JSON.parse(R.past[m].pop()); },
    redo() { const m = R.mode; if (!R.future[m].length) return; R.past[m].push(J(R.data[m])); R.data[m] = JSON.parse(R.future[m].pop()); },
  };

  // ── 比对: 应用的存储 + 界面 vs 参考模型 ──
  const q = s => document.querySelector(s);
  const cmp = tag => {
    const raw = localStorage.getItem('suji.v4'); if (!raw) return;
    const S = JSON.parse(raw), m = R.mode, bad = [];
    if (J(S.data) !== J(R.data)) bad.push('data');
    if (S.sync !== R.sync) bad.push('sync');
    if (S.mode !== R.mode) bad.push('mode');
    if (S.hist[m].past.length !== R.past[m].length || S.hist[m].future.length !== R.future[m].length) bad.push('hist');
    if (J([...document.querySelectorAll('.rack')].map(r => r.dataset.rack)) !== J(SEATS[m])) bad.push('racks');
    for (const id of SEATS[m]) {
      const r = q('.rack[data-rack="' + id + '"]'); let rem = 0;
      if (r.querySelector('header span').textContent !== NAME[id]) bad.push('name ' + id);
      for (const s of SUITS[m]) for (let n = 1; n <= 9; n++) {
        const want = n >= 4 && n <= 6 ? false : !!R.data[m][id][s][n - 1];
        if (r.querySelector('.t[data-suit="' + s + '"][data-i="' + (n - 1) + '"]').classList.contains('lit') !== want) bad.push('lit ' + id + s + n);
      }
      for (const s of SUITS[m]) for (const i of OUTER) if (!R.data[m][id][s][i]) rem++;
      if (r.querySelector('.rem').textContent !== '余 ' + rem) bad.push('rem ' + id);
      if (r.querySelectorAll('.t').length !== SUITS[m].length * 9 || r.querySelectorAll('.t.mid').length !== SUITS[m].length * 3) bad.push('tiles ' + id);
    }
    if (document.querySelectorAll('.seat, #hint').length) bad.push('leftover');
    const sb = q('#sync');
    if (sb.hidden) bad.push('syncHidden');
    if (sb.classList.contains('on') !== !!R.sync) bad.push('syncOn');
    if (sb.getAttribute('aria-pressed') !== (R.sync ? 'true' : 'false')) bad.push('syncAria');
    if (q('#undo').disabled !== !R.past[m].length) bad.push('undoDisabled');
    if (q('#redo').disabled !== !R.future[m].length) bad.push('redoDisabled');
    if (q('#clear').disabled !== !SEATS[m].some(id => any(R.data[m][id]))) bad.push('clearDisabled');
    if (bad.length) T.fails.push(tag + ': ' + bad.join(','));
  };

  // ── 场景: 上面的规则逐条用真实点击走一遍，期望值照规则直接写（逐家逐花色写，不手推整张表）──
  // 每个动作同时落在应用和参考模型上并比对; 场景之间状态连续，按书写顺序读下去即可
  const litOf = (id, s) => [1, 2, 3, 4, 5, 6, 7, 8, 9]
    .filter(n => q('.rack[data-rack="' + id + '"] .t[data-suit="' + s + '"][data-i="' + (n - 1) + '"]').classList.contains('lit')).join('');
  const none = id => SUITS['4p'].every(s => litOf(id, s) === '');
  const nLit = () => document.querySelectorAll('.t.lit').length;
  const hist = () => JSON.parse(localStorage.getItem('suji.v4')).hist[R.mode].past.length;
  const labels = () => [...document.querySelectorAll('.rack header span:first-child')].map(s => s.textContent).join('/');
  const eq = (want, got) => want === got ? [] : ['应为「' + want + '」，实际「' + got + '」'];
  const all = (...xs) => xs.flat();
  const doAct = {
    press(id, s, n) { q('.t[data-seat="' + id + '"][data-suit="' + s + '"][data-i="' + (n - 1) + '"]').click(); A.press(id, s, n); },
    sync(v) { if (R.sync !== v) { q('#sync').click(); A.sync(); } },
    clear() { if (!q('#clear').disabled) { q('#clear').click(); A.clear(); } },
    mode(m) { if (R.mode !== m) { q('.modes [data-mode="' + m + '"]').click(); A.mode(m); } },
    undo() { if (!q('#undo').disabled) { q('#undo').click(); A.undo(); } },
    redo() { if (!q('#redo').disabled) { q('#redo').click(); A.redo(); } },
  };
  let h0 = 0;
  const SC = [
    ['四麻三家的名字和顺序', [], () => eq('上家/对家/下家', labels())],
    ['按 4 只亮 1·7，4 自己不亮', [['press', 'k', 'm', 4]], () => all(eq('17', litOf('k', 'm')), eq(0, document.querySelectorAll('.t.mid.lit').length))],
    ['按 5 亮 2·8，按 6 亮 3·9', [['press', 'k', 'p', 5], ['press', 'k', 's', 6]],
      () => all(eq('28', litOf('k', 'p')), eq('39', litOf('k', 's')), eq('17', litOf('k', 'm')))],
    ['按外侧牌只亮它自己', [['press', 't', 'm', 8]], () => all(eq('8', litOf('t', 'm')), eq('', litOf('t', 'p')), eq('', litOf('t', 's')))],
    ['撤销退回上一手', [['undo']], () => { h0 = hist(); return all(eq('', litOf('t', 'm')), eq(true, none('t'))); }],
    ['幂等：已亮的牌再按不变、不进历史', [['press', 'k', 'm', 1], ['press', 'k', 'm', 7], ['press', 'k', 'm', 4]],
      () => all(eq('17', litOf('k', 'm')), eq(0, hist() - h0))],
    ['同步开 + 只有上家有记录：不往空牌架记', [['sync', 1], ['clear'], ['press', 'k', 'm', 4]],
      () => all(eq('17', litOf('k', 'm')), eq(true, none('t')), eq(true, none('s')))],
    ['下家也有了记录：之后按的一下两家一起记', [['press', 's', 'p', 5]],
      () => all(eq('28', litOf('k', 'p')), eq('28', litOf('s', 'p')), eq(true, none('t')))],
    ['对家还空着，不串到它那里', [['press', 'k', 's', 1]],
      () => all(eq('1', litOf('k', 's')), eq('1', litOf('s', 's')), eq(true, none('t')))],
    // 同步 + 外侧牌：按 2 就只亮 2，三家的万里各多一张 2万；按 9 各多一张 9索
    ['三家都有记录：一下三处都记', [['press', 't', 'm', 2], ['press', 's', 's', 9]],
      () => all(eq('127', litOf('k', 'm')), eq('2', litOf('t', 'm')), eq('2', litOf('s', 'm')),
                eq('19', litOf('k', 's')), eq('9', litOf('t', 's')), eq('19', litOf('s', 's')))],
    ['同步关：只记按的这一家', [['sync', 0], ['press', 't', 'p', 3]],
      () => all(eq('3', litOf('t', 'p')), eq('28', litOf('k', 'p')), eq('28', litOf('s', 'p')))],
    ['撤销 / 重做', [['undo'], ['redo']], () => eq('3', litOf('t', 'p'))],
    ['清空：全灭', [['clear']], () => all(eq(0, nLit()), eq(true, q('#clear').disabled))],
    ['撤销能找回清空前', [['undo']],
      () => all(eq('127', litOf('k', 'm')), eq('3', litOf('t', 'p')), eq('19', litOf('s', 's')), eq(15, nLit()))],
    ['三麻：两个牌架叫上家、下家', [['mode', '3p']],
      () => all(eq('上家/下家', labels()), eq(4, document.querySelectorAll('.rack .row').length), eq(0, nLit()))],
    ['切回四麻，各自的记录还在', [['mode', '4p']],
      () => all(eq('上家/对家/下家', labels()), eq('127', litOf('k', 'm')), eq('19', litOf('s', 's')), eq(15, nLit()))],
  ];
  const scenarios = () => {
    // 先把参考模型对齐到页面当前的样子（数据和各模式的步数），再清场；不要求页面是刚打开的
    const S0 = JSON.parse(localStorage.getItem('suji.v4') || 'null');
    if (S0 && S0.data && S0.hist) {
      R.mode = S0.mode; R.sync = S0.sync; R.data = S0.data;
      for (const m of ['4p', '3p']) { R.past[m] = Array(S0.hist[m].past.length).fill(0); R.future[m] = Array(S0.hist[m].future.length).fill(0); }
    }
    doAct.mode('3p'); doAct.clear(); doAct.mode('4p'); doAct.sync(0); doAct.clear();
    const out = [];
    for (const [name, steps, check] of SC) {
      for (const a of steps) { doAct[a[0]](...a.slice(1)); cmp(name); }
      let bad = check();
      if (T.fails.length) { bad.push('应用与参考模型不一致: ' + T.fails.join(' | ')); T.fails.length = 0; }
      if (bad.length) out.push('「' + name + '」 ' + bad.join('; '));
    }
    doAct.mode('3p'); doAct.clear(); doAct.mode('4p'); doAct.clear();
    return out.length ? '场景失败 ' + out.length + ' / ' + SC.length + '：\n' + out.join('\n') : '场景 ' + SC.length + ' 条全部通过';
  };

  // ── 随机驱动 ──
  let seed = 424242;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const T = window.__T = {
    R, A, cmp, scenarios, fails: [], counts: {}, n: 0,
    reseed(s) { seed = s; },
    step(tag) {
      const m = R.mode, r = rnd(), c = k => { T.counts[k] = (T.counts[k] || 0) + 1; };
      if (r < .62) {
        const seat = pick(SEATS[m]), s = pick(SUITS[m]), n = 1 + Math.floor(rnd() * 9);
        q('.t[data-seat="' + seat + '"][data-suit="' + s + '"][data-i="' + (n - 1) + '"]').click(); A.press(seat, s, n); c('press');
      } else if (r < .70 && !q('#undo').disabled) { q('#undo').click(); A.undo(); c('undo'); }
      else if (r < .76 && !q('#redo').disabled) { q('#redo').click(); A.redo(); c('redo'); }
      else if (r < .84) { q('#sync').click(); A.sync(); c('sync'); }
      else if (r < .91 && !q('#clear').disabled) { q('#clear').click(); A.clear(); c('clear'); }
      else { const to = m === '4p' ? '3p' : '4p'; q('.modes [data-mode="' + to + '"]').click(); A.mode(to); c('mode'); }
      cmp(tag); T.n++;
    },
    run(k, tag) { for (let i = 0; i < k; i++) T.step((tag || 's') + T.n); return T.n + ' 步 / 失败 ' + T.fails.length; },
  };
  return 'ready';
})();
