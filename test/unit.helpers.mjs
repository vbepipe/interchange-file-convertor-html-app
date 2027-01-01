/** Puts the ZIP engine, which the page carries in a script of its own, into the source that runs without a browser. */
import { bundle } from '../scripts/engines.mjs';

export const fflateSync = run => run(bundle('fflate.js').toString());
