import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three'

export const paintedCoast = {
  id:'painted-coast-v1',
  sky:'/assets/materials/summer-sky.jpg',
  sunlight:'#fff5e8',
  shade:'#879ab9',
  skyLight:'#ebf3ff',
  sunIntensity:2.28,
  fillIntensity:1.08,
  sunOffset:[-38,43,27] as readonly [number,number,number],
  shadowSize:2048,
  shadowExtent:36,
  shadowBias:-.00017,
  shadowNormalBias:.035,
  exposure:.97,
  toneMapping:ACESFilmicToneMapping,
  outputColorSpace:SRGBColorSpace,
  renderVariant:'a' as 'a'|'b'|'c',
  groundTint:'#ffffff',
  meadowTint:'#ffffff',
  contact:{color:'#4c5360',opacity:1},
  waterHighlights:1,
  waterSkyReflection:0,
  shadowType:PCFShadowMap,
  deepWater:'#205d91',
  shallowWater:'#62cbb9',
  horizon:'#b9d7e8',
  zenith:'#4c8fce',
  waveSpeed:[.054,-.026] as const,
  foamWidth:8.5,
  waterHaze:[470,1570] as readonly [number,number],
  fog:{overview:[3500,6500] as readonly [number,number],walk:[290,1300] as readonly [number,number]},
  walls:['plaster','tile','tile','brick','metal'],
  roofs:['metal','metal','concrete'],
  terrain:{grass:'grass',rock:'rock',soil:'soil',sand:'sand'},
  vegetation:{tree:'island-tree',shrub:'coastal-shrub',groundcover:'sorrel',palm:'palm',flower:'wildflower',planter:'planter'},
  detail:{architecture:210,tree:225,groundcover:85,prop:155},
  cards:{cell:44,near:58,far:102,maxPerCell:58,shoulderMax:5.4,
    heights:[[.29,.88],[.42,.98],[.22,.43]] as const},
}

export const regionArtProfiles:Record<string,typeof paintedCoast>={'liu-qiu':paintedCoast}
export const getArtProfile=(regionId:string)=>regionArtProfiles[regionId]??paintedCoast

export const meadowQuality={
  performance:{density:5,ranges:[12,25,43] as const,cap:145,crown:1,palmExtra:0},
  balanced:{density:8,ranges:[16,32,57] as const,cap:225,crown:2,palmExtra:2},
  high:{density:12,ranges:[19,42,70] as const,cap:360,crown:4,palmExtra:4},
}
export type MeadowQuality={density:number;ranges:readonly [number,number,number];cap:number;crown:number;palmExtra:number}

/** Only geographic exploration consumes these profiles. A preserves the Phase 03D baseline. */
export function getExplorationArtProfile(regionId:string, street:boolean, search:string){
  const core=getArtProfile(regionId)
  const baseline=street?{...core,sunlight:'#fff4e4',shade:'#8a9dbd',skyLight:'#eff4ff',fillIntensity:1.12,
    shadowSize:1536,fog:{...core.fog,walk:[175,900] as const}}:core
  const options=new URLSearchParams(search)
  const variant=options.get('art')
  if(variant==='a')return baseline
  return {
    ...baseline,id:variant==='c'?'painted-coast-soft':'painted-coast-natural',
    renderVariant:(variant==='c'?'c':'b') as typeof core.renderVariant,
    sunlight:'#fff8ec',skyLight:'#edf5ff',shade:'#8296b6',
    sunIntensity:2.06,fillIntensity:1.17,sunOffset:[-40,42,26] as const,exposure:.95,
    shadowExtent:baseline.shadowExtent,shadowSize:options.get('art-quality')==='balanced'?1024:baseline.shadowSize,
    shadowNormalBias:.029,groundTint:'#e1eddc',meadowTint:'#e2eddf',
    contact:{color:'#434e63',opacity:1.10},
    deepWater:'#215c86',shallowWater:'#78c6b6',horizon:'#c1d9e6',zenith:'#538fc7',
    waterHighlights:.64,waterSkyReflection:.23,waterHaze:[410,1520] as const,
    fog:{...core.fog,walk:street?[160,890] as const:[240,1200] as const},
  }
}
