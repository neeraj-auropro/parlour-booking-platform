#!/usr/bin/env python3
"""Gallery photos (CX-005, D-002): turn the original photos into small WebP files for the app.

Photos live in the repo, not in Firebase Storage (which needs the paid Blaze plan). Only the
compressed sizes are committed and served; the originals never are (CX-005 V-1).

  python tools/run.py gallery            build: originals -> web-ui/public/gallery/*.webp + manifest
  python tools/run.py gallery-samples    write placeholder originals and pairs (C-008) and the photo list

Adding real photos (needs Pillow once: python -m pip install --user Pillow==11.3.0):
  1. Put the originals (JPEG/PNG/WebP, any size) in web-ui/gallery-originals/ (git-ignored).
  2. List each one, in the order to show, in web-ui/gallery/photos.json:
       {"id": "bridal-01", "file": "IMG_2041.jpg", "alt": "Bridal look with gold jewellery", "category": "Bridal"}
     id: lowercase letters, digits and dashes. alt: what the photo shows, for screen readers.
  3. python tools/run.py gallery, then commit web-ui/gallery/photos.json, web-ui/public/gallery/ and
     web-ui/src/gallery/photos.generated.json. No faces or names of customers without their consent.

Before/after pairs (CX-006) go in the same file under "pairs":
       {"id": "bridal-pair-01", "before": "IMG_1.jpg", "after": "IMG_2.jpg", "alt": "Bridal look", "category": "Bridal"}
  Take both from the same spot. The after photo is centre-cropped to the before photo's shape and scaled to its
  size, so the two line up under the slider.
"""
import base64
import hashlib
import io
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web-ui"
ORIGINALS = WEB / "gallery-originals"
LIST = WEB / "gallery" / "photos.json"
OUT = WEB / "public" / "gallery"
MANIFEST = WEB / "src" / "gallery" / "photos.generated.json"

WIDTHS = [360, 720, 1080, 1600]  # phone grid (1x-3x), full screen on phones, tablets and laptops
QUALITY = 72  # WebP quality: visually clean for photos at a fraction of JPEG's size
PREVIEW_WIDTH = 16  # the blurred placeholder shown while a photo loads, inlined in the manifest
ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def pillow():
    try:
        from PIL import Image, ImageOps  # noqa: F401
    except ImportError:
        sys.exit("Pillow is needed: python -m pip install --user Pillow==11.3.0")
    from PIL import Image, ImageOps
    return Image, ImageOps


def webp(img, quality):
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=quality, method=6, exif=b"", xmp=b"")  # never camera metadata (GPS)
    return buf.getvalue()


def sized(Image, img, width):
    height = round(img.height * width / img.width)
    return img.resize((width, height), Image.LANCZOS)


def upright_srgb(Image, ImageOps, opened):
    """Upright, in sRGB (iPhone photos are Display P3: unconverted they look dull), on white if transparent."""
    from PIL import ImageCms
    img = ImageOps.exif_transpose(opened)
    icc = img.info.get("icc_profile")
    if icc:
        mode = "RGBA" if "A" in img.getbands() else "RGB"
        img = ImageCms.profileToProfile(img, ImageCms.ImageCmsProfile(io.BytesIO(icc)),
                                        ImageCms.createProfile("sRGB"), outputMode=mode)
    if "A" in img.getbands() or img.mode == "P":
        rgba = img.convert("RGBA")
        img = Image.new("RGB", rgba.size, "white")
        img.paste(rgba, mask=rgba.getchannel("A"))
    img = img.convert("RGB")
    img.info.pop("icc_profile", None)  # now plain sRGB: no profile travels into the served files
    return img


def load(Image, ImageOps, file):
    src = ORIGINALS / file
    if not src.exists():
        sys.exit(f"missing original: {src}")
    with Image.open(src) as opened:
        return upright_srgb(Image, ImageOps, opened)


def serve(Image, img, pid, written):
    """Write one picture's WebP sizes; return its `files` and inline `preview`."""
    widths = [w for w in WIDTHS if w <= img.width] or [img.width]
    files = []
    for w in widths:
        data = webp(sized(Image, img, w), QUALITY)
        name = f"{pid}-{w}-{hashlib.sha256(data).hexdigest()[:8]}.webp"
        (OUT / name).write_bytes(data)
        written.add(name)
        files.append({"width": w, "src": f"/gallery/{name}"})
    preview = webp(sized(Image, img, PREVIEW_WIDTH), 40)
    print(f"{pid}: {img.width}x{img.height} -> " +
          ", ".join(f"{f['width']}px {(OUT / f['src'].split('/')[-1]).stat().st_size // 1024} KB" for f in files))
    return {"preview": "data:image/webp;base64," + base64.b64encode(preview).decode("ascii"), "files": files}


def check(e, kind):
    if not ID.match(e["id"]):
        sys.exit(f"photos.json: bad {kind} id {e['id']!r} (use lowercase letters, digits and dashes)")
    if not e.get("alt", "").strip() or not e.get("category", "").strip():
        sys.exit(f"photos.json: {e['id']} needs an alt text and a category")


def matched(Image, before, after, pid):
    """The after photo centre-cropped to the before photo's shape and scaled to its size (CX-006)."""
    from PIL import ImageOps
    if abs(after.width / after.height - before.width / before.height) > 0.03 * before.width / before.height:
        print(f"warning: {pid}: before and after have different shapes; the after photo is cropped to match")
    if after.width < before.width or after.height < before.height:
        print(f"warning: {pid}: the after photo is smaller than the before photo; it is enlarged to match")
    return ImageOps.fit(after, before.size, Image.LANCZOS, centering=(0.5, 0.5))


def build():
    Image, ImageOps = pillow()
    listed = json.loads(LIST.read_text(encoding="utf-8"))
    entries, pair_entries = listed["photos"], listed.get("pairs", [])
    # pair sides are served as <id>-before / <id>-after: those names must not clash with any other id either
    ids = [e["id"] for e in entries + pair_entries] + [f"{e['id']}-{side}" for e in pair_entries
                                                        for side in ("before", "after")]
    if len(set(ids)) != len(ids):
        sys.exit("photos.json: every id must be different")
    OUT.mkdir(parents=True, exist_ok=True)
    written, photos, pairs = set(), [], []
    for e in entries:
        check(e, "photo")
        img = load(Image, ImageOps, e["file"])
        photos.append({"id": e["id"], "alt": e["alt"].strip(), "category": e["category"].strip(),
                       "width": img.width, "height": img.height, **serve(Image, img, e["id"], written)})
    for e in pair_entries:
        check(e, "pair")
        before = load(Image, ImageOps, e["before"])
        after = matched(Image, before, load(Image, ImageOps, e["after"]), e["id"])
        pairs.append({"id": e["id"], "alt": e["alt"].strip(), "category": e["category"].strip(),
                      "width": before.width, "height": before.height,
                      "before": serve(Image, before, f"{e['id']}-before", written),
                      "after": serve(Image, after, f"{e['id']}-after", written)})
    for old in OUT.glob("*"):
        if old.name not in written:
            old.unlink()
    MANIFEST.write_text(json.dumps({"photos": photos, "pairs": pairs}, indent=2, ensure_ascii=False) + "\n",
                        encoding="utf-8")
    print(f"{len(photos)} photos, {len(pairs)} pairs -> {MANIFEST.relative_to(ROOT)}")


SAMPLES = [  # (category, two colours) — abstract placeholders until the owner's photos arrive (C-008)
    ("Bridal", ("#9c3d5e", "#f6e3ea")), ("Bridal", ("#b8925a", "#fbf7f4")),
    ("Makeup", ("#5a2149", "#e08aa8")), ("Hair", ("#2b1e24", "#b8925a")),
    ("Bridal", ("#9e2a3a", "#f5ede9")), ("Mehendi", ("#87580f", "#fbf0dc")),
    ("Makeup", ("#e08aa8", "#fbf7f4")), ("Hair", ("#3d2530", "#d9b77f")),
    ("Bridal", ("#b42318", "#f6e3ea")), ("Mehendi", ("#5a3a12", "#e6b866")),
    ("Makeup", ("#9c3d5e", "#d9b77f")), ("Hair", ("#7a6670", "#f5ede9")),
]


PAIR_SAMPLES = [("Bridal", ("#9c3d5e", "#f6e3ea")), ("Makeup", ("#b8925a", "#fbf7f4")), ("Hair", ("#5a2149", "#e08aa8"))]


def samples():
    Image, _ = pillow()
    from PIL import ImageEnhance
    ORIGINALS.mkdir(parents=True, exist_ok=True)
    rnd = random.Random(5)  # the same pictures on every run
    entries = []
    for i, (category, (dark, light)) in enumerate(SAMPLES, start=1):
        w, h = (3000, 4000) if i % 3 else (4000, 3000)  # camera-sized originals, portrait and landscape
        img = abstract(Image, rnd, w, h, dark, light)
        name = f"sample-{i:02d}.jpg"
        img.save(ORIGINALS / name, "JPEG", quality=95)
        print(f"{name}: {(ORIGINALS / name).stat().st_size // 1024} KB original")
        entries.append({"id": f"sample-{i:02d}", "file": name,
                        "alt": f"Placeholder photo {i} ({category.lower()})", "category": category})
    pair_entries = []
    for i, (category, (dark, light)) in enumerate(PAIR_SAMPLES, start=1):
        after = abstract(Image, rnd, 3000, 4000, dark, light)
        # the "before": flatter, duller and a little darker, slightly wider framing (the tool crops it to match)
        before = ImageEnhance.Brightness(ImageEnhance.Contrast(ImageEnhance.Color(after).enhance(0.3)).enhance(0.75)
                                         ).enhance(0.88).resize((3000, 3750), Image.BICUBIC)
        b, a = f"pair-{i:02d}-before.jpg", f"pair-{i:02d}-after.jpg"
        before.save(ORIGINALS / b, "JPEG", quality=95)
        after.save(ORIGINALS / a, "JPEG", quality=95)
        pair_entries.append({"id": f"pair-{i:02d}", "before": b, "after": a,
                             "alt": f"Placeholder {category.lower()} look {i}", "category": category})
    if not LIST.exists():
        LIST.parent.mkdir(parents=True, exist_ok=True)
        LIST.write_text(json.dumps({"photos": entries, "pairs": pair_entries}, indent=2) + "\n", encoding="utf-8")
    else:  # keep the list as it is; add the sample pairs only to the sample list, never next to real photos
        listed = json.loads(LIST.read_text(encoding="utf-8"))
        if any(not e["id"].startswith("sample-") for e in listed["photos"]):
            print("photos.json lists real photos: placeholder pairs not added")
        elif not listed.get("pairs"):
            listed["pairs"] = pair_entries
            LIST.write_text(json.dumps(listed, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def abstract(Image, rnd, w, h, dark, light):
    """A soft abstract picture (gradient, petals of light, film grain): a placeholder, never a real person."""
    from PIL import ImageDraw, ImageFilter
    small = Image.new("RGB", (w // 4, h // 4), light)
    draw = ImageDraw.Draw(small)
    for y in range(small.height):  # soft vertical gradient
        t = y / small.height
        c = tuple(round(int(light[k:k + 2], 16) * (1 - t) + int(dark[k:k + 2], 16) * t) for k in (1, 3, 5))
        draw.line([(0, y), (small.width, y)], fill=c)
    for _ in range(7):  # petals of light and shade
        r = rnd.randint(small.width // 8, small.width // 3)
        x, y = rnd.randint(0, small.width), rnd.randint(0, small.height)
        draw.ellipse([x - r, y - r, x + r, y + r], fill=rnd.choice([dark, light, "#ffffff"]))
    img = small.filter(ImageFilter.GaussianBlur(small.width // 25)).resize((w, h), Image.BICUBIC)
    grain = Image.effect_noise((w, h), 18).convert("RGB")  # film grain, like a real photo
    return Image.blend(img, grain, 0.06)


if __name__ == "__main__":
    {"build": build, "samples": samples}[sys.argv[1] if len(sys.argv) > 1 else "build"]()
