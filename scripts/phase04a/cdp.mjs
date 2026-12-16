// Minimal Chrome DevTools Protocol helper shared by the Phase 04A scripts.
// Uses Node's built-in WebSocket, matching the earlier phase scripts.
import fs from 'node:fs'

export const BASE=process.env.SAUNTER_DEV_URL??'http://127.0.0.1:5190/'
export const PORT=process.env.SAUNTER_CDP_PORT??'9310'
export const wait=ms=>new Promise(r=>setTimeout(r,ms))

export async function openTab({width=1440,height=900,url}={}){
  const tab=await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'})).json()
  const ws=new WebSocket(tab.webSocketDebuggerUrl)
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
  const pending=new Map(),listeners=new Map(),errors=[]
  let id=0
  ws.onmessage=({data})=>{
    const m=JSON.parse(data)
    if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p)m.error?p[1](Object.assign(Error(m.error.message),m.error)):p[0](m.result);return}
    if(m.method==='Runtime.exceptionThrown')errors.push({type:'exception',text:m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text})
    else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push({type:'console.error',text:m.params.args?.map(a=>a.value??a.description).join(' ')})
    else if(m.method==='Network.loadingFailed'&&!m.params.canceled)errors.push({type:'network',text:`${m.params.errorText} ${m.params.type}`})
    for(const fn of listeners.get(m.method)??[])fn(m.params)
  }
  const send=(method,params={})=>new Promise((r,j)=>{pending.set(++id,[r,j]);ws.send(JSON.stringify({id,method,params}))})
  const on=(method,fn)=>{if(!listeners.has(method))listeners.set(method,[]);listeners.get(method).push(fn)}
  const run=async expression=>{
    const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text)
    return r.result.value
  }
  const until=async(expr,timeout=60000,step=150)=>{
    const end=Date.now()+timeout
    while(Date.now()<end){const v=await run(expr).catch(()=>undefined);if(v)return v;await wait(step)}
    throw Error('Timeout '+expr)
  }
  const size=(w,h,mobile=false,touch=false)=>Promise.all([
    send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile}),
    send('Emulation.setTouchEmulationEnabled',{enabled:touch}),
  ])
  const capture=async(file,clip)=>{
    const r=await send('Page.captureScreenshot',{format:file.endsWith('.jpg')?'jpeg':'png',quality:file.endsWith('.jpg')?88:undefined,...(clip?{clip:{...clip,scale:1}}:{})})
    fs.mkdirSync(file.replace(/[\\/][^\\/]+$/,''),{recursive:true})
    fs.writeFileSync(file,Buffer.from(r.data,'base64'))
    return file
  }
  const rect=sel=>run(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})()`)
  const mouse=(type,x,y,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1,...extra})
  const hover=async sel=>{const r=await rect(sel);if(!r)throw Error('No element '+sel);const x=r.x+r.width/2,y=r.y+r.height/2;await mouse('mouseMoved',x,y,{button:'none'});return r}
  const clickAt=async(x,y,count=1)=>{await mouse('mouseMoved',x,y,{button:'none'});await mouse('mousePressed',x,y,{clickCount:count});await mouse('mouseReleased',x,y,{clickCount:count})}
  const click=async sel=>{const r=await rect(sel);if(!r)throw Error('No element '+sel);await clickAt(r.x+r.width/2,r.y+r.height/2);return r}
  const key=async(keyName,code=keyName,text)=>{
    const keyCode={Enter:13,Escape:27,Tab:9,' ':32}[keyName]??(keyName.length===1?keyName.toUpperCase().charCodeAt(0):0)
    await send('Input.dispatchKeyEvent',{type:text?'keyDown':'rawKeyDown',key:keyName,code,windowsVirtualKeyCode:keyCode,text})
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:keyName,code,windowsVirtualKeyCode:keyCode})
  }
  const type=async text=>send('Input.insertText',{text})
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable')
  await size(width,height)
  if(url)await navigate(url)
  async function navigate(target=BASE){
    await send('Page.navigate',{url:target})
    await until('document.readyState==="complete"&&!!document.querySelector("#app")?.__vue_app__',60000)
    await run('window.app=document.querySelector("#app").__vue_app__._instance.setupState;window.sc=app.sceneCanvas?.$?.setupState;true')
  }
  const close=async()=>{try{await fetch(`http://127.0.0.1:${PORT}/json/close/${tab.id}`)}catch{}ws.close()}
  return {send,on,run,until,size,capture,rect,hover,click,clickAt,mouse,key,type,navigate,close,errors,tab}
}

export function writeJSON(file,data){fs.mkdirSync(file.replace(/[\\/][^\\/]+$/,''),{recursive:true});fs.writeFileSync(file,JSON.stringify(data,null,2))}
