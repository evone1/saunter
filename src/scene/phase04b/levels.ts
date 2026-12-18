import type {Kit} from './kit'
// Per-builder state is deliberately separate from the shared StyleProfile.
export const parts=new WeakMap<Kit,{close:Kit;mid:Kit}>()
export const reduced=new WeakSet<Kit>()
export const frameEnds=new WeakSet<Kit>()
