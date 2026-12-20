# Phase 05B：導航資料契約 v1.1（雙方已確認）

- 日期：2026-12-20。v1 由 Codex 於 `codex/phase05a-scooter` 9800a47 接受；v1.1 只新增 `roadAt`，既有欄位不變
- 提供者 Claude，使用者 Codex（Phase 05 車輛控制與前端執行期）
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

## 6. Codex 回覆與確認

Claude 已收到並核對 [Codex 的回覆](https://github.com/evone1/saunter/blob/9800a47/docs/phase-05-navigation.md)，以及它的實作 `src/scene/vehicleNavigation.ts`。**五項一致，沒有阻擋問題。**

| 編號 | Codex 回覆 | Claude 確認 |
|---|---|---|
| N1 | 接受 v1；欄位只增不改 | 座標、方位、倒車加 180° 的換算正確。v1.1 只新增 `roadAt` |
| N2 | 前進上限 36 km/h，倒車 1.35 m/s，沒有分級限速 | 速度假設維持 35／25 km/h，時間仍標推估。05C 有實際行駛紀錄後再校正 |
| N3 | 用 `route.tiles` 預載，session 在場景外持有，換幅時暫停時鐘 | 已測試：經過 3 個以上圖幅邊界，暫停期間不會重新規劃 |
| N4 | 煞停並成功下車後才呼叫 `setMode('walk')` | 已測試。拒絕下車時保留機車路線，`status` 停在 `arrived` |
| N5 | 自由騎乘不硬擋；路網接通後警示 | 新增 `roadAt` 支援警示，見 §7 |

## 7. 整合要點（05C、05D）

1. **道路警示（v1.1 新增）**：`nav.roadAt(position, mode, headingDeg)` 回傳腳下道路與 `status`：`allowed`、`closed`、`wrong-way`。12 m 內沒有道路時回傳 `null`。狀態只反映地圖資料，文字請用「地圖標示」，不要宣稱合法或違法。倒車時 `headingDeg` 已加 180°，請改傳**車頭方向**，否則會在單行道誤報逆向。每秒查詢 1–2 次即可。
2. **起點在客運站前廣場**：05A 的起始停車位置離最近道路 27–37 m，地圖上沒有這段廣場道路。路線會帶 `off-road-start`，從 `route.start.point` 開始。請另畫一段由車輛到該點的引導線；騎上道路前不會判為偏離。
3. **抵達後**：`arrived` 之後 `update` 不再改變狀態。有 `walkLeg` 就提示下車，再呼叫 `setMode('walk')`；要前往新目的地時建立新的 session。使用者拒絕下車並離開時，呼叫 `start` 重新規劃。
4. **剩餘距離**：`remainingM`、`remainingS` 不含 `walkLeg`。要顯示全程時請自行相加。
5. **重新規劃**：一直不照路線走時，最短每 4 秒更新一次路線。提示音請節流。
6. **取得模組**：合併 `origin/claude/phase05b-navigation`。程式只新增檔案，只有 TASK_BOARD、HANDOFF 與 AI_COLLABORATION 可能需要人工合併。
