export type SceneMode = 'world' | 'island' | 'street' | 'grid'
export type PoiKind = 'food'|'cafe'|'nature'|'viewpoint'|'heritage'|'shop'|'lodging'|'harbor'|'park'|'other'
export type Poi = { id:string; name:string; category:string; description:string; lat:number; lng:number; isDemo?:boolean; x:number; z:number;
  kind?:PoiKind; regionId?:string; tileId?:string; projected?:[number,number]; address?:string; image?:string; sourceUrl?:string; snapshotDate?:string; tags?:string[] }
export type Note = { poiId:string; content:string; updatedAt:string; destinationId?:string }
export type PoiVisit = { poiId:string; visitedAt:string; destinationId?:string }
export type Itinerary = { id:string; name:string; poiIds:string[]; mode:string; destinationId?:string }
export type SaunterState = {
  schemaVersion:number; visited:string[]; visitedSegments:string[]; poiVisits:PoiVisit[]; completed:string[]; completedGridIds:string[];gridCompletedAt:Record<string,string>;gridRoadVisits:Record<string,Record<string,number>>; favorites:string[]; notes:Note[]; itineraries:Itinerary[]; activeTab:string; lastDestinationId?:string;
  poiDiscovered?:Record<string,string>; poiViewed?:Record<string,string>; poiMarkers?:boolean
}
