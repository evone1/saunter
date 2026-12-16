foreach($round in 2,3){
 foreach($variant in 'off','on'){
  $env:SAUNTER_DEV_URL="http://127.0.0.1:5183/?phase03e4b=$variant"
  $env:SAUNTER_BENCH_PREFIX="saunter-phase03e4b-street-$variant-run$round"
  $path="artifacts/${env:SAUNTER_BENCH_PREFIX}-walk-benchmark.json"
  if(Test-Path $path){continue}
  node scripts/benchmark-phase03e4b.mjs 9253 street
  if($LASTEXITCODE -eq 0){Add-Content docs/phase-03e4b-progress.md -Encoding UTF8 "- 已落盤補測 $path。"}
  node scripts/summarize-phase03e4b.mjs
 }
}
