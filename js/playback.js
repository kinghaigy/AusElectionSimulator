/* Animated playback of a completed count (result object from AESEngine.runCount). */
(function (root) {
  'use strict';
  const U = root.AESUtil;
  const OTHER = U.OTHER;

  const $ = (id) => document.getElementById(id);
  const BASE = { primary: 1700, highlight: 1100, flight: 1700, settle: 500, pause: 1400 };

  const state = {
    result: null,
    aliases: null,
    step: -1,
    playing: false,
    gen: 0,
    speed: 1,
    autoPlay: true,
    celebrated: false,
    rows: {},
    shown: {},
    onEnd: null,
    meta: null,
  };

  const nm = (id) => U.name(id, state.aliases);
  const dur = (ms) => ms / state.speed;
  const last = () => state.result.rounds.length - 1;

  // ---------------------------------------------------------------- building
  function buildChart() {
    const r = state.result;
    const chart = $('chart');
    chart.innerHTML = '';
    chart.style.setProperty('--maj', (50 / r.scaleMax) * 100 + '%');
    state.rows = {};
    state.shown = {};

    const order = r.candidates
      .filter((c) => c !== OTHER)
      .sort((a, b) => r.counts[b] - r.counts[a]);
    if (r.candidates.includes(OTHER)) order.push(OTHER);

    for (const id of order) {
      const isOther = id === OTHER;
      const status = U.el('span', { class: 'row-status' });
      const bar = U.el('div', { class: 'bar' });
      const votes = U.el('b', { class: 'votes', text: '0' });
      const pct = U.el('span', { class: 'pct', text: '0.0%' });
      const htv = isOther ? 'No how-to-vote card — preferences are random.' : 'Card: ' + r.params.parties[id].htv.map(nm).join(' › ');
      const row = U.el(
        'div',
        { class: 'row', 'data-id': id, style: { '--c': U.color(id) } },
        U.el(
          'div',
          {
            class: 'row-label',
            'data-tip-title': nm(id),
            'data-tip': `Primary vote: ${U.num(r.counts[id])} (${U.pct(r.primaries[id])}).\n${htv}`,
          },
          U.chip(id),
          U.el('span', { class: 'row-name', text: nm(id) }),
          status
        ),
        U.el('div', { class: 'track', 'data-tip': `${nm(id)}'s current tally. Each block is coloured by the party those voters put first. Hover a block for details.` }, bar),
        U.el('div', { class: 'row-value', 'data-tip': `${nm(id)}'s votes in this count, and share of all votes still in the count.` }, votes, pct)
      );
      chart.appendChild(row);
      state.rows[id] = { row, bar, votes, pct, status, segs: new Map() };
      state.shown[id] = 0;
    }

    const axis = $('chart-axis');
    axis.innerHTML = '';
    const ticks = U.el('div', { class: 'ticks' });
    for (let t = 0; t <= r.scaleMax; t += 10) {
      ticks.appendChild(U.el('span', { class: 'tick' + (t === 50 ? ' maj' : ''), style: { left: (t / r.scaleMax) * 100 + '%' }, text: t === 50 ? '50% to win' : t + '%' }));
    }
    axis.append(U.el('div'), ticks, U.el('div'));

    const dots = $('round-dots');
    dots.innerHTML = '';
    r.rounds.forEach((rd, i) => {
      const winnerHere = r.winnerRound === rd.round;
      dots.appendChild(
        U.el('button', {
          class: 'dot' + (winnerHere ? ' win' : ''),
          'data-i': i,
          'data-tip': `Count ${rd.round}` + (rd.excluded ? ` — ${nm(rd.excluded)} excluded after this count` : '') + (winnerHere ? ` — ${nm(r.winner)} passes 50%` : ''),
          text: winnerHere ? '👑' : String(rd.round),
          onclick: () => jump(i),
        })
      );
    });

    buildDop();
  }

  function buildDop() {
    const r = state.result;
    const table = U.el('table');
    const head = U.el('tr', null, U.el('th', { text: 'Candidate' }));
    r.rounds.forEach((rd, i) =>
      head.appendChild(
        U.el('th', {
          'data-col': i,
          'data-tip': i === 0 ? 'Count 1: first preferences (primary votes).' : `Count ${rd.round}: after distributing ${nm(r.rounds[i - 1].excluded)}'s ballots.`,
          onclick: () => jump(i),
          text: `Count ${rd.round}`,
        })
      )
    );
    table.appendChild(U.el('thead', null, head));
    const body = U.el('tbody');
    const order = [...state.result.candidates].sort((a, b) => (a === OTHER) - (b === OTHER) || r.counts[b] - r.counts[a]);
    for (const id of order) {
      const tr = U.el('tr', null, U.el('th', { class: 'cand' }, U.chip(id), ' ', nm(id)));
      r.rounds.forEach((rd, i) => {
        const t = rd.tallies[id];
        const td = U.el('td', { 'data-col': i });
        if (t) {
          const prev = i > 0 ? r.rounds[i - 1].tallies[id] : null;
          const delta = prev ? t.votes - prev.votes : 0;
          td.append(U.el('div', { class: 'v', text: U.num(t.votes) }), U.el('div', { class: 'p', text: U.pct(t.pct) }));
          if (delta > 0) td.appendChild(U.el('div', { class: 'd', text: '+' + U.num(delta) }));
          if (rd.winner === id) td.classList.add('won');
          if (rd.excluded === id) {
            td.classList.add('out');
            td.setAttribute('data-tip', `${nm(id)} is excluded after this count; these ballots move to the next preference.`);
          }
        } else {
          td.textContent = '—';
          td.classList.add('gone');
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    }
    if (r.rounds.some((rd) => rd.exhausted > 0)) {
      const tr = U.el('tr', { class: 'exh' }, U.el('th', { text: 'Exhausted', 'data-tip': 'Ballots with no further preference for a continuing candidate.' }));
      r.rounds.forEach((rd, i) => tr.appendChild(U.el('td', { 'data-col': i, text: U.num(rd.exhausted) })));
      body.appendChild(tr);
    }
    table.appendChild(body);
    $('dop-table').innerHTML = '';
    $('dop-table').appendChild(table);
  }

  // ---------------------------------------------------------------- rendering
  function segKey(s) {
    return s.origin + '|' + (s.obedient ? 1 : 0);
  }

  function segTip(cand, s, k) {
    const who = s.origin === OTHER ? `${nm(OTHER)} voters (no card, random preferences)` : s.obedient ? `${nm(s.origin)} voters who followed ${nm(s.origin)}'s card` : `${nm(s.origin)} voters who ignored the card (random preferences)`;
    const how = s.origin === cand ? 'first-preference votes' : `preferences arriving on count ${s.arrived}`;
    return `${who}\n${U.num(s.votes)} votes · ${U.pct(s.pct)} of the count\n(${how})`;
  }

  function setBars(k, only) {
    const r = state.result;
    const rd = r.rounds[k];
    for (const id of r.candidates) {
      if (only && !only.includes(id)) continue;
      const row = state.rows[id];
      const t = rd ? rd.tallies[id] : null;
      const want = new Set();
      if (t) {
        for (const s of t.segments) {
          const key = segKey(s);
          want.add(key);
          let seg = row.segs.get(key);
          if (!seg) {
            seg = U.el('div', { class: 'seg' + (s.obedient ? '' : ' random'), style: { width: '0%', background: U.segmentBackground(s.origin, s.obedient) } });
            row.segs.set(key, seg);
          }
          seg.setAttribute('data-tip', segTip(id, s, k));
          row.bar.appendChild(seg);
        }
      }
      for (const [key, seg] of row.segs) {
        if (!want.has(key)) seg.style.width = '0%';
      }
      // Widths are applied after a frame so newly created segments animate from zero.
      requestAnimationFrame(() => {
        if (t) for (const s of t.segments) row.segs.get(segKey(s)).style.width = (s.pct / r.scaleMax) * 100 + '%';
      });
    }
  }

  function setNumbers(k, ms, g) {
    const rd = state.result.rounds[k];
    for (const id of state.result.candidates) {
      const t = rd ? rd.tallies[id] : null;
      tweenNumber(id, t ? t.votes : 0, t ? t.pct : 0, ms, g);
    }
  }

  function tweenNumber(id, toVotes, toPct, ms, g) {
    const row = state.rows[id];
    const from = state.shown[id];
    const fromPct = row._pct || 0;
    state.shown[id] = toVotes;
    row._pct = toPct;
    if (!ms) {
      row.votes.textContent = U.num(toVotes);
      row.pct.textContent = U.pct(toPct);
      return;
    }
    const start = performance.now();
    const tick = (now) => {
      if (g !== state.gen) return;
      const x = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - x, 3);
      row.votes.textContent = U.num(from + (toVotes - from) * e);
      row.pct.textContent = U.pct(fromPct + (toPct - fromPct) * e);
      if (x < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function setStatuses(k) {
    const r = state.result;
    for (const id of r.candidates) {
      const row = state.rows[id];
      row.row.classList.remove('excluding', 'receiving');
      let exAt = null;
      for (let i = 0; i < k; i++) if (r.rounds[i].excluded === id) exAt = i + 1;
      const isWinner = r.winner === id && k + 1 >= r.winnerRound;
      row.row.classList.toggle('excluded', exAt != null);
      row.row.classList.toggle('winner', isWinner);
      row.status.textContent = isWinner ? '👑 Elected' : exAt != null ? `Excluded · count ${exAt}` : '';
      row.status.setAttribute('data-tip', isWinner ? `${nm(id)} passed 50% on count ${r.winnerRound} and is elected.` : exAt != null ? `${nm(id)} was excluded after count ${exAt}; its ballots went to each voter's next preference.` : '');
    }
  }

  function setChrome(k) {
    const r = state.result;
    $('count-title').textContent = k < 0 ? 'Ready to count' : `Count ${k + 1} of ${r.rounds.length}`;
    document.querySelectorAll('#round-dots .dot').forEach((d, i) => {
      d.classList.toggle('active', i === k);
      d.classList.toggle('done', i < k);
    });
    document.querySelectorAll('#dop-table [data-col]').forEach((c) => c.classList.toggle('current', Number(c.getAttribute('data-col')) === k));
    document.querySelectorAll('#dop-table [data-col]').forEach((c) => c.classList.toggle('future', Number(c.getAttribute('data-col')) > k));
    const winnerShown = r.winner && k + 1 >= r.winnerRound;
    const banner = $('winner-banner');
    banner.hidden = !winnerShown;
    if (winnerShown) {
      banner.style.setProperty('--c', U.color(r.winner));
      banner.innerHTML = '';
      banner.append(
        U.el('span', { class: 'crown', text: '👑' }),
        U.el('div', null, U.el('strong', { text: `${nm(r.winner)} wins` }), U.el('small', { text: `Passed 50% on count ${r.winnerRound} with ${U.pct(r.winnerFinalPct)} · primary vote ${U.pct(r.winnerPrimaryPct)}` }))
      );
      banner.setAttribute('data-tip', `${nm(r.winner)} was the first party to win more than 50% of the votes still in the count.`);
    }
    $('btn-prev').disabled = k <= 0;
    $('btn-next').disabled = k >= last();
    $('btn-end').disabled = k >= last();
  }

  function describe(k) {
    const r = state.result;
    if (k < 0) return '';
    const rd = r.rounds[k];
    let html = '';
    if (k === 0) {
      html = `<b>Count 1 — first preferences.</b> ${U.num(r.total)} ballot papers are sorted by who each voter numbered 1.`;
    } else {
      const prev = r.rounds[k - 1];
      const t = prev.transfers;
      const ex = prev.excluded;
      const why =
        prev.reason === 'other-first'
          ? `<b>${esc(nm(OTHER))}</b> (minor parties &amp; independents) is excluded first`
          : prev.reason === 'tie-countback'
            ? `<b>${esc(nm(ex))}</b> ties for last and is excluded on a countback`
            : prev.reason === 'tie-lot'
              ? `<b>${esc(nm(ex))}</b> ties for last and is excluded by drawing lots`
              : `<b>${esc(nm(ex))}</b> has the fewest votes (${U.pct(prev.tallies[ex].pct)}) and is excluded`;
      const flows = Object.entries(t.to)
        .sort((a, b) => b[1].votes - a[1].votes)
        .map(([to, v]) => `<span class="flow" style="--c:${U.color(to)}">${esc(nm(to))} ${U.pct(v.share)}</span>`)
        .join(' ');
      html = `<b>Count ${k + 1}.</b> No one has 50%, so ${why}. Its ${U.num(t.total)} ballots move to their next preference: ${flows}`;
      if (t.exhausted) html += ` <span class="muted">(${U.num(t.exhausted)} exhausted)</span>`;
    }
    if (rd.winner) html += ` <span class="win-note">👑 ${esc(nm(rd.winner))} passes 50% with ${U.pct(rd.tallies[rd.winner].pct)}!</span>`;
    else if (r.winner && k + 1 > r.winnerRound) html += ` <span class="muted">(Continuing to two-candidate-preferred.)</span>`;
    return html;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function narrate(html) {
    const n = $('narration');
    n.innerHTML = html;
    n.classList.remove('pop');
    void n.offsetWidth;
    n.classList.add('pop');
  }

  function renderInstant(k) {
    const chart = $('chart');
    chart.classList.add('instant');
    state.step = k;
    setBars(k);
    setNumbers(k, 0, state.gen);
    setStatuses(k);
    setChrome(k);
    narrate(describe(k));
    requestAnimationFrame(() => requestAnimationFrame(() => chart.classList.remove('instant')));
    if (k === last()) reachedEnd();
  }

  // ---------------------------------------------------------------- effects
  function fxRect() {
    return $('fx-layer').getBoundingClientRect();
  }

  function barEnd(id, pct) {
    const track = state.rows[id].bar.parentElement.getBoundingClientRect();
    const fx = fxRect();
    return {
      x: track.left - fx.left + (track.width * Math.min(pct, state.result.scaleMax)) / state.result.scaleMax,
      y: track.top - fx.top + track.height / 2,
    };
  }

  function flyChip(color, striped, from, to, delay, ms) {
    const chip = U.el('div', { class: 'fly' + (striped ? ' random' : ''), style: { background: color } });
    $('fx-layer').appendChild(chip);
    const lift = -40 - Math.random() * 60;
    const midX = (from.x + to.x) / 2 + (Math.random() - 0.5) * 60;
    const midY = Math.min(from.y, to.y) + lift;
    const anim = chip.animate(
      [
        { transform: `translate(${from.x}px, ${from.y}px) scale(0.4)`, opacity: 0 },
        { transform: `translate(${from.x}px, ${from.y}px) scale(1)`, opacity: 1, offset: 0.08 },
        { transform: `translate(${midX}px, ${midY}px) scale(1.25)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(0.7)`, opacity: 0.9, offset: 0.95 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(0.2)`, opacity: 0 },
      ],
      { duration: ms, delay, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'both' }
    );
    anim.onfinish = () => chip.remove();
  }

  function burst(id, pct, color, n, spread) {
    const p = barEnd(id, pct);
    for (let i = 0; i < n; i++) {
      const piece = U.el('div', { class: 'confetti', style: { background: i % 3 === 0 ? '#ffd54a' : i % 3 === 1 ? '#fff' : color } });
      $('fx-layer').appendChild(piece);
      const a = Math.random() * Math.PI * 2;
      const d = 40 + Math.random() * spread;
      const dx = Math.cos(a) * d;
      const dy = Math.sin(a) * d * 0.7 - 30;
      const rot = Math.random() * 720 - 360;
      piece
        .animate(
          [
            { transform: `translate(${p.x}px, ${p.y}px) rotate(0deg)`, opacity: 1 },
            { transform: `translate(${p.x + dx}px, ${p.y + dy}px) rotate(${rot / 2}deg)`, opacity: 1, offset: 0.55 },
            { transform: `translate(${p.x + dx * 1.2}px, ${p.y + dy + 120}px) rotate(${rot}deg)`, opacity: 0 },
          ],
          { duration: 1600 + Math.random() * 900, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' }
        )
        .finished.then(() => piece.remove(), () => piece.remove());
    }
  }

  function celebrate() {
    const r = state.result;
    if (!r.winner) return;
    const pct = r.rounds[r.winnerRound - 1].tallies[r.winner].pct;
    burst(r.winner, pct, U.color(r.winner), 110, 220);
    const banner = $('winner-banner');
    banner.classList.remove('pop');
    void banner.offsetWidth;
    banner.classList.add('pop');
  }

  function clearFx() {
    $('fx-layer').innerHTML = '';
  }

  // ---------------------------------------------------------------- animation
  async function animatePrimary(g) {
    const r = state.result;
    const chart = $('chart');
    chart.style.setProperty('--dur', dur(BASE.primary) + 'ms');
    state.step = 0;
    setChrome(0);
    setStatuses(0);
    narrate(describe(0));

    const fx = fxRect();
    const box = { x: fx.width / 2, y: -10 };
    const chips = 90;
    const flight = dur(BASE.primary * 0.75);
    let i = 0;
    for (const id of r.candidates) {
      const t = r.rounds[0].tallies[id];
      const n = Math.max(1, Math.round((t.votes / r.total) * chips));
      for (let j = 0; j < n; j++, i++) {
        const target = barEnd(id, t.pct * (0.2 + 0.8 * Math.random()));
        flyChip(U.color(id), id === OTHER, box, target, Math.random() * dur(BASE.primary * 0.6), flight);
      }
    }
    await U.sleep(dur(150));
    if (g !== state.gen) return false;
    setBars(0);
    setNumbers(0, dur(BASE.primary), g);
    await U.sleep(dur(BASE.primary + BASE.settle));
    if (g !== state.gen) return false;
    if (r.rounds[0].winner) {
      state.rows[r.winner].row.classList.add('winner');
      celebrate();
    }
    return true;
  }

  async function animateTransfer(k, g) {
    const r = state.result;
    const prev = r.rounds[k - 1];
    const ex = prev.excluded;
    const exRow = state.rows[ex];
    const chart = $('chart');

    state.step = k;
    setChrome(k);
    narrate(describe(k));
    exRow.row.classList.add('excluding');
    exRow.status.textContent = '✕ Excluded';
    await U.sleep(dur(BASE.highlight));
    if (g !== state.gen) return false;

    // Fly chips from the excluded bar to each recipient, coloured by the voter's first preference.
    const fromPct = prev.tallies[ex].pct;
    const start = barEnd(ex, 0);
    const end = barEnd(ex, fromPct);
    const flight = dur(BASE.flight);
    const total = Math.max(1, prev.transfers.total);
    const chipBudget = 80;
    for (const [to, v] of Object.entries(prev.transfers.to)) {
      const toPct = r.rounds[k].tallies[to].pct;
      for (const s of v.segments) {
        const n = Math.max(1, Math.round((s.votes / total) * chipBudget));
        for (let j = 0; j < n; j++) {
          const from = { x: start.x + (end.x - start.x) * Math.random(), y: start.y + (Math.random() - 0.5) * 14 };
          flyChip(U.color(s.origin), !s.obedient, from, barEnd(to, toPct), Math.random() * flight * 0.45, flight * 0.75);
        }
      }
      state.rows[to].row.classList.add('receiving');
    }

    chart.style.setProperty('--dur', flight + 'ms');
    setBars(k, [ex]);
    tweenNumber(ex, 0, 0, flight, g);
    await U.sleep(flight * 0.4);
    if (g !== state.gen) return false;
    setBars(k);
    setNumbers(k, flight * 0.8, g);
    await U.sleep(flight * 0.8 + dur(BASE.settle));
    if (g !== state.gen) return false;
    setStatuses(k);
    if (r.rounds[k].winner) celebrate();
    return true;
  }

  async function animateStep(k, g) {
    if (k === 0) return animatePrimary(g);
    return animateTransfer(k, g);
  }

  function reachedEnd() {
    setPlaying(false);
    if (state.onEnd) state.onEnd(state.result);
  }

  function cancel() {
    state.gen++;
    clearFx();
  }

  function setPlaying(p) {
    state.playing = p;
    const b = $('btn-play');
    b.textContent = p ? '⏸' : '▶';
    b.classList.toggle('playing', p);
    b.setAttribute('data-tip', p ? 'Pause automatic counting.' : 'Play the count automatically from here.');
  }

  async function play() {
    cancel();
    if (state.step >= last()) resetBars();
    else if (state.step >= 0) renderInstant(state.step);
    const g = state.gen;
    setPlaying(true);
    while (state.step < last()) {
      const ok = await animateStep(state.step + 1, g);
      if (!ok || g !== state.gen || !state.playing) return;
      if (state.step < last()) {
        await U.sleep(dur(BASE.pause));
        if (g !== state.gen || !state.playing) return;
      }
    }
    reachedEnd();
  }

  function pause() {
    setPlaying(false);
  }

  async function next() {
    if (state.step >= last()) return;
    pause();
    cancel();
    const g = state.gen;
    // If a previous animation was interrupted, snap to its end state first.
    renderInstant(state.step);
    await U.sleep(30);
    if (g !== state.gen) return;
    const ok = await animateStep(state.step + 1, g);
    if (ok && state.step >= last()) reachedEnd();
  }

  function jump(k) {
    pause();
    cancel();
    renderInstant(Math.max(0, Math.min(last(), k)));
  }

  function resetBars() {
    $('chart').classList.add('instant');
    for (const id of state.result.candidates) {
      const row = state.rows[id];
      row.segs.forEach((s) => s.remove());
      row.segs.clear();
      row.row.classList.remove('excluded', 'winner', 'excluding', 'receiving');
      row.status.textContent = '';
      tweenNumber(id, 0, 0, 0, state.gen);
    }
    state.step = -1;
    setChrome(-1);
    narrate('');
    void $('chart').offsetWidth;
    $('chart').classList.remove('instant');
  }

  function restart() {
    pause();
    cancel();
    resetBars();
    requestAnimationFrame(() => (state.autoPlay ? play() : next()));
  }

  function load(result, opts) {
    cancel();
    state.result = result;
    state.aliases = (opts && opts.aliases) || U.getAliases();
    state.onEnd = opts && opts.onEnd;
    state.autoPlay = !opts || opts.autoPlay !== false;
    const p = result.params;
    $('count-meta').innerHTML = '';
    $('count-meta').append(
      ...[
        U.el('span', { 'data-tip': 'Number of formal ballot papers simulated.', text: `${U.num(result.total)} ballots` }),
        U.el('span', { 'data-tip': 'Share of each party’s voters who followed its how-to-vote card.', text: `Obedience ${p.obedience}%` }),
        U.el('span', { 'data-tip': 'Random seed. Re-running the same setup with this seed reproduces this exact count.', text: `Seed ${result.seed}` }),
        opts && opts.title ? U.el('span', { class: 'saved-name', 'data-tip': 'Name of this saved simulation.', text: opts.title }) : null,
      ].filter(Boolean)
    );
    buildChart();
    resetBars();
    requestAnimationFrame(() => (state.autoPlay ? play() : next()));
  }

  function setSpeed(s) {
    state.speed = Number(s) || 1;
  }

  function stop() {
    pause();
    cancel();
  }

  $('btn-play').addEventListener('click', () => (state.playing ? pause() : play()));
  $('btn-next').addEventListener('click', next);
  $('btn-prev').addEventListener('click', () => jump(state.step - 1));
  $('btn-end').addEventListener('click', () => {
    jump(last());
    celebrate();
  });
  $('btn-restart').addEventListener('click', restart);

  root.AESPlayback = { load, setSpeed, stop, get result() { return state.result; } };
})(window);
