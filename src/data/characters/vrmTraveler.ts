import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { travelerAsset } from './traveler'

function createBoneMap(run: boolean) {
  const map: Partial<Record<VRMHumanBoneName, string>> = run
    ? { hips: 'pelvis', spine: 'spine_01', chest: 'spine_02', upperChest: 'spine_03', neck: 'neck_01', head: 'Head' }
    : { hips: 'hips', spine: 'spine', chest: 'spine1', upperChest: 'chest', neck: 'neck', head: 'head' }
  for (const [side, suffix] of [['left', 'L'], ['right', 'R']] as const) {
    const limbs = {
      Shoulder: run ? 'clavicle' : 'shoulder', UpperArm: 'upperarm',
      LowerArm: run ? 'lowerarm' : 'forearm', Hand: 'hand',
      UpperLeg: 'thigh', LowerLeg: 'calf', Foot: 'foot', Toes: run ? 'ball' : 'toe',
    }
    for (const [target, source] of Object.entries(limbs)) {
      map[`${side}${target}` as VRMHumanBoneName] = `${source}_${run ? suffix.toLowerCase() : suffix}`
    }
  }
  return map
}

type Motion = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land'

const jumpClips = { jump: 'Jump_Start', fall: 'Jump_Loop', land: 'Jump_Land' } as const

export type Traveler = {
  vrm: VRM
  idle: THREE.AnimationClip
  walk: THREE.AnimationClip
  run: THREE.AnimationClip
  jump: THREE.AnimationClip
  fall: THREE.AnimationClip
  land: THREE.AnimationClip
  strideSpeed: number
  runStrideSpeed: number
}

function retarget(vrm: VRM, source: THREE.Group, clips: THREE.AnimationClip[], run = false) {
  const boneMap = createBoneMap(run)
  vrm.humanoid.resetNormalizedPose()
  vrm.humanoid.update()
  const rig = vrm.humanoid.normalizedHumanBonesRoot
  const sourceMixer = new THREE.AnimationMixer(source)
  const bones = new Map<THREE.Object3D, { from: THREE.Object3D; basis: THREE.Quaternion }>()
  for (const [target, name] of Object.entries(boneMap)) {
    const from = source.getObjectByName(name)
    const to = vrm.humanoid.getNormalizedBoneNode(target as VRMHumanBoneName)
    if (!from || !to) continue
    bones.set(to, { from, basis: from.getWorldQuaternion(new THREE.Quaternion()).invert() })
  }

  // Align the target rest limb direction to the source rest direction before
  // transferring movement. The source rests in an A-pose and the VRM in a T-pose.
  rig.traverse(to => {
    const bone = bones.get(to)
    const child = to.children.find(node => bones.has(node))
    if (!bone || !child) return
    const sourceDirection = bones.get(child)!.from.getWorldPosition(new THREE.Vector3())
      .sub(bone.from.getWorldPosition(new THREE.Vector3())).normalize()
    const targetDirection = child.position.clone().normalize()
    bone.basis.multiply(new THREE.Quaternion().setFromUnitVectors(targetDirection, sourceDirection))
  })

  // Align the palm as a plane so wrist roll is preserved across the rigs.
  // The VRM keeps its native finger pose.
  for (const [side, suffix] of [['left', 'L'], ['right', 'R']] as const) {
    const hand = vrm.humanoid.getNormalizedBoneNode(`${side}Hand`)!
    const bone = bones.get(hand)!
    const sourcePosition = (name: string) => source.getObjectByName(`${name}_01_${run ? suffix.toLowerCase() : suffix}`)!.getWorldPosition(new THREE.Vector3())
    const targetPosition = (name: 'Middle' | 'Index' | 'Little') =>
      vrm.humanoid.getNormalizedBoneNode(`${side}${name}Proximal`)!.getWorldPosition(new THREE.Vector3())
    const sourceForward = sourcePosition('middle').sub(bone.from.getWorldPosition(new THREE.Vector3()))
    const sourceAcross = sourcePosition('index').sub(sourcePosition('pinky'))
    const targetForward = targetPosition('Middle').sub(hand.getWorldPosition(new THREE.Vector3()))
    const targetAcross = targetPosition('Index').sub(targetPosition('Little'))
    const palmBasis = (forward: THREE.Vector3, across: THREE.Vector3) => {
      forward.normalize()
      const normal = new THREE.Vector3().crossVectors(forward, across).normalize()
      across.crossVectors(normal, forward)
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(forward, across, normal))
    }
    bone.basis.multiply(palmBasis(sourceForward, sourceAcross)).multiply(palmBasis(targetForward, targetAcross).invert())
  }

  const hips = vrm.humanoid.getNormalizedBoneNode('hips')!
  const hipsRest = hips.position.clone()
  const feet = ['leftFoot', 'rightFoot'].map(name => vrm.humanoid.getRawBoneNode(name as VRMHumanBoneName)!)
  // Cache bind-space vertices and shared bone products for the shoe samples.
  // Animated morph targets still use Three's full vertex path.
  const shoes: {mesh:THREE.SkinnedMesh; indices:number[]; update:()=>void; sample:(i:number,v:THREE.Vector3)=>void}[] = []
  vrm.scene.traverse(mesh => {
    if (!(mesh instanceof THREE.SkinnedMesh)) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const indices = new Set<number>()
    const groups = Array.isArray(mesh.material) ? mesh.geometry.groups : [{ start: 0, count: mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count, materialIndex: 0 }]
    for (const group of groups) {
      if (!materials[group.materialIndex ?? 0]?.name.includes('_Shoes_')) continue
      for (let i = group.start; i < group.start + group.count; i++) indices.add(mesh.geometry.index?.getX(i) ?? i)
    }
    if(!indices.size)return
    const attrs=mesh.geometry.attributes
    const bones=new Map<number,THREE.Matrix4>()
    const points=new Map<number,{base:THREE.Vector4; influences:{weight:number;matrix:THREE.Matrix4}[]}>()
    for(const i of indices){
      const base=new THREE.Vector4(attrs.position.getX(i),attrs.position.getY(i),attrs.position.getZ(i),1).applyMatrix4(mesh.bindMatrix)
      const influences=[]
      for(let j=0;j<4;j++){
        const weight=attrs.skinWeight.getComponent(i,j)
        if(!weight)continue
        const id=attrs.skinIndex.getComponent(i,j)
        if(!bones.has(id))bones.set(id,new THREE.Matrix4())
        influences.push({weight,matrix:bones.get(id)!})
      }
      points.set(i,{base,influences})
    }
    const transformed=new THREE.Vector4()
    let morph=false
    shoes.push({mesh,indices:[...indices],update(){
      morph=!!mesh.morphTargetInfluences?.some(v=>v!==0)
      bones.forEach((m,id)=>m.multiplyMatrices(mesh.skeleton.bones[id].matrixWorld,mesh.skeleton.boneInverses[id]))
    },sample(i,v){
      if(morph){mesh.getVertexPosition(i,v);return}
      const point=points.get(i)!
      v.set(0,0,0)
      for(const {matrix,weight} of point.influences){
        transformed.copy(point.base).applyMatrix4(matrix)
        v.x+=transformed.x*weight;v.y+=transformed.y*weight;v.z+=transformed.z*weight
      }
      v.applyMatrix4(mesh.bindMatrixInverse)
    }})
  })
  if (!shoes.length) throw new Error('旅人模型缺少可用於步態校正的鞋底網格。')

  const rotation = new THREE.Quaternion()
  const inverseParent = new THREE.Quaternion()
  const vertex = new THREE.Vector3()
  const footPositions = feet.map(() => new THREE.Vector3())
  const sole = feet.map(() => Infinity)
  const prevZ = [0, 0]

  const sourceHips = source.getObjectByName(boneMap.hips!)!
  const sourceRestHeight = sourceHips.getWorldPosition(new THREE.Vector3()).y
  const sourceFeet = [boneMap.leftFoot, boneMap.rightFoot, boneMap.leftToes, boneMap.rightToes]
    .map(name => source.getObjectByName(name!)!)
  const sourcePoint = new THREE.Vector3()
  const restFootHeights = sourceFeet.map(foot => foot.getWorldPosition(sourcePoint).y)
  const axisX = new THREE.Vector3(1, 0, 0)
  const axisY = new THREE.Vector3(0, 1, 0)
  const axisZ = new THREE.Vector3(0, 0, 1)
  const offset = new THREE.Quaternion()
  const direction = new THREE.Vector3()
  const relaxedPose = (name: Motion, to: THREE.Object3D, world: THREE.Quaternion) => {
    if (name === 'walk' && /_C_(UpperChest|Neck|Head)$/.test(to.name)) {
      const sway = THREE.MathUtils.clamp(sourceHips.getWorldPosition(sourcePoint).x * 1.5, -.035, .035)
      world.premultiply(offset.setFromAxisAngle(axisY, sway))
    }
    const match = to.name.match(/_([LR])_(Shoulder|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot|ToeBase)$/)
    if (!match || name === 'run') return
    const [, side, joint] = match
    const sign = side === 'L' ? 1 : -1
    const radians = THREE.MathUtils.degToRad
    if (joint === 'Shoulder') {
      world.premultiply(offset.setFromAxisAngle(axisZ, radians(sign * 1.5)))
      return
    }
    if (['UpperArm', 'LowerArm', 'Hand'].includes(joint)) {
      const upper = vrm.humanoid.getNormalizedBoneNode(side === 'L' ? 'leftUpperArm' : 'rightUpperArm')!
      const lower = bones.get(upper.children.find(node => bones.has(node))!)!
      const from = bones.get(upper)!.from
      direction.copy(lower.from.getWorldPosition(sourcePoint))
      direction.sub(from.getWorldPosition(sourcePoint))
      // Scale the source swing about its relaxed, near-vertical pose. Apply the
      // same offset to the arm chain so it carries the wrist with the shoulder.
      const swing = Math.atan2(direction.z, -direction.y)
      const elbow = joint === 'UpperArm' ? 0 : radians(name === 'walk' ? 6 : 5)
      world.premultiply(offset.setFromAxisAngle(axisX, -elbow - (name === 'walk' ? swing * .30 : 0)))
      world.premultiply(offset.setFromAxisAngle(axisZ, radians(sign * (name === 'walk' ? 8 : 7))))
    }
    if (name === 'walk' && ['UpperLeg', 'LowerLeg', 'Foot', 'ToeBase'].includes(joint)) {
      const thigh = source.getObjectByName(`thigh_${side}`)!
      const calf = source.getObjectByName(`calf_${side}`)!
      direction.copy(calf.getWorldPosition(sourcePoint))
      direction.sub(thigh.getWorldPosition(sourcePoint))
      world.premultiply(offset.setFromAxisAngle(axisX, -.07 * Math.atan2(direction.z, -direction.y)))
    }
  }

  function convert(name: Motion) {
    const jumpName = name in jumpClips ? jumpClips[name as keyof typeof jumpClips] : undefined
    const clip = clips.find(item => item.name === (jumpName ?? (name === 'run' ? 'Jog_Fwd_Loop' : name)))
    if (!clip || clip.duration <= 0) throw new Error(`Animation source: 缺少 ${name} 動畫。`)
    const action = sourceMixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat, Infinity).play()
    const firstLandPose = new Map<THREE.Object3D, THREE.Quaternion>()
    const duration = name === 'jump' ? .46 : name === 'land' ? .86 : clip.duration
    const frameCount = Math.ceil(duration * 60)
    const times: number[] = []
    const rotations = new Map([...bones.keys()].map(bone => [bone, [] as number[]]))
    const heights: number[] = []
    let strideDistance = 0
    let contactTime = 0

    for (let frame = 0; frame <= frameCount; frame++) {
      const time = frame / frameCount * duration
      times.push(time)
      sourceMixer.setTime(jumpName ? Math.min(time, duration - .0001) : time)
      source.updateMatrixWorld(true)
      hips.position.copy(hipsRest)
      hips.position.x += THREE.MathUtils.clamp(sourceHips.getWorldPosition(sourcePoint).x, -.04, .04)
      const sourceClearance = run ? Math.min(...sourceFeet.map((foot, i) => foot.getWorldPosition(sourcePoint).y - restFootHeights[i])) : 0
      rig.traverse(to => {
        const bone = bones.get(to)
        if (!bone) return
        bone.from.getWorldQuaternion(rotation).multiply(bone.basis)
        relaxedPose(name, to, rotation)
        to.parent!.getWorldQuaternion(inverseParent).invert()
        to.quaternion.copy(rotation.premultiply(inverseParent)).normalize()
        if (name === 'land') {
          if (frame === 0) firstLandPose.set(to, to.quaternion.clone())
          else to.quaternion.slerp(firstLandPose.get(to)!, .38)
        }
        const values = rotations.get(to)!
        const i = values.length - 4
        if (i >= 0 && to.quaternion.dot(rotation.fromArray(values, i)) < 0) {
          to.quaternion.set(-to.quaternion.x, -to.quaternion.y, -to.quaternion.z, -to.quaternion.w)
        }
        values.push(...to.quaternion.toArray())
      })

      // The controller supplies X/Z travel. Keep the lowest posed shoe sole on
      // the ground and derive cadence from how far the planted foot moves back.
      vrm.humanoid.update()
      vrm.scene.updateMatrixWorld(true)
      sole.fill(Infinity)
      feet.forEach((foot, i) => foot.getWorldPosition(footPositions[i]))
      for (const { mesh, indices, update, sample } of shoes) {
        update()
        for (const index of indices) {
          sample(index,vertex)
          vertex.applyMatrix4(mesh.matrixWorld)
          const side = vertex.distanceToSquared(footPositions[0]) < vertex.distanceToSquared(footPositions[1]) ? 0 : 1
          sole[side] = Math.min(sole[side], vertex.y)
        }
      }
      const flight = run ? THREE.MathUtils.clamp((sourceClearance - .03) * .58, 0, .11) : 0
      const groundedHeight = hipsRest.y - Math.min(...sole) + .012
      const airborneHeight = hipsRest.y + (sourceHips.getWorldPosition(sourcePoint).y - sourceRestHeight) * .8
      const jumpBlend = name === 'fall' ? 1 : name === 'jump' ? THREE.MathUtils.smoothstep(time, .08, .19) : 0
      heights.push(hips.position.x, THREE.MathUtils.lerp(groundedHeight, airborneHeight, jumpBlend) + flight, hipsRest.z)
      const planted = sole[0] <= sole[1] ? 0 : 1
      if (frame && (!run || sourceClearance < .085)) {
        strideDistance += Math.max(0, prevZ[planted] - footPositions[planted].z)
        contactTime += clip.duration / frameCount
      }
      footPositions.forEach((position, i) => { prevZ[i] = position.z })
    }

    action.stop()
    const tracks: THREE.KeyframeTrack[] = [...rotations].map(([bone, values]) =>
      new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values))
    tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, heights))
    return { clip: new THREE.AnimationClip(name, duration, tracks), speed: strideDistance / Math.max(contactTime, .01) }
  }

  return convert
}

export async function loadTraveler(sourceLoader: GLTFLoader): Promise<Traveler> {
  const vrmLoader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser))
  const start=performance.now()
  const [gltf,source,runSource,jumpSource]=await Promise.all([
    vrmLoader.loadAsync(travelerAsset.modelUrl),sourceLoader.loadAsync(travelerAsset.animationSourceUrl),
    sourceLoader.loadAsync(travelerAsset.runSourceUrl),sourceLoader.loadAsync(travelerAsset.jumpSourceUrl),
  ])
  performance.measure('saunter:vrm-models',{start})
  const animationStart=performance.now()
  const vrm = gltf.userData.vrm as VRM | undefined
  if (!vrm || vrm.meta.metaVersion !== '1') {
    VRMUtils.deepDispose(gltf.scene)
    throw new Error('旅人模型必須是 VRM 1.0。')
  }

  try {
    const convertWalk = retarget(vrm, source.scene, source.animations)
    let idle: ReturnType<typeof convertWalk>
    let walk: ReturnType<typeof convertWalk>
    try {
      idle = convertWalk('idle')
      walk = convertWalk('walk')
    } finally {
      VRMUtils.deepDispose(source.scene)
    }
    const run = retarget(vrm, runSource.scene, runSource.animations, true)('run')
    const convertJump = retarget(vrm, jumpSource.scene, jumpSource.animations, true)
    const jump = convertJump('jump').clip
    const fall = convertJump('fall').clip
    const land = convertJump('land').clip
    vrm.humanoid.resetNormalizedPose()
    vrm.humanoid.update()
    const height = new THREE.Box3().setFromObject(vrm.scene, true).getSize(new THREE.Vector3()).y
    if (!Number.isFinite(height) || height < .5) throw new Error(`旅人模型高度不正確：${height}`)
    const scale = travelerAsset.targetHeightMeters / height
    vrm.scene.scale.setScalar(scale)
    vrm.scene.name = 'Saunter Traveler VRM'
    vrm.scene.traverse(node => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = true
        node.frustumCulled = false
      }
    })
    performance.measure('saunter:vrm-animation',{start:animationStart})
    return { vrm, idle: idle.clip, walk: walk.clip, run: run.clip, jump, fall, land, strideSpeed: walk.speed * scale, runStrideSpeed: run.speed * scale }
  } catch (error) {
    VRMUtils.deepDispose(vrm.scene)
    throw error
  }
}
