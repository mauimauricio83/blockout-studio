# Draws the app icon (a blockout figure on a grid) and writes icon.ico + icon.png
Add-Type -AssemblyName System.Drawing
$dir = $PSScriptRoot
function New-IconPng([int]$s) {
  $b = New-Object Drawing.Bitmap $s, $s; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'
  $k = $s / 256.0; $g.ScaleTransform($k, $k)
  $p = New-Object Drawing.Drawing2D.GraphicsPath; $r = 88
  $p.AddArc(4,4,$r,$r,180,90); $p.AddArc(252-$r,4,$r,$r,270,90); $p.AddArc(252-$r,252-$r,$r,$r,0,90); $p.AddArc(4,252-$r,$r,$r,90,90); $p.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(38,40,45))), $p)
  $g.SetClip($p)
  $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(222,224,228))), 0,168,256,88)
  $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(150,154,162)), 5
  if ($s -ge 32) { foreach ($x in -120,-20,75,128,181,276,376) { $g.DrawLine($pen, [single](128+($x-128)*0.45), 168, [single]$x, 256) }; $g.DrawLine($pen, 0,204,256,204) }
  $o = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255,138,61)); $d = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(214,102,32))
  $g.FillRectangle($o, 88,100,58,116); $g.FillRectangle($d, 146,100,24,116)
  $g.FillRectangle($o, 102,42,38,46); $g.FillRectangle($d, 140,42,16,46)
  $g.Dispose(); $m = New-Object IO.MemoryStream; $b.Save($m, [Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); ,$m.ToArray()
}
$sizes = 16,24,32,48,64,256; $png = @(); foreach ($s in $sizes) { $png += ,(New-IconPng $s) }
[IO.File]::WriteAllBytes("$dir\icon-1024.png", (New-IconPng 1024)); [IO.File]::WriteAllBytes("$dir\icon.png", $png[4]); [IO.File]::WriteAllBytes("$dir\icon-256.png", $png[5])
$ms = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $ms
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count); $off = 6 + 16 * $sizes.Count
for ($i=0; $i -lt $sizes.Count; $i++) { $z = [byte]($sizes[$i] % 256); $w.Write($z); $w.Write($z); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$png[$i].Length); $w.Write([uint32]$off); $off += $png[$i].Length }
foreach ($x in $png) { $w.Write([byte[]]$x) }
[IO.File]::WriteAllBytes("$dir\icon.ico", $ms.ToArray())
