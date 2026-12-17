# 04C-G2 最終報告：P0 素材驗收、共用 LOD 圖集與遠景評估

- 日期：2026-12-17。執行者：Claude Code。分支：`claude/phase04c`。
- 本次**沒有**做的事：
  - 進入 04D、接管 04C-F；
  - 修改 SceneChunk 執行期、`SceneCanvas.vue`、`islandScene.ts`、建造器、runtime 貼圖 manifest；
  - 修改 Codex 的分支、worktree 或程序。

相關文件：

- 驗收細節：[素材驗收](phase-04c-g2-asset-validation.md)
- 圖集與契約：[圖集設計](phase-04c-g2-atlas-design.md)
- 畫面與數據：[LOD 評估](phase-04c-g2-lod-evaluation.md)

## 1. 素材驗收結果

| 素材 | 結果 | 重點 |
|---|---|---|
| `p04-trim-ironwork-v1` | **通過（附註）**，已發佈 | 6 種圖樣齊全；alpha 清理後軟邊 ≤ 2 px，接縫 ≤ 0.98%；直條鐵窗與直條欄杆比規格粗 72%／59%，限 LOD1 使用；欄杆含上扶手，另給 `uvNoTopRail`；色調為綠色（規格石墨），保留 |
| `p04-trim-window-framed-v1` | **通過（附註）**，已發佈 | 7 種窗可用；推射窗有透視，排除；缺「古銅四分格窗」與「玻璃店面」；另合成 9 格鐵窗版本 |
| `p04-card-temple-door-v2` | **不通過**，未發佈 | 畫了門神人物；887×1774（應為 1024×2048）；透明背景（應為不透明）；門釘只有 6 顆。已寫重新生成提示詞 |

三張圖都內嵌 C2PA 資訊，生成工具為 OpenAI，時間 2026-12-16 16:54 UTC。

- 簽章**未驗證**，所以標記 `c2pa-unverified`。
- 實際輸入的提示詞與是否上傳參考圖仍是**缺項**，沒有補寫。

## 2. 圖集比較

| 方案 | 超過 16 calls 的分區（LOD1） | 畫質 | 結論 |
|---|---|---|---|
| A 各自獨立 | 59／310 | 原尺寸 | 批次超標 |
| B 單一共用 | 0 | 解析度減半；60 m 以上出現 mip 滲色點；彩繪樑無法平鋪 | **不採用** |
| C 依渲染狀態（不透明＋遮罩），已交付 | 59 → 加上 C3 的金屬合併後 12 → 屋脊與樑併入遮罩後 **0** | 原尺寸；第 0–6 級不滲色 | **建議** |

- 已交付：
  - 兩張 trim 的 near 與 far；
  - TextureAsset 加 provenance 紀錄；
  - 合約 `data-src/phase04/textures/lod-trim-contract-v1.json`；
  - TS 型別草案與使用範例 `experiments/phase04c-g2/lod-trims.contract.ts`。
- Asset Gate 新增檢查：圖集格子對齊、重疊、留白不足（含 mip 滲色）、`derivedFrom`、C2PA 日期。

## 3. 實際畫面

所有比較圖在 `artifacts/phase04c/04c-g2/bench/`。

| 檔案 | 內容 |
|---|---|
| `compare-chunk.jpg` | 最重分區目標街屋 |
| `compare-detached.jpg` | 透天＋陽台＋鐵窗 |
| `compare-large.jpg` | 大型量體 |
| `compare-temple.jpg` | 城隍廟 |
| `compare-chunk-aerial.jpg` | 最重分區俯瞰 |
| `zoom-*.jpg` | 放大區塊 |
| `methods-far-ironwork{,-zoom}.jpg` | 7 種遠景鐵件做法 |
| `railing-styles.jpg` | 資料驅動切換欄杆樣式 |

素材審查圖在 `artifacts/phase04c/04c-g2/validation/`。

## 4. 效能分析

| 項目 | 結果 |
|---|---|
| 最重分區街側（俯瞰） | V0 48,001 面 → V2 30,211 → 新窗戶 trim（LOD1）**12,113**（−75%） |
| 單棟（40 m） | 透天 10,714 → 1,132；大型量體 35,104 → 4,274 |
| 頂點資料 | 44 B／頂點、非索引：12,113 面 ≈ 1.53 MiB（V0 6.04 MiB） |
| 遠景鐵件 | 覆蓋率保持 mip 加 αTest 0.3，5–120 m 覆蓋率 0.98–1.08；GL 預設 mip 在 120 m 只剩 0.08 |
| 貼圖 GPU | 鐵件 10.67 MiB＋窗戶 21.33 MiB（near）；只用 far 時比現行玻璃圖集少 2.7 MiB |
| 下載 | near ＋484 KB、far ＋193 KB |
| GPU 幀時間 | **未驗證**（只渲染靜態單幀，不與 Codex 效能工作同時進行） |
| KTX2 | **未驗證**（沒有工具） |
| SceneChunk 預算 | 沒有提高 |

## 5. 測試

| 檢查 | 結果 |
|---|---|
| `validate` | 39 筆、0 BLOCK |
| `test-gate` | **83/83**（原 71，新增 12） |
| `test-overrides` | 12/12 |
| `test-region` | 27/27 |
| `test-chunks` | 78/78 |
| `verify-e`（Codex 04C-E） | 通過（manifest 未改） |
| `scene:check` | 11 scenes |
| `build` | OK；實驗程式未進入 dist |
| `vue-tsc` | 14（基準不變） |
| `tsc --noEmit lod-trims.contract.ts` | 0 錯誤 |

## 6. Git 交付

| commit | 內容 |
|---|---|
| `ea10ad0` | 素材處理：閘門、紀錄、輸出、原圖、審查圖、合約 |
| `61f2693` | 圖集方案 A/B/C 全島量測 |
| `39ea0e5` | LOD 與畫面比較 bench |
| 本 commit | 驗收文件、TASK_BOARD、HANDOFF |

推送到 `claude/phase04c`，並 fast-forward 合併到 `develop`。
- 沒有碰 Codex 鎖定的檔案（`SceneCanvas.vue`、`islandScene.ts`）。
- 沒有修改 main。

## 7. 尚未解決

1. **U-03 廟門**：需要使用者重新生成。提示詞在 `data-src/phase04/texture-assets/p04-card-temple-door-v2.json` 的 `regeneration` 欄位。
2. **窗戶缺項**：古銅四分格窗、玻璃店面。店面建議併入 P1 店面圖集。
3. **新窗 trim 在 60 m 與 V0 差 1.94–2.04%**，超過 G 的 1.5% 門檻。原因是美術風格不同（亮玻璃、綠鐵窗），不是幾何損失。需要使用者決定要接受，或以 `colorMultiplier`、選窗權重調整。
4. **直條鐵件偏粗**：近景若要用直條卡片，需要比例正確的新圖（可選；LOD0 目前用幾何，不受影響）。
5. **C2PA 簽章**、實際提示詞、是否上傳參考圖：仍未驗證或缺紀錄。
6. **未驗證**：GPU 幀時間、KTX2 壓縮。
7. **12 個 LOD1 分區**在 C＋M1 下仍多 1 次 draw call。完整解需要遮罩圖集 v2（屋脊加彩繪樑），見圖集設計 §4.4 P-3。

## 8. Codex 接續清單

Codex 恢復額度後依序處理：

1. **讀合約與草案**：`lod-trim-contract-v1.json`、`experiments/phase04c-g2/lod-trims.contract.ts`。回覆是否接受 §4.4 P-1／P-2 與 §4.5 S-1／S-2。
2. **runtime manifest**：把兩個 trim 加入 `public/assets/phase04/textures/manifest.json`（near、far、wrap clamp、alphaTest），同時把 `scripts/phase04c/verify-e.mjs` 的 7 筆斷言改為 9。
3. **`paint.ts`**：
   - `panel()` 角色加入 `'window-framed'`、`'ironwork'`；
   - 載入時用 `trimMips()` 建立第 0–6 級 mip（`generateMipmaps = false`）；
   - 鐵件材質 alphaTest 0.3、DoubleSide。
4. **建造器 LOD1 分支**（`building.ts`）：
   - 窗洞改用 `pickWindow()` 加有框窗戶 trim，略過窗框、窗台、鐵窗幾何；
   - 欄杆直條與下橫檔改用 `moduleQuads()`，扶手保留幾何並用 `uvNoTopRail`。
   - LOD0 維持 V2 精簡幾何。
   - 邏輯可以參考 `experiments/phase04c-g/variants.ts` 的 G2 mapper。
5. **批次**：先完成 C3 的 M1（金屬屋頂併入金屬牆）。如果 LOD1 分區仍超過 16 次，與 Claude 協調遮罩圖集 v2（P-3）。
6. **streaming**：trim 以全場景引用計數持有，不隨分區卸載（S-2）。
7. **驗收**：
   - 在正式場景用 `?phase04b=tile` 比對本報告的 40／60／120 m 數字；
   - 用 GPU timer 或 FPS 迴圈量測幀時間，補上本報告標記為未驗證的欄位。
