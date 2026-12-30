// Names: what a folder is called, what the person calls it, and which two are the same thing.

/** Words that say which part of a project a folder is, not which project. */
const PARTS = new Set(('app apps web website site sites landing page www client clients server servers api backend frontend front back mobile android ios mac macos osx windows win linux ' +
  'desktop cli sdk lib libs core common shared ui docs doc admin dashboard marketing pitch pitchdeck deck slides demo proxy src source code repo project projects main master dev prod staging ' +
  'clone old new copy backup backups archived archive final latest build v0 v1 v2 v3 v4 version extension plugin bot worker service functions firmware native web3 ' +
  'claude codex gemini cursor opencode antigravity copilot kiro').split(' '));
/** Too common to prove anything when seen in a sentence or a path. */
const COMMON = new Set([...PARTS, ...('test tests testing temp tmp template templates example examples sample samples misc other others etc stuff work personal private public home user users untitled playground sandbox ' +
  'experiments experiment scratch tools tool utils agents agent assets images media videos video music photos data files notes output outputs reports scripts workspace workspaces code downloads documents desktop ' +
  'hermes windsurf cline roo aider goose continue zed amp grok chatgpt perplexity ollama ' +
  'between about there their these those which where while after before other every under over game games shop store blog chat music player portfolio resume health money travel learning').split(' ')]);

/** Words people use all day. A project called only by such words ("Of us", "My work") can't be recognised in a sentence. */
const ORDINARY = new Set([...COMMON, ...('a about above again ago ai all alone along also always am an and another any anybody anyone anything are around as ask at automation away back bad be because been being best better big bit body book both ' +
  'bring but buy by call calls can car change check child city class clean clear close cold come company cool could country cut daily data date day days deal did different do does doing done down draw dream drive each early easy eat end ' +
  'enough even ever everyone everything eye face family far fast father feel few find fine first follow food for free friend friends from full fun get girl give go going good got great group grow guys had hand happy hard has have he head ' +
  'hear help her here hey high him his hold hot house how i idea ideas if in inside into is it its job jobs just keep kid kind know land large last late lead learn left less let life light like line link list little live local long look ' +
  'lot love low made make man many may me mean meet men message mind mine money month more morning most mother move much must name near need never new next nice night no not nothing now number of off office often ok old on once one ones only ' +
  'open or order our out outside own page paper part party pay people person phone photo pick place plan play please point post power price problem put question quick quiet read ready real reply right room run safe said same save say school ' +
  'search see self sell send set share she short should show side simple since sleep slow small smart so social some someone something sometimes soon space speak start stay still stop story street study such sun super sure system table take ' +
  'talk team tell than thank that the them then thing things think this though thought time to today together tomorrow tonight too top town track trip true try turn two under until up us use used very video view visit voice wait walk want ' +
  'was watch water way we wear week well went were what whatever who whole why will wish with within without woman women word words work world would write wrong x year yes yet you young your ' +
  'my myself ours yours these those which where while were am has could would should ' +
  'aap ab aur bas bhai dil dost ek ghar hai ham hum jo kal kaam kya main mera meri na nahi naya sab se tum woh yaar yeh').split(' ')]);
/** Made of such words only, and written apart: it counts when its folder is named, never when the words come up. */
export const isOrdinary = (name) => { const w = String(name || '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean); return w.length > 0 && w.every((x) => ORDINARY.has(x) || /^\d+$/.test(x)); };
/** A name written in one piece that falls apart into such words ("FindMyFace"): it counts only when written in one piece. */
export const isJoined = (name) => !isOrdinary(name) && isOrdinary(words(name).join(' '));

export const words = (s) => String(s || '').normalize('NFKC')
  .replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
export const flat = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
export const isPart = (s) => { const w = words(s); return w.length > 0 && w.every((x) => PARTS.has(x) || /^v?\d+$/.test(x)); };
export const isCommon = (s) => COMMON.has(flat(s)) || flat(s).length < 4 || /^\d+$/.test(flat(s));
/** Made by a machine: long ids, random ids. */
export const isMachine = (s) => /[0-9a-f]{12,}/i.test(s) || /^\d{4}-\d\d-\d\d/.test(s) || flat(s).length > 48;

/** "kite-site" and "Kite" both give "kite". */
export function stem(name) {
  const w = String(name).toLowerCase().split(/[^\p{L}\p{M}\p{N}.]+/u).filter(Boolean);
  while (w.length > 1 && (PARTS.has(w.at(-1)) || /^v?\d[\d.]*$/.test(w.at(-1)))) w.pop();
  while (w.length > 1 && PARTS.has(w[0]) && w[0] !== 'web') w.shift();
  return w.join('');
}
export const hadPart = (name) => stem(name) !== flat(name);

export function slugify(name) {
  const s = String(name).normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || 'project';
}
