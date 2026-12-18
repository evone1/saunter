<script setup lang="ts">
// Top-right traveller entry: avatar (or initial) that opens a small menu with
// 個人設定 and 我的旅行冊. The 旅行冊 nav button stays a separate entry.
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { useProfileStore } from '../stores/profile'
import { useAuthStore } from '../stores/auth'

const emit=defineEmits<{settings:[];journal:[]}>()
const profile=useProfileStore(),auth=useAuthStore()
const open=ref(false),root=ref<HTMLElement>(),trigger=ref<HTMLButtonElement>(),menu=ref<HTMLElement>()

function items(){return [...(menu.value?.querySelectorAll<HTMLButtonElement>('.profile-menu-item')??[])]}
function show(){open.value=true;document.addEventListener('pointerdown',outside,true);void nextTick(()=>items()[0]?.focus({preventScroll:true}))}
function hide(returnFocus=true){if(!open.value)return;open.value=false;document.removeEventListener('pointerdown',outside,true);if(returnFocus)trigger.value?.focus({preventScroll:true})}
function outside(event:PointerEvent){if(!root.value?.contains(event.target as Node))hide(false)}
function pick(action:'settings'|'journal'){hide(false);if(action==='settings')emit('settings');else emit('journal')}
// Server account (photos only). Logging out never touches the local profile or exploration data.
function account(){hide(false);if(auth.user)void auth.logout();else auth.openDialog('login')}
function onKey(event:KeyboardEvent){
  if(event.key==='Escape'){event.preventDefault();hide();return}
  const list=items(),index=list.indexOf(document.activeElement as HTMLButtonElement)
  if(event.key==='ArrowDown'){event.preventDefault();list[(index+1)%list.length]?.focus()}
  if(event.key==='ArrowUp'){event.preventDefault();list[(index-1+list.length)%list.length]?.focus()}
  if(event.key==='Tab')hide(false)
}
onBeforeUnmount(()=>document.removeEventListener('pointerdown',outside,true))
</script>

<template>
  <div ref="root" class="profile-entry" :class="{'is-open':open}">
    <button ref="trigger" type="button" class="avatar" :class="{'has-image':profile.hasAvatar}" aria-haspopup="menu" :aria-expanded="open"
      :aria-label="`${profile.displayName}的個人選單`" @click="open?hide():show()" @keydown.down.prevent="show()">
      <img v-if="profile.hasAvatar" :src="profile.avatarUrl" alt="" decoding="async">
      <span v-else aria-hidden="true">{{profile.initial}}</span>
    </button>
    <Transition name="profile-menu">
      <div v-if="open" ref="menu" class="profile-menu" role="menu" aria-label="個人選單" @keydown="onKey">
        <div class="profile-menu-head">
          <span class="profile-menu-avatar"><img v-if="profile.hasAvatar" :src="profile.avatarUrl" alt=""><b v-else>{{profile.initial}}</b></span>
          <span class="profile-menu-name"><b>{{profile.displayName}}</b><small>SAUNTER TRAVELER</small></span>
        </div>
        <button type="button" role="menuitem" class="profile-menu-item" @click="pick('settings')">
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="7" r="3.2"/><path d="M3.8 17c.9-3.2 3.3-5 6.2-5s5.3 1.8 6.2 5"/></svg>個人設定</button>
        <button type="button" role="menuitem" class="profile-menu-item" @click="pick('journal')">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 4.6c2.6-1.1 4.9-.7 7 1v11.5c-2.1-1.6-4.4-2-7-1zM17 4.6c-2.6-1.1-4.9-.7-7 1v11.5c2.1-1.6 4.4-2 7-1z"/></svg>我的旅行冊</button>
        <button type="button" role="menuitem" class="profile-menu-item" @click="account">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4H4.5v12H8M12.5 6.5 16 10l-3.5 3.5M16 10H8"/></svg>{{auth.user?`登出 ${auth.user.username}`:'登入／註冊'}}</button>
      </div>
    </Transition>
  </div>
</template>
