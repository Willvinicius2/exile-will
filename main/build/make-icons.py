"""Makes every icon from icons/art.png (1024x1024, transparent). Needs Pillow."""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ICONS = Path(__file__).parent / "icons"
IMAGES = Path(__file__).parents[2] / "renderer/public/images"
SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024]


def shrink(art, size, shown=None):
    shown = shown or size
    if shown > 64:
        return art.resize((size, size), Image.Resampling.LANCZOS)
    # Tiny icons go dark and lose the eyes, so they get only the face, in a
    # circle, with more light and sharper edges.
    if shown <= 48:
        art = art.crop((172, 112, 852, 792))
        circle = Image.new("L", art.size)
        ImageDraw.Draw(circle).ellipse((4, 4, 676, 676), fill=255)
        art.putalpha(ImageChops.darker(art.getchannel("A"), circle))
    small = art.resize((size, size), Image.Resampling.LANCZOS)
    alpha = small.getchannel("A")
    small = ImageEnhance.Brightness(small.convert("RGB")).enhance(1.9)
    small = ImageEnhance.Color(small).enhance(1.2)
    small = small.filter(ImageFilter.UnsharpMask(1, 60, 0))
    small.putalpha(alpha)
    return small


def main():
    art = Image.open(ICONS / "art.png").convert("RGBA")
    by_size = {size: shrink(art, size) for size in SIZES}
    for size, image in by_size.items():
        image.save(ICONS / f"{size}x{size}.png")
    by_size[512].save(ICONS / "icon.png")
    ico = [16, 24, 32, 48, 64, 128, 256]
    by_size[256].save(ICONS / "icon.ico", sizes=[(s, s) for s in ico], append_images=[by_size[s] for s in ico[:-1]])
    art.save(ICONS / "icon.icns")
    # The program shows this one at 24 and 48 px.
    shrink(art, 128, 64).save(IMAGES / "exile-play.png")


main()
