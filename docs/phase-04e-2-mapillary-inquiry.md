# Mapillary 授權詢問信（草稿，未寄出）

- 狀態：**未寄出**，是否寄送由使用者決定。
- 收件：support@mapillary.com。條款沒有另外列出授權專用窗口。
- 〔 〕處請在寄出前自行填入，**填好的版本不要存進 repo**。

---

**Subject: Permission question: deriving building attributes from CC BY-SA images for a student 3D map**

Hello,

I am a student working on a non-commercial project: a free public website that shows a small area in 3D, built from OpenStreetMap footprints. I would like to use a small number of Mapillary images (about 15, covering 4 buildings on one street in Taipei) to describe the fronts of those buildings. I have read the Terms of Use effective February 15, 2024, and could not find clear answers to the following.

1. **Downloading.** May I download these images through the API and keep them on my own computer for this work? Is there a limit on how long I may keep them?

2. **Reading attributes by hand.** Section 3 says user content is under CC BY-SA, while section 5 prohibits derivative works based on the Mapillary Services. If a person looks at an image and records facts such as the number of floors or the position and size of windows, is that permitted under CC BY-SA?

3. **AI processing.** May I run an existing computer-vision model on these images to detect windows and doors? I would not train a model on them.

4. **3D reconstruction.** May I use the images, with the camera positions from your API, to calculate building dimensions and build simplified 3D models? The models would not contain any part of the photos.

5. **Publishing the results.** If I publish the resulting attributes or models, must they be licensed under CC BY-SA? Would it be a problem to combine them with OpenStreetMap data, which is under the ODbL?

6. **Attribution.** If I publish derived data but no images, what attribution do you require, and may I use the Mapillary logo for it?

I would not publish the images, and I would not try to identify anyone or undo any blurring.

If any of this needs written permission, please let me know how to request it.

Thank you,
〔name〕
〔school / contact〕

---

## 中文對照

| 題 | 問什麼 | 影響 |
|---|---|---|
| 1 | 能否透過 API 下載約 15 張照片，保存在自己的電腦 | R2-2 下載 |
| 2 | 人工看照片記錄樓層、門窗位置，是否屬於 CC BY-SA 允許範圍 | `deriveAttributes` |
| 3 | 能否用現成的模型偵測門窗（不訓練模型） | `aiProcess` |
| 4 | 能否用照片與相機位置推算尺寸、建立簡化 3D 模型 | 3D 重建 |
| 5 | 公開成果是否必須採 CC BY-SA，能否與 ODbL 資料合併 | `publishDerived` |
| 6 | 只公開衍生資料時如何標示來源，能否使用標誌 | 網站署名 |
