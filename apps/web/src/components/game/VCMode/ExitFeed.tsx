import { type Exit, formatValuation } from './types';
import { getStartupById } from './useVCGameLoop';

const describeExit = ({ event }: Exit): string => {
  switch (event.outcome) {
    case 'ipo':
      return `IPO at ${formatValuation(event.finalValuation)}`;
    case 'acquired':
      return `Acquired${event.acquirer ? ` by ${event.acquirer}` : ''} for ${formatValuation(event.finalValuation)}`;
    case 'bankrupt':
      return 'Went bankrupt';
    case 'private':
      return `Still private at ${formatValuation(event.finalValuation)}`;
  }
};

export const ExitFeed = ({ exits, className = '' }: { exits: Exit[]; className?: string }) => (
  <div className={`space-y-1 overflow-y-auto ${className}`}>
    {exits.map((exit) => {
      const multiple = exit.invested > 0 ? exit.returned / exit.invested : null;
      return (
        <div key={exit.startupId} className="flex justify-between gap-2 text-xs">
          <span className="truncate">
            {getStartupById(exit.startupId)?.name}{' '}
            <span className="text-zinc-500">{describeExit(exit)}</span>
          </span>
          {multiple === null ? (
            <span className="shrink-0 text-zinc-600">Not invested</span>
          ) : (
            <span className={`shrink-0 ${multiple >= 1 ? 'text-green-400' : 'text-red-400'}`}>
              {multiple.toFixed(1)}x
            </span>
          )}
        </div>
      );
    })}
  </div>
);
