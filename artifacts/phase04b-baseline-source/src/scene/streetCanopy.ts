import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {stableNoise,type Geography} from './geography'
import type {SlicePlant} from './streetSlice'

export function addStreetCanopies(root:THREE.Group,geo:Geography,trees:SlicePlant[],leaf?:THREE.Texture){
  if(!leaf||!trees.length)return undefined
  const planes=[0,Math.PI*.5,Math.PI*.27].map((angle,i)=>
    new THREE.PlaneGeometry(1,1,1,1).rotateX(i===2?-.87:-.32).rotateY(angle))
  const canopy=mergeGeometries(planes)!
  planes.forEach(g=>g.dispose())
  const single=new THREE.PlaneGeometry(1,1).rotateX(-.72)
  const material=new THREE.MeshStandardMaterial({map:leaf,alphaTest:.37,side:THREE.DoubleSide,
    toneMapped:true,roughness:1,color:'#c8ddae',emissive:'#2e4824',emissiveIntensity:.09})
  const time={value:0}
  material.onBeforeCompile=shader=>{
    shader.uniforms.crownTime=time
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float crownTime;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 anchor=instanceMatrix[3].xyz;
          float fade=1.-smoothstep(48.,103.,distance(cameraPosition,anchor));
          transformed.x+=sin(crownTime*1.4+anchor.x*.23+anchor.z*.33)*.040*(position.y+.5)*fade;
        #endif`)
  }
  material.customProgramCacheKey=()=> 'saunter-street-crowns'
  const groups=new Map<string,SlicePlant[]>()
  for(const tree of trees){
    const key=Math.floor(tree.x/38)+'/'+Math.floor(tree.n/38)
    const list=groups.get(key)??[]
    list.push(tree);groups.set(key,list)
  }
  const batches:{mesh:THREE.InstancedMesh;center:THREE.Vector3;near:boolean}[]=[]
  const dummy=new THREE.Object3D()
  const colors=['#f0e9ad','#c9dba0','#aec491','#d3dea9','#e4e3a5'].map(c=>new THREE.Color(c))
  for(const trees of groups.values()){
    const center=new THREE.Vector3(trees.reduce((n,t)=>n+t.x,0)/trees.length,0,-trees.reduce((n,t)=>n+t.n,0)/trees.length)
    for(const near of [true,false]){
      const lobes=near?11:6
      const mesh=new THREE.InstancedMesh(near?canopy:single,material,trees.length*lobes)
      mesh.name=near?'Street canopy / layered near leaf clusters':'Street canopy / distant silhouette'
      mesh.userData.sharedGeometry=true
      mesh.castShadow=near
      mesh.receiveShadow=true
      for(const [index,tree] of trees.entries()){
        const ground=geo.height(tree.x,tree.n),seed=Math.imul(Math.round(tree.x*10),347)^Math.round(tree.n*10)
        for(let i=0;i<lobes;i++){
          const phase=i*2.39996+tree.yaw, tier=stableNoise(seed,33+i)
          const radial=i===0?.020:(.13+.19*tier)
          const top=i===0?.91:.61+(1-tier)*.31+stableNoise(seed,53+i)*.045
          dummy.position.set(tree.x+Math.cos(phase)*tree.height*radial*tree.spread,
            ground+tree.height*top,-tree.n+Math.sin(phase)*tree.height*radial*tree.depth)
          dummy.rotation.set((stableNoise(seed,72+i)-.5)*.57,phase,(stableNoise(seed,88+i)-.5)*.54)
          const scale=tree.height*(.34+.11*stableNoise(seed,91+i))*(near?1:1.25)
          dummy.scale.set(scale*tree.spread,scale*.76,scale*tree.depth)
          dummy.updateMatrix()
          mesh.setMatrixAt(index*lobes+i,dummy.matrix)
          mesh.setColorAt(index*lobes+i,colors[(i+index)%colors.length])
        }
      }
      mesh.computeBoundingSphere()
      if(mesh.boundingSphere)mesh.boundingSphere.radius+=.45
      root.add(mesh)
      batches.push({mesh,center,near})
    }
  }
  return {
    update(seconds:number,camera:THREE.Camera,overview:boolean){
      time.value=seconds
      for(const {mesh,center,near} of batches){
        const distance=Math.hypot(camera.position.x-center.x,camera.position.z-center.z)
        mesh.visible=overview?!near:near?distance<68:distance>=68&&distance<365
        mesh.castShadow=near&&distance<44&&!overview
      }
    },
    dispose(){for(const {mesh} of batches)mesh.dispose();canopy.dispose();single.dispose();material.dispose()},
  }
}

