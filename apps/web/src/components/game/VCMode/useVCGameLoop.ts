import { useCallback, useEffect, useRef, useState } from 'react';

import {
  advance,
  type GameState,
  getValuation,
  initialGameState,
  investInRound,
  passOnRound,
  toDate,
  toDay,
} from './engine';
import startupsData from './startups.json';
import { type Startup, type StartupsData } from './types';

// Roughly a 5 minute playthrough at 1x
const BASE_DAYS_PER_SECOND = 28;
// Stops the clock leaping ahead after the tab has been in the background
const MAX_FRAME_MS = 100;
const END_DAY = toDay(new Date());

const STARTUPS: Startup[] = (startupsData as StartupsData).startups.map((startup) => ({
  ...startup,
  events: [...startup.events].sort((a, b) => a.date.localeCompare(b.date)),
}));

const STARTUPS_BY_ID = new Map(STARTUPS.map((startup) => [startup.id, startup]));

export const getStartupById = (id: string): Startup | undefined => STARTUPS_BY_ID.get(id);

interface UseVCGameLoopProps {
  onSpinsReturned: (amount: number) => void;
  onInvest: (amount: number) => void;
  getSpinCount: () => number;
}

export const useVCGameLoop = ({ onSpinsReturned, onInvest, getSpinCount }: UseVCGameLoopProps) => {
  const [state, setState] = useState(initialGameState);
  const [isRunning, setIsRunning] = useState(true);
  const [speed, setSpeed] = useState(1);
  const stateRef = useRef(state);
  const gameOver = state.currentDay >= END_DAY;

  const update = useCallback((next: GameState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    if (!isRunning || gameOver) return;

    let lastTime: number | undefined;
    let frame = requestAnimationFrame(function animate(time) {
      const elapsed = Math.min(time - (lastTime ?? time), MAX_FRAME_MS);
      lastTime = time;

      const { currentDay } = stateRef.current;
      const day = Math.min(currentDay + (elapsed / 1000) * BASE_DAYS_PER_SECOND * speed, END_DAY);
      const result = advance(stateRef.current, STARTUPS, day);
      update(result.state);
      if (result.returned > 0) onSpinsReturned(result.returned);

      frame = requestAnimationFrame(animate);
    });

    return () => cancelAnimationFrame(frame);
  }, [isRunning, gameOver, speed, update, onSpinsReturned]);

  const invest = useCallback(
    (roundId: string, amount: number) => {
      const result = investInRound(stateRef.current, roundId, Math.min(amount, getSpinCount()));
      if (result.spent <= 0) return;
      update(result.state);
      onInvest(result.spent);
    },
    [getSpinCount, onInvest, update]
  );

  const pass = useCallback(
    (roundId: string) => update(passOnRound(stateRef.current, roundId)),
    [update]
  );

  const reset = useCallback(() => {
    update(initialGameState);
    setIsRunning(true);
  }, [update]);

  const getStartupValuation = (id: string): number => {
    const startup = getStartupById(id);
    return startup ? getValuation(startup, state.currentDay) : 0;
  };

  return {
    state,
    currentDate: toDate(state.currentDay),
    gameOver,
    isRunning,
    setIsRunning,
    speed,
    setSpeed,
    invest,
    pass,
    reset,
    getStartupValuation,
  };
};
