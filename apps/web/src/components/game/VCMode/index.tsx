import { Pause, Play } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { addSpins, selectSpinCount, spendSpins } from '@/store/slices/gameSlice';

import { ExitFeed } from './ExitFeed';
import { formatValuation, getInvestmentValue } from './types';
import { getStartupById, useVCGameLoop } from './useVCGameLoop';

interface VCModeProps {
  className?: string;
  onClose?: () => void;
}

const INVEST_STEPS = [100_000, 500_000, 1_000_000, 2_000_000, 5_000_000];

const formatSpins = (n: number): string => {
  if (n >= 1_000_000_000_000) return `${(n / 1_000_000_000_000).toFixed(2)}T`;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return n.toLocaleString();
};

const formatDate = (date: Date): string => {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
  });
};

export const VCMode = ({ className, onClose }: VCModeProps) => {
  const dispatch = useAppDispatch();
  const spinCount = useAppSelector(selectSpinCount);
  const spinCountRef = useRef(spinCount);
  spinCountRef.current = spinCount;

  const [flashingRound, setFlashingRound] = useState<string | null>(null);
  const [investAmount, setInvestAmount] = useState(INVEST_STEPS[INVEST_STEPS.length - 1]);

  const handleSpinsReturned = useCallback(
    (amount: number) => {
      dispatch(addSpins(amount));
    },
    [dispatch]
  );

  const handleInvest = useCallback(
    (amount: number) => {
      dispatch(spendSpins(amount));
    },
    [dispatch]
  );

  const getSpinCount = useCallback(() => spinCountRef.current, []);

  const {
    state,
    currentDate,
    gameOver,
    isRunning,
    setIsRunning,
    speed,
    setSpeed,
    invest,
    pass,
    reset,
    getStartupValuation,
  } = useVCGameLoop({
    onSpinsReturned: handleSpinsReturned,
    onInvest: handleInvest,
    getSpinCount,
  });

  const portfolioValue = state.investments.reduce((total, inv) => {
    const currentVal = getStartupValuation(inv.startupId);
    return total + getInvestmentValue(inv, currentVal);
  }, 0);

  const totalValue = portfolioValue + state.totalReturned;
  const gainLossPercent =
    state.totalInvested > 0 ? ((totalValue - state.totalInvested) / state.totalInvested) * 100 : 0;

  const cashOut = () => {
    if (portfolioValue > 0) {
      dispatch(addSpins(Math.floor(portfolioValue)));
    }
  };

  const handleExit = () => {
    cashOut();
    onClose?.();
  };

  const handlePlayAgain = () => {
    cashOut();
    reset();
  };

  const doInvest = (roundId: string, amount: number) => {
    invest(roundId, amount);
    setFlashingRound(roundId);
    setTimeout(() => setFlashingRound(null), 300);
  };

  const panelClass = `bg-zinc-900 rounded-lg border border-zinc-700 select-none flex flex-col ${className ?? ''}`;
  const gainLoss = (
    <p className={`font-medium ${gainLossPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>
      {gainLossPercent >= 0 ? '+' : ''}{gainLossPercent.toFixed(0)}%
    </p>
  );

  if (gameOver) {
    const backed = state.exits.filter((exit) => exit.invested > 0);
    const ranked = [...backed].sort((a, b) => b.returned / b.invested - a.returned / a.invested);

    return (
      <div className={panelClass}>
        <div className="px-3 py-2 bg-zinc-800 border-b border-zinc-700 text-sm font-medium">
          Fund closed
        </div>
        <div className="px-3 py-3 border-b border-zinc-700/50 flex justify-between items-center">
          <div>
            <p className="text-2xl font-bold">{formatSpins(Math.floor(totalValue))}</p>
            <p className="text-xs text-zinc-500">
              From {formatSpins(state.totalInvested)} invested, {formatSpins(Math.floor(portfolioValue))} still held
            </p>
          </div>
          {gainLoss}
        </div>
        <div className="px-3 py-2 flex-1 min-h-0 flex flex-col">
          <p className="text-xs text-zinc-400 mb-1">Your exits, best first</p>
          {ranked.length > 0 ? (
            <ExitFeed exits={ranked} className="flex-1" />
          ) : (
            <p className="text-sm text-zinc-600">None of your investments exited.</p>
          )}
        </div>
        <div className="px-3 py-2 border-t border-zinc-700/50 flex gap-2">
          <button
            onClick={handlePlayAgain}
            className="flex-1 py-1.5 text-xs bg-zinc-700 hover:bg-zinc-600 rounded font-medium"
          >
            Play again
          </button>
          <button
            onClick={handleExit}
            className="flex-1 py-1.5 text-xs bg-green-600 hover:bg-green-500 rounded font-medium"
          >
            Cash out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={panelClass}>
      {/* Header */}
      <div className="px-3 py-2 bg-zinc-800 border-b border-zinc-700 flex items-center justify-between">
        <span className="text-sm font-medium">{formatDate(currentDate)}</span>
        <div className="flex items-center gap-1">
          {[0.25, 0.5, 1, 2, 4].map((s) => (
            <button
              key={s}
              onClick={() => setSpeed(s)}
              className={`px-1.5 py-0.5 text-xs rounded ${
                speed === s ? 'bg-green-600' : 'bg-zinc-700'
              }`}
            >
              {s}x
            </button>
          ))}
          <button
            onClick={() => setIsRunning(!isRunning)}
            className="w-6 h-6 flex items-center justify-center rounded bg-zinc-700 ml-1"
          >
            {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Portfolio */}
      <div className="px-3 py-2 border-b border-zinc-700/50 flex justify-between items-center">
        <div>
          <p className="text-lg font-bold">{formatSpins(Math.floor(totalValue))}</p>
          <p className="text-xs text-zinc-500">Invested: {formatSpins(state.totalInvested)}</p>
        </div>
        {gainLoss}
      </div>

      {/* Pending rounds - grows to fill space */}
      <div className="px-3 py-2 border-b border-zinc-700/50 overflow-hidden flex-1 flex flex-col">
        <p className="text-xs text-zinc-400 mb-2">Invest Now</p>
        <div className="space-y-2 flex-1 overflow-y-auto overflow-x-hidden">
          {state.pendingRounds.length === 0 && (
            <div className="flex-1 flex items-center justify-center text-zinc-600 text-sm">
              Waiting for deals...
            </div>
          )}
          {state.pendingRounds.map((pr) => {
            const startup = getStartupById(pr.startupId);
            if (!startup) return null;

            const totalWindow = pr.expiresAtDay - pr.createdAtDay;
            const daysRemaining = pr.expiresAtDay - state.currentDay;
            const timeRemainingPercent = Math.min(1, Math.max(0, daysRemaining / totalWindow));
            const isExpired = daysRemaining <= 0;
            const isUrgent = timeRemainingPercent < 0.3;

            const roundRemaining = pr.event.raised - pr.invested;
            const maxInvestable = Math.min(investAmount, roundRemaining, spinCount);
            const canInvest = maxInvestable > 0 && !isExpired;
            const isFlashing = flashingRound === pr.id;

            return (
              <div
                key={pr.id}
                className={`rounded p-2 transition-colors duration-150 ${
                  isFlashing ? 'bg-green-600' : isExpired ? 'bg-zinc-800/50 opacity-50' : 'bg-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div>
                    <p className="font-medium text-sm">{startup.name}</p>
                    <p className="text-xs text-zinc-500">{pr.event.round} @ {formatValuation(pr.event.valuation)}</p>
                  </div>
                  <div className="flex gap-1">
                    {!isExpired && (
                      <>
                        <button
                          onClick={() => doInvest(pr.id, maxInvestable)}
                          disabled={!canInvest}
                          className={`px-3 py-1 text-xs rounded font-medium ${
                            canInvest
                              ? 'bg-green-600 hover:bg-green-500'
                              : 'bg-zinc-700 text-zinc-500 cursor-not-allowed'
                          }`}
                        >
                          {formatSpins(maxInvestable)}
                        </button>
                        <button
                          onClick={() => pass(pr.id)}
                          className="px-2 py-1 text-xs bg-zinc-700 hover:bg-zinc-600 rounded"
                        >
                          Pass
                        </button>
                      </>
                    )}
                    {isExpired && (
                      <span className="text-xs text-red-400">Expired</span>
                    )}
                  </div>
                </div>
                <div className="h-1.5 bg-zinc-700 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${isExpired ? 'bg-red-500' : isUrgent ? 'bg-red-500' : 'bg-green-500'}`}
                    style={{ width: `${timeRemainingPercent * 100}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Investments */}
      {state.investments.length > 0 && (
        <div className="px-3 py-2">
          <p className="text-xs text-zinc-400 mb-1">Holdings</p>
          <div className="space-y-1 max-h-24 overflow-y-auto">
            {state.investments.map((inv) => {
              const startup = getStartupById(inv.startupId);
              const currentVal = getStartupValuation(inv.startupId);
              const currentValue = getInvestmentValue(inv, currentVal);
              const roi = inv.amountInvested > 0
                ? ((currentValue - inv.amountInvested) / inv.amountInvested) * 100
                : 0;

              return (
                <div key={inv.startupId} className="flex justify-between text-xs">
                  <span>{startup?.name}</span>
                  <span className={roi >= 0 ? 'text-green-400' : 'text-red-400'}>
                    {roi >= 0 ? '+' : ''}{roi.toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {state.exits.length > 0 && (
        <div className="px-3 py-2 border-t border-zinc-700/50">
          <p className="text-xs text-zinc-400 mb-1">Exits</p>
          <ExitFeed exits={state.exits} className="max-h-24" />
        </div>
      )}

      {/* Invest amount slider */}
      <div className="px-3 py-2 border-t border-zinc-700/50">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-zinc-400">Invest Amount</span>
          <span className="text-xs font-medium">{formatSpins(investAmount)}</span>
        </div>
        <input
          type="range"
          min={0}
          max={INVEST_STEPS.length - 1}
          value={INVEST_STEPS.indexOf(investAmount)}
          onChange={(e) => setInvestAmount(INVEST_STEPS[parseInt(e.target.value)])}
          className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-green-500"
        />
        <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
          <span>100K</span>
          <span>5M</span>
        </div>
      </div>

      {/* Exit button */}
      <div className="px-3 py-2 border-t border-zinc-700/50">
        <button
          onClick={handleExit}
          className="w-full py-1.5 text-xs bg-red-600 hover:bg-red-500 rounded font-medium"
        >
          Exit {portfolioValue > 0 ? `(+${formatSpins(Math.floor(portfolioValue))})` : ''}
        </button>
      </div>
    </div>
  );
};
