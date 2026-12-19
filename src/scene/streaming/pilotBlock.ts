import rules from '../../../data-src/phase04d/region-rules/taiwan-subtropical-island-v1.street-block.json'
import type {Prop} from './pilotSockets'
import review from './pilotReview.json'
import type {Library} from './pilotSockets'
import type {MatKey} from '../phase04b/kit'
import catalog from '../../../data-src/phase04d/modules/street-modules.catalog.json'
import * as T from 'three'
import type {Structure} from '../structure'
import type {ScenePlacement} from '../geography'
import type recipe from '../../../data-src/phase04d/pilot/baisha-pilot-01.street-block.json'
import type layer from '../../../data-src/phase04d/pilot/pilot-semantics.json'
import type region from '../../../public/assets/phase04/region-profiles/taiwan-subtropical-island-v1.json'

const folder='/data-src/phase04d/pilot/'
async function read(path:string,signal:AbortSignal){
  const r=await fetch(path,{signal})
  if(!r.ok)throw Error(path)
  return r.arrayBuffer()
}
async function checked(ref:{path:string;sha256:string},signal:AbortSignal){
  if(!('/'+ref.path).startsWith('/data-src/phase04d/')||ref.path.includes('..'))throw Error('Invalid block path')
  const b=await read('/'+ref.path,signal)
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',b))
  if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==ref.sha256)throw Error('Block hash mismatch')
  return b
}
// Canvas decoders truncate 16-bit greyscale. Decode the hash-pinned feature IDs
// losslessly so adjacent plots of the same surface type cannot exchange props.
async function featurePixels(buf:ArrayBuffer){
  const view=new DataView(buf),parts:Uint8Array<ArrayBuffer>[]=[]
  if(view.getUint32(16)!==400||view.getUint32(20)!==400||view.getUint16(24)!==4096||view.getUint8(28))throw Error('Feature format')
  for(let i=8;i+12<=buf.byteLength;){
    const n=view.getUint32(i)
    if(view.getUint32(i+4)===0x49444154)parts.push(new Uint8Array(buf,i+8,n))
    i+=n+12
  }
  const stream=new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
  if(bytes.length!==400*801)throw Error('Feature scanlines')
  const out=new Uint8Array(320000)
  for(let row=0;row<400;row++){
    const f=bytes[row*801]
    if(f>4)throw Error('Feature filter')
    for(let j=0;j<800;j++){
      const k=row*800+j,a=j>=2?out[k-2]:0,b=row?out[k-800]:0,c=row&&j>=2?out[k-802]:0
      const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c)
      const paeth=pa<=pb&&pa<=pc?a:pb<=pc?b:c
      out[k]=bytes[row*801+1+j]+(f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:paeth)
    }
  }
  return new DataView(out.buffer)
}
// Only the reviewed, hash-pinned Blender export subset. Bake inverse anchor once,
// then structured-clone CPU vertices into the owning worker, never upload GLB materials.
async function library(signal:AbortSignal){
  const result:Library={}
  await Promise.all(Object.entries(review).map(async ([id,sha])=>{
    try{
      const spec=catalog.modules.find(m=>m.assetId===id)!
      const buffer=await read('/assets/modules/phase04d/'+id+'.glb',signal)
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
      if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==sha)throw Error('Unreviewed bytes')
      const len=new DataView(buffer).getUint32(12,true)
      const glb=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,len)))
      const anchor=glb.nodes.find((n:{name:string})=>n.name===spec.anchors[0])
      if(!anchor||glb.meshes.length!==1||glb.nodes.some((n:any)=>n.rotation||n.matrix||n.scale||n.mesh!=null&&n.translation))throw Error('Unexpected transform')
      const offset=anchor.translation??[0,0,0]
      const at=(a:any)=>28+len+(glb.bufferViews[a.bufferView].byteOffset??0)+(a.byteOffset??0)
      result[id]=glb.meshes[0].primitives.map((p:any)=>{
        const a=glb.accessors[p.attributes.POSITION],b=glb.accessors[p.indices],key=glb.materials[p.material].name as MatKey
        if(a.componentType!==5126||b.componentType!==5123||!spec.materialRoles.includes(key))throw Error('Invalid primitive')
        const src=new Float32Array(buffer,at(a),a.count*3),idx=new Uint16Array(buffer,at(b),b.count)
        const vertices=new Float32Array(idx.length*3)
        for(let j=0;j<vertices.length;j++)vertices[j]=src[idx[Math.floor(j/3)]*3+j%3]-offset[j%3]
        return {vertices,key}
      })
    }catch(e){if(!signal.aborted)console.warn('04D procedural fallback',id,e)}
  }))
  return result
}
async function raster(buffer:ArrayBuffer,w:number,h:number){
  const img=await createImageBitmap(new Blob([buffer]),{colorSpaceConversion:'none'})
  try{
    if(img.width!==w||img.height!==h)throw Error('Invalid raster')
    const ctx=new OffscreenCanvas(w,h).getContext('2d')!
    ctx.drawImage(img,0,0)
    return ctx.getImageData(0,0,w,h).data
  }finally{img.close()}
}
async function tile(role:'core'|'context',w:number,h:number,signal:AbortSignal){
  const t=JSON.parse(new TextDecoder().decode(await read('/data-src/phase04d/tiles/'+role+'.surface-tile.json',signal)))
  if(t.$type!=='SurfaceSemanticsTile'||t.schemaVersion!==1||t.areaRole!==role||t.cols!==w||t.rows!==h||
    t.crs!=='EPSG:3826'||t.resolutionM!==.25||t.blockId!=='liu-qiu/baisha-pilot-01'||
    t.boundsEPSG3826.join()!==(role==='core'?'186591,2472502.8,186691,2472602.8':'186571,2472482.8,186711,2472642.8'))throw Error('Tile mismatch')
  await checked(t.areaSet,signal)
  const aux=t.auxiliary?.[0]
  const hint=aux?.use==='neutral-tint-hint-only'?await Promise.all([checked(aux.meta,signal),checked(aux.hintRaster,signal)])
    .then(([,b])=>raster(b,w,h)).catch(()=>undefined):undefined
  return {t,hint}
}
export async function loadBlock(signal:AbortSignal){
  try{
    const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b))
    const block:typeof recipe=json(await read(folder+'baisha-pilot-01.street-block.json',signal))
    if(block.schemaVersion!==1||block.blockId!=='liu-qiu/baisha-pilot-01'||block.crs!=='EPSG:3826')throw Error('Block version')
    const [meta,png,profile,features]=await Promise.all([checked(block.surface.layer,signal),checked(block.surface.raster,signal),
      read('/assets/phase04/region-profiles/taiwan-subtropical-island-v1.json',signal),checked(block.surface.features,signal).then(featurePixels)])
    const data:typeof layer=json(meta)
    const [w,s,e,n]=block.boundsEPSG3826
    if(data.schemaVersion!==1||data.blockId!==block.blockId||data.resolutionM!==.25||
       data.tileId!=='3826-E186000-N2472000'||data.boundsEPSG3826.join()!==block.boundsEPSG3826.join()||
       e-w!==100||n-s!==100)throw Error('Invalid block extent')
    const core=await raster(png,400,400)
    const descriptor=await tile('core',400,400,signal)
    if(descriptor.t.layers.semantics.sha256!==block.surface.layer.sha256||descriptor.t.layers.classes.sha256!==block.surface.raster.sha256||descriptor.t.layers.features.sha256!==block.surface.features.sha256)throw Error('Core mismatch')
    let pixels=core,width=400,rows=400,x0=w-186000,n1=n-2472000
    let hint=descriptor.hint
    try{
      const {t,hint:outer}=await tile('context',560,640,signal)
      const ctx:typeof recipe=json(await read('/data-src/phase04d/context/baisha-pilot-01.context.street-block.json',signal))
      if(ctx.schemaVersion!==1||ctx.blockId!==block.blockId+'/context'||ctx.boundsEPSG3826.join()!==t.boundsEPSG3826.join()||
         ctx.surface.raster.sha256!==t.layers.classes.sha256)throw Error('Context mismatch')
      if(ctx.surface.layer.sha256!==t.layers.semantics.sha256||ctx.surface.features.sha256!==t.layers.features.sha256)throw Error('Context references')
      const [merged,metadata]=await Promise.all([checked(t.layers.classes,signal).then(b=>raster(b,560,640)),checked(t.layers.semantics,signal),checked(t.layers.features,signal)])
      const layer=json(metadata)
      if(layer.schemaVersion!==1||layer.boundsEPSG3826.join()!==t.boundsEPSG3826.join()||layer.resolutionM!==.25)throw Error('Context metadata')
      for(let j=0;j<400;j++){
        const start=4*((160+j)*560+80)
        merged.set(core.subarray(j*1600,j*1600+1600),start)
        outer?.fill(0,start,start+1600)
        if(hint)outer?.set(hint.subarray(j*1600,j*1600+1600),start)
      }
      const extra=ctx.buildings.filter(b=>!block.buildings.some(a=>a.featureId===b.featureId))
      block.buildings.push(...extra)
      width=560;rows=640;pixels=merged;hint=outer;x0-=20;n1+=40
    }catch(error){if(!signal.aborted)console.warn('04D core only',error)}
    // A single neighbourhood tint avoids introducing 10 m steps or synthetic parcel boundaries.
    let count=0,built=0
    if(hint)for(let k=0;k<pixels.length;k+=4)if(pixels[k]===20&&hint[k]){count++;if(hint[k]===50)built++}
    const tint=count?built/count:0
    function sample(x:number,z:number){
      const i=Math.floor((x-x0)*4),j=Math.floor((n1-z)*4)
      return i>=0&&i<width&&j>=0&&j<rows?pixels[(i+j*width)*4]:0
    }
    const ids=new Set(block.buildings.filter(x=>!x.dataIssues.length).map(x=>x.featureId))
    const profileData:typeof region=json(profile)
    const featureAt=(x:number,n:number)=>{
      const i=Math.floor((x-(w-186000))*4),j=Math.floor(((block.boundsEPSG3826[3]-2472000)-n)*4)
      return i>=0&&i<400&&j>=0&&j<400?features.getUint16(2*(400*j+i)):0
    }
    return {props:[] as Prop[],usage:{} as Record<string,Record<string,number>>,library:await library(signal),width,rows,tint,block,data,pixels,x0,n1,sample,ids,profile:profileData,featureAt}
  }catch(error){if(!signal.aborted)console.warn('04D pilot disabled',error)}
}
export type PilotBlock=NonNullable<Awaited<ReturnType<typeof loadBlock>>>

// Preserve DEM interpolation without touching its BVH or collision indices.
function overlay(source:T.BufferGeometry,x0:number,n1:number,w:number,h:number){
  const pos=source.getAttribute('position'),idx=source.index!,verts:number[]=[]
  for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
    if(Math.max(pos.getX(a),pos.getX(b),pos.getX(c))<x0||Math.min(pos.getX(a),pos.getX(b),pos.getX(c))>x0+w||
       Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))< -n1||Math.min(pos.getZ(a),pos.getZ(b),pos.getZ(c))>h-n1)continue
    for(const k of [a,b,c])verts.push(pos.getX(k),pos.getY(k)+.009,pos.getZ(k))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.computeVertexNormals()
  return g
}
const palette=['ffffff','ffffff','b8ac99','817e78','c3b8a5','bdb09d','655f52','928e84','d0b99e','c3b19a','aeaa9f',
  '827965','aea391','919163','929365','908058','b7a27b','b59b79','bbb498','b8b0a0','b9ab91','c6b59e']
export function mountBlock(root:T.Group,p:PilotBlock,structure:Structure,height:(x:number,n:number)=>number,
  debug:string|null,grain:T.Texture|null){
  const {pixels,x0,n1}=p
  const tex=new T.DataTexture(new Uint8Array(pixels.buffer as ArrayBuffer),p.width,p.rows)
  tex.name='04D semantics';tex.colorSpace=T.NoColorSpace
  tex.minFilter=tex.magFilter=T.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true
  const mode={value:debug==='evidence'?2:debug==='classes'?1:0}
  const mat=new T.MeshStandardMaterial({roughness:.97,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{blockSize:{value:new T.Vector2(p.width/4,p.rows/4)},blockMap:{value:tex},blockOrigin:{value:new T.Vector2(x0,-n1)},blockMode:mode,
      blockPalette:{value:palette.map((h,i)=>new T.Color('#'+h).lerp(new T.Color('#aba8a1'),i===20?p.tint*.35:0))},blockGrain:{value:grain??tex}})
    shader.vertexShader='varying vec2 blockXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nblockXZ=position.xz;')
    shader.fragmentShader='varying vec2 blockXZ; uniform sampler2D blockMap,blockGrain;uniform vec2 blockOrigin,blockSize;uniform int blockMode;uniform vec3 blockPalette[22];\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 q=(blockXZ-blockOrigin)/blockSize;
      if(any(lessThan(q,vec2(0.)))||any(greaterThanEqual(q,vec2(1.))))discard;
      vec3 raw=texture2D(blockMap,q).rgb;
      int k=int(floor(raw.r*255.+.5)), evidence=int(floor(raw.g*255.+.5));
      if(blockMode==3){gl_FragColor=vec4(raw,1.);return;}
      if(blockMode==1){gl_FragColor=vec4(fract(float(k)*vec3(.618,.372,.827)),1.);return;}
      if(blockMode==2){gl_FragColor=vec4(k==20||evidence==0?vec3(.72,.68,.61):
        (evidence==4||evidence==5?vec3(.98,.64,.21):vec3(.12,.70,.76)),1.);return;}
      if(k<=1 || k==3 || k==4 || k==13 || k==14)discard;
      if(blockMode==4){gl_FragColor=vec4(raw,1.);return;}
      vec2 grid=abs(fract(blockXZ*vec2(.66,.92)+.5)-.5);
      vec2 joint=1.-smoothstep(vec2(.003),vec2(.009)+fwidth(blockXZ),grid);
      float seam=max(joint.x,joint.y)*(1.-smoothstep(.02,.18,length(fwidth(blockXZ))));
      float grain=texture2D(blockGrain,blockXZ*.21).r;
      float patina=.97+.065*sin(blockXZ.x*.74+sin(blockXZ.y*.78))*cos(blockXZ.y*.66);
      diffuseColor.rgb=blockPalette[k]*patina*(.84+.31*grain)*(1.-(k==2||k==8||k==9||k==21 ? .14:.0)*seam);
    `)
  }
  const mesh=new T.Mesh(overlay(structure.terrain,x0,n1,p.width/4,p.rows/4),mat)
  mesh.name='04D surface';mesh.receiveShadow=true
  const track=buildStrips(p,height,debug==='walls')
  root.add(mesh,track)
  const clipped=new Set<T.Material>()
  function clipLegacy(group:T.Group){
    group.traverse(node=>{
      if(!(node instanceof T.Mesh)||!node.name.startsWith('Living surfaces / '))return
      const clone=node.material.clone() as T.Material
      node.material=clone;clipped.add(clone)
      clone.onBeforeCompile=shader=>{
        shader.uniforms.cover={value:tex}
        shader.uniforms.extent={value:new T.Vector4(x0,-n1,p.width/4,p.rows/4)}
        shader.vertexShader='varying vec2 groundXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ngroundXZ=position.xz;')
        shader.fragmentShader='varying vec2 groundXZ;uniform vec4 extent;uniform sampler2D cover;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
          #include <clipping_planes_fragment>
          vec2 cell=(groundXZ-extent.xy)/extent.zw;
          if(all(greaterThanEqual(cell,vec2(0.)))&&all(lessThan(cell,vec2(1.)))){
            float id=floor(texture2D(cover,cell).r*255.+.5);
            if(id==2.||id>=5.)discard;
          }`)
      }
    })
  }
  return {mode,mesh,track,texture:tex,clipLegacy,usage:p.usage,life:p.props,modules:Object.keys(p.library),dispose:()=>{tex.dispose();clipped.forEach(m=>m.dispose())}}
}

function buildStrips(p:PilotBlock,height:(x:number,n:number)=>number,walls:boolean){
  const coords:number[]=[],rgb:number[]=[]
  for(const line of p.data.lines){
    const curb=line.class==='curb',wall=line.class==='candidate-wall'
    if(wall&&!walls)continue
    const pts=line.polylineEPSG3826
    for(let i=1;i<pts.length;i++){
      const [x,n]=pts[i-1],dx=pts[i][0]-x,dn=pts[i][1]-n,len=Math.hypot(dx,dn)
      if(len<.001)continue
      const v=(u:number,d:number,h:number)=>{
        const X=x-186000+(u*dx-d*dn)/len,N=n-2472000+(u*dn+d*dx)/len
        return [X,height(X,N)+h,-N]
      }
      const width=(line.widthM??.14)/2,top=line.heightM??.066
      const ends=[v(0,-width,0),v(len,width,0),v(0,width,0),v(len,-width,0)]
      if(ends.some(([X,,Z])=>p.sample(X,-Z)<3))continue
      function face(a:number[],b:number[],c:number[],d:number[],color:string){
        const tint=new T.Color(color)
        for(const pt of [a,b,c,a,c,d]){coords.push(...pt);rgb.push(tint.r,tint.g,tint.b)}
      }
      const color=wall?'#c48353':curb?'#c7baaa':'#494847'
      face(v(0,-width,top),v(len,-width,top),v(len,width,top),v(0,width,top),color)
      for(const d of [-width,width])face(v(0,d,top),v(len,d,top),v(len,d,-.012),v(0,d,-.012),curb?'#94877b':color)
      if(!curb&&!wall)for(let u=.04;u<len-.02;u+=.11)
        face(v(u,-width,top+.004),v(u+.034,-width,top+.004),v(u+.034,width,top+.004),v(u,width,top+.004),'#95948a')
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.91}))
  mesh.name='04D curbs and drains';mesh.receiveShadow=true
  return mesh
}

function randomFor(key:string){
  let h=2166136261
  for(const byte of new TextEncoder().encode(key))h=Math.imul(h^byte,16777619)
  return (h>>>0)/4294967296
}
export function decorations(p:PilotBlock,doors:number[][],existing:ScenePlacement[],structure:Structure,ground:(x:number,n:number)=>number){
  const items:ScenePlacement[]=[],busy=existing.map(o=>[o.position[0]-(o.coordinates==='projected'?186000:0),
    o.position[1]-(o.coordinates==='projected'?2472000:0),.7])
  const assets=(where:string)=>p.profile.streetFurniture.find(x=>x.where===where)?.assetId
  const seed=p.block.seed.value
  function place(id:string|undefined,x:number,n:number,key:string,height:number,d:number,angle:number){
    if(!id||structure.buildingClearance([x,n])<d||doors.some(([a,b])=>Math.hypot(x-a,n-b)<1+d)||
       busy.some(([a,b,r])=>Math.hypot(x-a,n-b)<r+d))return
    items.push({assetId:id,position:[x,n],sourceId:'04d/'+key,provenance:'decoration',heading:angle,height,coordinates:'tile'})
    busy.push([x,n,d])
  }
  for(const prop of p.block.props.filter(x=>x.anchor==='line-class')){
    let remaining=(prop.placement.spacingM??28)*.5
    for(const [j,line] of p.data.lines.entries()){
      if(line.class!==prop.anchorKey)continue
      const r=line.polylineEPSG3826
      for(let i=1;i<r.length;i++){
        const [a,b]=r[i-1],dx=r[i][0]-a,dn=r[i][1]-b,len=Math.hypot(dx,dn)
        remaining-=len
        if(remaining>0||!len)continue
        for(const side of [-1,1]){
          const x=a-186000+side*dn/len*.42,n=b-2472000-side*dx/len*.42
          if(![5,9,10].includes(p.sample(x,n)))continue
          place(assets(prop.assetSlot),x,n,'lamp/'+j+'/'+i,3.65,prop.placement.clearanceM,Math.atan2(dx,dn));break
        }
        remaining+=prop.placement.spacingM??28
      }
    }
  }
  for(const f of p.data.features){
    const prop=p.block.props.find(x=>x.anchorKey===f.class)
    const veg=p.block.vegetation.find(v=>v.anchor.featureIds.includes(f.id))
    if(!prop&&!veg)continue
    const cls=p.data.classes.find(x=>x.key===f.class)!.id
    const [a,b,c,d]=f.bboxEPSG3826
    const count=Math.round(f.areaM2*(prop?.placement.density??veg?.density??0))
    let placed=0
    for(let i=0;i<Math.min(count*12,1200)&&placed<count;i++){
      const key=seed+'/'+f.id+'/'+i
      const rand=(s:string)=>randomFor(key+s)
      const x=a-186000+(c-a)*rand('x'),n=b-2472000+(d-b)*rand('n')
      if(p.featureAt(x,n)!==Number(f.id.slice(3))||p.sample(x,n)!==cls||[1,2,6,11].includes(cls))continue
      const scooter=cls===12
      const radius=prop?prop.placement.clearanceM:cls===13?1.9:cls===14?.55:.24
      if(scooter&&[0,1,2,3].some(k=>p.sample(x+Math.cos(k*1.57)*radius,n+Math.sin(k*1.57)*radius)===6))continue
      const species=veg?.speciesSlot as keyof typeof p.profile.vegetation
      const id=prop?assets(prop.assetSlot):p.profile.vegetation[species]
      const before=items.length
      place(id,x,n,key,prop?(scooter?1.14:.6):(cls===13?4.4:cls===14?.97:.32)*(.74+rand('h')*.45),radius,
        scooter?.68+rand('a')*.24:rand('a')*Math.PI*2)
      if(items.length>before)placed++
    }
  }
  const owners=structure.buildings.filter(b=>p.ids.has('osm:way:'+b.id))
  const taken=new Set<string>()
  for(const f of p.data.features){
    const temple=f.class==='temple-plaza'
    if(!temple&&f.class!=='forecourt'&&f.class!=='apron')continue
    const [a,b,c,d]=f.bboxEPSG3826
    const pool=rules.modulePools[temple?'temple-forecourt':'frontage-life']
    const cls=temple?8:f.class==='forecourt'?9:10
    for(let j=0;j<120&&p.props.length<40;j++){
      const key=seed+'|'+f.id+'|'+j
      const x=a-186000+randomFor(key+'x')*(c-a),n=b-2472000+randomFor(key+'n')*(d-b)
      if(p.sample(x,n)!==cls||p.featureAt(x,n)!==Number(f.id.slice(3)))continue
      const distance=(o:typeof owners[number])=>Math.min(...o.ring.map(([u,v])=>Math.hypot(x-u,n-v)))
      const building=owners.sort((a,b)=>distance(a)-distance(b))[0]
      if(!building||distance(building)>9)continue
      const owner='osm:way:'+building.id
      if(taken.has(owner))continue
      let roll=randomFor(owner+'|'+f.id+'|'+seed)*pool.reduce((t,p)=>t+p.weight,0)
      const id=pool.find(a=>(roll-=a.weight)<0)!.assetId
      if(!p.library[id]||(!temple&&id==='offering-table-v2'))continue
      const r=id.startsWith('laundry')?1.0:id.includes('table')||id.includes('incense')?.65:.38
      const clear=structure.buildingClearance([x,n])
      if(clear<r+.1||clear>r+(temple?3:1)||doors.some(([a,b])=>Math.hypot(x-a,n-b)<r+2.1)||
        busy.some(([a,b,q])=>Math.hypot(x-a,n-b)<r+q+.35))continue
      const y=ground(x,n)
      if(Array.from({length:12},(_,k)=>k*Math.PI/6).some(angle=>{
        const u=x+r*Math.cos(angle),v=n+r*Math.sin(angle)
        return p.sample(u,v)!==cls||Math.abs(ground(u,v)-y)>.045
      }))continue
      const edge=building.ring
      const i=p.block.buildings.find(b=>b.featureId===owner)?.frontEdge.value??0
      const [u,v]=edge[i]??edge[0],[u1,v1]=edge[(i+1)%edge.length]
      p.props.push({provenance:'decoration',id,owner,x,n,y:y+.012,angle:Math.atan2(v-v1,u1-u)})
      busy.push([x,n,r]);taken.add(owner)
      break
    }
  }
  return items
}
