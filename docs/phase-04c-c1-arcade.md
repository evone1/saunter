# Phase 04C-C1 騎樓與街屋生成規則（實驗）

日期 2026-12-16。作者 Claude Code。分支 `claude/phase04c`。

**狀態：實驗，未發佈。**
- 正式 RegionProfile、正式場景、pilot recipe set 與執行期都沒有改變。
- 新規則只存在於 `data-src/phase04/region-variants/taiwan-subtropical-island-v1-arcade-v2.json`（`status: experiment`）。
- 預設輸出與 11b4303 逐位元組相同（`test-region` 1919/1919）。

## 1. 原因分析

v1 規則（`recipe.ts`）的條件鏈：
- 臨路
- 類型的騎樓機率 > 0
- 至少 2 層
- 頂點 ≤ 6
- 面寬 ≥ `minFrontM`
- 前緣到道路中心線 < 9 m
- 同一條街線抽籤命中
- **`box.width > depth + 4 && box.length > depth + 4`**

最後一條要求足跡 OBB 的**兩個邊**都大於騎樓深度（2.4–3.2 m）加 4 m，也就是至少 6.4–7.2 m。面寬 4–6 m 的連棟透天，短邊永遠不滿足這條，所以正式資料只有 56/1919（2.9%）有騎樓，而且全部集中在面寬 6 m 以上的建築。

但建造器（`building.ts insetEdge`）其實只把**前緣兩個角點沿內法線往後退**。它需要的是「垂直臨街方向的進深」，和面寬無關。

v1 用錯了維度，同時也漏掉兩個真正的幾何風險：
- **斜側牆**：角點退縮後會偏離派對牆線。
- **側牆太短**：退縮會越過後方角點。

結果是 v1 的 56 個騎樓中：
- 16 個騎樓構件伸出自身足跡，最多 **2.07 m**。
- 5 棟侵入鄰棟足跡，最深 2.07 m。

v1 只在 `?phase04b=pilot|tile` 下出現，正式預設不受影響。

## 2. v2 規則（`arcade.fit: 'frontage-depth'`）

`recipe.ts` 新增 `arcadeFits(ring, frontIndex, depth)`，加上 `RecipeContext.rowKey` 與 `frontageRuns()`。條件如下：

| 考量 | 規則 | 依據 |
|---|---|---|
| 建築類型 | 沿用各類型 `arcade.probability`（street-house 0.55、shophouse 0.5、guesthouse 0.2、large-block 0.25；獨棟、平房、棚屋為 0） | RegionProfile（regional-template） |
| 臨路方向 | 只在前緣（最近道路的邊）；**前緣若是派對牆則不做** | GIS 推得 |
| 退縮 | 前緣中點到道路中心線 < 9 m（不變） | GIS 推得 |
| 進深 | 沿前緣內法線的最大進深 ≥ 深度 + 4 m（騎樓後至少保留 4 m 室內） | 幾何 |
| 側牆 | 兩側牆沿內法線的長度 ≥ 深度 + 1 m；角點退縮後的側向偏移 ≤ 0.15 m（排除斜牆） | 幾何 |
| 樓層與複雜度 | ≥ 2 層、頂點 ≤ 6、面寬 ≥ `minFrontM`（不變） | 不變 |
| 街屋排列 | 共牆（< 0.9 m）、同向（< 15°）、同街線（< 2 m）的建築組成一個**臨街連續段**，共用一次抽籤與深度。取代 v1 每 3 m 一格的街線分桶（會把略微錯落的同一排切開） | GIS 推得 |
| 柱距 | 由建造器決定（`round(面寬/3.6)+1` 根）；建議見 §5 | 建造器 |

- 沒有設定任何比例目標，也沒有放寬機率。
- 證據仍為 `regional-template`（騎樓存在與深度）與 GIS 推得的臨街邊。沒有照片佐證，所以沒有任何欄位升級。

## 3. 結果（11 個圖幅、1,919 棟，`arcade-eval.mjs` 6/6）

| 指標 | v1 | v2 |
|---|---|---|
| 有騎樓 | 56（2.9%） | 134（7.0%） |
| 可能適用（騎樓類型且臨路） | 639 | 639 |
| street-house／shophouse／large-block／guesthouse | 40／9／3／4 | 114／11／7／2 |
| 面寬 < 6 m | 4 | 80 |
| 構件伸出自身足跡 > 0.06 m | 16 棟，最多 2.07 m | 18 棟，最多 **0.135 m**（只有柱礎） |
| 侵入鄰棟 > 0.15 m | 5 棟 | **0** |
| 柱礎跨越派對線 ≤ 0.135 m | 22 | 83（見 §5） |
| 每棟三角形增量 | — | +22（加柱與樑，同時少了雨遮與招牌） |

- **v2 沒採用的 505 棟**：

  | 原因 | 棟數 |
  |---|---|
  | 該連續段抽籤未中，或前緣是派對牆 | 137 |
  | 頂點 > 6 | 159 |
  | 退縮 ≥ 9 m | 105 |
  | 進深不足或斜牆 | 99 |
  | 面寬不足 | 5 |

  窄街屋並不會一律加上騎樓。
- **v1 有、v2 拿掉的 37 棟**：

  | 原因 | 棟數 |
  |---|---|
  | 斜牆或進深不足（就是 v1 伸出足跡的那些） | 13 |
  | 改用臨街連續段後重新抽籤 | 24 |

- **連續性**：63 個 ≥ 3 棟的連續街屋排中，混合（部分有、部分沒有）的排數從 34（v2 未加連續段時）降到 26。剩下的原因都是實際條件（退縮 16、進深或斜牆 36、複雜足跡 5、面寬 2）；純粹因街線切分而不一致的從 44 棟降到 14 棟。
- **其他欄位**：v2 只改變 `arcade` 欄位，其他欄位逐位元組相同。

### 前後比較

`artifacts/phase04c/04c-c1/arcade-before-after.jpg`
- 白沙港埠真實足印，使用實際 04B／04C-E 建造器渲染（開發用頁面 `scripts/phase04c/arcade-preview/`），非正式場景。
- 上排為街道視角、下排為鳥瞰；左 v1、右 v2。

## 4. 碰撞限制（未修改）

正式碰撞 `SceneCanvas.buildingCollision` 使用**完整 GIS 足跡**加上 `PLAYER_RADIUS`，所以騎樓（2.4–3.2 m 深）在視覺上是開放的，但旅人走不進去，相機也會被擋住。

這是既有限制，本階段**沒有修改碰撞**。

**未來的 collision proxy 設計**（需要 Codex 或碰撞擁有者同意，而且不改 GIS）：
1. 每棟騎樓建築的碰撞多邊形改為 `insetEdge(ring, front, depth)`，也就是一樓實際牆線；GIS 足跡本身與建物 ID 不變。
2. 柱子以小矩形（0.48 m）加入碰撞，用 `PLAYER_RADIUS` 讓旅人自然繞柱。
3. 騎樓地坪沿用地面 BVH（目前已有 `tile` 地坪多邊形，高度 base + 0.13，要確認台階可以跨越）。
4. 只在選用 v2 變體時啟用，並以既有 1577 筆碰撞探針比對：非騎樓建築 0 差異；騎樓建築僅在退縮帶內差異。
5. 相機避障同樣改用一樓牆線。

## 5. 給建造器的建議（Codex 模組，未修改）

1. **派對線柱礎重疊**：
   - 柱子中心在距角點 0.24 m 處，柱礎寬 0.56 m，所以會跨出角點 4 cm；相鄰兩棟都有騎樓時，兩個柱礎重疊（v2 有 44 對）。
   - 建議：前緣端點若是派對牆，由其中一側（例如 `a` 端）在派對線上產生**單一共用柱**，另一側略過；或把柱礎收到 0.48 m 並內移到 0.28 m。
2. **柱距**：
   - `round(len/3.6)+1` 在面寬 4–5 m 時只有兩端兩根柱，加上鄰棟的柱就變成「雙柱」。
   - 若改成共用柱，柱距約等於面寬，符合街屋常見形式。
3. **騎樓地坪與人行道**：建議騎樓地坪顏色或材質和鄰棟一致（同一連續段可共用 `rowKey`）。
4. **介面**：建造器不需要新欄位；`recipe.arcade.value.depthM` 與 `frontEdge` 已經足夠。若要在執行期試用 v2，`index.ts` 需要：
   - 套用 variant（`applyVariant` 的 TS 版，或直接載入已套用的 profile）。
   - 呼叫 `frontageRuns(...)`，把 `rowKey` 傳進 `RecipeContext`。
   - 建議旗標 `?phase04c-arcade=v2`。

## 6. 重現

```
node scripts/phase04c/arcade-eval.mjs        # 6 項檢查；寫入 artifacts/phase04c/04c-c1/{arcade-eval,preview-scene}.json
node scripts/phase04c/arcade-capture.mjs     # 需要 dev server 5190 與 CDP 9310；四張截圖
python scripts/phase04c/arcade_composite.py  # 合成比較圖
node scripts/phase04c/test-region.mjs        # 預設輸出仍與 11b4303 逐位元組相同
node scripts/phase04/test-gate.mjs           # 71 項（含 5 項 variant 閘門）
```
