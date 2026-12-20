$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Drawing.Text;

public class IconGen {
    // baseFontSize is expressed at a 512px reference canvas and scaled to the requested size.
    public static void CreateIcon(int size, string path, float baseFontSize) {
        using (Bitmap bmp = new Bitmap(size, size))
        using (Graphics g = Graphics.FromImage(bmp)) {
            // Solid dark #0a0a0a background (opaque, fills 100% so adaptive masks never reveal transparency)
            g.Clear(Color.FromArgb(255, 10, 10, 10));
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

            float scale = size / 512.0f;
            float fontSizeInPixels = baseFontSize * scale;

            FontFamily family;
            try {
                family = new FontFamily("Inter");
            } catch {
                family = new FontFamily("Arial");
            }

            using (StringFormat sf = new StringFormat()) {
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;

                RectangleF rect = new RectangleF(0, 0, size, size);

                using (GraphicsPath pathText = new GraphicsPath()) {
                    pathText.AddString("WatchIt", family, (int)FontStyle.Bold, fontSizeInPixels, rect, sf);
                    using (Pen pen = new Pen(Color.White, 2.0f * scale)) {
                        pen.LineJoin = LineJoin.Round;
                        g.DrawPath(pen, pathText);
                    }
                    g.FillPath(Brushes.White, pathText);
                }
            }

            bmp.Save(path, ImageFormat.Png);
        }
    }
}
"@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing

$publicDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\public"))

# Standard "any" icons
[IconGen]::CreateIcon(192, (Join-Path $publicDir "pwa-192x192.png"), 86.0)
[IconGen]::CreateIcon(512, (Join-Path $publicDir "pwa-512x512.png"), 86.0)

# Maskable icon: wordmark kept inside the central safe zone (Android adaptive masks crop to ~80% circle)
[IconGen]::CreateIcon(512, (Join-Path $publicDir "pwa-maskable-512x512.png"), 62.0)

# iOS home screen icon (exact 180x180, opaque)
[IconGen]::CreateIcon(180, (Join-Path $publicDir "apple-touch-icon.png"), 84.0)

Write-Host "PWA icons generated successfully in $publicDir"
