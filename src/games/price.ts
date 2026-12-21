import type { Finish } from './types';
import { isShiny } from './types';

/** Price for a finish, falling back to the nearest finish that has one. */
export function priceFor(usd: Partial<Record<Finish, number | null>> | undefined, finish: Finish): number | null {
  if (!usd) return null;
  const order: Finish[] = isShiny(finish) ? [finish, 'foil', 'holo', 'reverse', 'normal'] : [finish, 'normal', 'holo', 'foil'];
  for (const f of order) if (usd[f] != null) return usd[f]!;
  return null;
}
