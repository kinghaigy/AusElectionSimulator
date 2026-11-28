/* Setup screen (how-to-vote cards), settings, history browser and save flow. */
(function () {
  'use strict';
  const E = window.AESEngine;
  const S = window.AESStore;
  const U = window.AESUtil;
  const P = window.AESPlayback;
  const { PARTY_IDS, OTHER } = U;
  const $ = (id) => document.getElementById(id);

  let settings = S.getSettings();
  let setup = S.getSetup();
  let lastRun = null; // { result, aliases, savedId }

  U.setAliases(settings.aliases);

  // ================================================================ setup state
  function persistSetup() {
    S.saveSetup(setup);
  }

  function primarySum() {
    return Math.round(PARTY_IDS.reduce((s, id) => s + (Number(setup.parties[id].primary) || 0), 0) * 10) / 10;
  }

  function otherPrimary() {
    return Math.max(0, Math.round((100 - primarySum()) * 10) / 10);
  }

  function currentParams() {
    return {
      parties: S.clone(setup.parties),
      obedience: Number(setup.obedience),
      voters: Number(settings.voters),
      continueToTwoCandidate: !!settings.continueToTwoCandidate,
    };
  }

  // ================================================================ cards
  function renderCards() {
    const wrap = $('cards');
    wrap.innerHTML = '';
    for (const id of PARTY_IDS) wrap.appendChild(partyCard(id));
    wrap.appendChild(otherCard());
    updateSummary();
  }

  function partyCard(id) {
    const party = setup.parties[id];
    const range = U.el('input', { type: 'range', min: 0, max: 100, step: 0.5, value: party.primary, 'aria-label': `${U.name(id)} primary vote` });
    const num = U.el('input', { type: 'number', min: 0, max: 100, step: 0.1, value: party.primary, 'aria-label': `${U.name(id)} primary vote percent` });
    const update = (v, src) => {
      v = Math.max(0, Math.min(100, Math.round((Number(v) || 0) * 10) / 10));
      party.primary = v;
      if (src !== range) range.value = v;
      if (src !== num) num.value = v;
      card.classList.toggle('not-standing', v === 0);
      persistSetup();
      updateSummary();
    };
    range.addEventListener('input', () => update(range.value, range));
    num.addEventListener('input', () => update(num.value, num));
    num.addEventListener('change', () => update(num.value));

    const list = U.el('ol', { class: 'prefs', 'data-id': id });
    renderPrefs(id, list);

    const card = U.el(
      'article',
      { class: 'card htv' + (party.primary === 0 ? ' not-standing' : ''), 'data-id': id, style: { '--c': U.color(id) } },
      U.el(
        'header',
        { class: 'card-head', 'data-tip-title': `${U.name(id)} how-to-vote card`, 'data-tip': `The card ${U.name(id)} hands to its supporters. Obedient ${U.name(id)} voters number their ballot in exactly this order.\nRename the party in ⚙️ Settings.` },
        U.el('span', { class: 'kicker', text: 'How to vote' }),
        U.el('h3', { text: U.name(id) })
      ),
      U.el(
        'div',
        { class: 'primary-ctrl', 'data-tip-title': 'Primary vote', 'data-tip': `Percentage of voters who put ${U.name(id)} first (number 1). Set to 0% and the party doesn't stand.` },
        U.el('label', { text: 'Primary vote' }),
        range,
        U.el('span', { class: 'num-wrap' }, num, U.el('span', { text: '%' }))
      ),
      U.el('div', { class: 'prefs-title', 'data-tip': 'Drag the parties (or use the arrows) to change the order this card recommends. The card’s own party is always number 1.' }, 'Number the boxes like this ', U.el('span', { class: 'hint', text: '⇅ drag to reorder' })),
      list,
      U.el('footer', { class: 'card-foot', 'data-tip': 'How many of this party’s voters follow the card. Change it with Voter obedience at the top.' }, U.el('span', { class: 'obey-line', 'data-id': id }))
    );
    return card;
  }

  function renderPrefs(id, list) {
    const htv = E.normaliseParams({ parties: setup.parties }).parties[id].htv;
    setup.parties[id].htv = htv;
    list.innerHTML = '';
    htv.forEach((pid, i) => {
      const locked = i === 0;
      const li = U.el(
        'li',
        {
          class: 'pref' + (locked ? ' locked' : ''),
          draggable: locked ? null : 'true',
          'data-pid': pid,
          'data-tip': locked
            ? `${U.name(pid)} always puts itself first — this is the voter's number 1.`
            : `Preference ${i + 1}: ${U.name(id)} asks its voters to number ${U.name(pid)} ${ordinal(i + 1)}. Drag to reorder.`,
        },
        U.el('span', { class: 'box', text: String(i + 1) }),
        U.chip(pid),
        U.el('span', { class: 'pname', text: U.name(pid) }),
        locked
          ? U.el('span', { class: 'lock', text: '🔒' })
          : U.el(
              'span',
              { class: 'moves' },
              U.el('button', { class: 'mv', type: 'button', disabled: i === 1, 'data-tip': `Move ${U.name(pid)} up`, 'aria-label': 'Move up', text: '▲', onclick: () => movePref(id, i, i - 1) }),
              U.el('button', { class: 'mv', type: 'button', disabled: i === htv.length - 1, 'data-tip': `Move ${U.name(pid)} down`, 'aria-label': 'Move down', text: '▼', onclick: () => movePref(id, i, i + 1) }),
              U.el('span', { class: 'handle', 'aria-hidden': 'true', text: '⋮⋮' })
            )
      );
      if (!locked) attachDrag(li, id, list);
      list.appendChild(li);
    });
  }

  function ordinal(n) {
    return n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10] || 'th');
  }

  function movePref(id, from, to) {
    const htv = setup.parties[id].htv;
    if (to < 1 || to >= htv.length) return;
    const [x] = htv.splice(from, 1);
    htv.splice(to, 0, x);
    persistSetup();
    const list = document.querySelector(`.prefs[data-id="${id}"]`);
    renderPrefs(id, list);
    const moved = list.querySelector(`[data-pid="${x}"]`);
    if (moved) moved.classList.add('flash');
  }

  let dragging = null;
  function attachDrag(li, id, list) {
    li.addEventListener('dragstart', (e) => {
      dragging = { id, pid: li.getAttribute('data-pid') };
      li.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragging.pid);
    });
    li.addEventListener('dragend', () => {
      li.classList.remove('dragging');
      list.querySelectorAll('.pref').forEach((p) => p.classList.remove('drop-before', 'drop-after'));
      dragging = null;
    });
    li.addEventListener('dragover', (e) => {
      if (!dragging || dragging.id !== id) return;
      e.preventDefault();
      const r = li.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      list.querySelectorAll('.pref').forEach((p) => p.classList.remove('drop-before', 'drop-after'));
      li.classList.add(after ? 'drop-after' : 'drop-before');
    });
    li.addEventListener('drop', (e) => {
      if (!dragging || dragging.id !== id) return;
      e.preventDefault();
      const htv = setup.parties[id].htv;
      const from = htv.indexOf(dragging.pid);
      const r = li.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      let to = htv.indexOf(li.getAttribute('data-pid')) + (after ? 1 : 0);
      if (from < to) to--;
      movePref(id, from, Math.max(1, to));
    });
  }

  function otherCard() {
    return U.el(
      'article',
      { class: 'card other', style: { '--c': U.color(OTHER) }, 'data-tip-title': `${U.name(OTHER)} (minor parties & independents)`, 'data-tip': `Gets whatever primary vote the four parties don't. It has no how-to-vote card: its voters number the parties in a random order.\n${U.name(OTHER)} is distributed first when counting begins.` },
      U.el('header', { class: 'card-head' }, U.el('span', { class: 'kicker', text: 'No card' }), U.el('h3', { text: U.name(OTHER) })),
      U.el('div', { class: 'other-primary' }, U.el('span', { id: 'other-pct', class: 'big-pct', text: '0%' }), U.el('span', { class: 'muted', text: 'primary vote (the remainder)' })),
      U.el('p', { class: 'other-text' }, 'No preferences. These ballots are shared ', U.el('b', { text: 'randomly' }), ' among the parties when counting begins.'),
      U.el('div', { class: 'dice', 'aria-hidden': 'true', text: '🎲' })
    );
  }

  function updateSummary() {
    const sum = primarySum();
    const other = otherPrimary();
    const bar = $('primary-bar');
    bar.innerHTML = '';
    for (const id of [...PARTY_IDS, OTHER]) {
      const v = id === OTHER ? other : setup.parties[id].primary;
      if (v <= 0) continue;
      bar.appendChild(
        U.el('div', { class: 'stack-seg', style: { width: (v / Math.max(100, sum)) * 100 + '%', background: U.color(id) }, 'data-tip': `${U.name(id)}: ${U.pct(v)} primary vote` }, v >= 6 ? `${U.name(id)} ${v}%` : '')
      );
    }
    const otherEl = $('other-pct');
    if (otherEl) otherEl.textContent = U.pct(other);
    const status = $('primary-status');
    const errors = E.validateParams(currentParams());
    status.className = 'primary-status' + (errors.length ? ' error' : '');
    status.textContent = errors.length ? '⚠ ' + errors[0] : `Parties ${U.pct(sum)} · ${U.name(OTHER)} ${U.pct(other)}`;
    $('btn-run').disabled = errors.length > 0;
    updateObedienceLines();
  }

  function updateObedienceLines() {
    document.querySelectorAll('.obey-line').forEach((el) => {
      const id = el.getAttribute('data-id');
      el.textContent = `${setup.obedience}% of ${U.name(id)} voters follow this card · ${100 - setup.obedience}% go random`;
    });
  }

  // ================================================================ toolbar
  function bindToolbar() {
    const range = $('obedience');
    const num = $('obedience-num');
    const set = (v, src) => {
      v = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
      setup.obedience = v;
      if (src !== range) range.value = v;
      if (src !== num) num.value = v;
      persistSetup();
      updateObedienceLines();
    };
    range.value = num.value = setup.obedience;
    range.addEventListener('input', () => set(range.value, range));
    num.addEventListener('input', () => set(num.value, num));
    num.addEventListener('change', () => set(num.value));

    const seed = $('seed');
    seed.value = setup.seed || '';
    seed.addEventListener('input', () => {
      seed.value = seed.value.replace(/[^0-9]/g, '');
      setup.seed = seed.value;
      persistSetup();
    });

    $('btn-example').addEventListener('click', () => {
      setup = S.clone(S.EXAMPLE_SETUP);
      persistSetup();
      range.value = num.value = setup.obedience;
      seed.value = '';
      renderCards();
      U.toast('Example scenario loaded');
    });
    $('btn-even').addEventListener('click', () => {
      let standing = PARTY_IDS.filter((id) => setup.parties[id].primary > 0);
      if (!standing.length) standing = PARTY_IDS.slice();
      const share = Math.floor((1000 / standing.length)) / 10;
      PARTY_IDS.forEach((id) => (setup.parties[id].primary = standing.includes(id) ? share : 0));
      setup.parties[standing[0]].primary = Math.round((100 - share * (standing.length - 1)) * 10) / 10;
      persistSetup();
      renderCards();
    });
    $('btn-run').addEventListener('click', run);
  }

  // ================================================================ run / count view
  function showView(name) {
    $('setup-view').hidden = name !== 'setup';
    $('count-view').hidden = name !== 'count';
    if (name !== 'count') P.stop();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function run() {
    const params = currentParams();
    const errors = E.validateParams(params);
    if (errors.length) return U.toast(errors[0], 'error');
    const seed = setup.seed !== '' && setup.seed != null ? Number(setup.seed) : E.randomSeed();
    let result;
    try {
      result = E.runCount(params, seed);
    } catch (e) {
      return U.toast(e.message, 'error');
    }
    lastRun = { result, aliases: U.getAliases(), savedId: null };
    startPlayback(lastRun, null);
  }

  function startPlayback(entry, title) {
    $('save-offer').hidden = true;
    showView('count');
    $('speed').value = String(settings.speed);
    P.setSpeed(settings.speed);
    P.load(entry.result, {
      aliases: entry.aliases,
      autoPlay: settings.autoPlay,
      title,
      onEnd: () => offerSave(entry),
    });
  }

  function defaultName(result, aliases) {
    const w = result.winner ? `${U.name(result.winner, aliases)} wins in ${result.winnerRound}` : 'No winner';
    return `${w} · ${U.formatDate(Date.now())}`;
  }

  function offerSave(entry) {
    if (entry !== lastRun || entry.savedId) return;
    $('save-name').value = defaultName(entry.result, entry.aliases);
    $('save-offer').hidden = false;
  }

  function bindCountView() {
    $('btn-back').addEventListener('click', () => showView('setup'));
    $('speed').addEventListener('change', (e) => P.setSpeed(e.target.value));
    $('btn-save-dismiss').addEventListener('click', () => ($('save-offer').hidden = true));
    $('btn-save').addEventListener('click', () => {
      if (!lastRun || lastRun.savedId) return;
      const r = lastRun.result;
      const entry = {
        id: 'sim-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        name: $('save-name').value.trim() || defaultName(r, lastRun.aliases),
        savedAt: Date.now(),
        aliases: lastRun.aliases,
        result: r,
      };
      if (!S.addHistory(entry)) return U.toast('Could not save — browser storage may be full.', 'error');
      lastRun.savedId = entry.id;
      $('save-offer').hidden = true;
      updateHistoryBadge();
      U.toast('Saved to history 💾');
    });
  }

  // ================================================================ history
  function updateHistoryBadge() {
    const n = S.getHistory().length;
    $('history-count').textContent = n ? String(n) : '';
  }

  function renderHistory() {
    const list = $('history-list');
    list.innerHTML = '';
    const items = S.getHistory();
    if (!items.length) {
      list.appendChild(U.el('div', { class: 'empty' }, U.el('div', { class: 'empty-icon', text: '🗳️' }), U.el('p', { text: 'No saved simulations yet.' }), U.el('p', { class: 'muted', text: 'Run a count, then choose “Save to history” when it finishes.' })));
      return;
    }
    for (const entry of items) list.appendChild(historyItem(entry));
  }

  function historyItem(entry) {
    const r = entry.result;
    const a = entry.aliases;
    const p = r.params;
    const w = r.winner;

    const stack = U.el('div', { class: 'stackbar mini', 'data-tip': 'Primary vote for each party in this simulation.' });
    for (const id of U.ALL_IDS) {
      const v = r.primaries[id];
      if (v > 0) stack.appendChild(U.el('div', { class: 'stack-seg', style: { width: v + '%', background: U.color(id) }, 'data-tip': `${U.name(id, a)}: ${U.pct(v)} primary`, text: v >= 9 ? U.pct(v, 0) : '' }));
    }

    const cards = U.el('div', { class: 'mini-cards' });
    for (const id of PARTY_IDS) {
      if (!(p.parties[id].primary > 0)) continue;
      const order = p.parties[id].htv;
      cards.appendChild(
        U.el(
          'div',
          { class: 'mini-card', style: { '--c': U.color(id) }, 'data-tip': `${U.name(id, a)}'s card: ${order.map((x) => U.name(x, a)).join(' › ')}` },
          ...order.map((x, i) => U.el('span', { class: 'mini-box', style: { '--c': U.color(x) }, text: String(i + 1) }))
        )
      );
    }

    const name = U.el('h3', { class: 'hist-name', text: entry.name, 'data-tip': 'Double-click to rename.' });
    name.addEventListener('dblclick', () => {
      const v = prompt('Rename simulation', entry.name);
      if (v && v.trim()) {
        S.updateHistory(entry.id, { name: v.trim() });
        renderHistory();
      }
    });

    return U.el(
      'article',
      { class: 'hist-item', style: { '--c': w ? U.color(w) : '#666' } },
      U.el(
        'div',
        { class: 'hist-winner', 'data-tip': w ? `${U.name(w, a)} was first past 50%, on count ${r.winnerRound} of ${r.rounds.length}.` : 'No party reached 50%.' },
        U.el('span', { class: 'crown', text: w ? '👑' : '—' }),
        U.el('div', null, U.el('strong', { text: w ? U.name(w, a) : 'No winner' }), U.el('small', { text: w ? `won on count ${r.winnerRound}` : '' }))
      ),
      U.el(
        'div',
        { class: 'hist-stats' },
        U.el('div', { class: 'stat', 'data-tip': 'The count (round) on which the winner passed 50%.' }, U.el('b', { text: w ? String(r.winnerRound) : '—' }), U.el('span', { text: r.winnerRound === 1 ? 'round' : 'rounds' })),
        U.el('div', { class: 'stat', 'data-tip': "The winner's share of first-preference (primary) votes." }, U.el('b', { text: w ? U.pct(r.winnerPrimaryPct) : '—' }), U.el('span', { text: 'primary' })),
        U.el('div', { class: 'stat', 'data-tip': "The winner's share when they passed 50%." }, U.el('b', { text: w ? U.pct(r.winnerFinalPct) : '—' }), U.el('span', { text: 'final' }))
      ),
      U.el(
        'div',
        { class: 'hist-body' },
        name,
        U.el('div', { class: 'hist-meta' }, U.el('span', { text: U.formatDate(entry.savedAt) }), U.el('span', { 'data-tip': 'Voter obedience: share of voters who followed their card.', text: `Obedience ${p.obedience}%` }), U.el('span', { 'data-tip': 'Number of ballots simulated.', text: `${U.num(r.total)} ballots` }), U.el('span', { 'data-tip': 'Random seed used.', text: `Seed ${r.seed}` })),
        stack,
        cards
      ),
      U.el(
        'div',
        { class: 'hist-actions' },
        U.el('button', { class: 'primary', 'data-tip': 'Replay this count with the full animation.', text: '▶ Replay', onclick: () => replay(entry) }),
        U.el('button', { class: 'ghost', 'data-tip': 'Copy these parameters (cards, primary votes, obedience and seed) into the editor so you can tweak and re-run them.', text: '✎ Load setup', onclick: () => loadSetup(entry) }),
        U.el('button', { class: 'ghost danger', 'data-tip': 'Delete this saved simulation.', text: '🗑', onclick: () => deleteEntry(entry) })
      )
    );
  }

  function replay(entry) {
    $('history-dialog').close();
    lastRun = { result: entry.result, aliases: entry.aliases, savedId: entry.id };
    startPlayback(lastRun, entry.name);
  }

  function loadSetup(entry) {
    const p = entry.result.params;
    setup = { obedience: p.obedience, seed: String(entry.result.seed), parties: S.clone(p.parties) };
    persistSetup();
    $('obedience').value = $('obedience-num').value = setup.obedience;
    $('seed').value = setup.seed;
    if (p.voters !== settings.voters || p.continueToTwoCandidate !== settings.continueToTwoCandidate) {
      settings.voters = p.voters;
      settings.continueToTwoCandidate = p.continueToTwoCandidate;
      S.saveSettings(settings);
    }
    $('history-dialog').close();
    renderCards();
    showView('setup');
    U.toast('Setup loaded — press Run to count it again');
  }

  function deleteEntry(entry) {
    if (!confirm(`Delete “${entry.name}”?`)) return;
    S.deleteHistory(entry.id);
    if (lastRun && lastRun.savedId === entry.id) lastRun.savedId = null;
    renderHistory();
    updateHistoryBadge();
  }

  function bindHistory() {
    $('btn-history').addEventListener('click', () => {
      renderHistory();
      $('history-dialog').showModal();
    });
    $('btn-history-close').addEventListener('click', () => $('history-dialog').close());
    $('btn-export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ app: 'preference-flow', version: 1, history: S.getHistory() }, null, 2)], { type: 'application/json' });
      const a = U.el('a', { href: URL.createObjectURL(blob), download: `preference-flow-history-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $('import-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const incoming = (Array.isArray(data) ? data : data.history || []).filter((x) => x && x.id && x.result && x.result.rounds);
        const existing = S.getHistory();
        const ids = new Set(existing.map((x) => x.id));
        const added = incoming.filter((x) => !ids.has(x.id));
        S.saveHistory([...added, ...existing].sort((a, b) => b.savedAt - a.savedAt));
        renderHistory();
        updateHistoryBadge();
        U.toast(`Imported ${added.length} simulation${added.length === 1 ? '' : 's'}`);
      } catch (err) {
        U.toast('That file could not be imported.', 'error');
      }
    });
  }

  // ================================================================ settings
  function openSettings() {
    const fields = $('alias-fields');
    fields.innerHTML = '';
    for (const id of U.ALL_IDS) {
      fields.appendChild(
        U.el(
          'label',
          { class: 'alias', style: { '--c': U.color(id) }, 'data-tip': `Display name for the ${id} ${id === OTHER ? 'card (minor parties & independents)' : 'party'}.` },
          U.chip(id),
          U.el('input', { type: 'text', maxlength: 24, 'data-id': id, value: settings.aliases[id], placeholder: S.DEFAULT_SETTINGS.aliases[id] })
        )
      );
    }
    $('set-voters').value = settings.voters;
    $('set-speed').value = String(settings.speed);
    $('set-autoplay').checked = !!settings.autoPlay;
    $('set-tcp').checked = !!settings.continueToTwoCandidate;
    $('settings-dialog').returnValue = '';
    if (!$('settings-dialog').open) $('settings-dialog').showModal();
  }

  function bindSettings() {
    $('btn-settings').addEventListener('click', openSettings);
    $('btn-settings-reset').addEventListener('click', () => {
      settings = S.clone(S.DEFAULT_SETTINGS);
      openSettings();
    });
    $('settings-dialog').addEventListener('close', () => {
      if ($('settings-dialog').returnValue !== 'save') {
        settings = S.getSettings();
        return;
      }
      document.querySelectorAll('#alias-fields input').forEach((inp) => {
        const id = inp.getAttribute('data-id');
        settings.aliases[id] = inp.value.trim() || S.DEFAULT_SETTINGS.aliases[id];
      });
      settings.voters = Math.max(100, Math.min(2000000, Math.round(Number($('set-voters').value) || S.DEFAULT_SETTINGS.voters)));
      settings.speed = Number($('set-speed').value) || 1;
      settings.autoPlay = $('set-autoplay').checked;
      settings.continueToTwoCandidate = $('set-tcp').checked;
      S.saveSettings(settings);
      U.setAliases(settings.aliases);
      renderCards();
      U.toast('Settings saved');
    });
  }

  // ================================================================ about
  function bindAbout() {
    $('btn-about').addEventListener('click', () => $('about-dialog').showModal());
    $('btn-about-close').addEventListener('click', () => $('about-dialog').close());
    // Click on the backdrop closes any dialog.
    document.querySelectorAll('dialog').forEach((d) =>
      d.addEventListener('click', (e) => {
        if (e.target === d) d.close();
      })
    );
  }

  // ================================================================ init
  bindToolbar();
  bindCountView();
  bindHistory();
  bindSettings();
  bindAbout();
  renderCards();
  updateHistoryBadge();
})();
