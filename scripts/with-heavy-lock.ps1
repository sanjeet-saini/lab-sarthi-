param(
  [Parameter(Mandatory=$true)][string]$Task,
  [Parameter(Mandatory=$true)][string[]]$Command
)
$ErrorActionPreference='Stop'
$lockRoot=[IO.Path]::GetFullPath('E:\Tools\agent-locks')
$lockPath=Join-Path $lockRoot 'heavy.lock'
$ownerPath=Join-Path $lockPath 'owner.txt'
$owner="codex | $Task | $(Get-Date -Format o) | $PID"
$started=Get-Date
$acquired=$false
while(-not $acquired){
  try{New-Item -ItemType Directory -Path $lockPath -ErrorAction Stop | Out-Null;$acquired=$true}
  catch{
    if(-not(Test-Path -LiteralPath $lockPath)){throw}
    $freshness=(Get-Item -LiteralPath $lockPath).LastWriteTime
    if(Test-Path -LiteralPath $ownerPath){$ownerTime=(Get-Item -LiteralPath $ownerPath).LastWriteTime;if($ownerTime -gt $freshness){$freshness=$ownerTime}}
    if(((Get-Date)-$freshness).TotalMinutes -gt 60){
      $aside=[IO.Path]::GetFullPath((Join-Path $lockRoot ('heavy.stale.'+(Get-Date -Format yyyyMMddHHmmss)+'.lock')))
      if((Split-Path -Parent $aside) -ne $lockRoot){throw 'Invalid stale-lock destination'}
      Move-Item -LiteralPath $lockPath -Destination $aside
      continue
    }
    if(((Get-Date)-$started).TotalMinutes -ge 90){throw 'Shared heavy-job lock remained busy for 90 minutes'}
    Write-Output 'Waiting for the shared heavy-job lock; retrying in 60 seconds.'
    Start-Sleep -Seconds 60
  }
}
try{
  Set-Content -LiteralPath $ownerPath -Value $owner
  $executable=$Command[0]
  $arguments=@(if($Command.Length -gt 1){$Command[1..($Command.Length-1)]})
  & $executable @arguments
  $jobExit=$LASTEXITCODE
  if($null -eq $jobExit){$jobExit=0}
}finally{
  if((Test-Path -LiteralPath $ownerPath) -and (Get-Content -LiteralPath $ownerPath -Raw).Trim() -eq $owner){
    Remove-Item -LiteralPath $ownerPath
    Remove-Item -LiteralPath $lockPath
  }
}
exit $jobExit
