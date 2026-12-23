/** The release feed's rules: what the next version is called, and how a release joins the ones before it. */

export interface FeedAsset {
  readonly Version: string;
  readonly Type: 'Full' | 'Delta';
  readonly FileName: string;
}

/** `releases.win.json`, as `vpk pack` writes it, newest version first. */
export interface Feed {
  readonly Assets: readonly FeedAsset[];
}

const parts = (version: string) => version.split('.').map(Number) as [number, number, number];
const newestFirst = (a: FeedAsset, b: FeedAsset) => {
  const [x, y] = [parts(a.Version), parts(b.Version)];
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || (a.Type === b.Type ? 0 : a.Type === 'Full' ? -1 : 1);
};

/** `<year>.<month and day>.<n>` in local time. The day has two digits, so 2026.105 (Jan 5) comes before 2026.1223. */
export function nextVersion(feed: Feed, now: Date): string {
  const day = `${now.getFullYear()}.${(now.getMonth() + 1) * 100 + now.getDate()}`;
  const today = feed.Assets.filter((asset) => asset.Version.startsWith(`${day}.`)).map((asset) => parts(asset.Version)[2]);
  return `${day}.${today.length ? Math.max(...today) + 1 : 0}`;
}

export const mergeFeeds = (live: Feed, added: readonly FeedAsset[]): Feed => ({
  Assets: [...added, ...live.Assets.filter((asset) => !added.some((each) => each.FileName === asset.FileName))].sort(newestFirst),
});
