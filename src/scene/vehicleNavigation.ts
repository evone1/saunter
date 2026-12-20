// Claude 6164453, PositionUpdate v1. The host owns the pausable session clock.
// No graph import until the navigation branch is integrated.
type Motion={east:number;north:number;headingRad:number;speedMps:number;mode:string}
export function navigationSample(state:Motion,sceneOrigin:readonly number[],timeMs:number){
 const {mode,east,north,headingRad,speedMps}=state
 if(mode!=='walk'&&mode!=='scooter')throw Error('Unknown travel mode')
 const position:[number,number]=[sceneOrigin[0]+east,sceneOrigin[1]+north]
 if(![...position,timeMs,headingRad,speedMps].every(Number.isFinite)||timeMs<0)throw Error('Invalid position update')
 const headingDeg=((headingRad*180/Math.PI+(speedMps<0?180:0))%360+360)%360
 return {mode:mode as 'walk'|'scooter',update:{position,headingDeg,timeMs}}
}
