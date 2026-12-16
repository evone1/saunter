$base='http://127.0.0.1:5183/'
$progress='docs/phase-03e4c-progress.md'
$env:PYTHONPATH="$env:TEMP/saunter-phase03-python"
$env:SAUNTER_DEV_URL=$base+'?ocean-style=b'
node scripts/capture-phase03e4c.mjs 9253 after
if($LASTEXITCODE){throw 'Formal screenshots failed'}
foreach($spec in @(
 @('c','ocean-style=c','reef-bed',18),
 @('performance','ocean-quality=performance','reef-bed',18),
 @('high','ocean-quality=high','reef-bed',18),
 @('nofoam','ocean-foam=off','reef-bed',18),
 @('nocaustics','ocean-caustics=off','reef-bed',18),
 @('nobed','ocean-seabed=off','reef-bed',18),
 @('time22','ocean-style=b','reef-bed',22),
 @('time26','ocean-style=b','reef-bed',26),
 @('distance-debug','ocean-debug=shore-distance','reef-bed',18),
 @('type-debug','ocean-debug=shore-type','reef-bed',18),
 @('depth-debug','ocean-debug=depth-inference','reef-bed',18),
 @('harbor-debug','ocean-debug=harbor-mask','harbor-panorama',18),
 @('foam-debug','ocean-debug=foam','reef-bed',18),
 @('caustics-debug','ocean-debug=caustics','reef-bed',18),
 @('seabed-debug','ocean-debug=seabed','reef-bed',18)
)){
 $tag,$opts,$view,$seconds=$spec
 $env:SAUNTER_DEV_URL=$base+"?$opts"
 $env:SAUNTER_OCEAN_VIEW=$view
 $env:SAUNTER_WATER_TIME=$seconds
 node scripts/capture-phase03e4c.mjs 9253 $tag
}
Remove-Item Env:SAUNTER_OCEAN_VIEW -ErrorAction SilentlyContinue
Remove-Item Env:SAUNTER_WATER_TIME -ErrorAction SilentlyContinue
python scripts/contact-phase03e4c.py
$env:SAUNTER_DEV_URL=$base+'?phase03e4c=on'
node scripts/capture-phase03e4c-walking.mjs 9253 port
node scripts/capture-phase03e4c-walking.mjs 9253 reef
Add-Content $progress -Encoding UTF8 '- 已執行正式相機、功能開關、品質及動畫截圖，開始專用 GPU 60 秒效能。每輪逐幀 JSON 即時保存。'
for($n=1;$n -le 3;$n++){
 foreach($route in 'port','reef','street'){
  foreach($v in 'off','on'){
   $env:SAUNTER_DEV_URL=$base+"?phase03e4c=$v"
   $env:SAUNTER_BENCH_PREFIX="saunter-phase03e4c-$route-$v-run$n"
   $path="artifacts/${env:SAUNTER_BENCH_PREFIX}-walk-benchmark.json"
   if(Test-Path $path){continue}
   node scripts/benchmark-phase03e4c.mjs 9253 $route
   if(-not $LASTEXITCODE){Add-Content $progress -Encoding UTF8 "- 已保存 $path。"}
   node scripts/summarize-phase03e4c.mjs
  }
 }
}
foreach($v in 'off','on'){
 $env:SAUNTER_DEV_URL=$base+"?phase03e4c=$v"
 node scripts/check-phase03e4c.mjs 9236 $v
}
$s=Get-Content -Raw $env:TEMP/saunter-phase02-rays.mjs
$s=[regex]::Replace($s,'(?s)const supplemental=.*?(?=const equivalent=)','')
$s.Replace('saunter-phase02-supplemental-qa','saunter-phase03e4c-rays-qa') | node --input-type=module - 9236
Get-Content -Raw $env:TEMP/saunter-phase02-regression.mjs | node --input-type=module - 9236
