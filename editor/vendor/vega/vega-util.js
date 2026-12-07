/* The three vega-util 2.1.3 exports vega-interpreter imports, copied verbatim
   so the interpreter stays a single file. BSD-3-Clause, see
   LICENSE-vega-util. */
export const ascending = (_u, _v) => {
  let u = _u
  let v = _v
  return (u < v || u == null) && v != null
    ? -1
    : (u > v || v == null) && u != null
      ? 1
      : ((v = v instanceof Date ? +v : v), (u = u instanceof Date ? +u : u)) !== u && v === v
        ? -1
        : v !== v && u === u
          ? 1
          : 0
}

export const isString = (_) => typeof _ === 'string'

export const DisallowedObjectProperties = new Set([
  ...Object.getOwnPropertyNames(Object.prototype).filter(
    (name) => typeof Object.prototype[name] === 'function'
  ),
  '__proto__',
  'then'
])
