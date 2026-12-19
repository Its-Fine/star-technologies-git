"""Package the compiled SpaceWeb site. Only explicitly named files may ship."""
from pathlib import Path
import argparse
import zipfile

src = Path(__file__).resolve().parent
build = src.parent / "outputs/spaceweb"
parser = argparse.ArgumentParser()
parser.add_argument("archive", nargs="?", type=Path, default=build.parent / "STAR-SpaceWeb.zip")
target = parser.parse_args().archive
manifest = {
    "README.txt": src / "README.md",
    "tools/convert_d1.py": src / "convert_d1.py",
}
for sub, names in {
    "star": ".htaccess config.example.php core.php equipment.php leads.php pages.php schema.sql site.json",
    "public_html": ".htaccess index.php favicon.svg site.css site.js",
    "public_html/images": "batteries.svg cooling.svg infrastructure.svg network.svg og.png og.svg pdu.svg racks.svg servers.svg storage.svg ups.svg",
}.items():
    for name in names.split():
        manifest[f"upload/{sub}/{name}"] = build / sub / name

for path in manifest.values():
    if not path.is_file() or path.is_symlink() or not path.stat().st_size:
        raise SystemExit(f"Invalid build input: {path}")
with zipfile.ZipFile(target, "x", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for name, path in manifest.items():
        archive.write(path, name)
with zipfile.ZipFile(target) as archive:
    if archive.testzip() is not None or set(archive.namelist()) != set(manifest):
        raise SystemExit("Archive check failed")
print(target, len(manifest), "files", target.stat().st_size, "bytes")
