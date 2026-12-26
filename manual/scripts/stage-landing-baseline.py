#!/usr/bin/env python3
"""Stage a reviewed CI landing-baseline artifact, without replacing public files.

Run with actual GitHub artifact digest and the exact CI merge SHA/tree. The
staged contact sheets must be inspected before any generated asset is copied
into public/landing. Requires Pillow and local pdftoppm; no network or access
to customer data. All original JPEGs remain in the artifact.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile
from PIL import Image, ImageDraw, ImageStat

LANGS = ("es", "en", "da", "fr", "pt", "zh")
SCREENS = ("dashboard", "ingredientes", "mis-recetas", "ficha", "precio", "inventario", "reportes", "menus", "ordenes", "mep", "pos", "horario", "finanzas", "importar")
PREFIXES = ("desk-", "phone-", "phone-nav-")

def sha(data):
    return hashlib.sha256(data).hexdigest()

def validate(condition, message):
    if not condition:
        raise ValueError(message)

def contact_sheet(items, output, cols, w, h):
    image = Image.new("RGB", (cols * w, ((len(items) + cols - 1) // cols) * h), "#f8f6f0")
    draw = ImageDraw.Draw(image)
    for i, p in enumerate(items):
        x, y = (i % cols) * w, (i // cols) * h
        with Image.open(p) as thumb:
            thumb.thumbnail((w - 12, h - 26))
            image.paste(thumb.convert("RGB"), (x + (w - thumb.width) // 2, y + 22))
        draw.text((x + 5, y + 4), p.stem, fill="#212121")
    image.save(output, "JPEG", quality=90)

def image_from_pdf(data):
    validate(data.startswith(b"%PDF-"), "Invalid downloaded PDF")
    with tempfile.TemporaryDirectory(prefix="gm-landing-pdf-") as directory:
        root = Path(directory)
        (root / "source.pdf").write_bytes(data)
        subprocess.run(["pdftoppm", "-f", "1", "-l", "1", "-singlefile", "-r", "120",
                        "-png", str(root / "source.pdf"), str(root / "page")], check=True)
        with Image.open(root / "page.png") as img:
            return img.convert("RGB")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path, help="New empty staging destination; never use public/landing")
    parser.add_argument("--artifact-sha256", required=True)
    parser.add_argument("--source-sha", required=True)
    parser.add_argument("--source-tree", required=True)
    args = parser.parse_args()
    digest = sha(args.archive.read_bytes())
    validate(digest == args.artifact_sha256.removeprefix("sha256:"), "GitHub archive digest mismatch")
    validate(not args.output.exists(), "Use a new staging folder; no existing files will be overwritten")
    expected = {f"{lang}/{prefix}{screen}.jpg" for lang in LANGS for prefix in PREFIXES for screen in SCREENS}
    expected |= {f"{lang}/pdf-ficha.pdf" for lang in LANGS}
    expected |= {f"{lang}/manifest.json" for lang in LANGS}
    output_manifest = {"schemaVersion": 1, "sourceSha": args.source_sha, "sourceTree": args.source_tree,
                       "artifactSha256": digest, "syntheticOnly": True, "captures": []}
    with zipfile.ZipFile(args.archive) as z:
        names = [name for name in z.namelist() if not name.endswith("/")]
        validate(len(names) == len(set(names)) and set(names) == expected, "Missing, duplicate or unexpected artifact files")
        verified = []
        # Validate all manifest entries and exact source digests before writing.
        for lang in LANGS:
            meta = json.loads(z.read(f"{lang}/manifest.json"))
            validate(meta.get("locale") == lang and meta.get("syntheticOnly") is True
                     and meta.get("sourceSha") == args.source_sha and meta.get("tree") == args.source_tree,
                     f"Incorrect exact manifest: {lang}")
            entries = meta.get("entries", [])
            expected_locale = {n for n in expected if n.startswith(lang + "/") and not n.endswith("manifest.json")}
            validate(len(entries) == 43 and {entry["file"] for entry in entries} == expected_locale, f"Wrong capture count: {lang}")
            for entry in entries:
                validate(entry.get("locale") == lang and entry.get("sourceSha") == args.source_sha
                         and entry.get("result") == "verified-state" and entry.get("fixtureId", "").startswith("landing-" + lang + "-"),
                         f"Invalid state proof: {entry}")
                source = z.read(entry["file"])
                validate(len(source) == entry["bytes"] and sha(source) == entry["sha256"],
                         f"Bad source hash: {entry['file']}")
                verified.append((entry, source))
        args.output.mkdir()
        review = args.output / "_review"
        review.mkdir()
        for lang in LANGS:
            (args.output / lang).mkdir()
        for entry, source in verified:
            file = entry["file"]
            if file.endswith(".pdf"):
                image = image_from_pdf(source)
            else:
                with Image.open(io.BytesIO(source)) as img:
                    validate(img.format == "JPEG", f"Not JPEG: {file}")
                    expected_size = entry.get("navRegion") or entry["viewport"]
                    validate(abs(img.width - expected_size["width"]) <= 2 and abs(img.height - expected_size["height"]) <= 2,
                             f"Unexpected genuine viewport dimensions: {file}")
                    image = img.convert("RGB")
            # A syntactically valid JPEG/PDF can still be an entirely blank compositor frame.
            deviation = ImageStat.Stat(image.convert("L").resize((96, 96))).stddev[0]
            validate(deviation >= 8, f"Blank or unpainted capture: {file} (deviation {deviation:.2f})")
            output = (args.output / file).with_suffix(".webp")
            image.save(output, "WEBP", quality=86, method=6)
            output_manifest["captures"].append({**entry, "output": str(output.relative_to(args.output)),
                                               "outputSha256": sha(output.read_bytes()), "outputBytes": output.stat().st_size,
                                               "width": image.width, "height": image.height})
        validate(len(output_manifest["captures"]) == 258, "Expected 258 reviewed baseline outputs")
        for lang in LANGS:
            folder = args.output / lang
            contact_sheet([folder / f"desk-{screen}.webp" for screen in SCREENS] + [folder / "pdf-ficha.webp"],
                          review / f"{lang}-desktop.jpg", 4, 370, 280)
            contact_sheet([folder / f"phone-{screen}.webp" for screen in SCREENS],
                          review / f"{lang}-phone.jpg", 7, 180, 400)
            contact_sheet([folder / f"phone-nav-{screen}.webp" for screen in SCREENS],
                          review / f"{lang}-navigation.jpg", 2, 410, 92)
        (args.output / "baseline-manifest.json").write_text(json.dumps(output_manifest, indent=2, ensure_ascii=False) + "\n")
        print("Staged 258 reviewed-source assets. Inspect _review before copying anything into the website.")

if __name__ == "__main__":
    main()
