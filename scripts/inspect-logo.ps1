Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$path = Join-Path $root 'public\moneyflow-logo.png'
$bmp = New-Object System.Drawing.Bitmap $path
Write-Output ("size={0}x{1}" -f $bmp.Width, $bmp.Height)

$bg = $bmp.GetPixel(0, 0)
Write-Output ("corner=#{0:X2}{1:X2}{2:X2}" -f $bg.R, $bg.G, $bg.B)

$minX = $bmp.Width; $minY = $bmp.Height; $maxX = 0; $maxY = 0
for ($y = 0; $y -lt $bmp.Height; $y += 2) {
  for ($x = 0; $x -lt $bmp.Width; $x += 2) {
    $p = $bmp.GetPixel($x, $y)
    $diff = [Math]::Abs($p.R - $bg.R) + [Math]::Abs($p.G - $bg.G) + [Math]::Abs($p.B - $bg.B)
    if ($diff -gt 60) {
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
Write-Output ("coloredBounds x={0}..{1} y={2}..{3}" -f $minX, $maxX, $minY, $maxY)

# Green emblem bounds only (strong green pixels)
$gMinX = $bmp.Width; $gMinY = $bmp.Height; $gMaxX = 0; $gMaxY = 0
$green = $null
for ($y = 0; $y -lt $bmp.Height; $y += 2) {
  for ($x = 0; $x -lt $bmp.Width; $x += 2) {
    $p = $bmp.GetPixel($x, $y)
    if ($p.G -gt 150 -and $p.R -lt 120 -and $p.B -lt 150) {
      if ($null -eq $green) { $green = $p }
      if ($x -lt $gMinX) { $gMinX = $x }
      if ($x -gt $gMaxX) { $gMaxX = $x }
      if ($y -lt $gMinY) { $gMinY = $y }
      if ($y -gt $gMaxY) { $gMaxY = $y }
    }
  }
}
Write-Output ("greenBounds x={0}..{1} y={2}..{3}" -f $gMinX, $gMaxX, $gMinY, $gMaxY)
if ($null -ne $green) { Write-Output ("greenSample=#{0:X2}{1:X2}{2:X2}" -f $green.R, $green.G, $green.B) }
$bmp.Dispose()
