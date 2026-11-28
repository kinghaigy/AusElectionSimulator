/*
 * Counting engine for a single-member Australian House of Representatives
 * style election (full preferential / instant-runoff voting).
 *
 * Pure and deterministic for a given seed, so it can run in the browser
 * (window.AESEngine) or under Node for tests (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AESEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PARTY_IDS = ['red', 'blue', 'green', 'orange'];
  const OTHER = 'other';
  const ALL_IDS = [...PARTY_IDS, OTHER];
  const MAX_ROUNDS = 50;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomSeed() {
    return Math.floor(Math.random() * 0xffffffff) >>> 0;
  }

  function shuffled(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Largest-remainder apportionment so whole ballots always sum to `total`.
  function apportion(weights, total) {
    const sum = weights.reduce((s, w) => s + w, 0);
    if (sum <= 0) return weights.map(() => 0);
    const raw = weights.map((w) => (w / sum) * total);
    const out = raw.map(Math.floor);
    const rem = total - out.reduce((s, v) => s + v, 0);
    const order = raw
      .map((r, i) => [r - out[i], i])
      .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (let k = 0; k < rem; k++) out[order[k][1]]++;
    return out;
  }

  function clamp(v, lo, hi) {
    v = Number(v);
    if (!Number.isFinite(v)) v = lo;
    return Math.min(hi, Math.max(lo, v));
  }

  function normaliseHtv(id, htv) {
    const rest = (Array.isArray(htv) ? htv : []).filter(
      (x, i, a) => PARTY_IDS.includes(x) && x !== id && a.indexOf(x) === i
    );
    for (const p of PARTY_IDS) if (p !== id && !rest.includes(p)) rest.push(p);
    return [id, ...rest];
  }

  function normaliseParams(params) {
    const p = params || {};
    const parties = {};
    let sum = 0;
    for (const id of PARTY_IDS) {
      const src = (p.parties && p.parties[id]) || {};
      const primary = Math.round(clamp(src.primary, 0, 100) * 10) / 10;
      parties[id] = { primary, htv: normaliseHtv(id, src.htv) };
      sum += primary;
    }
    return {
      parties,
      otherPrimary: Math.max(0, Math.round((100 - sum) * 10) / 10),
      primarySum: Math.round(sum * 10) / 10,
      obedience: clamp(p.obedience == null ? 90 : p.obedience, 0, 100),
      voters: Math.round(clamp(p.voters == null ? 100000 : p.voters, 100, 2000000)),
      continueToTwoCandidate: !!p.continueToTwoCandidate,
    };
  }

  function validateParams(params) {
    const p = normaliseParams(params);
    const errors = [];
    if (p.primarySum > 100.0001) errors.push(`Party primary votes add up to ${p.primarySum}% — they must total 100% or less.`);
    if (!PARTY_IDS.some((id) => p.parties[id].primary > 0)) errors.push('At least one party needs a primary vote above 0%.');
    return errors;
  }

  function generateBallots(p, rng) {
    const standing = PARTY_IDS.filter((id) => p.parties[id].primary > 0);
    const weights = [...PARTY_IDS.map((id) => p.parties[id].primary), p.otherPrimary];
    const apportioned = apportion(weights, p.voters);
    const counts = {};
    ALL_IDS.forEach((id, i) => (counts[id] = apportioned[i]));

    const bundles = new Map();
    const add = (prefs, origin, obedient, n) => {
      if (n <= 0) return;
      const key = (obedient ? 'o:' : 'd:') + prefs.join(',');
      let b = bundles.get(key);
      if (!b) bundles.set(key, (b = { prefs, origin, obedient, count: 0 }));
      b.count += n;
    };

    for (const id of standing) {
      const n = counts[id];
      const nObedient = Math.round((n * p.obedience) / 100);
      add(p.parties[id].htv.filter((x) => standing.includes(x)), id, true, nObedient);
      // Voters who ignore the card still vote 1 for their party, then number the rest at random.
      const others = standing.filter((x) => x !== id);
      for (let i = 0; i < n - nObedient; i++) add([id, ...shuffled(others, rng)], id, false, 1);
    }
    for (let i = 0; i < counts[OTHER]; i++) add([OTHER, ...shuffled(standing, rng)], OTHER, false, 1);

    return { bundles: [...bundles.values()], counts, standing };
  }

  function segmentComparator(candidate) {
    return (a, b) =>
      a.arrived - b.arrived ||
      (b.origin === candidate) - (a.origin === candidate) ||
      b.obedient - a.obedient ||
      ALL_IDS.indexOf(a.origin) - ALL_IDS.indexOf(b.origin);
  }

  function groupSegments(items, candidate) {
    const map = new Map();
    let votes = 0;
    for (const it of items) {
      votes += it.count;
      const key = it.origin + '|' + (it.obedient ? 1 : 0);
      let s = map.get(key);
      if (!s) map.set(key, (s = { origin: it.origin, obedient: it.obedient, votes: 0, arrived: it.arrived }));
      s.votes += it.count;
      if (it.arrived < s.arrived) s.arrived = it.arrived;
    }
    return { votes, segments: [...map.values()].sort(segmentComparator(candidate)) };
  }

  function pickExclusion(continuing, roundTallies, rng) {
    if (continuing.includes(OTHER)) return { id: OTHER, reason: 'other-first' };
    const current = roundTallies[roundTallies.length - 1];
    const min = Math.min(...continuing.map((c) => current[c].votes));
    let tied = continuing.filter((c) => current[c].votes === min);
    if (tied.length === 1) return { id: tied[0], reason: 'lowest' };
    // Countback: the candidate with fewest votes at the most recent count where they differed.
    for (let h = roundTallies.length - 2; h >= 0 && tied.length > 1; h--) {
      const vals = tied.map((c) => (roundTallies[h][c] ? roundTallies[h][c].votes : 0));
      const m = Math.min(...vals);
      tied = tied.filter((c, i) => vals[i] === m);
    }
    if (tied.length === 1) return { id: tied[0], reason: 'tie-countback' };
    return { id: tied[Math.floor(rng() * tied.length)], reason: 'tie-lot' };
  }

  function runCount(params, seed) {
    const p = normaliseParams(params);
    const errors = validateParams(p);
    if (errors.length) throw new Error(errors.join(' '));
    if (seed == null || !Number.isFinite(Number(seed))) seed = randomSeed();
    seed = Number(seed) >>> 0;
    const rng = mulberry32(seed);

    const { bundles, counts, standing } = generateBallots(p, rng);
    const total = ALL_IDS.reduce((s, id) => s + counts[id], 0);
    const candidates = standing.slice();
    if (counts[OTHER] > 0) candidates.push(OTHER);
    const continuing = new Set(candidates);

    const piles = {};
    candidates.forEach((c) => (piles[c] = []));
    for (const b of bundles) {
      piles[b.prefs[0]].push({ b, pos: 0, arrived: 1, origin: b.origin, obedient: b.obedient, count: b.count });
    }

    const rounds = [];
    const tallyHistory = [];
    let winner = null;
    let winnerRound = null;
    let exhaustedTotal = 0;

    for (let r = 1; r <= MAX_ROUNDS; r++) {
      const tallies = {};
      let active = 0;
      for (const c of candidates) {
        if (!continuing.has(c)) {
          tallies[c] = null;
          continue;
        }
        tallies[c] = groupSegments(piles[c], c);
        active += tallies[c].votes;
      }
      for (const c of candidates) {
        if (!tallies[c]) continue;
        tallies[c].pct = active ? (tallies[c].votes / active) * 100 : 0;
        tallies[c].segments.forEach((s) => (s.pct = active ? (s.votes / active) * 100 : 0));
      }
      const continuingList = candidates.filter((c) => continuing.has(c));
      const rec = { round: r, active, exhausted: exhaustedTotal, tallies, continuing: continuingList, excluded: null, reason: null, transfers: null, winner: null };
      rounds.push(rec);
      tallyHistory.push(tallies);

      if (!winner) {
        // Absolute majority: more than 50% of the votes still in the count. "Other" is a
        // bundle of minor candidates, so it can never be elected.
        const w = continuingList.find((c) => c !== OTHER && tallies[c].votes * 2 > active);
        if (w) {
          winner = w;
          winnerRound = r;
          rec.winner = w;
        }
      }
      if (winner && (!p.continueToTwoCandidate || continuing.size <= 2)) break;
      if (continuing.size <= 1) break;

      const ex = pickExclusion(continuingList, tallyHistory, rng);
      rec.excluded = ex.id;
      rec.reason = ex.reason;
      continuing.delete(ex.id);

      const moved = {};
      let exhaustedNow = 0;
      let movedTotal = 0;
      for (const it of piles[ex.id]) {
        let pos = it.pos + 1;
        while (pos < it.b.prefs.length && !continuing.has(it.b.prefs[pos])) pos++;
        movedTotal += it.count;
        if (pos >= it.b.prefs.length) {
          exhaustedNow += it.count;
          continue;
        }
        const to = it.b.prefs[pos];
        const item = { b: it.b, pos, arrived: r + 1, origin: it.origin, obedient: it.obedient, count: it.count };
        piles[to].push(item);
        (moved[to] = moved[to] || []).push(item);
      }
      piles[ex.id] = [];
      exhaustedTotal += exhaustedNow;
      const to = {};
      for (const c of Object.keys(moved)) {
        const g = groupSegments(moved[c], c);
        to[c] = { votes: g.votes, share: movedTotal ? (g.votes / movedTotal) * 100 : 0, segments: g.segments };
      }
      rec.transfers = { from: ex.id, total: movedTotal, exhausted: exhaustedNow, to };
    }

    let maxPct = 0;
    for (const r of rounds) for (const c of candidates) if (r.tallies[c]) maxPct = Math.max(maxPct, r.tallies[c].pct);
    const scaleMax = Math.min(100, Math.max(60, Math.ceil((maxPct + 4) / 10) * 10));

    const primaries = {};
    ALL_IDS.forEach((id) => (primaries[id] = total ? (counts[id] / total) * 100 : 0));

    return {
      version: 1,
      seed,
      params: p,
      total,
      counts,
      primaries,
      standing,
      candidates,
      rounds,
      winner,
      winnerRound,
      winnerPrimaryPct: winner ? primaries[winner] : null,
      winnerFinalPct: winner ? rounds[winnerRound - 1].tallies[winner].pct : null,
      scaleMax,
    };
  }

  return {
    PARTY_IDS,
    OTHER,
    ALL_IDS,
    mulberry32,
    randomSeed,
    apportion,
    normaliseParams,
    validateParams,
    generateBallots,
    runCount,
  };
});
