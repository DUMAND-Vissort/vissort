# scripts/ci-status.ps1 — статус последних прогонов GitHub Actions для Vissort.
#
# Зачем: `gh` CLI в окружении нет, а смотреть CI приходится после каждого push в main.
# Скрипт ходит в публичный GitHub REST API (анонимно, лимит 60 запросов/час на IP),
# поэтому токен не нужен.
#
# Примеры:
#   pwsh scripts/ci-status.ps1                 # последние 6 прогонов
#   pwsh scripts/ci-status.ps1 -Count 3        # только 3
#   pwsh scripts/ci-status.ps1 -Watch          # ждать завершения прогона для HEAD и показать упавшие шаги
#   pwsh scripts/ci-status.ps1 -Watch -TimeoutMin 20
param(
    [string]$Repo = 'DUMAND-Vissort/vissort',
    [int]$Count = 6,
    [switch]$Watch,
    [int]$TimeoutMin = 15
)

$headers = @{
    'User-Agent' = 'vissort-ci-status'
    'Accept'     = 'application/vnd.github+json'
}

function Get-Runs {
    $uri = "https://api.github.com/repos/$Repo/actions/runs?per_page=$Count"
    (Invoke-RestMethod -Uri $uri -Headers $headers).workflow_runs
}

function Show-Runs($runs) {
    foreach ($r in $runs) {
        $sha = if ($r.head_sha) { $r.head_sha.Substring(0, 7) } else { '-------' }
        $conclusion = if ($r.conclusion) { $r.conclusion } else { '-' }
        '{0,-24} {1} {2,-11} {3}  id={4}' -f $r.name, $sha, $r.status, $conclusion, $r.id
    }
}

if (-not $Watch) {
    Show-Runs (Get-Runs)
    return
}

# -Watch: следим только за прогонами текущего HEAD (первый в списке — самый свежий push).
$headSha = (Get-Runs | Select-Object -First 1).head_sha
$deadline = (Get-Date).AddMinutes($TimeoutMin)
$runs = @()

while ((Get-Date) -lt $deadline) {
    $runs = @(Get-Runs | Where-Object { $_.head_sha -eq $headSha })
    $pending = @($runs | Where-Object { $_.status -ne 'completed' })
    if ($runs.Count -gt 0 -and $pending.Count -eq 0) { break }
    Start-Sleep -Seconds 20
}

Show-Runs $runs

foreach ($r in $runs | Where-Object { $_.conclusion -eq 'failure' }) {
    $jobs = (Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/actions/runs/$($r.id)/jobs" -Headers $headers).jobs
    foreach ($j in $jobs | Where-Object { $_.conclusion -eq 'failure' }) {
        '{0} / {1} — failed steps:' -f $r.name, $j.name
        $j.steps | Where-Object { $_.conclusion -eq 'failure' } | ForEach-Object {
            '   {0}. {1}' -f $_.number, $_.name
        }
    }
}
