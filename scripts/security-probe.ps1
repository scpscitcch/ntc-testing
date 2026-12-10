# External security probe — run by the site owner.
# Uses ONLY the public (publishable) anon key from src/js/config.js, exactly
# like a real outside attacker would. Read-only (GET) + harmless RPC probes.
# It prints HTTP status and row COUNTS only — never row contents.
#
# Run:  powershell -ExecutionPolicy Bypass -File scripts/security-probe.ps1
$ErrorActionPreference = 'Continue'

$cfg = Get-Content (Join-Path $PSScriptRoot '..\src\js\config.js') -Raw
if ($cfg -notmatch 'url:"([^"]+)",key:"([^"]+)"') { throw "Could not parse src/js/config.js" }
$base = $Matches[1].TrimEnd('/')
$key = $Matches[2]
$headers = @{ apikey = $key; Authorization = "Bearer $key" }
Write-Output "Target: $base"
Write-Output "(anon/publishable key only — same as any visitor's browser)"
Write-Output ""

Write-Output "== Table read probes (Range 0-0, exact count; body discarded) =="
$tables = @(
  'profiles','registrations','members','admin_accounts','admin_sessions','admin_secret',
  'audit_logs','payment_review_log','promo_codes','support_tickets','user_notifications',
  'certificates','volunteer_applications','ca_applications','walk_in_participants',
  'walk_in_registrations','typing_attempts','typing_passages','volunteers',
  'site_config','events','schedule_slots','sponsors','notices','site_content'
)
foreach ($t in $tables) {
  try {
    $r = Invoke-WebRequest -Uri "$base/rest/v1/$t?select=*&limit=1" -Headers $headers -Range '0-0' -UseBasicParsing -TimeoutSec 15
    $range = $r.Headers['Content-Range']
    $total = if ($range -match '/(\d+)$') { $Matches[1] } else { '?' }
    $verdict = if ($total -ne '0') { 'EXPOSED - rows readable by anon!' } else { 'ok (0 rows)' }
    Write-Output ("{0,-26} HTTP {1} total={2}  {3}" -f $t, $r.StatusCode, $total, $verdict)
  } catch {
    $code = $null; try { $code = $_.Exception.Response.StatusCode.value__ } catch {}
    Write-Output ("{0,-26} HTTP {1}  ok (blocked)" -f $t, $code)
  }
}

Write-Output ""
Write-Output "== RPC probes (shape/message only) =="
function Probe-Rpc($name, $body) {
  try {
    $r = Invoke-RestMethod -Method Post -Uri "$base/rest/v1/rpc/$name" -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 15
    $shape = if ($null -eq $r) { 'null' } elseif ($r -is [string]) { "string(len=$($r.Length))" } else { $r.GetType().Name }
    Write-Output ("{0,-26} result: {1}" -f $name, $shape)
  } catch {
    $msg = $_.ErrorDetails.Message
    if ($msg -and $msg.Length -gt 160) { $msg = $msg.Substring(0, 160) }
    Write-Output ("{0,-26} rejected: {1}" -f $name, $msg)
  }
}
# Fake admin token must be rejected, not return data:
Probe-Rpc 'admin_data' '{"t":"00000000-0000-0000-0000-000000000000"}'
# SQL-injection sanity: these must NOT behave like "match everything":
Probe-Rpc 'check_phone_available' '{"p_phone":"'' OR ''1''=''1"}'
Probe-Rpc 'resolve_login_email' '{"p_identifier":"'' OR 1=1 --"}'
Probe-Rpc 'public_results' '{"p_event":"speed-typing"}'

Write-Output ""
Write-Output "Done. Any table marked EXPOSED above needs immediate attention in supabase/security-hardening.sql."
