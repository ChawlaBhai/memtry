/** Where this Memtry comes from. When it is on npm, ON_NPM = true is the only change needed: every command shown and the update follow. */
export const ON_NPM = false;
export const SITE = 'https://memtry.vercel.app';
export const RUN = ON_NPM ? 'npx memtry' : `npx ${SITE}/get`;
export const INSTALL = `npm install -g ${ON_NPM ? 'memtry' : `${SITE}/get`}`;
/** The newest version out there with the SHA-256 of its file: {version, sha256}, or undefined when nobody answers. */
export async function latest() {
  try {
    const r = await fetch(ON_NPM ? 'https://registry.npmjs.org/memtry/latest' : `${process.env.MEMTRY_SITE || SITE}/version.json`, { signal: AbortSignal.timeout(10_000) }), j = r.ok ? await r.json() : {};
    return /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(j.version ?? '') ? { version: j.version, sha256: /^[0-9a-f]{64}$/.test(j.sha256 ?? '') ? j.sha256 : null } : undefined;
  } catch { return undefined; }
}
export const newest = async () => (await latest())?.version;
/** What npx takes for one exact version. Its own address each time, because npx keeps what it once got from an address. */
export const exact = (v) => (ON_NPM ? `memtry@${v}` : `${process.env.MEMTRY_SITE || SITE}/get/memtry-${v}.tgz`);
export const newer = (a, b) => { const [x, y] = [a, b].map((s) => String(s).split(/[.-]/).slice(0, 3).map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
