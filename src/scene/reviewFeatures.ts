// The combined preset is restricted to an explicitly started development server.
export function reviewFeatures(){
 const query=new URLSearchParams(globalThis.location?.search)
 if(import.meta.env?.DEV && import.meta.env.MODE==='review' && query.get('review')!=='off'){
   for(const [key,value] of Object.entries({phase04b:'tile','phase04c-stream':'on',phase04e:'on',phase04f:'tile11',phase05a:'on',phase05c:'on'})){
     if(!query.has(key))query.set(key,value)
   }
 }
 return query
}
