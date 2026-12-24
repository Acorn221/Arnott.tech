import { describe, expect, it } from 'vitest';

import { advance, initialGameState, investInRound, passOnRound, toDay } from '../engine';
import { type Startup } from '../types';

const startup: Startup = {
  id: 'acme',
  name: 'Acme',
  description: '',
  foundedDate: '2003-01-01',
  sector: 'Fintech',
  outcome: 'acquired',
  events: [
    { type: 'funding', date: '2003-02-01', round: 'Seed', raised: 1000, valuation: 10_000 },
    { type: 'funding', date: '2003-04-01', round: 'Series A', raised: 5000, valuation: 20_000 },
    { type: 'exit', date: '2004-01-01', outcome: 'acquired', finalValuation: 100_000 },
  ],
};

const seedDay = toDay('2003-02-01');
const seriesADay = toDay('2003-04-01');
const exitDay = toDay('2004-01-01');
const at = (day: number, from = initialGameState) => advance(from, [startup], day).state;

describe('VC engine', () => {
  it('processes each event once', () => {
    const state = at(seedDay + 1, at(seedDay));
    expect(state.pendingRounds.map((r) => r.id)).toEqual(['acme-0']);
  });

  it('processes events dated on the first day once', () => {
    const early = { ...startup, events: [{ ...startup.events[0], date: '2003-01-01' }] };
    const first = advance(initialGameState, [early], 0).state;
    expect(advance(first, [early], 0).state.pendingRounds).toHaveLength(1);
  });

  it('caps investment per round, not per startup', () => {
    const seed = investInRound(at(seedDay), 'acme-0', 5000);
    expect(seed.spent).toBe(1000);
    expect(seed.state.pendingRounds).toHaveLength(0);

    const seriesA = investInRound(at(seriesADay, seed.state), 'acme-1', 9000);
    expect(seriesA.spent).toBe(5000);
    expect(seriesA.state.totalInvested).toBe(6000);
  });

  it('passes on one round and keeps the others', () => {
    const state = passOnRound(at(seriesADay, at(seedDay)), 'acme-0');
    expect(state.pendingRounds.map((r) => r.id)).toEqual(['acme-1']);
  });

  it('gives the same stake whether you invest before or after a later round', () => {
    const before = at(seriesADay, investInRound(at(seedDay), 'acme-0', 1000).state);
    const after = investInRound(at(seriesADay, at(seedDay)), 'acme-0', 1000).state;
    expect(before.investments[0].sharesOwned).toBeCloseTo(7.5);
    expect(after.investments[0].sharesOwned).toBeCloseTo(7.5);
  });

  it('rejects expired rounds', () => {
    const state = at(seedDay + 200, at(seedDay));
    expect(state.pendingRounds.some((r) => r.id === 'acme-0')).toBe(true);
    expect(investInRound(state, 'acme-0', 1000).spent).toBe(0);
  });

  it('pays out and records exits', () => {
    const held = investInRound(at(seedDay), 'acme-0', 1000).state;
    const { state, returned } = advance(at(seriesADay, held), [startup], exitDay);
    expect(returned).toBe(7500);
    expect(state.totalReturned).toBe(7500);
    expect(state.investments).toEqual([]);
    expect(state.pendingRounds).toEqual([]);
    expect(state.exits).toMatchObject([{ startupId: 'acme', invested: 1000, returned: 7500 }]);
  });

  it('records exits you missed without paying out', () => {
    const { state, returned } = advance(at(seedDay), [startup], exitDay);
    expect(returned).toBe(0);
    expect(state.exits).toMatchObject([{ invested: 0, returned: 0 }]);
  });
});
