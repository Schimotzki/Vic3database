param(
  [string]$Database = "database/vic3_1.13.9",
  [string]$ProvinceMap = "D:\SteamLibrary\steamapps\common\Victoria 3\game\map_data\provinces.png",
  [string]$TerrainFile = "D:\SteamLibrary\steamapps\common\Victoria 3\game\map_data\province_terrains.txt",
  [string]$OutFile = "site/map-data.js",
  [int]$Width = 0,
  [int]$Height = 0
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

if (-not ("VicdataMapRunEncoder" -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

public sealed class VicdataMapRunData
{
    public int[] StateRuns { get; private set; }
    public int[] OwnerRuns { get; private set; }
    public int[] TerrainRuns { get; private set; }

    public VicdataMapRunData(int[] stateRuns, int[] ownerRuns, int[] terrainRuns)
    {
        StateRuns = stateRuns;
        OwnerRuns = ownerRuns;
        TerrainRuns = terrainRuns;
    }
}

public static class VicdataMapRunEncoder
{
    public static VicdataMapRunData Encode(
        byte[] pixels,
        int stride,
        int sourceWidth,
        int sourceHeight,
        int width,
        int height,
        Hashtable stateByColor,
        Hashtable ownerByColor,
        Hashtable terrainByColor)
    {
        var stateRuns = new List<int>();
        var ownerRuns = new List<int>();
        var terrainRuns = new List<int>();
        int lastState = -1, stateLength = 0;
        int lastOwner = -1, ownerLength = 0;
        int lastTerrain = -1, terrainLength = 0;

        for (int y = 0; y < height; y++)
        {
            int sourceY = Math.Min(sourceHeight - 1, (int)((long)y * sourceHeight / height));
            for (int x = 0; x < width; x++)
            {
                int sourceX = Math.Min(sourceWidth - 1, (int)((long)x * sourceWidth / width));
                int offset = sourceY * stride + sourceX * 4;
                int color = (pixels[offset + 2] << 16) | (pixels[offset + 1] << 8) | pixels[offset];
                AddValue(stateRuns, ref lastState, ref stateLength, Lookup(stateByColor, color));
                AddValue(ownerRuns, ref lastOwner, ref ownerLength, Lookup(ownerByColor, color));
                AddValue(terrainRuns, ref lastTerrain, ref terrainLength, Lookup(terrainByColor, color));
            }
        }

        Flush(stateRuns, lastState, stateLength);
        Flush(ownerRuns, lastOwner, ownerLength);
        Flush(terrainRuns, lastTerrain, terrainLength);
        return new VicdataMapRunData(stateRuns.ToArray(), ownerRuns.ToArray(), terrainRuns.ToArray());
    }

    private static int Lookup(Hashtable values, int color)
    {
        object value = values[color];
        return value == null ? 0 : (int)value;
    }

    private static void AddValue(List<int> runs, ref int last, ref int length, int value)
    {
        if (value == last)
        {
            length++;
            return;
        }
        Flush(runs, last, length);
        last = value;
        length = 1;
    }

    private static void Flush(List<int> runs, int value, int length)
    {
        if (value < 0) return;
        runs.Add(value);
        runs.Add(length);
    }

    public static string ComputeStatePolesJson(
        int[] stateRuns,
        int width,
        int height,
        string[] stateKeys,
        string[] seaKeys,
        out int poleCount)
    {
        int totalPixels = width * height;
        int[] indexes = new int[totalPixels];
        int cursor = 0;
        for (int i = 0; i < stateRuns.Length; i += 2)
        {
            int idx = stateRuns[i];
            int len = stateRuns[i + 1];
            int end = Math.Min(totalPixels, cursor + len);
            for (int p = cursor; p < end; p++) indexes[p] = idx;
            cursor = end;
        }

        var seaSet = new HashSet<string>(seaKeys ?? new string[0], StringComparer.Ordinal);
        int numStates = stateKeys.Length;
        int halfW = width / 2;

        int[] area = new int[numStates];
        double[] sumX = new double[numStates];
        double[] sumY = new double[numStates];
        int[] leftCount = new int[numStates];
        int[] minX = new int[numStates];
        int[] maxX = new int[numStates];
        int[] minY = new int[numStates];
        int[] maxY = new int[numStates];
        for (int i = 0; i < numStates; i++)
        {
            minX[i] = width;
            maxX[i] = -1;
            minY[i] = height;
            maxY[i] = -1;
        }

        for (int y = 0; y < height; y++)
        {
            int rowStart = y * width;
            for (int x = 0; x < width; x++)
            {
                int idx = indexes[rowStart + x];
                if (idx <= 0 || idx >= numStates) continue;
                area[idx]++;
                sumX[idx] += x;
                sumY[idx] += y;
                if (x < halfW) leftCount[idx]++;
                if (x < minX[idx]) minX[idx] = x;
                if (x > maxX[idx]) maxX[idx] = x;
                if (y < minY[idx]) minY[idx] = y;
                if (y > maxY[idx]) maxY[idx] = y;
            }
        }

        const float W_H = 1.0f;
        const float W_V = 1.45f;
        const float W_D = 1.75f;
        const float INF = 1000000.0f;

        var sb = new StringBuilder();
        sb.Append("{");
        bool firstEntry = true;
        poleCount = 0;

        for (int idx = 1; idx < numStates; idx++)
        {
            string key = stateKeys[idx];
            if (string.IsNullOrEmpty(key) || area[idx] == 0) continue;
            if (seaSet.Contains(key)) continue;

            bool wraps = (maxX[idx] - minX[idx]) > halfW;
            double cy = sumY[idx] / area[idx];
            double cx;
            int boxMinX;
            int boxMaxX;
            double cxU;

            if (wraps)
            {
                cx = (((sumX[idx] + (double)leftCount[idx] * width) / area[idx]) % width + width) % width;
                int uMinX = width * 2;
                int uMaxX = -1;
                for (int y = minY[idx]; y <= maxY[idx]; y++)
                {
                    int rowStart = y * width;
                    for (int x = minX[idx]; x <= maxX[idx]; x++)
                    {
                        if (indexes[rowStart + x] != idx) continue;
                        int ux = x < halfW ? x + width : x;
                        if (ux < uMinX) uMinX = ux;
                        if (ux > uMaxX) uMaxX = ux;
                    }
                }
                boxMinX = uMinX;
                boxMaxX = uMaxX;
                cxU = cx < halfW ? cx + width : cx;
            }
            else
            {
                cx = sumX[idx] / area[idx];
                boxMinX = minX[idx];
                boxMaxX = maxX[idx];
                cxU = cx;
            }

            int bboxW = boxMaxX - boxMinX + 1;
            int bboxH = maxY[idx] - minY[idx] + 1;
            int step = (bboxW * bboxH <= 80000) ? 1 : 4;
            int gw = (bboxW + step - 1) / step + 2;
            int gh = (bboxH + step - 1) / step + 2;
            float[] dt = new float[gw * gh];

            for (int gy = 1; gy < gh - 1; gy++)
            {
                int sy = Math.Min(maxY[idx], minY[idx] + (gy - 1) * step);
                int rowStart = sy * width;
                int rowBase = gy * gw;
                for (int gx = 1; gx < gw - 1; gx++)
                {
                    int ux = Math.Min(boxMaxX, boxMinX + (gx - 1) * step);
                    int sx = ux % width;
                    if (indexes[rowStart + sx] == idx) dt[rowBase + gx] = INF;
                }
            }

            for (int gy = 1; gy < gh - 1; gy++)
            {
                int rowBase = gy * gw;
                int up = (gy - 1) * gw;
                for (int gx = 1; gx < gw - 1; gx++)
                {
                    int p = rowBase + gx;
                    float val = dt[p];
                    if (val == 0.0f) continue;
                    float m = val;
                    float d1 = dt[p - 1] + W_H; if (d1 < m) m = d1;
                    float d2 = dt[up + gx] + W_V; if (d2 < m) m = d2;
                    float d3 = dt[up + gx - 1] + W_D; if (d3 < m) m = d3;
                    float d4 = dt[up + gx + 1] + W_D; if (d4 < m) m = d4;
                    dt[p] = m;
                }
            }

            float maxDt = 0.0f;
            for (int gy = gh - 2; gy >= 1; gy--)
            {
                int rowBase = gy * gw;
                int down = (gy + 1) * gw;
                for (int gx = gw - 2; gx >= 1; gx--)
                {
                    int p = rowBase + gx;
                    float val = dt[p];
                    if (val == 0.0f) continue;
                    float m = val;
                    float d1 = dt[p + 1] + W_H; if (d1 < m) m = d1;
                    float d2 = dt[down + gx] + W_V; if (d2 < m) m = d2;
                    float d3 = dt[down + gx + 1] + W_D; if (d3 < m) m = d3;
                    float d4 = dt[down + gx - 1] + W_D; if (d4 < m) m = d4;
                    dt[p] = m;
                    if (m > maxDt) maxDt = m;
                }
            }

            double maxClearancePx = 0.0;
            var candidates = new List<int[]>();
            if (maxDt <= 0.0f)
            {
                int fx = ((int)Math.Round(cx) % width + width) % width;
                int fy = Math.Min(height - 1, Math.Max(0, (int)Math.Round(cy)));
                candidates.Add(new int[] { fx, fy });
            }
            else
            {
                maxClearancePx = Math.Round((double)maxDt * step * 100.0) / 100.0;
                float thresh = maxDt * 0.84f;
                double normSpan = Math.Max((double)Math.Max(bboxW, bboxH), 10.0);
                var scored = new List<Tuple<double, int, int, int>>();
                for (int gy = 1; gy < gh - 1; gy++)
                {
                    int sy = Math.Min(maxY[idx], minY[idx] + (gy - 1) * step);
                    int rowBase = gy * gw;
                    for (int gx = 1; gx < gw - 1; gx++)
                    {
                        float d = dt[rowBase + gx];
                        if (d < thresh) continue;
                        int ux = Math.Min(boxMaxX, boxMinX + (gx - 1) * step);
                        double dx = ux - cxU;
                        double dy = sy - cy;
                        double distNorm = Math.Sqrt(dx * dx + dy * dy) / normSpan;
                        double score = distNorm - 0.35 * ((double)d / (double)maxDt);
                        scored.Add(Tuple.Create(score, ux, ux % width, sy));
                    }
                }
                scored.Sort((a, b) =>
                {
                    int c = a.Item1.CompareTo(b.Item1);
                    if (c != 0) return c;
                    c = a.Item4.CompareTo(b.Item4);
                    if (c != 0) return c;
                    return a.Item2.CompareTo(b.Item2);
                });

                var chosenU = new List<int[]>();
                foreach (var item in scored)
                {
                    int ux = item.Item2;
                    int px = item.Item3;
                    int py = item.Item4;
                    bool ok = true;
                    foreach (var chosen in chosenU)
                    {
                        if (Math.Abs(ux - chosen[0]) < 18 && Math.Abs(py - chosen[1]) < 10)
                        {
                            ok = false;
                            break;
                        }
                    }
                    if (!ok) continue;
                    chosenU.Add(new int[] { ux, py });
                    candidates.Add(new int[] { px, py });
                    if (candidates.Count >= 8) break;
                }
                if (candidates.Count == 0)
                {
                    int fx = ((int)Math.Round(cx) % width + width) % width;
                    int fy = Math.Min(height - 1, Math.Max(0, (int)Math.Round(cy)));
                    candidates.Add(new int[] { fx, fy });
                }
            }

            if (!firstEntry) sb.Append(",");
            firstEntry = false;
            sb.Append("\"");
            sb.Append(key.Replace("\\", "\\\\").Replace("\"", "\\\""));
            sb.Append("\":{\"c\":");
            sb.Append(maxClearancePx.ToString("0.##", CultureInfo.InvariantCulture));
            sb.Append(",\"p\":[");
            for (int cIdx = 0; cIdx < candidates.Count; cIdx++)
            {
                if (cIdx > 0) sb.Append(",");
                sb.Append("[");
                sb.Append(candidates[cIdx][0].ToString(CultureInfo.InvariantCulture));
                sb.Append(",");
                sb.Append(candidates[cIdx][1].ToString(CultureInfo.InvariantCulture));
                sb.Append("]");
            }
            sb.Append("]}");
            poleCount++;
        }

        sb.Append("}");
        return sb.ToString();
    }
}
'@
}

function Read-Utf8Json($Path) {
  $text = [System.IO.File]::ReadAllText((Resolve-Path $Path), [System.Text.Encoding]::UTF8)
  $text = $text.TrimStart([char]0xFEFF)
  return $text | ConvertFrom-Json
}

function Normalize-ProvinceColor($Value) {
  $raw = [string]$Value
  if ($raw -match '^x?([0-9a-fA-F]{6})$') {
    return "x$($matches[1].ToUpperInvariant())"
  }
  return ""
}

function Convert-ProvinceColorToRgb($Value) {
  $raw = [string]$Value
  if ($raw -match '^x?([0-9a-fA-F]{6})$') {
    return [Convert]::ToInt32($matches[1], 16)
  }
  return -1
}

function Write-RunPairs($Writer, $Runs) {
  $writer.Write("[")
  for ($i = 0; $i -lt $Runs.Count; $i += 1) {
    if ($i -gt 0) { $writer.Write(",") }
    $writer.Write($Runs[$i])
  }
  $writer.Write("]")
}

$stateRegionsFile = Join-Path $Database "state_regions.json"
if (-not (Test-Path -LiteralPath (Join-Path $Database "state_regions.json") -PathType Leaf)) {
  throw "Missing state region database: $stateRegionsFile"
}
$stateRegions = Read-Utf8Json $stateRegionsFile
$stateKeys = New-Object System.Collections.Generic.List[string]
$stateKeys.Add("") | Out-Null
$stateIndexByKey = @{}
$colorToIndex = @{}
$ownerKeys = New-Object System.Collections.Generic.List[string]
$ownerKeys.Add("") | Out-Null
$ownerIndexByTag = @{}
$colorToOwnerIndex = @{}
$terrainKeys = New-Object System.Collections.Generic.List[string]
$terrainKeys.Add("") | Out-Null
$terrainIndexByKey = @{}
$colorToTerrainIndex = @{}

foreach ($line in [System.IO.File]::ReadLines((Resolve-Path $TerrainFile))) {
  $terrainMatch = [regex]::Match($line, '^x([0-9A-Fa-f]{6})\s*=\s*"([^"]+)"')
  if (-not $terrainMatch.Success) { continue }
  $provinceColor = "x$($terrainMatch.Groups[1].Value.ToUpperInvariant())"
  $terrainKey = [string]$terrainMatch.Groups[2].Value
  if (-not $terrainIndexByKey.ContainsKey($terrainKey)) {
    $terrainIndexByKey[$terrainKey] = $terrainKeys.Count
    $terrainKeys.Add($terrainKey) | Out-Null
  }
  $provinceRgb = Convert-ProvinceColorToRgb $provinceColor
  $colorToTerrainIndex[$provinceRgb] = [int]$terrainIndexByKey[$terrainKey]
}

foreach ($stateRegion in $stateRegions) {
  $index = $stateKeys.Count
  $stateKeys.Add([string]$stateRegion.key) | Out-Null
  $stateIndexByKey[[string]$stateRegion.key] = $index
  foreach ($color in @($stateRegion.province_colors)) {
    $normalized = Normalize-ProvinceColor $color
    if ($normalized) {
      $colorRgb = Convert-ProvinceColorToRgb $normalized
      if ($colorRgb -ge 0) { $colorToIndex[$colorRgb] = $index }
    }
  }
  foreach ($owner in @($stateRegion.starting_province_owners)) {
    $tag = [string]$owner.tag
    if (-not $tag) { continue }
    if (-not $ownerIndexByTag.ContainsKey($tag)) {
      $ownerIndexByTag[$tag] = $ownerKeys.Count
      $ownerKeys.Add($tag) | Out-Null
    }
    $ownerIndex = [int]$ownerIndexByTag[$tag]
    foreach ($color in @($owner.province_colors)) {
      $normalized = Normalize-ProvinceColor $color
      if ($normalized) {
        $colorRgb = Convert-ProvinceColorToRgb $normalized
        if ($colorRgb -ge 0) { $colorToOwnerIndex[$colorRgb] = $ownerIndex }
      }
    }
  }
}

$sourceBitmap = [System.Drawing.Bitmap]::FromFile((Resolve-Path $ProvinceMap))
$bitmap = $null
$bitmapData = $null
try {
  if ($Width -le 0) { $Width = $sourceBitmap.Width }
  if ($Height -le 0) { $Height = $sourceBitmap.Height }
  $bitmap = New-Object System.Drawing.Bitmap -ArgumentList $sourceBitmap.Width, $sourceBitmap.Height, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.DrawImage($sourceBitmap, 0, 0, $sourceBitmap.Width, $sourceBitmap.Height)
  } finally {
    $graphics.Dispose()
  }
  $rect = New-Object System.Drawing.Rectangle -ArgumentList 0, 0, $bitmap.Width, $bitmap.Height
  $bitmapData = $bitmap.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $stride = [Math]::Abs($bitmapData.Stride)
  $pixelBytes = New-Object byte[] ($stride * $bitmap.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($bitmapData.Scan0, $pixelBytes, 0, $pixelBytes.Length)

  $encodedRuns = [VicdataMapRunEncoder]::Encode(
    $pixelBytes,
    $stride,
    $bitmap.Width,
    $bitmap.Height,
    $Width,
    $Height,
    $colorToIndex,
    $colorToOwnerIndex,
    $colorToTerrainIndex
  )
  $runs = $encodedRuns.StateRuns
  $ownerRuns = $encodedRuns.OwnerRuns
  $terrainRuns = $encodedRuns.TerrainRuns
} finally {
  if ($bitmapData -ne $null -and $bitmap -ne $null) {
    $bitmap.UnlockBits($bitmapData)
  }
  if ($bitmap -ne $null) {
    $bitmap.Dispose()
  }
  $sourceBitmap.Dispose()
}

$seaStateKeys = New-Object System.Collections.Generic.HashSet[string]
$strategicRegionsFile = Join-Path $Database "strategic_regions.json"
if (Test-Path -LiteralPath $strategicRegionsFile -PathType Leaf) {
  $strategicRegions = Read-Utf8Json $strategicRegionsFile
  foreach ($region in @($strategicRegions)) {
    $sourceFile = [string]$region.source_file
    if ($sourceFile -like "*water_strategic_regions*") {
      foreach ($st in @($region.states)) {
        $sk = if ($st -is [string]) { $st } else { [string]$st.key }
        if ($sk) { $seaStateKeys.Add($sk) | Out-Null }
      }
    }
  }
}

$statePoleCount = 0
$statePolesJson = [VicdataMapRunEncoder]::ComputeStatePolesJson(
  $runs,
  $Width,
  $Height,
  $stateKeys.ToArray(),
  [System.Linq.Enumerable]::ToArray($seaStateKeys),
  [ref]$statePoleCount
)

$outPath = Resolve-Path -LiteralPath (Split-Path $OutFile -Parent)
$fullOut = Join-Path $outPath (Split-Path $OutFile -Leaf)
$writer = New-Object System.IO.StreamWriter($fullOut, $false, (New-Object System.Text.UTF8Encoding($false)))
try {
  $writer.Write("window.VIC3_MAP_DATA={")
  $writer.Write("""width"":$Width,""height"":$Height,")
  $writer.Write("""stateKeys"":")
  $writer.Write(($stateKeys | ConvertTo-Json -Compress))
  $writer.Write(",""ownerKeys"":")
  $writer.Write(($ownerKeys | ConvertTo-Json -Compress))
  $writer.Write(",""terrainKeys"":")
  $writer.Write(($terrainKeys | ConvertTo-Json -Compress))
  $writer.Write(",""runs"":[")
  for ($i = 0; $i -lt $runs.Count; $i += 1) {
    if ($i -gt 0) { $writer.Write(",") }
    $writer.Write($runs[$i])
  }
  $writer.Write("],""ownerRuns"":")
  Write-RunPairs $writer $ownerRuns
  $writer.Write(",""terrainRuns"":")
  Write-RunPairs $writer $terrainRuns
  $writer.Write(",""statePoles"":")
  $writer.Write($statePolesJson)
  $writer.Write("};")
  $writer.WriteLine()
} finally {
  $writer.Dispose()
}

Write-Output (@{
  outFile = $fullOut
  width = $Width
  height = $Height
  stateCount = $stateKeys.Count - 1
  ownerCount = $ownerKeys.Count - 1
  statePoleCount = $statePoleCount
  runPairs = [int]($runs.Count / 2)
  ownerRunPairs = [int]($ownerRuns.Count / 2)
  terrainRunPairs = [int]($terrainRuns.Count / 2)
} | ConvertTo-Json -Compress)
