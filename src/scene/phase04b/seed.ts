// Deterministic randomness: the same building ID (or world-anchored key) always yields the same choices.
export function hashKey(key:string){
  let h=0x811c9dc5
  for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,0x01000193)}
  return h>>>0
}
export function rng(seed:number){
  let a=seed>>>0
  return ()=>{
    a=(a+0x6d2b79f5)>>>0
    let t=a
    t=Math.imul(t^(t>>>15),t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
export type Random=ReturnType<typeof rng>
export function pick<T>(random:Random,options:{value:T;weight:number}[]):T{
  const total=options.reduce((s,o)=>s+Math.max(0,o.weight),0)
  let r=random()*total
  for(const o of options){r-=Math.max(0,o.weight);if(r<=0)return o.value}
  return options[options.length-1].value
}
export const between=(random:Random,[a,b]:[number,number])=>a+(b-a)*random()
export const intBetween=(random:Random,[a,b]:[number,number])=>Math.floor(a+(b-a+1)*random()-1e-9)
