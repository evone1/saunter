// Local traveller profile: one shared source for the top-bar avatar, the user
// menu, the boarding-pass loader and the journal. There is no account system:
// the name lives in localStorage, the avatar (already resized to 256×256) in
// IndexedDB. Nothing here pretends to sync anywhere.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

const NAME_KEY='saunter.profile.v1'
const DB='saunter-profile',STORE='files',AVATAR_KEY='avatar'
export const AVATAR_TYPES=['image/png','image/jpeg','image/webp']
export const AVATAR_MAX_BYTES=8*1024*1024
const AVATAR_SIZE=256
export const DEFAULT_TRAVELER='旅人'

function openDb():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    if(typeof indexedDB==='undefined'){reject(new Error('此瀏覽器不支援 IndexedDB'));return}
    const request=indexedDB.open(DB,1)
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE)}
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
async function idb<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest):Promise<T>{
  const db=await openDb()
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(STORE,mode),request=run(tx.objectStore(STORE))
      tx.oncomplete=()=>resolve(request.result as T)
      tx.onerror=tx.onabort=()=>reject(tx.error??request.error)
    })
  }finally{db.close()}
}

/** Checks type and size, then center-crops and scales the image to 256×256. */
export async function prepareAvatar(file:File):Promise<Blob>{
  if(!AVATAR_TYPES.includes(file.type))throw new Error('請選擇 PNG、JPEG 或 WebP 圖片。')
  if(file.size>AVATAR_MAX_BYTES)throw new Error('圖片超過 8 MB，請換一張較小的圖片。')
  let bitmap:ImageBitmap
  try{bitmap=await createImageBitmap(file)}catch{throw new Error('這張圖片無法讀取，可能已損壞。')}
  try{
    const side=Math.min(bitmap.width,bitmap.height)
    if(!side)throw new Error('這張圖片沒有可用的尺寸。')
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=AVATAR_SIZE
    const context=canvas.getContext('2d')
    if(!context)throw new Error('無法處理這張圖片。')
    context.imageSmoothingQuality='high'
    context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,AVATAR_SIZE,AVATAR_SIZE)
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.88))
      ??await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.88))
    if(!blob)throw new Error('無法處理這張圖片。')
    return blob
  }finally{bitmap.close()}
}

export const useProfileStore=defineStore('profile',()=>{
  const name=ref('')
  const avatarUrl=ref('')
  const ready=ref(false)

  try{const saved=JSON.parse(localStorage.getItem(NAME_KEY)||'{}');if(typeof saved.name==='string')name.value=saved.name.slice(0,24)}catch{/* keep default */}

  const displayName=computed(()=>name.value.trim()||DEFAULT_TRAVELER)
  /** Initial shown without an avatar: the custom name's first character, else the brand "S". */
  const initial=computed(()=>name.value.trim()?Array.from(name.value.trim())[0].toUpperCase():'S')

  function setAvatarBlob(blob:Blob|null){
    if(avatarUrl.value)URL.revokeObjectURL(avatarUrl.value)
    avatarUrl.value=blob?URL.createObjectURL(blob):''
  }
  async function load(){
    try{const blob=await idb<Blob|undefined>('readonly',store=>store.get(AVATAR_KEY));if(blob instanceof Blob)setAvatarBlob(blob)}
    catch(error){console.warn('[Saunter] profile avatar unavailable',error)}
    finally{ready.value=true}
  }
  /** Saves both fields; `avatar` undefined keeps the current one, null removes it. */
  async function save(next:{name:string;avatar?:Blob|null}){
    const clean=next.name.trim().slice(0,24)
    if(next.avatar!==undefined){
      if(next.avatar)await idb('readwrite',store=>store.put(next.avatar,AVATAR_KEY))
      else await idb('readwrite',store=>store.delete(AVATAR_KEY))
      setAvatarBlob(next.avatar)
    }
    name.value=clean
    localStorage.setItem(NAME_KEY,JSON.stringify({name:clean}))
  }
  void load()
  return {name,avatarUrl,ready,displayName,initial,save,hasAvatar:computed(()=>!!avatarUrl.value)}
})
