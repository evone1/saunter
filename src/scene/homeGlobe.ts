import * as THREE from 'three'
import atlas from 'world-atlas/countries-110m.json'
import { feature, mesh } from 'topojson-client'

const topology=atlas as any
const land=feature(topology,topology.objects.land) as any
const countries=(feature(topology,topology.objects.countries) as any).features
const borders=mesh(topology,topology.objects.countries,(a,b)=>a!==b) as any
const radius=7
const centre=9.05
const modelHeight=17.7

function paint(width:number,height:number,draw:(context:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  draw(canvas.getContext('2d')!)
  const texture=new THREE.CanvasTexture(canvas)
  texture.colorSpace=THREE.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

function globeTexture(){
  return paint(2048,1024,ctx=>{
    const {width,height}=ctx.canvas
    const map=(lon:number,lat:number)=>[(lon+180)/360*width,(90-lat)/180*height]
    const paths=(lines:number[][][],closed=false)=>{
      ctx.beginPath()
      for(const line of lines){
        line.forEach(([lon,lat],i)=>{
          const [x,y]=map(lon,lat)
          if(i)ctx.lineTo(x,y)
          else ctx.moveTo(x,y)
        })
        if(closed)ctx.closePath()
      }
    }
    const sea=ctx.createLinearGradient(0,0,0,height)
    sea.addColorStop(0,'#9cbcb7')
    sea.addColorStop(.45,'#629396')
    sea.addColorStop(1,'#789d9b')
    ctx.fillStyle=sea
    ctx.fillRect(0,0,width,height)
    const features=land.type==='FeatureCollection'?land.features:[land]
    const polygons=features.flatMap(({geometry}:any)=>geometry.type==='MultiPolygon'?geometry.coordinates:[geometry.coordinates])
    paths(polygons.flat(),true)
    ctx.fillStyle='#f3e4b9'
    ctx.fill()
    ctx.lineWidth=1.4
    ctx.strokeStyle='#a7956cab'
    ctx.stroke()
    paths(borders.coordinates)
    ctx.lineWidth=1
    ctx.strokeStyle='#a89771a0'
    ctx.stroke()
    for(let lat=-75;lat<=75;lat+=15){
      paths([[[-180,lat],[180,lat]]])
      ctx.lineWidth=lat===0?1.35:.75
      ctx.strokeStyle='#fff1cc88'
      ctx.stroke()
    }
    for(let lon=-180;lon<180;lon+=15){
      paths([[[lon,-90],[lon,90]]])
      ctx.lineWidth=.8
      ctx.stroke()
    }
    const pixels=ctx.getImageData(0,0,width,height)
    const ribbons=Array.from({length:width},(_,x)=>Math.sin(x*.027)*2.7+Math.sin(x*.093)*1.1)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const hash=Math.imul((x*3119+y*2927)^9127,1103515245)>>>24
      const fibres=(hash/255-.5)*14+Math.sin(y*.056+ribbons[x])*3+ribbons[x]
      const i=(y*width+x)*4
      pixels.data[i]+=fibres
      pixels.data[i+1]+=fibres
      pixels.data[i+2]+=fibres
    }
    ctx.putImageData(pixels,0,0)
  })
}

function woodTexture(){
  return paint(512,192,ctx=>{
    ctx.fillStyle='#986345'
    ctx.fillRect(0,0,512,192)
    for(let i=0;i<115;i++){
      const y=i*1.7
      ctx.beginPath()
      ctx.strokeStyle=i%4===0?'#fed19b45':'#4f282537'
      ctx.lineWidth=.6+i%3*.36
      for(let x=0;x<=512;x+=4){
        const value=y+Math.sin(x*.025+i*.13)*2.4+Math.sin(x*.084+i*.43)*1.2
        if(x)ctx.lineTo(x,value)
        else ctx.moveTo(x,value)
      }
      ctx.stroke()
    }
  })
}

export function globeCoordinate(lat:number,lon:number){
  const a=THREE.MathUtils.degToRad(lat),b=THREE.MathUtils.degToRad(lon)
  return new THREE.Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b))
}

function countryAt(lon:number,lat:number){
  const inside=(ring:number[][])=>{
    const unwrapped:number[][]=[]
    for(const [x,y] of ring){
      const prior=unwrapped.at(-1)?.[0]??lon
      unwrapped.push([x+Math.round((prior-x)/360)*360,y])
    }
    let result=false
    for(let i=0,j=unwrapped.length-1;i<unwrapped.length;j=i++){
      const [ax,ay]=unwrapped[i], [bx,by]=unwrapped[j]
      if((ay>lat)!==(by>lat)&&lon<(bx-ax)*(lat-ay)/(by-ay)+ax)result=!result
    }
    return result
  }
  return countries.find(({geometry}:any)=>{
    const polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates
    return polys.some(([outer,...holes]:number[][][])=>inside(outer)&&!holes.some(inside))
  })?.properties.name as string|undefined
}

export function createHomeGlobe(){
  const root=new THREE.Group()
  root.name='Desktop globe'
  const fixed=new THREE.Group()
  fixed.name='Fixed brass meridian and wooden stand'
  const rotation=new THREE.Group()
  rotation.name='Geographic rotation'
  rotation.position.y=centre
  root.add(fixed,rotation)
  const brass=new THREE.MeshStandardMaterial({color:'#b68843',metalness:.29,roughness:.42})
  const brassTrim=new THREE.MeshStandardMaterial({color:'#e6c579',metalness:.25,roughness:.36})
  const wood=new THREE.MeshStandardMaterial({map:woodTexture(),color:'#efd0ac',roughness:.67})
  const lacquer=new THREE.MeshStandardMaterial({color:'#725035',roughness:.52})
  const baseProfile=[[0,0],[3.93,0],[4.15,.11],[4.15,.31],[4.04,.44],[3.92,.55],[3.74,.65],
    [3.60,.73],[3.39,.81],[3.09,1],[2.66,1.10],[1.84,1.16],[1.14,1.26],[.94,1.39],
    [.79,1.61],[.76,1.82],[.87,1.98],[.99,2.05],[.95,2.16],[0,2.16]]
  const base=new THREE.Mesh(new THREE.LatheGeometry(baseProfile.map(([x,y])=>new THREE.Vector2(x,y)),80),wood)
  fixed.add(base)
  function rim(r:number,h:number,t:number,material:THREE.Material){
    const ring=new THREE.Mesh(new THREE.TorusGeometry(r,t,9,80),material)
    ring.rotation.x=-Math.PI/2
    ring.position.y=h
    fixed.add(ring)
  }
  rim(4.03,.24,.10,lacquer)
  rim(3.72,.66,.05,brassTrim)
  const frame=new THREE.Group()
  frame.position.y=centre
  frame.rotation.z=-.35
  fixed.add(frame)
  const outer=7.76,inner=7.42
  const band=new THREE.Shape()
  band.absarc(0,0,outer,Math.PI/2,-Math.PI/2,true)
  band.lineTo(0,-inner)
  band.absarc(0,0,inner,-Math.PI/2,Math.PI/2,false)
  band.closePath()
  const bandMesh=new THREE.Mesh(new THREE.ExtrudeGeometry(band,{depth:.38,bevelEnabled:true,bevelThickness:.06,bevelSize:.06,bevelSegments:2,curveSegments:72}),brass)
  bandMesh.position.z=-.30
  frame.add(bandMesh)
  const railPoints=Array.from({length:65},(_,i)=>{
    const a=i/64*Math.PI
    return new THREE.Vector3(Math.sin(a)*7.73,Math.cos(a)*7.73,.13)
  })
  const rail=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPoints),64,.055,6,false),brassTrim)
  frame.add(rail)
  const axle=new THREE.CylinderGeometry(.26,.30,1.10,24)
  const finial=new THREE.SphereGeometry(.30,22,16)
  for(const sign of [-1,1]){
    const pin=new THREE.Mesh(axle,brassTrim)
    pin.position.y=sign*7.52
    frame.add(pin)
    const knob=new THREE.Mesh(finial,brass)
    knob.position.y=sign*8.1
    frame.add(knob)
  }
  const mount=new THREE.Mesh(new THREE.CylinderGeometry(.40,.55,.65,32),brass)
  mount.position.y=2.15
  fixed.add(mount)
  const elbow=new THREE.CatmullRomCurve3([new THREE.Vector3(0,2.2,0),new THREE.Vector3(-1.25,2.05,-.12),new THREE.Vector3(-2.59,1.91,-.08)])
  fixed.add(new THREE.Mesh(new THREE.TubeGeometry(elbow,24,.16,10,false),brass))

  const shadow=paint(192,192,ctx=>{
    const gradient=ctx.createRadialGradient(96,96,4,96,96,94)
    gradient.addColorStop(0,'#4a321f79')
    gradient.addColorStop(.55,'#4a321f47')
    gradient.addColorStop(1,'#4a321f00')
    ctx.fillStyle=gradient
    ctx.fillRect(0,0,192,192)
  })
  const contact=new THREE.Mesh(new THREE.PlaneGeometry(11.8,8.0),new THREE.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}))
  contact.rotation.x=-Math.PI/2
  contact.position.set(.60,-.045,-.80)
  fixed.add(contact)

  const earth=new THREE.Mesh(new THREE.SphereGeometry(radius,96,64),
    new THREE.MeshStandardMaterial({map:globeTexture(),roughness:.86}))
  const marker=new THREE.Mesh(new THREE.SphereGeometry(.145,16,10),
    new THREE.MeshBasicMaterial({color:'#b96550'}))
  const halo=new THREE.Mesh(new THREE.SphereGeometry(.28,16,10),
    new THREE.MeshBasicMaterial({color:'#eaa889',transparent:true,opacity:.44,depthWrite:false}))
  marker.add(halo)
  marker.visible=false
  rotation.add(earth,marker)
  const sunlight=new THREE.DirectionalLight('#fff0ce',1.6)
  sunlight.position.set(-12,19,14)
  const light=new THREE.HemisphereLight('#fff4da','#617b74',1.22)
  root.add(sunlight,light)

  const direction=new THREE.Vector3(),view=new THREE.Vector3(),centreWorld=new THREE.Vector3()
  const rotationFrom=new THREE.Quaternion(),rotationTo=new THREE.Quaternion(),dragTarget=new THREE.Quaternion()
  const pitch=new THREE.Quaternion(),yaw=new THREE.Quaternion()
  const axes={horizontal:new THREE.Vector3(0,1,0),vertical:new THREE.Vector3(1,0,0)}
  const sourceBasis=new THREE.Matrix4(),targetBasis=new THREE.Matrix4()
  const geographicEast=new THREE.Vector3(),geographicNorth=new THREE.Vector3()
  const screenEast=new THREE.Vector3(),screenNorth=new THREE.Vector3()
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2()
  let started=-Infinity,zoom=1,dragging=false,markerName=''
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  function layout(camera:THREE.PerspectiveCamera,width:number,height:number){
    if(!width||!height)return
    const narrow=width<=760
    const scale=Math.max(width/1672,height/941)
    const imageWidth=1672*scale,imageHeight=941*scale
    const contactX=(width-imageWidth)*(narrow?.66:.52)+imageWidth*.723
    const contactY=height-imageHeight*(narrow?.098:.15)
    const size=narrow?Math.min(.38*height,.72*width):Math.min(.67*height,.48*width)
    const targetX=narrow?Math.min(width*.49,Math.max(width*.41,contactX)):
      Math.min(width-70-size*.44,Math.max(width*.65,contactX))
    const worldPerPixel=2*camera.position.z*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/height
    root.scale.setScalar(size/modelHeight*worldPerPixel*zoom)
    root.position.set((targetX-width/2)*worldPerPixel,(height/2-contactY)*worldPerPixel,0)
    root.updateMatrixWorld(true)
  }
  function orient(lat:number,lon:number,camera:THREE.PerspectiveCamera,name='',animate=true){
    const point=globeCoordinate(lat,lon)
    marker.visible=!!name
    markerName=name
    marker.position.copy(point).multiplyScalar(radius+.065)
    view.copy(camera.position).sub(rotation.getWorldPosition(centreWorld)).normalize()
    direction.copy(point).applyQuaternion(rotation.quaternion).normalize()
    rotationFrom.copy(rotation.quaternion)
    rotationTo.setFromUnitVectors(direction,view).multiply(rotationFrom).normalize()
    if(!animate){
      geographicEast.crossVectors(axes.horizontal,point).normalize()
      geographicNorth.crossVectors(point,geographicEast)
      screenEast.crossVectors(axes.horizontal,view).normalize()
      screenNorth.crossVectors(view,screenEast)
      sourceBasis.makeBasis(geographicEast,geographicNorth,point).invert()
      targetBasis.makeBasis(screenEast,screenNorth,view).multiply(sourceBasis)
      rotationTo.setFromRotationMatrix(targetBasis)
    }
    if(!animate||reduced.matches){
      rotation.quaternion.copy(rotationTo)
      started=-Infinity
    }else started=performance.now()
    dragging=false
  }
  function tick(now:number,dt:number){
    if(started!==-Infinity){
      const t=Math.max(0,Math.min(1,(now-started)/1050))
      rotation.quaternion.slerpQuaternions(rotationFrom,rotationTo,t*t*(3-2*t))
      if(t===1)started=-Infinity
    }else if(dragging){
      rotation.quaternion.slerp(dragTarget,reduced.matches?1:1-Math.exp(-22*dt))
      if(rotation.quaternion.angleTo(dragTarget)<.0001)dragging=false
    }
    if(marker.visible)halo.scale.setScalar(reduced.matches?1:1+Math.sin(now/470)*.14)
  }
  function rotate(dx:number,dy:number){
    started=-Infinity
    if(!dragging)dragTarget.copy(rotation.quaternion)
    yaw.setFromAxisAngle(axes.horizontal,dx)
    pitch.setFromAxisAngle(axes.vertical,dy)
    dragTarget.premultiply(yaw).premultiply(pitch).normalize()
    dragging=true
  }
  function hit(event:Pick<PointerEvent,'clientX'|'clientY'>,rect:DOMRect,camera:THREE.Camera,details=false){
    pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2)
    ray.setFromCamera(pointer,camera)
    root.updateMatrixWorld(true)
    const point=ray.intersectObject(earth,false)[0]
    if(!point||ray.intersectObject(bandMesh,false).some(frameHit=>frameHit.distance<point.distance))return
    if(!details)return true
    const local=earth.worldToLocal(point.point).normalize()
    const lat=THREE.MathUtils.radToDeg(Math.asin(local.y))
    const lon=THREE.MathUtils.radToDeg(Math.atan2(-local.z,local.x))
    const onMarker=marker.visible&&local.dot(direction.copy(marker.position).normalize())>Math.cos(.061)
    return {lat,lon,country:countryAt(lon,lat),marker:onMarker?markerName:undefined}
  }
  return {root,fixed,rotation,earth,marker,layout,orient,tick,rotate,hit,
    hideMarker(){marker.visible=false},
    zoom(factor:number){zoom=THREE.MathUtils.clamp(zoom*factor,.70,1.09)},
    reset(){zoom=1;rotation.quaternion.identity()},
    dispose(){
      const materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>()
      root.traverse(object=>{
        if(object instanceof THREE.Mesh){materials.add(object.material);geometries.add(object.geometry)}
      })
      for(const geo of geometries)geo.dispose()
      for(const material of materials){
        if('map' in material&&material.map instanceof THREE.Texture)material.map.dispose()
        material.dispose()
      }
    }
  }
}
