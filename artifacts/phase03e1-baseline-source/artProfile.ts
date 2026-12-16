import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three'

export const paintedCoast = {
  id:'painted-coast-v1',
  sky:'/assets/materials/summer-sky.jpg',
  sunlight:'#fff5e8',
  shade:'#879ab9',
  skyLight:'#ebf3ff',
  sunIntensity:2.28,
  fillIntensity:1.08,
  sunOffset:[-38,43,27] as const,
  shadowSize:2048,
  shadowExtent:36,
  shadowBias:-.00017,
  shadowNormalBias:.035,
  exposure:.97,
  toneMapping:ACESFilmicToneMapping,
  outputColorSpace:SRGBColorSpace,
  shadowType:PCFShadowMap,
  deepWater:'#205d91',
  shallowWater:'#62cbb9',
  horizon:'#b9d7e8',
  zenith:'#4c8fce',
  waveSpeed:[.054,-.026] as const,
  foamWidth:8.5,
  waterHaze:[470,1570] as const,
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
