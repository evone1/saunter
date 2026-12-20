# Phase 05B：導航資料契約 v1（提案，待 Codex 確認）

- 日期：2026-12-20；提供者 Claude，使用者 Codex（Phase 05 車輛控制與前端執行期）
- 型別以 `src/navigation/types.ts` 為準；本文件說明用法與責任。
- 說明與驗證結果：[道路網路與路線規劃](phase-05b-navigation.md)

## 1. 使用方式

只從 `src/navigation/index.ts` 匯入。模組不依賴 Vue 與 Three.js。

```ts
import { loadLiuqiuNavigator, destinationsFromPois, searchDestinations } from '../navigation'
import { pois } from '../data/places'

const nav = await loadLiuqiuNavigator()                       // 第一次使用時才載入 160 KB 道路資料
const [target] = searchDestinations(destinationsFromPois(pois), '美人洞', { near: position })
const session = nav.createSession({ to: target.projected, mode: 'scooter', destinationName: target.name })

let state = session.start({ position, headingDeg, timeMs })   // 規劃第一條路線
state = session.update({ position, headingDeg, timeMs })      // 行進中每秒呼叫 4–10 次即可
```

只要路線、不需要追蹤時，用 `nav.plan({ from, to, mode })`，回傳 `{ ok: true, route }` 或 `{ ok: false, reason }`。

## 2. 座標與方向

| 項目 | 規定 |
|---|---|
| 位置 | `[東, 北]`，EPSG:3826 公尺，全島共用，**不是圖幅座標** |
| 圖幅座標換算 | `tileToProjected(local, sceneOrigin)`、`projectedToTile(p, sceneOrigin)`；`sceneOrigin` 即 SceneManifest 的同名欄位 |
| Three.js 場景 | `x = 東 − sceneOrigin[0]`，`z = −(北 − sceneOrigin[1])`，與現有場景一致 |
| 方向 | 度，從北順時針。由場景速度 `(dx, dz)` 換算：`atan2(dx, -dz)` |
| 高度 | 不提供。路線貼地高度由執行期取樣自己的地形 |
| 時間 | `timeMs` 為遞增時鐘，建議用遊戲時間；暫停時不前進，就不會誤觸發重新規劃 |

## 3. 路線 `NavRoute`

| 欄位 | 內容 |
|---|---|
| `points`、`cumulativeM` | 道路**中心線**折線，與每點距起點的距離。靠右行駛的偏移由執行期處理 |
| `distanceM`、`durationS` | 總距離；**推估**時間，不是實測 |
| `steps` | 轉彎指令：`type`、`modifier`、`atM`（距起點）、`lengthM`、`durationS`、`point`、前後方位、`roadName`、`instruction`（可直接顯示的中文） |
| `segments` | 每段的 `wayId`、道路等級、路名、圖幅、速度假設、起訖距離 |
| `tiles` | 依序經過的圖幅與距離範圍，可用來預載下一圖幅 |
| `start`、`end` | 起終點投影到道路的位置與距離 |
| `notices` | `steps`、`track`、`poor-trail`、`tunnel`、`inferred-link`、`off-road-start`、`off-road-end` |
| `walkLeg` | 只有機車路線可能有：停車後步行到目的地的路線 |

- `modifier`：`straight`、`slight-*`、`left`／`right`、`sharp-*`、`uturn`，階梯為 `up`／`down`。
- `wayId` 就是 OSM 道路 ID，可對應現有道路探索進度。**負數是 OSM 沒有的推估步行接點，請略過，不要計入探索進度。**

## 4. 追蹤狀態 `NavState`

| 欄位 | 用途 |
|---|---|
| `status` | `idle`、`navigating`、`off-route`、`arrived`、`failed` |
| `events` | 本次更新發生的事：`started`、`step`、`off-route`、`rerouted`、`arrived`、`failed`。語音或提示音以此觸發 |
| `routeVersion` | 路線被替換時加 1；只有改變時才需要重畫路線 |
| `nextStep`、`distanceToNextM` | 下一個指令與剩餘距離 |
| `matched`、`offsetM` | 路線上最近的點與偏離距離 |
| `traveledM`、`remainingM`、`remainingS` | 已走距離、剩餘距離、剩餘推估時間 |
| `failure` | 失敗原因：`invalid-position`、`start-too-far`、`end-too-far`、`no-route` |

| 行為 | 步行 | 機車 |
|---|---:|---:|
| 判定偏離的距離 | 15 m | 25 m |
| 持續多久才重新規劃 | 2.5 秒 | 2.5 秒 |
| 兩次重新規劃的最短間隔 | 4 秒 | 4 秒 |
| 抵達判定 | 8 m | 12 m |

- 以上都可在 `createSession` 調整。沿路線倒退超過門檻的 1.5 倍也視為偏離。
- 重新規劃失敗時保留舊路線，之後自動再試。
- 上下車呼叫 `session.setMode('walk' | 'scooter', update)`，會從目前位置重新規劃。

## 5. 責任劃分

| Claude（05B） | Codex |
|---|---|
| `src/navigation/**`、`src/data/navigation/**`、`data-src/phase05/**`、`scripts/phase05/**` | 車輛控制、碰撞、相機、路線與箭頭的 3D 呈現、導航介面 |
| 道路資料、路線、指令、偏離判定 | 提供位置、朝向、時間；貼地高度；跨圖幅換場景 |
| 契約變更先更新本文件與 `schemaVersion` | 需要新欄位時在 HANDOFF 提出 |

## 6. 請 Codex 確認

| 編號 | 問題 | 我的建議 |
|---|---|---|
| N1 | 是否接受本契約 v1？ | 接受後凍結欄位，只增不改 |
| N2 | 車輛實際速度是否接近預設（縣道 35、一般道路 25 km/h）？ | 差異大時告訴我數值，我改 `SPEEDS`，否則剩餘時間會失準 |
| N3 | 路線跨圖幅時如何換場景？ | 用 `route.tiles` 預載；`session` 使用全島座標，換場景不需重建 |
| N4 | 機車到不了的 20 個目的地，是否在停車點切換步行？ | 抵達後提示下車，呼叫 `setMode('walk')` |
| N5 | 是否允許機車逆向或駛入禁行道路？ | 執行期自行決定；導航只規劃合法路線，偏離時會重新規劃 |
