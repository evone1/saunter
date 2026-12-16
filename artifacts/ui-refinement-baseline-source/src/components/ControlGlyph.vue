<script setup lang="ts">
// Shared input glyphs for every controls guide (globe, puzzle, overview, third person).
// One SVG grid (68 × 46) for all kinds, so the mouse body and the keycaps keep the
// same size whether or not arrows, click marks or "×2" sit around them.
// Colours come from the --glyph-* tokens in styles/phase04a.css.
import { computed } from 'vue'

export type GlyphKind=
  |'mouse-left-drag'|'mouse-left-rotate'|'mouse-wheel'|'mouse-right-drag'
  |'mouse-left-click'|'mouse-left-double'|'postcard'|'control-rail'
  |'keys-wasd'|'keys-arrows'|'keys-double-arrow'|'key-space'|'key-e'|'key-esc'
const props=defineProps<{kind:GlyphKind}>()

type Key={x:number;y:number;w:number;h:number;label?:string;arrow?:'up'|'down'|'left'|'right'}
const K=15,GAP=1.5
// W/↑ on top, A S D / ← ↓ → below, centred in the 68 × 46 box.
const cluster=(labels:[string,string,string,string]|null):Key[]=>{
  const x0=(68-(3*K+2*GAP))/2,y0=(46-(2*K+GAP))/2,row2=y0+K+GAP
  const arrows=['up','left','down','right'] as const
  return [[x0+K+GAP,y0],[x0,row2],[x0+K+GAP,row2],[x0+2*(K+GAP),row2]].map(([x,y],i)=>labels?{x,y,w:K,h:K,label:labels[i]}:{x,y,w:K,h:K,arrow:arrows[i]})
}
const keys=computed<Key[]>(()=>{
  switch(props.kind){
    case 'keys-wasd':return cluster(['W','A','S','D'])
    case 'keys-arrows':case 'keys-double-arrow':return cluster(null)
    case 'key-space':return [{x:9,y:15,w:50,h:16,label:'Space'}]
    case 'key-e':return [{x:25.5,y:14.5,w:17,h:17,label:'E'}]
    case 'key-esc':return [{x:21,y:15,w:26,h:16,label:'Esc'}]
    default:return []
  }
})
const isMouse=computed(()=>props.kind.startsWith('mouse-'))
const hot=computed(()=>props.kind==='mouse-right-drag'?'right':props.kind==='mouse-wheel'?'wheel':'left')
const drag=computed(()=>props.kind==='mouse-left-drag'||props.kind==='mouse-left-rotate'||props.kind==='mouse-right-drag')
const clicks=computed(()=>props.kind==='mouse-left-click'||props.kind==='mouse-left-double')
const times=computed(()=>props.kind==='mouse-left-double'||props.kind==='keys-double-arrow')
// Arrow glyph inside a keycap face, centred on (cx, cy).
function keyArrow(k:Key){
  const cx=k.x+k.w/2,cy=k.y+(k.h-2.6)/2+.6,d=3.4
  const r:Record<string,number>={up:0,right:90,down:180,left:270}
  return {transform:`translate(${cx} ${cy}) rotate(${r[k.arrow!]})`,d:`M0 ${d}V${-d}M${-2.5} ${-d+2.5}L0 ${-d}L2.5 ${-d+2.5}`}
}
</script>

<template>
  <span class="control-glyph" :class="`glyph-${kind}`" aria-hidden="true">
    <svg viewBox="0 0 68 46" class="glyph-svg">
      <template v-if="isMouse">
        <!-- Mouse: body (24–44 × 9–37) is identical for every mouse kind. -->
        <path v-if="hot==='left'" class="g-hot" d="M34 9A10 10 0 0 0 24 19V21.5H34Z"/>
        <path v-else-if="hot==='right'" class="g-hot" d="M34 9A10 10 0 0 1 44 19V21.5H34Z"/>
        <rect class="g-line g-body" x="24" y="9" width="20" height="28" rx="10"/>
        <path class="g-line" d="M24 21.5H44M34 9V12.5M34 18.5V21.5"/>
        <rect class="g-line g-wheel" :class="{'g-hot':hot==='wheel'}" x="32.2" y="12.5" width="3.6" height="6" rx="1.8"/>
        <g v-if="drag" class="g-line g-arrows">
          <path class="g-arrow g-up" d="M34 6.5V1.2M31.3 3.9L34 1.2L36.7 3.9"/>
          <path class="g-arrow g-down" d="M34 39.5V44.8M31.3 42.1L34 44.8L36.7 42.1"/>
          <path class="g-arrow g-left" d="M21.5 23H15.3M18.1 20.2L15.3 23L18.1 25.8"/>
          <path class="g-arrow g-right" d="M46.5 23H52.7M49.9 20.2L52.7 23L49.9 25.8"/>
        </g>
        <g v-if="clicks" class="g-spark">
          <path d="M20.6 13.4H16.6M21.8 9.8L18.8 7.3M25 7.3L24 3.6"/>
        </g>
      </template>

      <template v-else-if="kind==='postcard'">
        <rect class="g-face" x="14" y="11" width="30" height="22" rx="1.5"/>
        <rect class="g-line" x="14" y="11" width="30" height="22" rx="1.5"/>
        <path class="g-line" d="M18 17H29M18 22H26M18 27H24"/>
        <rect class="g-line" x="34" y="14.5" width="6.5" height="7.5" rx=".8"/>
        <g class="g-spark g-out"><path d="M46 31L54 23M49.5 23H54V27.5"/></g>
      </template>

      <template v-else-if="kind==='control-rail'">
        <rect class="g-line" x="26" y="3" width="16" height="40" rx="8"/>
        <path class="g-line" d="M34 9V15M31 12H37M31 22H37"/>
        <path class="g-line" d="M31.2 33.2A3.4 3.4 0 1 0 32.4 30.4M31.4 29.4L32.4 30.4L31.2 31.6"/>
      </template>

      <template v-else>
        <!-- Keycaps: beige base for depth, warm off-white face, sage outline. -->
        <g v-for="(k,i) in keys" :key="i" class="g-key">
          <rect class="g-key-base" :x="k.x" :y="k.y" :width="k.w" :height="k.h" rx="3.2"/>
          <g class="g-key-top">
            <rect class="g-face" :x="k.x+1.1" :y="k.y+1.1" :width="k.w-2.2" :height="k.h-3.6" rx="2.3"/>
            <text v-if="k.label" :x="k.x+k.w/2" :y="k.y+(k.h-2.5)/2+.6" class="g-label" :class="{'g-label-wide':k.label.length>1}">{{k.label}}</text>
            <path v-else class="g-line g-key-arrow" v-bind="keyArrow(k)"/>
          </g>
        </g>
      </template>

      <text v-if="times" class="g-times" :x="kind==='mouse-left-double'?47:53" y="9.5">×2</text>
    </svg>
  </span>
</template>

<style scoped>
.control-glyph{display:inline-flex;align-items:center;justify-content:center;width:68px;height:46px;flex:none;color:var(--glyph-ink)}
.glyph-svg{display:block;width:68px;height:46px;overflow:visible}
.g-line{fill:none;stroke:var(--glyph-ink);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.g-arrows,.g-arrows path{stroke-width:1.7}
/* Unused mouse areas stay transparent; the active button or wheel is light beige-brown. */
.g-hot{fill:var(--glyph-hot)}
.g-wheel{fill:none}
.g-wheel.g-hot{fill:var(--glyph-hot)}
.g-spark path{fill:none;stroke:var(--glyph-spark);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.g-face{fill:var(--glyph-cap)}
.g-key-base{fill:var(--glyph-cap-base);stroke:var(--glyph-ink);stroke-width:1.4}
.g-label{fill:var(--glyph-ink);font:700 8.4px 'Noto Sans TC',sans-serif;text-anchor:middle;dominant-baseline:central}
.g-label-wide{font-size:7.4px;letter-spacing:.02em}
.g-key-arrow{stroke-width:1.35}
.g-times{fill:var(--glyph-ink);font:700 8.5px 'Noto Sans TC',sans-serif;letter-spacing:-.02em}

</style>

<style>
/* Unscoped on purpose: Vue's :global() would drop the inner selector. Classes are g-* only. */
/* Short, calm demonstration while the row is hovered. Transitions only (no keyframes),
   so nothing blinks; it eases back when the pointer leaves. Rows are not buttons. */
.g-arrow,.g-spark,.g-key-top,.g-wheel{transition:transform 220ms cubic-bezier(.22,.61,.36,1)}
.assistance-controls>div:hover .control-glyph .g-up{transform:translateY(-1.5px)}
.assistance-controls>div:hover .control-glyph .g-down{transform:translateY(1.5px)}
.assistance-controls>div:hover .control-glyph .g-left{transform:translateX(-1.5px)}
.assistance-controls>div:hover .control-glyph .g-right{transform:translateX(1.5px)}
.assistance-controls>div:hover .control-glyph .g-spark{transform:translate(-1px,-1px)}
.assistance-controls>div:hover .control-glyph .g-spark.g-out{transform:translate(1.2px,-1.2px)}
.assistance-controls>div:hover .control-glyph .g-wheel.g-hot{transform:translateY(1px)}
.assistance-controls>div:hover .control-glyph .g-key-top{transform:translateY(1px)}
@media(prefers-reduced-motion:reduce){
  .g-arrow,.g-spark,.g-key-top,.g-wheel{transition:none}
  .assistance-controls>div:hover .control-glyph :is(.g-arrow,.g-spark,.g-key-top,.g-wheel){transform:none}
}
</style>
