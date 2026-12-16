import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
const policy=stripTypeScriptTypes(fs.readFileSync('src/scene/streaming/policy.ts','utf8'))
const tests=fs.readFileSync('scripts/phase04c/test-chunks.mjs','utf8')
  .replace('./chunk-policy.mjs',url(policy))
  .replaceAll(/from '([.][^']+)'/g,(_,path)=>"from '"+new URL(path,import.meta.url).href+"'")
await import(url(tests))
