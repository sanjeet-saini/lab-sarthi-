/** A failed or partial engine retry must not erase its completed checkpoint. */
export function mergeMatrixRows<T extends {browser:string}>(previous:T[],attempt:T[],selected:string[],expectedPerEngine:number):T[] {
  const output:T[]=[];
  for(const browser of new Set([...previous.map(r=>r.browser),...attempt.map(r=>r.browser),...selected])) {
    const before=previous.filter(r=>r.browser===browser), next=attempt.filter(r=>r.browser===browser);
    if(!selected.includes(browser)) {
      if(next.length)throw new Error(`Unexpected engine ${browser} in retry`);
      if(before.length!==expectedPerEngine)throw new Error(`Select ${browser} again: its prior coverage is incomplete`);
      output.push(...before);
    } else if(next.length===expectedPerEngine)output.push(...next);
    else output.push(...(before.length===expectedPerEngine||!next.length?before:next));
  }
  return output;
}
