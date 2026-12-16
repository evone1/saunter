$ErrorActionPreference='Stop'
$base='http://127.0.0.1:5183/'
$progress='docs/phase-03e4b-progress.md'
$env:PYTHONPATH="$env:TEMP/saunter-phase03-python"
for($i=0; $i -lt 120 -and !(Test-Path 'artifacts/saunter-phase03e4b-uv-debug.png'); $i++){Start-Sleep -Seconds 2}
python scripts/contact-phase03e4b.py
$env:SAUNTER_DEV_URL=$base+'?phase03e4b=off'
node scripts/audit-phase03e4b.mjs 9253 off
$env:SAUNTER_DEV_URL=$base+'?phase03e4b=on'
node scripts/audit-phase03e4b.mjs 9253 on
node scripts/capture-phase03e4b-walking.mjs 9253
Add-Content $progress -Encoding UTF8 '- 已執行固定相機比較與港池 On/Off 探針。開始專用 Radeon 880M 實走。期間暫停建置、截圖與軟體渲染。逐次檔案為 artifacts/saunter-phase03e4b-<route>-<variant>-run<n>-walk-benchmark.json。'
foreach($spec in 'port:1','port:2','port:3','street:1','reef:1'){
  $track,$round=$spec -split ':'
  foreach($variant in 'off','on'){
    $env:SAUNTER_DEV_URL=$base+"?phase03e4b=$variant"
    $env:SAUNTER_BENCH_PREFIX="saunter-phase03e4b-$track-$variant-run$round"
    $saved="artifacts/$env:SAUNTER_BENCH_PREFIX-walk-benchmark.json"
    if(Test-Path $saved){continue}
    node scripts/benchmark-phase03e4b.mjs 9253 $track
    if($LASTEXITCODE -eq 0){Add-Content $progress -Encoding UTF8 "- 已落盤效能樣本 $saved。"}
    node scripts/summarize-phase03e4b.mjs
  }
}
$env:SAUNTER_DEV_URL=$base+'?phase03e4b=on'
node scripts/check-phase03e4b.mjs 9236
$r=Get-Content -Raw $env:TEMP/saunter-phase02-rays.mjs
$r=[regex]::Replace($r,'(?s)const supplemental=.*?(?=const equivalent=)','')
$r.Replace('saunter-phase02-supplemental-qa','saunter-phase03e4b-rays-qa') | node --input-type=module - 9236
(Get-Content -Raw $env:TEMP/saunter-phase02-regression.mjs) | node --input-type=module - 9236
