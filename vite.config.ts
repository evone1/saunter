import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

// Development only: /api is forwarded to the Node backend (npm run server).
// In production the backend serves dist/ itself, so the frontend always uses relative /api URLs.
const apiTarget = process.env.SAUNTER_API_PROXY || 'http://127.0.0.1:5191'

export default defineConfig({
  plugins: [vue(), {
    name:'saunter-local-models',
    apply:'serve',
    configureServer(server){
      // Model cache only. The sibling account DB and uploads stay private.
      server.middlewares.use(async (req,res,next)=>{
        const url=req.url?.split('?')[0]??''
        if(!/^\/\.data\/(?:scooter\/scooter-lod[01]\.glb|tile11\/(?:catalog\.json|[a-f0-9]{64}\.(?:jpg|png|glb)))$/.test(url))return next()
        if(req.method!=='GET'&&req.method!=='HEAD'){res.statusCode=405;res.end();return}
        try{
          const bytes=await readFile(resolve(server.config.root,url.slice(1)))
          res.setHeader('Content-Type',url.endsWith('.json')?'application/json':url.endsWith('.glb')?'model/gltf-binary':url.endsWith('.jpg')?'image/jpeg':'image/png')
          res.setHeader('Content-Length',bytes.length)
          res.end(req.method==='HEAD'?undefined:bytes)
        }catch{res.statusCode=404;res.end()}
      })
    },
  }],
  server: { fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.data/**','**/*.db*']}, proxy: { '/api': { target: apiTarget, changeOrigin: false } } },
  preview: { proxy: { '/api': { target: apiTarget, changeOrigin: false } } },
})
