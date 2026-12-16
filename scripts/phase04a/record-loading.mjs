// Phase 04A: record the real loading layer with CDP Page.startScreencast and
// save the frames (artifacts/phase04a/loading-frames/). ffmpeg is not installed
// here, so compose-sheets / make-animation turn them into an animated WebP.
import fs from 'node:fs'
import { openTab, BASE, wait, writeJSON } from './cdp.mjs'

const out='artifacts/phase04a/loading-frames'
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true})
const t=await openTab({width:1280,height:800})
await t.navigate(BASE);await t.run(`app.enterIsland();true`);await wait(2500)
const frames=[];let t0=0
t.on('Page.screencastFrame',async p=>{
  const at=Date.now()-t0,file=`${out}/${String(frames.length).padStart(4,'0')}.jpg`
  fs.writeFileSync(file,Buffer.from(p.data,'base64'));frames.push({file,at})
  t.send('Page.screencastFrameAck',{sessionId:p.sessionId}).catch(()=>{})
})
t0=Date.now()
await t.send('Page.startScreencast',{format:'jpeg',quality:80,maxWidth:1280,maxHeight:800,everyNthFrame:1})
await t.run(`app.enterGridById('3826-E184000-N2469000');true`)
await t.until(`app.sceneCanvas.loadView.status==='ready'&&!document.querySelector('.scene-loading')`,120000,100)
await wait(1500)
await t.send('Page.stopScreencast')
const marks=await t.run('window.__saunterLoad')
writeJSON(`${out}/frames.json`,{tile:'3826-E184000-N2469000',viewport:'1280x800',frames,marks})
console.log('frames',frames.length,'span ms',frames.at(-1)?.at)
await t.close()
