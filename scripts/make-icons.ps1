Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $root 'public\moneyflow-logo.png'
$src = New-Object System.Drawing.Bitmap $sourcePath

# Emblem bounds measured on the 2000x2000 source logo.
$emblemX = 690
$emblemY = 460
$emblemSize = 620

function Set-HighQuality([System.Drawing.Graphics]$Graphics) {
  $Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $Graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
}

function New-BrandMark {
  $mark = New-Object System.Drawing.Bitmap 256, 256
  $g = [System.Drawing.Graphics]::FromImage($mark)
  Set-HighQuality $g
  $dest = New-Object System.Drawing.Rectangle 0, 0, 256, 256
  $source = New-Object System.Drawing.Rectangle $emblemX, $emblemY, $emblemSize, $emblemSize
  $g.DrawImage($src, $dest, $source, [System.Drawing.GraphicsUnit]::Pixel)
  $mark.Save((Join-Path $root 'public\brand-mark.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $mark.Dispose()
}

# Black banknote artwork bounding box inside the green emblem.
$artMinX = 9999; $artMinY = 9999; $artMaxX = 0; $artMaxY = 0
for ($y = $emblemY + 10; $y -lt $emblemY + $emblemSize - 10; $y += 2) {
  for ($x = $emblemX + 10; $x -lt $emblemX + $emblemSize - 10; $x += 2) {
    $p = $src.GetPixel($x, $y)
    if (($p.R + $p.G + $p.B) -lt 260) {
      if ($x -lt $artMinX) { $artMinX = $x }
      if ($x -gt $artMaxX) { $artMaxX = $x }
      if ($y -lt $artMinY) { $artMinY = $y }
      if ($y -gt $artMaxY) { $artMaxY = $y }
    }
  }
}

# Average the plain green strip above the banknotes.
$sumR = 0; $sumG = 0; $sumB = 0; $count = 0
for ($y = $emblemY + 14; $y -lt $emblemY + 30; $y += 2) {
  for ($x = $emblemX + 250; $x -lt $emblemX + 370; $x += 2) {
    $p = $src.GetPixel($x, $y)
    $sumR += $p.R; $sumG += $p.G; $sumB += $p.B; $count += 1
  }
}
$green = [System.Drawing.Color]::FromArgb([int]($sumR / $count), [int]($sumG / $count), [int]($sumB / $count))
Write-Output ("art={0},{1} {2}x{3} green=#{4:X2}{5:X2}{6:X2}" -f $artMinX, $artMinY, ($artMaxX - $artMinX), ($artMaxY - $artMinY), $green.R, $green.G, $green.B)

$pad = 12
$cropX = $artMinX - $pad
$cropY = $artMinY - $pad
$cropW = ($artMaxX - $artMinX) + $pad * 2
$cropH = ($artMaxY - $artMinY) + $pad * 2

# Cropping this close to the emblem edge clips the rounded-corner background;
# recolor those light pixels to the emblem green so the icon stays full-bleed.
$art = New-Object System.Drawing.Bitmap $cropW, $cropH
$artGraphics = [System.Drawing.Graphics]::FromImage($art)
$artGraphics.Clear($green)
$artGraphics.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $cropW, $cropH), (New-Object System.Drawing.Rectangle $cropX, $cropY, $cropW, $cropH), [System.Drawing.GraphicsUnit]::Pixel)
$artGraphics.Dispose()
for ($y = 0; $y -lt $cropH; $y += 1) {
  for ($x = 0; $x -lt $cropW; $x += 1) {
    $p = $art.GetPixel($x, $y)
    # Artwork and emblem are pure green/black; any red channel means the white
    # logo background (or its rounded-corner blend) leaked into the crop.
    if ($p.R -gt 24) {
      $art.SetPixel($x, $y, $green)
    }
  }
}

function New-AppIcon {
  param([int]$Size, [string]$FileName, [double]$ArtFraction)

  $bitmap = New-Object System.Drawing.Bitmap $Size, $Size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  Set-HighQuality $graphics
  $graphics.Clear($green)

  $available = $Size * $ArtFraction
  $scale = [Math]::Min($available / $cropW, $available / $cropH)
  $destW = [int][Math]::Round($cropW * $scale)
  $destH = [int][Math]::Round($cropH * $scale)
  $destX = [int][Math]::Round(($Size - $destW) / 2)
  $destY = [int][Math]::Round(($Size - $destH) / 2)

  $dest = New-Object System.Drawing.Rectangle $destX, $destY, $destW, $destH
  $source = New-Object System.Drawing.Rectangle 0, 0, $cropW, $cropH
  $graphics.DrawImage($art, $dest, $source, [System.Drawing.GraphicsUnit]::Pixel)
  $bitmap.Save((Join-Path $root $FileName), [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
}

New-BrandMark

New-AppIcon -Size 32 -FileName 'public\favicon.png' -ArtFraction 0.74
New-AppIcon -Size 180 -FileName 'public\apple-touch-icon.png' -ArtFraction 0.66
New-AppIcon -Size 192 -FileName 'public\pwa-192x192.png' -ArtFraction 0.66
New-AppIcon -Size 512 -FileName 'public\pwa-512x512.png' -ArtFraction 0.66
New-AppIcon -Size 512 -FileName 'public\pwa-maskable-512x512.png' -ArtFraction 0.54

$art.Dispose()
$src.Dispose()
Write-Output 'ICONS_OK'
