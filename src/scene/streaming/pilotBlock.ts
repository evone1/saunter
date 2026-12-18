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
  if(!('/'+ref.path).startsWith(folder)||ref.path.includes('..'))throw Error('Invalid block path')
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
    const img=await createImageBitmap(new Blob([png]),{colorSpaceConversion:'none'})
    let pixels:Uint8ClampedArray
    try{
      if(img.width!==400||img.height!==400)throw Error('Invalid raster')
      const ctx=new OffscreenCanvas(400,400).getContext('2d',{willReadFrequently:true})!
      ctx.drawImage(img,0,0)
      pixels=ctx.getImageData(0,0,400,400).data
    }finally{img.close()}
    const x0=w-186000,n1=n-2472000
    function sample(x:number,z:number){
      const i=Math.floor((x-x0)*4),j=Math.floor((n1-z)*4)
      return i>=0&&i<400&&j>=0&&j<400?pixels[(i+j*400)*4]:0
    }
    const ids=new Set(block.buildings.filter(x=>!x.dataIssues.length).map(x=>x.featureId))
    const profileData:typeof region=json(profile)
    const featureAt=(x:number,n:number)=>sample(x,n)?features.getUint16(2*(Math.floor((n1-n)*4)*400+Math.floor((x-x0)*4))):0
    return {block,data,pixels,x0,n1,sample,ids,profile:profileData,featureAt}
  }catch(error){if(!signal.aborted)console.warn('04D pilot disabled',error)}
}
export type PilotBlock=NonNullable<Awaited<ReturnType<typeof loadBlock>>>

// Preserve DEM interpolation without touching its BVH or collision indices.
function overlay(source:T.BufferGeometry,x0:number,n1:number){
  const pos=source.getAttribute('position'),idx=source.index!,verts:number[]=[]
  for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
    if(Math.max(pos.getX(a),pos.getX(b),pos.getX(c))<x0||Math.min(pos.getX(a),pos.getX(b),pos.getX(c))>x0+100||
       Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))< -n1||Math.min(pos.getZ(a),pos.getZ(b),pos.getZ(c))>100-n1)continue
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
  const tex=new T.DataTexture(new Uint8Array(pixels.buffer as ArrayBuffer),400,400)
  tex.name='04D semantics';tex.colorSpace=T.NoColorSpace
  tex.minFilter=tex.magFilter=T.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true
  const mode={value:debug==='evidence'?2:debug==='classes'?1:0}
  const mat=new T.MeshStandardMaterial({roughness:.97,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{blockMap:{value:tex},blockOrigin:{value:new T.Vector2(x0,-n1)},blockMode:mode,
      blockPalette:{value:palette.map(h=>new T.Color('#'+h))},blockGrain:{value:grain??tex}})
    shader.vertexShader='varying vec2 blockXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nblockXZ=position.xz;')
    shader.fragmentShader='varying vec2 blockXZ; uniform sampler2D blockMap,blockGrain;uniform vec2 blockOrigin;uniform int blockMode;uniform vec3 blockPalette[22];\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 q=(blockXZ-blockOrigin)*.01;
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
  const mesh=new T.Mesh(overlay(structure.terrain,x0,n1),mat)
  mesh.name='04D surface';mesh.receiveShadow=true
  const track=buildStrips(p,height,debug==='walls')
  root.add(mesh,track)
  return {mode,mesh,track,texture:tex,dispose:()=>tex.dispose()}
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
export function decorations(p:PilotBlock,doors:number[][],existing:ScenePlacement[],structure:Structure){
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
  return items
}
