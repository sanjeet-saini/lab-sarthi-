param([switch]$Preview,[switch]$Locked)
$ErrorActionPreference='Stop'
$mobile=Split-Path -Parent $PSScriptRoot
$repo=Split-Path -Parent $mobile
if(!$Locked){
  $argsList=@('powershell','-NoProfile','-ExecutionPolicy','Bypass','-File',$PSCommandPath,'-Locked')
  if($Preview){$argsList+='-Preview'}
  & (Join-Path $repo 'scripts/with-heavy-lock.ps1') -Task 'Lab Sarthi Android release' -Command $argsList
  exit $LASTEXITCODE
}
(Get-Process -Id $PID).PriorityClass='BelowNormal'
function Run([string]$exe,[string[]]$arguments){& $exe @arguments; if($LASTEXITCODE -ne 0){throw "$exe failed ($LASTEXITCODE)"}}
$bin=Join-Path $env:JAVA_HOME 'bin'
$out=Join-Path $mobile 'artifacts'
New-Item -ItemType Directory -Path $out -Force | Out-Null
if($Preview){
  $bytes=New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $env:LABSARTHI_PREVIEW_PASSWORD=[Convert]::ToBase64String($bytes)
  $key=Join-Path 'E:\Tools\agent-locks\heavy.lock' ("preview-"+[guid]::NewGuid()+".jks")
  $env:LABSARTHI_PREVIEW_KEY=$key
  $passwordName='LABSARTHI_PREVIEW_PASSWORD'
  $label='preview'
}else{
  if(!$env:LABSARTHI_STORE_PASSWORD){throw 'Set LABSARTHI_STORE_PASSWORD from your password manager.'}
  $key='E:\Claude\secrets\labsarthi\android-keystore.jks'
  $passwordName='LABSARTHI_STORE_PASSWORD'
  $label='release'
}
try{
  if(!(Test-Path -LiteralPath $key)){
    New-Item -ItemType Directory -Path (Split-Path $key) -Force | Out-Null
    Run (Join-Path $bin 'keytool.exe') @('-genkeypair','-keystore',$key,'-storetype','JKS','-alias','labsarthi','-keyalg','RSA','-keysize','3072','-validity','10000','-storepass:env',$passwordName,'-keypass:env',$passwordName,'-dname','CN=Lab Sarthi, O=Tech Guru IT Solutions, C=IN')
  }
  Push-Location $mobile
  try{Run 'npx.cmd' @('cap','sync','android')}finally{Pop-Location}
  Push-Location (Join-Path $mobile 'android')
  try{
    $gradle=@('--no-daemon','--max-workers=1','-Pkotlin.compiler.execution.strategy=in-process',':app:assembleRelease',':app:bundleRelease')
    if($Preview){$gradle+='-PlocalPreview'}
    Run '.\gradlew.bat' $gradle
    Copy-Item 'app/build/outputs/apk/release/app-release.apk' (Join-Path $out "Lab-Sarthi-$label.apk")
    Copy-Item 'app/build/outputs/bundle/release/app-release.aab' (Join-Path $out "Lab-Sarthi-$label.aab")
  }finally{Pop-Location}
}finally{
  if($Preview -and (Test-Path -LiteralPath $key)){Remove-Item -LiteralPath $key}
  Remove-Item Env:LABSARTHI_PREVIEW_PASSWORD,Env:LABSARTHI_PREVIEW_KEY -ErrorAction SilentlyContinue
}
