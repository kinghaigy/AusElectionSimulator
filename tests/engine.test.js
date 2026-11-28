const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

const example = (over = {}) => ({
  obedience: 90,
  voters: 100000,
  parties: {
    red: { primary: 31, htv: ['red', 'green', 'orange', 'blue'] },
    blue: { primary: 30, htv: ['blue', 'orange', 'red', 'green'] },
    green: { primary: 13, htv: ['green', 'red', 'orange', 'blue'] },
    orange: { primary: 12, htv: ['orange', 'blue', 'red', 'green'] },
  },
  ...over,
});

const sumVotes = (round) => Object.values(round.tallies).reduce((s, t) => s + (t ? t.votes : 0), 0);

test('Other is distributed first, then the lowest party, until someone passes 50%', () => {
  const r = E.runCount(example(), 1);
  assert.equal(r.rounds[0].excluded, 'other');
  assert.equal(r.rounds[1].excluded, 'orange');
  const final = r.rounds[r.winnerRound - 1];
  assert.ok(final.tallies[r.winner].votes * 2 > final.active);
  for (const rd of r.rounds) assert.equal(sumVotes(rd) + rd.exhausted, r.total);
});

test('same seed reproduces the same count; different seeds vary the random ballots', () => {
  const a = E.runCount(example(), 7);
  const b = E.runCount(example(), 7);
  const c = E.runCount(example(), 8);
  assert.deepEqual(a.rounds, b.rounds);
  assert.notDeepEqual(a.rounds[1].tallies, c.rounds[1].tallies);
});

test('with 100% obedience an excluded party flows entirely to its card’s next continuing preference', () => {
  const r = E.runCount(example({ obedience: 100, parties: { ...example().parties, blue: { primary: 30, htv: ['blue', 'orange', 'red', 'green'] } } }), 3);
  const orangeOut = r.rounds.find((rd) => rd.excluded === 'orange');
  const fromOrange = orangeOut.transfers.to.blue.segments.filter((s) => s.origin === 'orange');
  assert.equal(fromOrange.length, 1);
  assert.equal(fromOrange[0].obedient, true);
  assert.equal(fromOrange[0].votes, r.counts.orange);
});

test('segments record the first-preference origin and keep own votes first', () => {
  const r = E.runCount(example(), 11);
  const rd = r.rounds[2];
  const segs = rd.tallies.blue.segments;
  assert.equal(segs[0].origin, 'blue');
  assert.equal(segs.reduce((s, x) => s + x.votes, 0), rd.tallies.blue.votes);
  assert.ok(segs.some((s) => s.origin === 'orange'));
});

test('a party past 50% on primaries wins in round 1', () => {
  const p = example();
  p.parties.red.primary = 60;
  p.parties.blue.primary = 20;
  p.parties.green.primary = 10;
  p.parties.orange.primary = 10;
  const r = E.runCount(p, 1);
  assert.equal(r.winner, 'red');
  assert.equal(r.winnerRound, 1);
  assert.equal(r.rounds.length, 1);
});

test('0% parties do not stand and are skipped in preferences', () => {
  const p = example();
  p.parties.orange.primary = 0;
  const r = E.runCount(p, 5);
  assert.ok(!r.candidates.includes('orange'));
  for (const rd of r.rounds) assert.equal(rd.tallies.orange, undefined);
});

test('continueToTwoCandidate keeps counting after the winner until two remain', () => {
  const p = example();
  p.parties.red.primary = 52;
  p.parties.blue.primary = 21;
  const r = E.runCount({ ...p, continueToTwoCandidate: true }, 2);
  assert.equal(r.winnerRound, 1);
  assert.equal(r.rounds[r.rounds.length - 1].continuing.length, 2);
});

test('validation rejects primaries over 100%', () => {
  const p = example();
  p.parties.red.primary = 80;
  assert.ok(E.validateParams(p).length > 0);
  assert.throws(() => E.runCount(p, 1));
});

test('votes received from an earlier exclusion follow their own ballot, not the next excluded party’s card', () => {
  // Orange is out first and flows to Green. When Green is then excluded, Green's own voters
  // follow Green's card (Blue), but the ex-Orange ballots must follow Orange's card (Red).
  // If they were lumped in with Green's preferences, Blue would win instead of Red.
  const r = E.runCount({
    obedience: 100,
    voters: 100000,
    parties: {
      red: { primary: 36, htv: ['red', 'blue', 'green', 'orange'] },
      blue: { primary: 33, htv: ['blue', 'red', 'green', 'orange'] },
      green: { primary: 16, htv: ['green', 'blue', 'red', 'orange'] },
      orange: { primary: 15, htv: ['orange', 'green', 'red', 'blue'] },
    },
  }, 1);
  assert.equal(r.rounds[0].excluded, 'orange');
  assert.equal(r.rounds[1].excluded, 'green');
  const t = r.rounds[1].transfers.to;
  assert.deepEqual(t.red.segments.map((s) => [s.origin, s.votes]), [['orange', 15000]]);
  assert.deepEqual(t.blue.segments.map((s) => [s.origin, s.votes]), [['green', 16000]]);
  assert.equal(r.winner, 'red');
  assert.equal(r.rounds[2].tallies.red.votes, 51000);
});

test('ballots passed through several exclusions keep following their original preferences', () => {
  // Other's random ballots go to many parties first; each later exclusion must route every
  // ballot by its own next continuing preference. Rebuild the counts by brute force and compare.
  const r = E.runCount(example({ obedience: 60, continueToTwoCandidate: true }), 11);
  const { bundles } = E.generateBallots(E.normaliseParams(example({ obedience: 60 })), E.mulberry32(11));
  const out = new Set();
  for (const rd of r.rounds) {
    const expect = {};
    for (const b of bundles) {
      const top = b.prefs.find((c) => !out.has(c));
      if (top) expect[top] = (expect[top] || 0) + b.count;
    }
    for (const c of rd.continuing) assert.equal(rd.tallies[c].votes, expect[c] || 0, `round ${rd.round} ${c}`);
    if (rd.excluded) out.add(rd.excluded);
  }
  assert.ok(r.rounds.length >= 4);
});
