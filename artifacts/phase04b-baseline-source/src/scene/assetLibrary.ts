export const sceneAssets = {
  'coastal-shrub': {url:'/assets/models/shrub_02/saunter-shrub.glb',type:'vegetation',styleTags:['subtropical'],license:'CC0-1.0',author:'Rico Cilliers',source:'https://polyhaven.com/a/shrub_02'},
  'island-tree': {url:'/assets/models/island-tree/saunter-tree.glb',type:'vegetation',styleTags:['subtropical','wind-shaped'],license:'CC0-1.0',author:'Rob Tuytel; Rico Cilliers',source:'https://polyhaven.com/a/island_tree_01'},
  sorrel: {url:'/assets/models/shrub_sorrel_01/shrub_sorrel_01.gltf',type:'vegetation',styleTags:['groundcover'],license:'CC0-1.0',author:'Rico Cilliers',source:'https://polyhaven.com/a/shrub_sorrel_01'},
  'shore-boulder': {url:'/assets/models/namaqualand_boulder_02/saunter-coast.glb',type:'rock',styleTags:['weathered'],license:'CC0-1.0',author:'Greg Zaal; Rico Cilliers',source:'https://polyhaven.com/a/namaqualand_boulder_02'},
  'street-lamp': {url:'/assets/models/street_lamp_01/saunter-lamp.glb',type:'prop',styleTags:['streetscape'],license:'CC0-1.0',author:'Josh Dean',source:'https://polyhaven.com/a/street_lamp_01'},
} as const
export type SceneAssetId=keyof typeof sceneAssets
