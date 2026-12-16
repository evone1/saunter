// Phase 04A: cooperative time slicing for long, purely visual scene builders.
// A builder is written once as a generator that `yield`s at loop boundaries;
// `runSync` executes it exactly as before, `runSliced` spreads the same work
// over animation frames within a per-frame budget. Loop order is unchanged, so
// both runners produce identical output.
export type Steps<T>=Generator<void,T,void>

export function runSync<T>(steps:Steps<T>):T{
  let result=steps.next()
  while(!result.done)result=steps.next()
  return result.value
}

// Yield to the browser for one frame. Hidden tabs stop animation frames, so a
// timer fallback keeps loading moving (throttled) instead of stalling forever.
export function yieldFrame(afterPaint=false){
  return new Promise<void>(resolve=>{
    let done=false
    const finish=()=>{if(!done){done=true;resolve()}}
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>afterPaint?setTimeout(finish,0):finish())
    setTimeout(finish,typeof document!=='undefined'&&document.hidden?0:250)
  })
}
const frame=()=>yieldFrame()

export async function runSliced<T>(steps:Steps<T>,budgetMs=6,cancelled:()=>boolean=()=>false):Promise<T|undefined>{
  let start=performance.now()
  let result=steps.next()
  while(!result.done){
    if(performance.now()-start>=budgetMs){
      await frame()
      if(cancelled()){steps.return(undefined as T);return undefined}
      start=performance.now()
    }
    result=steps.next()
  }
  return result.value
}
