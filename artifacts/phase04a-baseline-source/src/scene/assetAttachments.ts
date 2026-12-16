import * as THREE from 'three'
import type { Model } from './landscape'
import type { ModelAsset } from './environmentAssets'

export const modelHeading=(forward?:string)=>forward==='-Z'?Math.PI:forward==='+X'?-Math.PI/2:forward==='-X'?Math.PI/2:0
const up=new THREE.Vector3(0,1,0)

export function createAttachmentBatch(root:THREE.Group,assets:ReadonlyMap<string,Model>,records:Record<string,ModelAsset>,
  materials:ReadonlyMap<string,THREE.Material>){
  const batches=new Map<string,{id:string;x:number;z:number;matrices:THREE.Matrix4[]}>()
  const meshes:{mesh:THREE.InstancedMesh;x:number;z:number;distance:number}[]=[]
  const center=new THREE.Vector3(),modelSize=new THREE.Vector3()
  function place(id:string,x:number,y:number,z:number,yaw:number,size:[number,number,number]){
    const asset=assets.get(id)
    if(!asset)return false
    asset.bounds.getSize(modelSize)
    if(modelSize.y<.005||modelSize.x<.005||modelSize.z<.005)return false
    const record=records[id]
    if(record?.collision&&record.collision!=='none')return false
    asset.bounds.getCenter(center)
    const quarter=record?.forward==='+X'||record?.forward==='-X'
    const direction=new THREE.Quaternion().setFromAxisAngle(up,yaw+modelHeading(record?.forward))
    const fit=new THREE.Vector3((quarter?size[2]:size[0])/modelSize.x,size[1]/modelSize.y,(quarter?size[0]:size[2])/modelSize.z)
    const pivot=record?.pivot==='origin'?new THREE.Matrix4():new THREE.Matrix4().makeTranslation(-center.x,-asset.bounds.min.y,-center.z)
    const matrix=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),direction,fit).multiply(pivot)
    const gx=Math.floor(x/64)*64,gz=Math.floor(z/64)*64,key=`${id}/${gx}/${gz}`
    const batch=batches.get(key)??{id,x:gx+32,z:gz+32,matrices:[]}
    batch.matrices.push(matrix);batches.set(key,batch)
    return true
  }
  function build(){
    for(const {id,x,z,matrices} of batches.values()){
      assets.get(id)!.root.traverse(node=>{
        if(!(node instanceof THREE.Mesh))return
        const mesh=new THREE.InstancedMesh(node.geometry,materials.get(id)??node.material,matrices.length)
        mesh.name=`Facade attachment / ${id}`
        mesh.userData.sharedGeometry=mesh.userData.sharedMaterial=true
        mesh.receiveShadow=true
        matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix.clone().multiply(node.matrixWorld)))
        mesh.computeBoundingSphere()
        root.add(mesh);meshes.push({mesh,x,z,distance:records[id]?.lod?.visibleDistanceMeters??105})
      })
    }
  }
  return {place,build,update(camera:THREE.Camera,overview:boolean){
    for(const {mesh,x,z,distance} of meshes)mesh.visible=!overview&&(camera.position.x-x)**2+(camera.position.z-z)**2<distance**2
  },dispose(){for(const {mesh} of meshes)mesh.dispose()}}
}
