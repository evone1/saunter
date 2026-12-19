// Traveller profile (旅人名稱 + 頭貼): one shared source for the top-bar avatar,
// the user menu, the boarding-pass loader and the journal. Scoped like the
// exploration record (stores/travelState.ts):
//   guest     – this tab's sessionStorage only (the avatar as a small data URL)
//   signed in – the account profile on the server (GET/PATCH /api/me/profile,
//               PUT/DELETE /api/me/avatar); the avatar is fetched into an
//               object URL that is revoked when the account changes.
// The pre-account profile in localStorage "saunter.profile.v1" and IndexedDB
// "saunter-profile" is neither read nor deleted.
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { api, apiUrl, uploadForm } from '../services/api'
import { useAuthStore } from './auth'

const GUEST_KEY='saunter.guest.profile.v1'
export const AVATAR_TYPES=['image/png','image/jpeg','image/webp']
export const AVATAR_MAX_BYTES=8*1024*1024
const AVATAR_SIZE=256
export const DEFAULT_TRAVELER='旅人'
type RemoteProfile={travelerName:string;avatarUrl:string|null}

const blobToDataUrl=(blob:Blob)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})
function readGuest():{name:string;avatar:string}{
  try{const saved=JSON.parse(sessionStorage.getItem(GUEST_KEY)||'{}');return{name:typeof saved.name==='string'?saved.name.slice(0,24):'',avatar:typeof saved.avatar==='string'&&saved.avatar.startsWith('data:image/')?saved.avatar:''}}
  catch{return{name:'',avatar:''}}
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
  const auth=useAuthStore()
  const name=ref('')
  const avatarUrl=ref('')
  const ready=ref(false)
  let objectUrl='',token=0

  const fallbackName=computed(()=>auth.user?.displayName||DEFAULT_TRAVELER)
  const displayName=computed(()=>name.value.trim()||fallbackName.value)
  /** Initial shown without an avatar: the name's first character, else the brand "S". */
  const initial=computed(()=>{const text=name.value.trim()||auth.user?.displayName||'';return text?Array.from(text)[0].toUpperCase():'S'})

  function setAvatar(url:string,isObjectUrl=false){
    if(objectUrl)URL.revokeObjectURL(objectUrl)
    objectUrl=isObjectUrl?url:''
    avatarUrl.value=url
  }
  async function fetchAvatar(url:string|null,current:number){
    if(!url){setAvatar('');return}
    const res=await fetch(apiUrl(url),{credentials:'include',cache:'no-store'})
    if(!res.ok)throw new Error(`avatar ${res.status}`)
    const blob=await res.blob()
    if(current===token)setAvatar(URL.createObjectURL(blob),true)
  }
  async function load(scope:string){
    const current=++token
    name.value='';setAvatar('');ready.value=false
    if(scope==='pending')return
    if(scope==='guest'){const guest=readGuest();name.value=guest.name;setAvatar(guest.avatar);ready.value=true;return}
    try{
      const remote=await api<RemoteProfile>('/api/me/profile')
      if(current!==token)return
      name.value=remote.travelerName
      await fetchAvatar(remote.avatarUrl,current)
    }catch(error){console.warn('[Saunter] account profile unavailable',error)}
    finally{if(current===token)ready.value=true}
  }
  /** Saves both fields; `avatar` undefined keeps the current one, null removes it. */
  async function save(next:{name:string;avatar?:Blob|null}){
    const clean=next.name.trim().slice(0,24)
    if(!auth.user){
      const guest=readGuest()
      const avatar=next.avatar===undefined?guest.avatar:next.avatar?await blobToDataUrl(next.avatar):''
      sessionStorage.setItem(GUEST_KEY,JSON.stringify({name:clean,avatar}))
      name.value=clean;setAvatar(avatar)
      return
    }
    const current=token
    let remote=await api<RemoteProfile>('/api/me/profile',{method:'PATCH',json:{travelerName:clean}})
    if(next.avatar){const form=new FormData();form.append('file',next.avatar,'avatar.webp');remote=await uploadForm<RemoteProfile>('/api/me/avatar',form,{method:'PUT'})}
    else if(next.avatar===null)remote=await api<RemoteProfile>('/api/me/avatar',{method:'DELETE'})
    if(current!==token)return
    name.value=remote.travelerName
    if(next.avatar!==undefined)await fetchAvatar(remote.avatarUrl,current)
  }
  watch(()=>auth.ready?(auth.user?.id??'guest'):'pending',scope=>{void load(scope)},{immediate:true})
  return {name,avatarUrl,ready,displayName,initial,save,signedIn:computed(()=>!!auth.user),hasAvatar:computed(()=>!!avatarUrl.value)}
})
