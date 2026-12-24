import {
  type Exit,
  type Investment,
  isExitEvent,
  isFundingEvent,
  type PendingRound,
  type Startup,
} from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const GAME_START = Date.parse('2003-01-01');
const ROUND_WINDOW_DAYS = 180;
const EXPIRED_ROUND_LINGER_DAYS = 50;

export interface GameState {
  currentDay: number;
  investments: Investment[];
  pendingRounds: PendingRound[];
  exits: Exit[];
  totalReturned: number;
  totalInvested: number;
}

export const initialGameState: GameState = {
  currentDay: -1,
  investments: [],
  pendingRounds: [],
  exits: [],
  totalReturned: 0,
  totalInvested: 0,
};

export const toDay = (date: string | Date): number =>
  Math.floor((new Date(date).getTime() - GAME_START) / MS_PER_DAY);

export const toDate = (day: number): Date => new Date(GAME_START + day * MS_PER_DAY);

export const getValuation = (startup: Startup, day: number): number => {
  let valuation = 0;
  for (const event of startup.events) {
    if (toDay(event.date) > day) break;
    if (isFundingEvent(event)) valuation = event.valuation;
    else if (isExitEvent(event)) valuation = event.finalValuation;
  }
  return valuation;
};

/** Moves the clock to `day`, returning the new state and the spins paid out by exits. */
export const advance = (
  state: GameState,
  startups: Startup[],
  day: number
): { state: GameState; returned: number } => {
  const previousDay = state.currentDay;
  let { investments, pendingRounds, exits } = state;
  let returned = 0;

  for (const startup of startups) {
    startup.events.forEach((event, index) => {
      const eventDay = toDay(event.date);
      if (eventDay <= previousDay || eventDay > day) return;

      if (isFundingEvent(event)) {
        const dilution = (event.valuation - event.raised) / event.valuation;
        investments = investments.map((inv) =>
          inv.startupId === startup.id ? { ...inv, sharesOwned: inv.sharesOwned * dilution } : inv
        );
        pendingRounds = [
          ...pendingRounds.map((round) =>
            round.startupId === startup.id ? { ...round, dilution: round.dilution * dilution } : round
          ),
          {
            id: `${startup.id}-${index}`,
            startupId: startup.id,
            event,
            invested: 0,
            dilution: 1,
            createdAtDay: day,
            expiresAtDay: day + ROUND_WINDOW_DAYS,
          },
        ];
      } else if (isExitEvent(event)) {
        const holding = investments.find((inv) => inv.startupId === startup.id);
        const payout = holding ? Math.floor((holding.sharesOwned / 100) * event.finalValuation) : 0;
        returned += payout;
        investments = investments.filter((inv) => inv.startupId !== startup.id);
        pendingRounds = pendingRounds.filter((round) => round.startupId !== startup.id);
        exits = [
          {
            startupId: startup.id,
            event,
            invested: holding?.amountInvested ?? 0,
            returned: payout,
          },
          ...exits,
        ];
      }
    });
  }

  return {
    state: {
      ...state,
      currentDay: day,
      investments,
      pendingRounds: pendingRounds.filter(
        (round) => round.expiresAtDay > day - EXPIRED_ROUND_LINGER_DAYS
      ),
      exits,
      totalReturned: state.totalReturned + returned,
    },
    returned,
  };
};

/** Invests up to `amount` in a round, returning the new state and the spins actually spent. */
export const investInRound = (
  state: GameState,
  roundId: string,
  amount: number
): { state: GameState; spent: number } => {
  const round = state.pendingRounds.find((r) => r.id === roundId);
  if (!round || round.expiresAtDay <= state.currentDay) return { state, spent: 0 };

  const spent = Math.min(amount, round.event.raised - round.invested);
  if (spent <= 0) return { state, spent: 0 };

  const shares = (spent / round.event.valuation) * 100 * round.dilution;
  const isHeld = state.investments.some((inv) => inv.startupId === round.startupId);
  const investments = isHeld
    ? state.investments.map((inv) =>
        inv.startupId === round.startupId
          ? {
              ...inv,
              amountInvested: inv.amountInvested + spent,
              sharesOwned: inv.sharesOwned + shares,
            }
          : inv
      )
    : [
        ...state.investments,
        { startupId: round.startupId, amountInvested: spent, sharesOwned: shares },
      ];

  const invested = round.invested + spent;
  return {
    state: {
      ...state,
      investments,
      totalInvested: state.totalInvested + spent,
      pendingRounds:
        invested >= round.event.raised
          ? state.pendingRounds.filter((r) => r.id !== roundId)
          : state.pendingRounds.map((r) => (r.id === roundId ? { ...r, invested } : r)),
    },
    spent,
  };
};

export const passOnRound = (state: GameState, roundId: string): GameState => ({
  ...state,
  pendingRounds: state.pendingRounds.filter((round) => round.id !== roundId),
});
