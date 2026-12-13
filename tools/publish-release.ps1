param(
    [Parameter(Mandatory)] [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $Version,
    [Parameter(Mandatory)] [string] $NotesFile,
    [switch] $Publish
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$channel = Get-Content -Raw (Join-Path $project 'updates/channel.json') | ConvertFrom-Json
$desktop = Get-Content -Raw (Join-Path $project 'desktop/package.json') | ConvertFrom-Json
$gradle = Get-Content -Raw (Join-Path $project 'app/android/app/build.gradle')
$notesPath = (Resolve-Path -LiteralPath $NotesFile).Path
$notes = [IO.File]::ReadAllText($notesPath).Trim()
$gradleVersion = [regex]::Match($gradle,'versionName\s+"([^"]+)"').Groups[1].Value
$buildNumber = [int][regex]::Match($gradle,'versionCode\s+(\d+)').Groups[1].Value
if ($desktop.version -ne $Version -or $gradleVersion -ne $Version -or $buildNumber -le 0 -or !$notes) {
    throw 'Release notes and both app versions must match this release.'
}

$tag = "v$Version"
$folder = Join-Path $project "releases/$tag"
$windows = Join-Path $folder "Aroga-Setup-$tag.exe"
$signature = "$windows.sig"
$apk = Join-Path $folder "Aroga-$tag.apk"
foreach ($asset in @($windows,$signature,$apk)) {
    if (!(Test-Path -LiteralPath $asset -PathType Leaf) -or (Get-Item -LiteralPath $asset).Length -eq 0) {
        throw "Build the signed release first. Missing or empty asset $asset"
    }
}
if ((Get-Item -LiteralPath $windows).VersionInfo.ProductVersion -ne $Version) {
    throw 'The Windows installer must match the release version.'
}

$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
$buildTools = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory |
    Sort-Object { [version]$_.Name } -Descending |
    Where-Object { Test-Path (Join-Path $_.FullName 'apksigner.bat') } |
    Select-Object -First 1
if (!$buildTools) { throw 'Android build-tools are required to validate the APK.' }
if (!$env:JAVA_HOME) {
    $localJdk = Join-Path $env:USERPROFILE 'tools/jdk-21.0.12.1+1'
    if (Test-Path -LiteralPath $localJdk) { $env:JAVA_HOME = $localJdk }
}
$apkInfo = & (Join-Path $buildTools.FullName 'aapt.exe') dump badging $apk
if ($LASTEXITCODE -ne 0 -or $apkInfo[0] -notmatch "name='com\.aroga\.app' versionCode='$buildNumber' versionName='$([regex]::Escape($Version))'" -or
    ($apkInfo -match '^application-debuggable')) {
    throw 'The APK must match the release version and must be a non-debuggable release build.'
}
$certs = & (Join-Path $buildTools.FullName 'apksigner.bat') verify --print-certs $apk
if ($LASTEXITCODE -ne 0 -or !($certs -cmatch "^Signer #1 certificate SHA-256 digest: $($channel.androidSigningSha256)$")) {
    throw 'The APK signer must match the existing Android release key.'
}

$signatureText = [IO.File]::ReadAllText($signature).Trim()
& node (Join-Path $PSScriptRoot 'verify-windows-update.mjs') $windows $signature
if ($LASTEXITCODE -ne 0) { throw 'Windows installer signature validation failed.' }
$base = "https://github.com/$($channel.repository)/releases/download/$tag"
$manifest = [ordered]@{
    version = $Version
    notes = $notes
    pub_date = [DateTimeOffset]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = @{ 'windows-x86_64' = @{
        url = "$base/$([IO.Path]::GetFileName($windows))"
        signature = $signatureText
    } }
    android = @{
        url = "$base/$([IO.Path]::GetFileName($apk))"
        build = $buildNumber
        bytes = (Get-Item -LiteralPath $apk).Length
        sha256 = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}
$manifestPath = Join-Path $folder 'latest.json'
[IO.File]::WriteAllText($manifestPath,($manifest | ConvertTo-Json -Depth 5))
Write-Output "Prepared $manifestPath"
if (!$Publish) { return }

# Upload assets to a draft before making the update visible to clients.
$latest = & gh api "repos/$($channel.repository)/releases/latest" --jq .tag_name 2>$null
if ($LASTEXITCODE -eq 0 -and $latest -match '^v\d+\.\d+\.\d+$' -and
    [version]($latest.Substring(1)) -ge [version]$Version) {
    throw "The public channel is already at $latest or newer."
}
$existing = & gh release view $tag --repo $channel.repository --json isDraft 2>$null
if ($LASTEXITCODE -eq 0) {
    if (!($existing | ConvertFrom-Json).isDraft) { throw "A public release for $tag already exists." }
    & gh release upload $tag $windows $apk $manifestPath --clobber --repo $channel.repository
} else {
    & gh release create $tag $windows $apk $manifestPath --repo $channel.repository --draft --title "Aroga $tag" --notes-file $notesPath
}
if ($LASTEXITCODE -ne 0) { throw 'Upload failed. The release remains unpublished.' }
$draftId = $null
for ($attempt = 0; $attempt -lt 3 -and !$draftId; $attempt++) {
    $draftId = & gh api "repos/$($channel.repository)/releases?per_page=50" --jq ".[] | select(.tag_name == `"$tag`" and .draft) | .id" 2>$null
    if ($LASTEXITCODE -ne 0 -or $draftId -notmatch '^\d+$') {
        $draftId = $null
        Start-Sleep -Seconds 2
    }
}
if (!$draftId) { throw "Could not find the draft for $tag. Verify the uploaded assets before publishing." }
& gh api --method PATCH "repos/$($channel.repository)/releases/$draftId" -F draft=false -f make_latest=true --jq .html_url
if ($LASTEXITCODE -ne 0) { throw 'Could not publish the draft release.' }
