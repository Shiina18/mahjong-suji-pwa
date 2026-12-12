// 回归测试（在浏览器控制台里跑）：把当前规则直白转写成一个独立的参考模型，
// 随机驱动应用几千步，每一步比对存储、历史和界面。规则若有变，先改这里的参考模型。
//
// 用法：
//   1. 本地起服务，打开 http://127.0.0.1:8899/?nosw （nosw = 不走 Service Worker，保证是最新代码）
//   2. 把本文件整个贴进控制台回车 → 返回 'ready'
//   3. 跑 __T.run(600) → 返回 "N 步 / 失败 0" 即通过；有失败看 __T.fails
//   4. 可选自检：__T.R.sync ^= 1; __T.cmp('canary')  → 应该多出 1 条失败（确认比对器不是空转），
//      然后 __T.fails.pop(); __T.R.sync ^= 1
//
// 它会改写当前页面的 localStorage（键 suji.v3），想保留自己的数据就先备份。
//
// 当前规则（2026-12-12，用户确认的）：
//   - 按 4/5/6 → 两端亮；按外侧牌 → 自己亮；4/5/6 自己永远不亮
//   - 按键幂等：只亮不熄，没变化不进历史；撤销/重做/清空按模式各记一份
//   - 同步开着 → 一下记到所有立直家；同步开关本身不进历史；开关只在两家都立直时出现
//   - 同时最多两家立直；再点已立直的座位 = 取消这一家
(() => {
  const SEATS = { '4p': ['k', 't', 's'], '3p': ['k', 't'] }, SUITS = { '4p': ['m', 'p', 's'], '3p': ['p', 's'] };
  const OUTER = [0, 1, 2, 6, 7, 8], FLANK = [[0, 6], [1, 7], [2, 8]], MAX = 60;
  const blankLit = m => Object.fromEntries(SUITS[m].map(s => [s, Array(9).fill(0)]));
  const blank = m => Object.fromEntries(SEATS[m].map(id => [id, { on: 0, lit: blankLit(m) }]));
  const J = o => JSON.stringify(o);

  // ── 参考模型: 规则的直白转写 ──
  // 按 4/5/6 → 两端亮; 按外侧 → 自己亮; 只亮不熄 (幂等)
  // 同步开 → 一下记到所有立直家; 同步开关不进历史
  // 历史按模式各存 past/future, 只在状态真变了时记
  const R = { mode: '4p', sync: 0, data: { '4p': blank('4p'), '3p': blank('3p') }, past: { '4p': [], '3p': [] }, future: { '4p': [], '3p': [] } };
  const act = m => SEATS[m].filter(id => R.data[m][id].on);
  const edit = (m, change) => {
    const before = J(R.data[m]); change(R.data[m]);
    if (J(R.data[m]) === before) return;
    R.past[m].push(before); if (R.past[m].length > MAX) R.past[m].shift(); R.future[m] = [];
  };
  const A = {
    press(seat, s, n) {
      edit(R.mode, d => {
        for (const id of R.sync ? act(R.mode) : [seat]) {
          const row = d[id].lit[s];
          if (n >= 4 && n <= 6) { const [a, b] = FLANK[n - 4]; row[a] = 1; row[b] = 1; } else row[n - 1] = 1;
        }
      });
    },
    seat(id) {
      const m = R.mode;
      if (!R.data[m][id].on && act(m).length >= 2) return;      // 已两家: 拒绝
      edit(m, d => { d[id].on = d[id].on ? 0 : 1; d[id].lit = blankLit(m); });
    },
    sync() { R.sync ^= 1; },
    clear() { const m = R.mode; edit(m, d => { for (const id of SEATS[m]) d[id] = { on: 0, lit: blankLit(m) }; }); },
    mode(m) { R.mode = m; },
    undo() { const m = R.mode; if (!R.past[m].length) return; R.future[m].push(J(R.data[m])); R.data[m] = JSON.parse(R.past[m].pop()); },
    redo() { const m = R.mode; if (!R.future[m].length) return; R.past[m].push(J(R.data[m])); R.data[m] = JSON.parse(R.future[m].pop()); },
  };

  // ── 比对: 应用的存储 + 界面 vs 参考模型 ──
  const q = s => document.querySelector(s);
  const cmp = tag => {
    const raw = localStorage.getItem('suji.v3'); if (!raw) return;
    const S = JSON.parse(raw), m = R.mode, bad = [];
    if (J(S.data) !== J(R.data)) bad.push('data');
    if (S.sync !== R.sync) bad.push('sync');
    if (S.mode !== R.mode) bad.push('mode');
    if (S.hist[m].past.length !== R.past[m].length || S.hist[m].future.length !== R.future[m].length) bad.push('hist');
    if (J([...document.querySelectorAll('.rack')].map(r => r.dataset.rack)) !== J(act(m))) bad.push('racks');
    for (const id of act(m)) {
      const r = q('.rack[data-rack="' + id + '"]'); let rem = 0;
      for (const s of SUITS[m]) for (let n = 1; n <= 9; n++) {
        const want = n >= 4 && n <= 6 ? false : !!R.data[m][id].lit[s][n - 1];
        if (r.querySelector('.t[data-suit="' + s + '"][data-i="' + (n - 1) + '"]').classList.contains('lit') !== want) bad.push('lit ' + id + s + n);
      }
      for (const s of SUITS[m]) for (const i of OUTER) if (!R.data[m][id].lit[s][i]) rem++;
      if (r.querySelector('.rem').textContent !== '余 ' + rem) bad.push('rem ' + id);
      if (r.querySelectorAll('.t').length !== SUITS[m].length * 9 || r.querySelectorAll('.t.mid').length !== SUITS[m].length * 3) bad.push('tiles ' + id);
    }
    for (const b of document.querySelectorAll('.seat')) if (b.classList.contains('on') !== !!R.data[m][b.dataset.seat].on) bad.push('seat ' + b.dataset.seat);
    if (document.querySelectorAll('.seat').length !== SEATS[m].length) bad.push('seatCount');
    const sb = q('#sync');
    if (sb.hidden !== (act(m).length < 2)) bad.push('syncHidden');
    if (sb.classList.contains('on') !== !!R.sync) bad.push('syncOn');
    if (sb.getAttribute('aria-pressed') !== (R.sync ? 'true' : 'false')) bad.push('syncAria');
    if (q('#undo').disabled !== !R.past[m].length) bad.push('undoDisabled');
    if (q('#redo').disabled !== !R.future[m].length) bad.push('redoDisabled');
    if (q('#clear').disabled !== !act(m).length) bad.push('clearDisabled');
    if (q('#hint').hidden !== (act(m).length > 0)) bad.push('hint');
    if (bad.length) T.fails.push(tag + ': ' + bad.join(','));
  };

  // ── 随机驱动 ──
  let seed = 424242;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const T = window.__T = {
    R, A, cmp, fails: [], counts: {}, n: 0,
    reseed(s) { seed = s; },
    step(tag) {
      const m = R.mode, on = act(m), r = rnd(), c = k => { T.counts[k] = (T.counts[k] || 0) + 1; };
      if (r < .50 && on.length) {
        const seat = pick(on), s = pick(SUITS[m]), n = 1 + Math.floor(rnd() * 9);
        q('.t[data-seat="' + seat + '"][data-suit="' + s + '"][data-i="' + (n - 1) + '"]').click(); A.press(seat, s, n); c('press');
      } else if (r < .58 && !q('#undo').disabled) { q('#undo').click(); A.undo(); c('undo'); }
      else if (r < .64 && !q('#redo').disabled) { q('#redo').click(); A.redo(); c('redo'); }
      else if (r < .78) { const id = pick(SEATS[m]); q('.seat[data-seat="' + id + '"]').click(); A.seat(id); c('seat'); }
      else if (r < .86 && !q('#sync').hidden) { q('#sync').click(); A.sync(); c('sync'); }
      else if (r < .91 && !q('#clear').disabled) { q('#clear').click(); A.clear(); c('clear'); }
      else { const to = m === '4p' ? '3p' : '4p'; q('.modes [data-mode="' + to + '"]').click(); A.mode(to); c('mode'); }
      cmp(tag); T.n++;
    },
    run(k, tag) { for (let i = 0; i < k; i++) T.step((tag || 's') + T.n); return T.n + ' 步 / 失败 ' + T.fails.length; },
  };
  return 'ready';
})();
