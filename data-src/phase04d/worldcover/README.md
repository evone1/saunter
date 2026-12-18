# ESA WorldCover 10 m 2021 v200（小琉球裁切）

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium

- 來源：ESA WorldCover 10m 2021 v200，圖幅 N21E120，DOI [10.5281/zenodo.7254221](https://doi.org/10.5281/zenodo.7254221)
- 授權：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。轉散布與衍生都要保留上面的顯名。
- 修改：裁切到小琉球範圍（`*-4326.png`），並以格心最近鄰重取樣到 EPSG:3826 10 m 格網（`*-3826-10m.png`）。類別值不變。
- 產生方式：`python scripts/phase04d/worldcover.py <圖幅 tif>`。原始圖幅約 22.8 MB，不提交；sha256 記在 `liu-qiu.worldcover-v200.json`。
- 用途：只作大範圍土地覆蓋的輔助證據，不是地表實測。見 `docs/phase-04d-worldcover.md`。
