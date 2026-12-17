// Phase 04B: data types shared by the region/style-driven procedural architecture.
// Region-specific rules live in RegionProfile JSON, never in this generic code.

export type EvidenceKind='gis'|'gis-traced'|'measured'|'photo-checked'|'ai-estimated'|'regional-template'|'data-inferred'|'manual'|'synthetic'|'unknown'
export type Evidence={kind:EvidenceKind;reference?:string}
export type Claim<T>={value:T;evidence:Evidence;confidence?:number;note?:string}
export type Weighted<T>={value:T;weight:number}[]

export type RoofKind='flat-parapet'|'flat-addition'|'gabled-tile'|'hipped-tile'|'shed-metal'|'gabled-metal'|'temple-swallowtail'|'temple-canopy'
export type GroundFloor='residential'|'shop-shutter'|'shop-glazing'|'garage-shutter'|'open'
export type Railing='masonry'|'metal'|'enclosed'

export type TypologySpec={
  label:string; module:'townhouse'|'shed'|'shelter'|'temple'
  storeys:Weighted<number>; roof:Weighted<RoofKind>; wallFinish:Weighted<string>
  arcade:{probability:number;depthM:[number,number];requiresFrontage:boolean;minFrontM:number;fit?:'obb'|'frontage-depth'}
  balcony:{probability:number;depthM:[number,number];railing:Weighted<Railing>}
  groundFloor:Weighted<GroundFloor>
  grilles:number; airConditioners:[number,number]; waterTanks:[number,number]; stairHousing:number
  awning:number; pipes:number; signFrame:number
  temple?:{platformM:number;porticoDepthRatio:number;columnCount:number;wallHeightM:[number,number];ridgeRiseRatio:number;
    eaveOverhangM:number;swallowtailM:[number,number];ornaments:Record<string,number>}
}
export type TypologyRule={typology:string;priority:number;when:{tags?:Record<string,string[]>;poiKinds?:string[];areaM2?:[number,number];
  frontageMaxM?:number;partyWalls?:boolean}}
export type RegionProfile={
  $type?:'RegionProfile'; schemaVersion:1; id:string; label:string; climate:string; biome:string
  evidenceDefault:EvidenceKind; sources:{id:string;kind:string;license:string;note?:string}[]
  storeyHeightM:[number,number]; groundStoreyHeightM:[number,number]
  palettes:Record<string,Weighted<string>>; typologyRules:TypologyRule[]; typologies:Record<string,TypologySpec>
  streetFurniture?:unknown[]; vegetation?:Record<string,string>
}
export type StyleProfile={
  $type?:'StyleProfile'; schemaVersion:1; id:string; version:string; runtimeArtProfile:string
  palette:{maxSaturation:number;wallLightness:[number,number];shadowTint:string;warmLight:string}
  textureSet:string[]; simplification:{minFeatureM:number;ornamentPolicy:'keep'|'simplify'|'card'}
  shading:{groundOcclusion:{strength:number;heightM:number};eaveOcclusion:{strength:number;heightM:number};soffitDarkening:number;
    revealDarkening:number;topLift:number;perBuildingJitter:number;weatherBand:{strength:number;heightM:number}}
  lod:{nearDetailM:number;overviewUsesMassing:boolean}
}

/** One building's generated description. Every field carries its own evidence. */
export type BuildingRecipe={
  $type?:'BuildingRecipe'; schemaVersion:1; geographicFeatureId:string; tileId:string
  regionProfileId:string; styleProfileId:string; seed:number; generator:string
  footprint:Claim<'osm'|'synthetic'>; typology:Claim<string>; module:TypologySpec['module']
  storeys:Claim<number>; groundStoreyHeightM:Claim<number>; storeyHeightM:Claim<number>
  roof:Claim<RoofKind>; frontEdge:Claim<number|null>
  arcade:Claim<{depthM:number}|null>; balconies:Claim<{storeys:number[];depthM:number;railing:Railing}|null>
  groundFloor:Claim<GroundFloor>; grilles:Claim<boolean>; wallFinish:Claim<string>
  palette:Claim<{wall:string;trim:string;plinth:string;door:string;shutter:string;roof:string;awning:string;tank:string;accent?:string}>
  rooftop:Claim<{waterTanks:number;stairHousing:boolean}>
  airConditioners:Claim<number>; awning:Claim<boolean>; pipes:Claim<boolean>; signFrame:Claim<boolean>
  temple?:Claim<{frontEdge:number;platformM:number;wallHeightM:number;porticoDepthM:number;columns:number;swallowtailM:number;
    ornaments:{ridgeFinial:boolean;ridgeDragons:boolean;lanterns:boolean;incenseBurner:boolean;stoneLions:boolean;plaqueFrame:boolean}}>
}
