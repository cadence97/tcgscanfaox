/**
 * Where the daily price feed and the picture database live: the GitHub Pages site the
 * "price feed" GitHub Action publishes (.github/workflows/prices.yml). Used whenever the
 * Profile "Price feed URL" box is empty. Change it if the repo moves.
 */
export const DEFAULT_FEED = 'https://cadence97.github.io/tcgscanfaox';

export const feedBase = (setting: string | undefined | null) => (setting?.trim() || DEFAULT_FEED).replace(/\/$/, '');
