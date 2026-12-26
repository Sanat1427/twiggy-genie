"""Fetch only the competition inputs without overwriting existing files."""
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

url = "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip"
with urlopen(url, timeout=60) as response, ZipFile(BytesIO(response.read())) as archive:
    for name in ["restaurants.json", "dishes.json", "intents.json", "restaurants.csv", "dishes.csv"]:
        if not Path(name).exists():
            entry = next(x for x in archive.namelist() if Path(x).name == name)
            Path(name).write_bytes(archive.read(entry))
