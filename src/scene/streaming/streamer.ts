import type * as THREE from 'three'
import {priorityDistance,plan,transition,frameBudget,retryDelayS,spawnOrder} from './policy'
import type {ChunkBuilder,ChunkBuildResult,ChunkState,SceneChunkIndex,StreamProgress,StreamView,ResourceCache,MassingLayer,ChunkStreamer} from './types'

type Task={
  state:ChunkState;since:number;attempts:number;abandoned:boolean;retryAt:number
  controller?:AbortController;steps?:ReturnType<ChunkBuilder['steps']>
  result?:ChunkBuildResult;prepared?:boolean;error?:unknown;began:number;cpu:number
}
type Input={index:SceneChunkIndex;root:THREE.Object3D;massing:MassingLayer;builders:ChunkBuilder[]
  resources:ResourceCache;signal:AbortSignal;prepare?:(object:THREE.Object3D,signal:AbortSignal)=>Promise<void>}
export function createChunkStreamer({index,root,massing,builders,resources,signal,prepare}:Input){
  const chunks=new Map(index.chunks.map(c=>[c.chunkId,c]))
  const tasks=new Map<string,Task>()
  const listeners=new Set<(p:StreamProgress)=>void>()
  const events:{id:string;event:string;at:number;ms:number;cpu:number;triangles:number;calls:number}[]=[]
  const near=new Set<string>()
  const wanted=new Set<string>()
  let started=false,closed=false,active='',now=0,budget=0,lastPlan=-1,overview=false
  let movingNow=false
  let longestSliceMs=0,longestMovingMs=0,lastChunkBuildMs=0,cancelled=0,failures=0
  let previous='',spawn:string[]=[],lastPosition=[Infinity,Infinity]
  for(const id of chunks.keys())tasks.set(id,{state:'idle',since:0,attempts:0,retryAt:0,abandoned:false,began:0,cpu:0})
  function move(t:Task,event:string){t.state=transition(t.state,event);t.since=now}
  function record(id:string,event:string,ms:number){
    const t=tasks.get(id)!
    events.push({id,event,at:now,ms,cpu:t.cpu,triangles:t.result?.triangles??0,calls:t.result?.drawCalls??0})
    if(events.length>512)events.shift()
  }
  function swap(id:string,show:boolean){
    const t=tasks.get(id)!,r=t.result!
    r.object.visible=show
    massing.setChunkHidden(id,show)
    for(const b of r.buildings)show?near.add(b):near.delete(b)
  }
  function clear(id:string){
    const t=tasks.get(id)!,start=performance.now()
    t.controller?.abort()
    t.steps?.return(undefined as never)
    t.result?.object.removeFromParent()
    t.result?.dispose()
    if(t.result)record(id,'dispose',performance.now()-start)
    t.result=undefined;t.steps=undefined;t.controller=undefined;t.prepared=false;t.error=undefined
    if(active===id)active=''
  }
  function cancel(id:string){
    const t=tasks.get(id)!
    move(t,'cancel');cancelled++
    if(t.state==='cancelling'){clear(id);move(t,'settled')}
  }
  function fail(id:string){
    const t=tasks.get(id)!
    failures++
    record(id,'failed',performance.now()-t.began)
    clear(id);move(t,'fail')
    t.retryAt=now+(retryDelayS(++t.attempts)??0)
    if(t.attempts>=3){move(t,'abandon');t.abandoned=true}
  }
  function stats(){
    let loaded=0,queued=0,retiring=0,nearTriangles=0,drawCalls=0,failed=0
    for(const t of tasks.values()){
      if(t.state==='ready'){loaded++;nearTriangles+=t.result!.triangles;drawCalls+=t.result!.drawCalls}
      if(t.state==='queued')queued++
      if(t.state==='retiring')retiring++
      if(t.abandoned||t.state==='failed')failed++
    }
    return {loaded,queued,retiring,failed,failures,building:Number(!!active),cancelled,nearTriangles,drawCalls,
      longestSliceMs,longestMovingMs,lastChunkBuildMs,cache:resources.stats()}
  }
  function progress(){
    let nearReady=0,failed=0
    for(const id of wanted){
      const t=tasks.get(id)!
      if(t.state==='ready')nearReady++
      if(t.abandoned)failed++
    }
    const pending=wanted.size-nearReady-failed
    return {nearReady,nearWanted:wanted.size,pending,failed,settled:started&&pending===0}
  }
  function schedule(view:StreamView){
    const decision=plan(index,view,tasks,now)
    for(const id of decision.cancel)cancel(id)
    for(const id of decision.release){swap(id,false);move(tasks.get(id)!,'release')}
    for(const id of decision.expire){const t=tasks.get(id)!;move(t,'expire');clear(id);move(t,'disposed')}
    wanted.clear()
    for(const id of [...decision.load,...decision.keep]){
      const t=tasks.get(id)!
      if(view.overview)continue
      wanted.add(id)
      if(t.abandoned)continue
      if(t.state==='retiring'){swap(id,true);move(t,'request')}
      if(t.state==='idle')move(t,'request')
      if(t.state==='failed'&&now>=t.retryAt)move(t,'retry')
    }
    if(view.overview){
      spawn=[]
      for(const [id,t] of tasks)if(t.state==='ready'){swap(id,false);move(t,'release')}
    }
    if(active||view.overview)return
    const queue=[...wanted].filter(id=>tasks.get(id)!.state==='queued')
    const priority=(id:string)=>priorityDistance(view.position,view.velocity,chunks.get(id)!.visualBoundsLocal,index.radii.lookaheadS??0)
    queue.sort((a,b)=>priority(a)-priority(b))
    const id=spawn.find(x=>queue.includes(x))??queue[0]
    if(!id)return
    active=id;spawn=spawn.filter(x=>x!==id)
    const t=tasks.get(id)!
    move(t,'start');t.controller=new AbortController();t.began=performance.now();t.cpu=0
    t.steps=builders[0].steps(chunks.get(id)!,{signal:t.controller.signal,resources,frameBudgetMs:()=>budget})
  }
  function advance(){
    const id=active,t=tasks.get(id)!
    if(t.state==='building'){
      const next=t.steps!.next()
      if(!next.done)return
      t.result=next.value
      move(t,'built')
      const abort=t.controller!.signal
      // Start GPU preparation in its own frame. The fallback stays visible.
      const object=t.result.object
      const upload=()=>Promise.resolve(prepare?.(object,abort)).then(()=>{
        if(!abort.aborted){
          t.prepared=true
          const prep=object.userData?.prep
          if(prep){
            t.cpu+=prep.compileCpu+prep.textureCpu+(prep.bufferCpu??0)
            longestSliceMs=Math.max(longestSliceMs,prep.maxCall)
            if(movingNow)longestMovingMs=Math.max(longestMovingMs,prep.maxCall)
          }
        }
      },error=>{if(!abort.aborted)t.error=error||true})
      if(prepare&&typeof requestAnimationFrame!=='undefined'){
        const frame=requestAnimationFrame(()=>{
          if(!abort.aborted)void upload().catch(error=>{if(!abort.aborted)t.error=error||true})
        })
        abort.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true})
      }else void upload()
    }else if(t.error)fail(id)
    else if(t.prepared&&!signal.aborted&&!t.controller!.signal.aborted){
      const r=t.result!,s=stats()
      if(s.nearTriangles+r.triangles>index.budgets.scene.nearTriangles||s.drawCalls+r.drawCalls>index.budgets.scene.drawCalls){fail(id);return}
      root.add(r.object);swap(id,true);move(t,'uploaded')
      lastChunkBuildMs=performance.now()-t.began
      record(id,'ready',lastChunkBuildMs)
      t.attempts=0;active=''
    }
  }
  function dispose(){
    if(closed)return
    closed=true
    for(const [id,t] of tasks){
      if(t.state==='ready')swap(id,false)
      clear(id);t.state='idle'
    }
    listeners.clear();wanted.clear();resources.dispose()
  }
  signal.addEventListener('abort',dispose,{once:true})
  const api:ChunkStreamer&{events:typeof events;states:()=>Record<string,ChunkState>}={
    index,events,stats,progress,dispose,
    states:()=>Object.fromEntries([...tasks].map(([id,t])=>[id,t.state])),
    start(p){if(!closed&&!started){started=true;spawn=spawnOrder(index,p)}},
    stateOf:id=>tasks.get(id)?.state??'idle',
    visibleRepresentation:id=>near.has(id)?'near':'massing',
    onProgress(cb){listeners.add(cb);return ()=>listeners.delete(cb)},
    update(view,seconds){
      if(!started||closed||signal.aborted)return
      now=seconds
      const moving=Math.hypot(...view.velocity)>.2
      movingNow=moving
      budget=frameBudget(index,{moving,lastFrameMs:view.frameMs})
      if(now-lastPlan>.12||overview!==view.overview||Math.hypot(view.position[0]-lastPosition[0],view.position[1]-lastPosition[1])>15){
        lastPosition=view.position;lastPlan=now;overview=view.overview
        schedule(view)
        const p=progress(),key=JSON.stringify(p)
        if(key!==previous){previous=key;listeners.forEach(cb=>cb(p))}
      }
      if(!active)return
      const t=tasks.get(active)!,start=performance.now()
      try{advance()}catch(error){console.warn('SceneChunk fallback',active,error);fail(active)}
      const ms=performance.now()-start
      t.cpu+=ms
      longestSliceMs=Math.max(longestSliceMs,ms)
      if(moving)longestMovingMs=Math.max(longestMovingMs,ms)
    }
  }
  return api
}