type Source={status:string;source:string|null;license:string|null;fallback:string|null}
export type MaterialAsset=Source&{baseColor:string;runtimeBaseColor?:string;normal?:string;roughness?:string;coverageMeters:number;coverageMetersY?:number;normalEnabled?:boolean;roughnessEnabled?:boolean;roughnessValue?:number}
export type AtlasCell={label:string;mode:'glazing'|'panel'|'framed-insert';sourceAspect:number;uv:[number,number,number,number]}
export type FacadeAtlas=Source&{path:string;runtimePath?:string;cells:Record<string,AtlasCell>}
export type VegetationAtlas=Source&{path:string;runtimePath:string;cells:Record<string,{
  uv:[number,number,number,number];pivot:[number,number];aspect:number;direction:string}>}
export type ModelAsset=Source&{path:string;category:string;nominalHeightMeters:number;forward:string;pivot:string;material:string;collision:string;
  lod?:{visibleDistanceMeters:number}; proceduralPalette?:string;waterlineMeters?:number}
export type BuildingOverride={assetId?:string;appearancePath?:string;headingDegrees?:number;offsetMeters?:[number,number,number];scale?:number;reference?:string;license?:string}
type ImageAsset=Source&{path:string;projection?:'equirectangular'|'cloud-band'}
export type EnvironmentManifest={
  schemaVersion:1; materials:Record<string,MaterialAsset>; sky:ImageAsset;
  cards:Record<string,ImageAsset>; models:Record<string,ModelAsset>;
  buildingOverrides:Record<string,BuildingOverride>;
  atlases?:Partial<Record<'window-atlas'|'door-storefront-atlas',FacadeAtlas>>;
  vegetationAtlases?:Record<string,VegetationAtlas>;
  wallWeathering?:Source&{path:string;runtimePath:string;cells:Record<string,{uv:[number,number,number,number]}>};
  roadDetail?:Source&{path:string;runtimePath:string;cells:Record<string,{uv:[number,number,number,number]}>};
  regionPlacements?:Record<string,import('./geography').ScenePlacement[]>;
}

let request:Promise<EnvironmentManifest|undefined>|undefined
export function loadEnvironmentManifest(){
  request??=fetch('/assets/environment/manifest.json').then(async response=>{
    if(!response.ok)throw Error(`Environment manifest HTTP ${response.status}`)
    const manifest=await response.json() as EnvironmentManifest
    if(manifest.schemaVersion!==1||!manifest.materials||!manifest.sky||!manifest.models||!manifest.buildingOverrides)
      throw Error('Invalid environment manifest')
    return manifest
  }).catch(error=>{console.warn('Using bundled environment defaults',error);return undefined})
  return request
}

export const isApprovedAsset=(asset:Source|undefined)=>asset?.status==='ready'&&!!asset.source&&!!asset.license
