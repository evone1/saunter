import type {ResourceCache} from './types'

type Entry={refs:number;value:Promise<unknown>;dispose:(x:unknown)=>void;timer?:ReturnType<typeof setTimeout>;bytes:number}
export function createCache(graceS=3):ResourceCache{
  const entries=new Map<string,Entry>()
  let closed=false
  function drop(key:string,e:Entry){
    if(entries.get(key)!==e)return
    entries.delete(key)
    clearTimeout(e.timer)
    void e.value.then(e.dispose,()=>{})
  }
  return {
    async acquire<T>(key:string,create:()=>T|Promise<T>,dispose:(x:T)=>void){
      if(closed)throw new Error('Cache closed')
      let entry=entries.get(key)
      if(!entry){
        const value=Promise.resolve().then(create)
        entry={refs:0,value,dispose:x=>dispose(x as T),bytes:0}
        entries.set(key,entry)
      }
      const e=entry
      clearTimeout(e.timer)
      e.refs++
      let released=false
      try{
        const value=await e.value as T
        if(closed)throw new Error('Cache closed')
        e.bytes=Number((value as {byteLength?:number})?.byteLength??0)
        return {value,release(){
          if(released||closed)return
          released=true
          if(--e.refs===0)e.timer=setTimeout(()=>drop(key,e),graceS*1000)
        }}
      }catch(error){drop(key,e);throw error}
    },
    stats(){
      let refs=0,bytesEstimate=0
      for(const e of entries.values()){refs+=e.refs;bytesEstimate+=e.bytes}
      return {entries:entries.size,refs,bytesEstimate}
    },
    dispose(){closed=true;for(const [key,e] of entries)drop(key,e)},
  }
}