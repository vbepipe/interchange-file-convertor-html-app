// YAML, reading and writing.
import { CORE_SCHEMA, defineScalarTag, dump, intCoreTag, load, loadAll, mergeTag } from 'js-yaml';

/** Whole numbers too long for JavaScript to hold exactly, such as some IDs, stay as text instead of being rounded. */
const exactInteger = defineScalarTag(intCoreTag.tagName, {
  ...intCoreTag,
  resolve(source, ...rest) {
    const value = intCoreTag.resolve(source, ...rest);
    return typeof value === 'number' && !Number.isSafeInteger(value) ? source : value;
  },
});
// The library leaves "<<" alone unless it is asked to merge, but settings files count on it.
const schema = CORE_SCHEMA.withTags(mergeTag, exactInteger);

globalThis.YAML = { load: text => load(text, { schema }), loadAll: text => loadAll(text, { schema }), dump };
