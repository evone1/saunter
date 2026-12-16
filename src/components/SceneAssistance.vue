<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SceneMode } from '../types'
import ControlGlyph, { type GlyphKind } from './ControlGlyph.vue'

const props=defineProps<{mode:SceneMode;gridView:'overview'|'walk'}>()
const emit=defineEmits<{ engage: [] }>()
type Panel='help'|'sources'
type Credit={ label:string; url:string }

const helpButton=ref<HTMLButtonElement>()
const sourcesButton=ref<HTMLButtonElement>()
const root=ref<HTMLElement>()
const open=ref<Panel|null>(null)
const osm={label:'© OpenStreetMap contributors',url:'https://www.openstreetmap.org/copyright'}
const tiles={label:'© OpenMapTiles',url:'https://www.openmaptiles.org/'}
const terrain=[
  {label:'AWS Terrain Tiles / Mapzen',url:'https://registry.opendata.aws/terrain-tiles/'},
  {label:'SRTM / GMTED2010 高程資料由 USGS 提供',url:'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'},
]
const tourism=[
  {label:'交通部觀光署',url:'https://www.taiwan.net.tw/'},
  {label:'大鵬灣國家風景區管理處',url:'https://www.dbnsa.gov.tw/zh-tw/attraction/AttractionAreaPage?a=142'},
]

const credits=computed<{ title:string; links:Credit[] }[]>(()=>{
  if(props.mode==='island')return [
    {title:'地圖渲染',links:[{label:'MapLibre',url:'https://maplibre.org/'}]},
    {title:'地圖與地理資料',links:[osm]},
    {title:'地圖圖磚',links:[{label:'OpenFreeMap',url:'https://openfreemap.org/'},tiles]},
    {title:'地形與高程',links:[terrain[0],{...terrain[1],label:'USGS (SRTM / GMTED2010) · NOAA/NCEI (ETOPO1)'}]},
  ]
  if(props.mode==='grid')return [
    {title:'地圖與地理資料',links:[osm]},
    {title:'地形與高程',links:terrain},
  ]
  if(props.mode==='street')return [{title:'景點資料參考',links:tourism}]
  return [{title:'地球輪廓與國界',links:[{label:'Natural Earth',url:'https://www.naturalearthdata.com/about/terms-of-use/'}]}]
})

// Only inputs the code actually handles (travelerInput.ts, SceneCanvas.vue,
// MapLibre defaults). Each row: glyph, short input name, what it does.
const controls=computed<[GlyphKind,string,string][]>(()=>{
  if(props.mode==='world')return [
    ['mouse-left-rotate','滑鼠拖曳','旋轉地球'],['mouse-wheel','滑鼠滾輪','縮放'],['mouse-left-click','單擊地球','選取國家或地區'],['control-rail','右側控制按鈕','縮放、旋轉或重設視角'],
  ]
  if(props.mode==='island')return [
    ['mouse-left-drag','滑鼠拖曳','移動地圖'],['mouse-wheel','滑鼠滾輪','縮放'],['mouse-right-drag','右鍵拖曳','調整俯仰與方位'],
    ['mouse-left-click','單擊拼圖','選取區域'],['mouse-left-double','雙擊拼圖','進入 3D 探索'],['postcard','點擊明信片地名','進入 3D 探索'],
    ['control-rail','右側控制按鈕','縮放、旋轉或重設視角'],
  ]
  if(props.mode==='grid'&&props.gridView==='overview')return [
    ['mouse-left-rotate','滑鼠拖曳','旋轉與調整俯仰'],['mouse-wheel','滑鼠滾輪','縮放'],['control-rail','右側控制按鈕','縮放、旋轉或重設視角'],
  ]
  return [
    ['keys-wasd','W A S D','角色移動'],['keys-arrows','方向鍵','角色移動'],['keys-double-arrow','連按兩下方向','跑步'],['key-space','Space','跳躍'],
    ['mouse-left-rotate','滑鼠拖曳','轉向與調整俯仰'],['mouse-wheel','滑鼠滾輪','縮放'],
    ['key-e','E','查看附近景點'],
  ]
})

function close(){
  open.value=null
}

// Phase 04A: the detailed sources panel starts closed; the compact
// attribution line next to the buttons stays visible at all times.
watch(()=>[props.mode,props.gridView] as const,close)

function toggle(panel:Panel){
  const next=open.value===panel?null:panel
  close()
  open.value=next
  emit('engage')
}

function outside(event:PointerEvent){
  if(!root.value?.contains(event.target as Node))close()
}

function escape(event:KeyboardEvent){
  if(event.key!=='Escape'||!open.value)return
  const button=open.value==='help'?helpButton.value:sourcesButton.value
  const restoreFocus=root.value?.contains(document.activeElement)
  close()
  if(restoreFocus)button?.focus()
}

onMounted(()=>{
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',escape,true)
})
onBeforeUnmount(()=>{
  close()
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('keydown',escape,true)
})
</script>

<template>
  <aside ref="root" class="scene-assistance" aria-label="地圖輔助資訊"
    @pointerdown.stop @dblclick.stop @wheel.stop @keydown.stop @focusin="emit('engage')">
    <span v-if="(mode==='island'||mode==='grid')&&open!=='sources'" class="assistance-tile-credit assistance-credit-compact">
      <a v-if="mode==='island'" :href="tiles.url" target="_blank" rel="noopener noreferrer">{{tiles.label}}</a>
      <a :href="osm.url" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
    </span>
    <div class="assistance-buttons">
      <button ref="helpButton" type="button" title="操作說明" aria-label="操作說明" aria-controls="scene-help-panel" :aria-expanded="open==='help'" @click="toggle('help')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M6.5 10h1m3 0h1m3 0h1m3 0h.25M6.5 13.5h1m3 0h6.5"/></svg>
      </button>
      <button ref="sourcesButton" type="button" title="資料來源" aria-label="資料來源" aria-controls="scene-sources-panel" :aria-expanded="open==='sources'" @click="toggle('sources')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25"/><path d="M12 11.5v4.5m0-8h.01"/></svg>
      </button>
    </div>
    <Transition name="quiet-panel" mode="out-in">
      <section v-if="open==='help'" id="scene-help-panel" key="help" class="assistance-panel is-help" aria-labelledby="scene-help-title">
        <h2 id="scene-help-title">操作說明</h2>
        <dl class="assistance-controls">
          <div v-for="[glyph,input,action] in controls" :key="input">
            <dt><ControlGlyph :kind="glyph"/><span class="control-name">{{input}}</span></dt>
            <dd>{{action}}</dd>
          </div>
        </dl>
      </section>
      <section v-else-if="open==='sources'" id="scene-sources-panel" key="sources" class="assistance-panel" aria-labelledby="scene-sources-title">
        <h2 id="scene-sources-title">資料來源</h2>
        <dl class="assistance-credits">
          <div v-for="group in credits" :key="group.title">
            <dt>{{group.title}}</dt>
            <dd v-for="link in group.links" :key="link.url"><a :href="link.url" target="_blank" rel="noopener noreferrer">{{link.label}}</a></dd>
          </div>
        </dl>
      </section>
    </Transition>
  </aside>
</template>

<style scoped>
.scene-assistance{
  position:fixed;right:var(--scene-assist-inset);bottom:var(--scene-assist-bottom);z-index:5;color:#465b50
}
.assistance-buttons{display:flex;gap:var(--scene-assist-gap)}
.assistance-buttons button{
  display:grid;place-items:center;width:var(--scene-assist-size);height:var(--scene-assist-size);padding:0;border-radius:50%;
  border:1px solid #82948c75;background:#faf8ef;color:#4f685c;box-shadow:0 3px 10px #273e3518;
  transition:background-color .2s ease-out,color .2s ease-out,transform .2s ease-out
}
.assistance-buttons button:hover,.assistance-buttons button[aria-expanded="true"]{background:#e4eee7;color:#214e62}
.assistance-buttons button:active{transform:scale(.94)}
.assistance-buttons svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.assistance-panel{
  --panel-offset:calc(var(--scene-assist-size) + 12px);
  position:absolute;right:0;bottom:var(--panel-offset);width:min(310px,calc(100vw - var(--scene-assist-inset) - 12px));
  max-height:min(440px,calc(100dvh - var(--scene-assist-bottom) - var(--panel-offset) - 12px));
  overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;padding:14px 16px;background:#faf8ef;border:1px solid #d2d9cf;
  border-radius:12px;box-shadow:0 8px 24px #273e351c;
}
.assistance-panel h2{font:500 16px var(--serif);margin:0 0 8px}
.assistance-panel dl{margin:0;font-size:12px;line-height:1.55}
.assistance-panel dl>div{border-top:1px solid #576f5c26;padding:6px 0}
.assistance-panel dl>div:last-child{padding-bottom:0}
.assistance-panel dd{margin:0;color:#576d61}
.assistance-controls>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.88fr);gap:8px;align-items:baseline}
.assistance-controls kbd{font:inherit;font-size:11px;border:1px solid #bac9be;border-radius:4px;background:#f1f3eb;padding:0 4px}
.assistance-credits dt{font-size:11px;color:#65776b}
.assistance-credits a{color:inherit;text-underline-offset:2px}
.assistance-credits a:hover{color:#214e62}
.assistance-tile-credit{
  position:absolute;right:calc(100% + 10px);top:50%;transform:translateY(-50%);white-space:nowrap;
  color:#354e45;font-size:10px;text-underline-offset:2px;text-shadow:0 0 4px #f8f7ef,0 0 8px #f8f7ef;
}
.scene-assistance a:focus-visible{outline:2px solid #527d71;outline-offset:2px;border-radius:2px}
.quiet-panel-enter-active,.quiet-panel-leave-active{transition:opacity .2s ease-out,transform .2s ease-out}
.quiet-panel-enter-from,.quiet-panel-leave-to{opacity:0;transform:translateY(5px)}
.quiet-panel-leave-active{pointer-events:none}
@media(prefers-reduced-motion:reduce){
  .quiet-panel-enter-active,.quiet-panel-leave-active,.assistance-buttons button{transition:none}
  .quiet-panel-enter-from,.quiet-panel-leave-to,.assistance-buttons button:active{transform:none}
}
</style>
