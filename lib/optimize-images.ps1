param(
    [Parameter(Mandatory = $true)][string]$Source,
    [Parameter(Mandatory = $true)][string]$Out,
    [int]$Quality = 93,
    [int]$MinWidth = 1200
)

Add-Type -AssemblyName System.Drawing

$srcPath = (Resolve-Path $Source).Path
$img = [System.Drawing.Image]::FromFile($srcPath)

try {
    if ($img.Width -lt $MinWidth) {
        $scale = $MinWidth / $img.Width
        $nw = [int][Math]::Round($img.Width * $scale)
        $nh = [int][Math]::Round($img.Height * $scale)
        $scaled = New-Object System.Drawing.Bitmap($nw, $nh)
        $g = [System.Drawing.Graphics]::FromImage($scaled)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.DrawImage($img, 0, 0, $nw, $nh)
        $g.Dispose()
        $img.Dispose()
        $img = $scaled
    }

    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
        Where-Object { $_.MimeType -eq 'image/jpeg' }
    $encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
        [System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)

    $dir = Split-Path -Parent $Out
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }

    $img.Save((Join-Path (Get-Location) $Out), $codec, $encParams)
    $size = (Get-Item $Out).Length
    Write-Output ("{0} -> {1}x{2} jpeg q{3} {4} KB" -f (Split-Path -Leaf $Source), $img.Width, $img.Height, $Quality, [Math]::Round($size / 1KB))
}
finally {
    $img.Dispose()
}
