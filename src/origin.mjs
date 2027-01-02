/** Where this Memtry comes from: npm, as memtry-cli (npm finds "memtry" too close to other names). The command is memtry all the same.
 * ON_NPM = false goes back to the file on our site: every command shown and the update follow. */
export const ON_NPM = true;
export const PACKAGE = 'memtry-cli';
export const SITE = 'https://memtry.vercel.app';
/** From a site with version.json: when Memtry is not on npm, or MEMTRY_SITE names your own. */
export const fromSite = () => !ON_NPM || !!process.env.MEMTRY_SITE;
export const RUN = ON_NPM ? `npx ${PACKAGE}` : `npx ${SITE}/get`;
export const INSTALL = `npm install -g ${ON_NPM ? PACKAGE : `${SITE}/get`}`;
/** The newest version out there with the SHA-256 of its file: {version, sha256}, or undefined when nobody answers. */
export async function latest() {
  try {
    const r = await fetch(!fromSite() ? `${(process.env.npm_config_registry || 'https://registry.npmjs.org').replace(/\/+$/, '')}/${PACKAGE}/latest` : `${process.env.MEMTRY_SITE || SITE}/version.json`, { signal: AbortSignal.timeout(10_000) }), j = r.ok ? await r.json() : {};
    return /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(j.version ?? '') ? { version: j.version, sha256: /^[0-9a-f]{64}$/.test(j.sha256 ?? '') ? j.sha256 : null } : undefined;
  } catch { return undefined; }
}
export const newest = async () => (await latest())?.version;
/** What npx takes for one exact version. Its own address each time, because npx keeps what it once got from an address. */
export const exact = (v) => (!fromSite() ? `${PACKAGE}@${v}` : `${process.env.MEMTRY_SITE || SITE}/get/memtry-${v}.tgz`);
export const newer = (a, b) => { const [x, y] = [a, b].map((s) => String(s).split(/[.-]/).slice(0, 3).map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
