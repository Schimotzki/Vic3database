param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [ValidateSet('main', 'vc', 'erwr', 'ra', 'trrr')][string]$Variant = 'main',
  [string]$OutputDir = ''
)

Add-Type -AssemblyName System.Drawing

$brand = if ($OutputDir) {
  [System.IO.Path]::GetFullPath($OutputDir)
} elseif ($Variant -eq 'vc') {
  Join-Path $Root 'brand\vc'
} elseif ($Variant -eq 'erwr') {
  Join-Path $Root 'site\explorable-real-world-resources\assets\brand'
} elseif ($Variant -eq 'ra') {
  Join-Path $Root 'brand\ra'
} elseif ($Variant -eq 'trrr') {
  Join-Path $Root 'brand\trrr'
} else {
  Join-Path $Root 'site\assets\brand'
}
New-Item -ItemType Directory -Force -Path $brand | Out-Null
$fontFamily = 'Segoe Print'
$isRaTricolor = ($Variant -eq 'ra')
$raBands = @(
  [System.Drawing.Color]::FromArgb(255, 25, 23, 22),   # black ink #191716
  [System.Drawing.Color]::FromArgb(255, 181, 74, 36),  # muted burnt orange #B54A24
  [System.Drawing.Color]::FromArgb(255, 204, 146, 43)  # muted ochre gold #CC922B
)
if ($Variant -eq 'vc') {
  $navy = [System.Drawing.Color]::FromArgb(255, 69, 30, 37) # royal wine #451E25
  $gold = [System.Drawing.Color]::FromArgb(255, 200, 162, 88) # antique gold #C8A258
  $borderGold = $gold
  $paleGold = [System.Drawing.Color]::FromArgb(255, 217, 181, 106) # accent gold #D9B56A
} elseif ($Variant -eq 'erwr') {
  $navy = [System.Drawing.Color]::FromArgb(255, 26, 56, 41) # deep pine green #1A3829
  $gold = [System.Drawing.Color]::FromArgb(255, 240, 234, 214) # warm ivory white #F0EAD6
  $borderGold = [System.Drawing.Color]::FromArgb(255, 88, 122, 98) # soft sage green #587A62
  $paleGold = [System.Drawing.Color]::FromArgb(255, 250, 246, 232) # soft ivory highlight #FAF6E8
} elseif ($Variant -eq 'ra') {
  $navy = [System.Drawing.Color]::FromArgb(255, 25, 23, 22) # outer ink charcoal #191716
  $gold = [System.Drawing.Color]::FromArgb(255, 255, 249, 236) # warm ivory text #FFF9EC
  $borderGold = [System.Drawing.Color]::FromArgb(255, 232, 216, 184) # ivory gold inner frame #E8D8B8
  $paleGold = [System.Drawing.Color]::FromArgb(255, 21, 19, 17) # deep ink outline #151311
} elseif ($Variant -eq 'trrr') {
  $navy = [System.Drawing.Color]::FromArgb(255, 38, 33, 56) # deep manganese violet #262138
  $gold = [System.Drawing.Color]::FromArgb(255, 242, 240, 245) # cool violet-white #F2F0F5
  $borderGold = [System.Drawing.Color]::FromArgb(255, 197, 158, 82) # matte titanium gold #C59E52
  $paleGold = [System.Drawing.Color]::FromArgb(255, 255, 255, 255) # white stroke highlight #FFFFFF
} else {
  $navy = [System.Drawing.Color]::FromArgb(255, 36, 48, 56) # steel-blue charcoal #243038
  $gold = [System.Drawing.Color]::FromArgb(255, 196, 159, 86) # warm brass gold #C49F56
  $borderGold = $gold
  $paleGold = [System.Drawing.Color]::FromArgb(255, 217, 181, 106) # accent highlight #D9B56A
}
$exports = @(
  @{ Name = 'vicdata-icon-512.png'; Size = 512 },
  @{ Name = 'vicdata-icon-192.png'; Size = 192 },
  @{ Name = 'apple-touch-icon.png'; Size = 180 },
  @{ Name = 'vicdata-icon-64.png'; Size = 64 },
  @{ Name = 'vicdata-icon-48.png'; Size = 48 },
  @{ Name = 'favicon-32.png'; Size = 32 },
  @{ Name = 'favicon-16.png'; Size = 16 }
)

function New-RoundedPath([int]$size, [int]$inset = 0) {
  $radius = [Math]::Max(1, [Math]::Round($size * 0.18) - $inset)
  $diameter = $radius * 2
  $edge = $size - $inset - $diameter
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $path.AddArc($inset, $inset, $diameter, $diameter, 180, 90)
  $path.AddArc($edge, $inset, $diameter, $diameter, 270, 90)
  $path.AddArc($edge, $edge, $diameter, $diameter, 0, 90)
  $path.AddArc($inset, $edge, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  return $path
}

function Draw-SingleGoldBorder($graphics, [int]$size) {
  $inset = [Math]::Max(1, [Math]::Round($size * 0.06))
  $borderPath = New-RoundedPath $size $inset
  $pen = [System.Drawing.Pen]::new($borderGold, [Math]::Max(1, [Math]::Round($size * 0.022)))
  try {
    $graphics.DrawPath($pen, $borderPath)
  } finally {
    $pen.Dispose()
    $borderPath.Dispose()
  }
}

function Draw-InsetTricolor($graphics, [int]$size) {
  $inset = [Math]::Max(1, [Math]::Round($size * 0.06))
  $clipPath = New-RoundedPath $size $inset
  $state = $graphics.Save()
  try {
    $graphics.SetClip($clipPath)
    $innerH = [single]($size - ($inset * 2))
    $bandH = $innerH / 3.0
    for ($i = 0; $i -lt 3; $i++) {
      $y = [single]($inset + $bandH * $i)
      $h = [single]($bandH + 1.5)
      $brush = [System.Drawing.SolidBrush]::new($raBands[$i])
      try {
        $graphics.FillRectangle($brush, [single]$inset, $y, [single]$innerH, $h)
      } finally {
        $brush.Dispose()
      }
    }
  } finally {
    $graphics.Restore($state)
    $clipPath.Dispose()
  }
}

function Draw-CenteredLabel($graphics, [string]$text, [single]$centerX, [single]$centerY, [single]$fontSize, [single]$strokeWidth = 0) {
  $font = [System.Drawing.Font]::new($fontFamily, $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $format = [System.Drawing.StringFormat]::new()
  $format.Alignment = [System.Drawing.StringAlignment]::Center
  $format.LineAlignment = [System.Drawing.StringAlignment]::Center
  $brush = [System.Drawing.SolidBrush]::new($gold)
  $textPath = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $layout = [System.Drawing.RectangleF]::new(0, $centerY - $fontSize, $graphics.VisibleClipBounds.Width, $fontSize * 2)
  try {
    $textPath.AddString($text, $font.FontFamily, [int]$font.Style, $font.Size, $layout, $format)
    if ($strokeWidth -gt 0) {
      $stroke = [System.Drawing.Pen]::new($paleGold, $strokeWidth)
      $stroke.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
      $stroke.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
      $stroke.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
      try {
        $graphics.DrawPath($stroke, $textPath)
      } finally {
        $stroke.Dispose()
      }
    }
    $graphics.FillPath($brush, $textPath)
  } finally {
    $textPath.Dispose()
    $brush.Dispose()
    $format.Dispose()
    $font.Dispose()
  }
}

function Draw-Wordmark($graphics, [int]$size) {
  $fontSize = switch ($size) {
    512 { 146 }
    192 { 55 }
    180 { 51 }
    default { throw "Unsupported wordmark size: $size" }
  }
  $centerX = $size / 2
  $strokeWidth = if ($isRaTricolor) {
    switch ($size) {
      512 { 16 }
      192 { 6 }
      180 { 6 }
    }
  } else {
    [Math]::Max(1, [Math]::Round($size * 0.003))
  }
  Draw-CenteredLabel $graphics 'Vic3' $centerX ($size * 0.31) $fontSize $strokeWidth
  Draw-CenteredLabel $graphics 'Data' $centerX ($size * 0.50) ($fontSize * 0.78) $strokeWidth
  Draw-CenteredLabel $graphics 'Base' $centerX ($size * 0.68) ($fontSize * 0.78) $strokeWidth
}

function Draw-CompactV($graphics, [int]$size) {
  $centerY = $size * 0.54
  if ($size -eq 48) {
    $centerY++
  }
  $strokeWidth = if ($isRaTricolor) {
    switch ($size) {
      64 { 3.2 }
      48 { 2.5 }
      32 { 2.0 }
      16 { 1.4 }
      default { 2.0 }
    }
  } else {
    0
  }
  Draw-CenteredLabel $graphics 'V' ($size / 2) $centerY ($size * 0.82) $strokeWidth
}

function Write-Png([string]$file, [int]$size) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $graphics.Clear([System.Drawing.Color]::Transparent)
  try {
    $outerPath = New-RoundedPath $size
    $navyBrush = [System.Drawing.SolidBrush]::new($navy)
    try {
      $graphics.FillPath($navyBrush, $outerPath)
    } finally {
      $navyBrush.Dispose()
      $outerPath.Dispose()
    }

    if ($isRaTricolor) {
      Draw-InsetTricolor $graphics $size
    }
    Draw-SingleGoldBorder $graphics $size
    if ($size -ge 180) {
      Draw-Wordmark $graphics $size
    } else {
      Draw-CompactV $graphics $size
    }

    $bitmap.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

$bgHex = '#243038'
$fillHex = '#C49F56'
$borderHex = '#C49F56'
$strokeHex = '#D9B56A'
if ($Variant -eq 'vc') {
  $bgHex = '#451E25'
  $fillHex = '#C8A258'
  $borderHex = '#C8A258'
  $strokeHex = '#D9B56A'
} elseif ($Variant -eq 'erwr') {
  $bgHex = '#1A3829'
  $fillHex = '#F0EAD6'
  $borderHex = '#587A62'
  $strokeHex = '#FAF6E8'
} elseif ($Variant -eq 'ra') {
  $bgHex = '#191716'
  $fillHex = '#FFF9EC'
  $borderHex = '#E8D8B8'
  $strokeHex = '#151311'
} elseif ($Variant -eq 'trrr') {
  $bgHex = '#262138'
  $fillHex = '#F2F0F5'
  $borderHex = '#C59E52'
  $strokeHex = '#FFFFFF'
}

if ($isRaTricolor) {
  $svg = @"
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <clipPath id="raTriClipFull">
      <rect x="31" y="31" width="450" height="450" rx="72"/>
    </clipPath>
  </defs>
  <rect width="512" height="512" rx="92" fill="$bgHex"/>
  <g clip-path="url(#raTriClipFull)">
    <rect x="31" y="31" width="450" height="151" fill="#191716"/>
    <rect x="31" y="181" width="450" height="151" fill="#B54A24"/>
    <rect x="31" y="331" width="450" height="151" fill="#CC922B"/>
  </g>
  <rect x="31" y="31" width="450" height="450" rx="72" fill="none" stroke="$borderHex" stroke-width="11"/>
  <g fill="$fillHex" stroke="$strokeHex" stroke-width="16" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill" font-family="Segoe Print, Segoe UI, cursive" font-weight="700" text-anchor="middle">
    <text x="256" y="191" font-size="146">Vic3</text>
    <text x="256" y="292" font-size="114">Data</text>
    <text x="256" y="391" font-size="114">Base</text>
  </g>
</svg>
"@

  $compactSvg = @"
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <clipPath id="raTriClipCompact">
      <rect x="33" y="33" width="446" height="446" rx="74"/>
    </clipPath>
  </defs>
  <rect width="512" height="512" rx="96" fill="$bgHex"/>
  <g clip-path="url(#raTriClipCompact)">
    <rect x="33" y="33" width="446" height="150" fill="#191716"/>
    <rect x="33" y="182" width="446" height="150" fill="#B54A24"/>
    <rect x="33" y="331" width="446" height="150" fill="#CC922B"/>
  </g>
  <rect x="33" y="33" width="446" height="446" rx="74" fill="none" stroke="$borderHex" stroke-width="12"/>
  <text x="256" y="390" fill="$fillHex" stroke="$strokeHex" stroke-width="26" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill" font-family="Segoe Print, Segoe UI, cursive" font-weight="700" font-size="380" text-anchor="middle">V</text>
</svg>
"@
} else {
  $svg = @"
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="92" fill="$bgHex"/>
  <rect x="31" y="31" width="450" height="450" rx="72" fill="none" stroke="$borderHex" stroke-width="11"/>
  <g fill="$fillHex" stroke="$strokeHex" stroke-width="1.5" paint-order="stroke fill" font-family="Segoe Print, Segoe UI, cursive" font-weight="700" text-anchor="middle">
    <text x="256" y="191" font-size="146">Vic3</text>
    <text x="256" y="292" font-size="114">Data</text>
    <text x="256" y="391" font-size="114">Base</text>
  </g>
</svg>
"@

  $compactSvg = @"
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="$bgHex"/>
  <rect x="33" y="33" width="446" height="446" rx="74" fill="none" stroke="$borderHex" stroke-width="12"/>
  <text x="256" y="390" fill="$fillHex" stroke="$strokeHex" stroke-width="2" paint-order="stroke fill" font-family="Segoe Print, Segoe UI, cursive" font-weight="700" font-size="380" text-anchor="middle">V</text>
</svg>
"@
}

Set-Content -LiteralPath (Join-Path $brand 'vicdata-icon.svg') -Value $svg -Encoding utf8
Set-Content -LiteralPath (Join-Path $brand 'vicdata-icon-compact.svg') -Value $compactSvg -Encoding utf8
foreach ($export in $exports) {
  Write-Png (Join-Path $brand $export.Name) $export.Size
}
