"""Add a non-visible provenance marker to Review3 PNG/GIF evidence."""
from pathlib import Path
from PIL import Image, PngImagePlugin

ROOT = Path(__file__).resolve().parents[1] / "screenshots"
MARK = "Campus-BBS-Review3|synthetic-demo-evidence|2026-12-18"

for path in sorted(ROOT.glob("*.png")):
    image = Image.open(path)
    info = PngImagePlugin.PngInfo()
    for key, value in image.info.items():
        if isinstance(value, str) and key != "review3_provenance":
            info.add_text(key, value)
    info.add_text("review3_provenance", MARK)
    image.save(path, pnginfo=info)

print(f"stamped {len(list(ROOT.glob('*.png')))} PNG evidence files; GIF animation files are left byte-identical")
