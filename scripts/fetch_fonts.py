"""Fetch exact Google Fonts blobs and retain their publisher license bytes."""

import base64
import hashlib
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [
    ("CormorantGaramond.ttf", "d992a83ce525c330fad3a19087746bcb2dc038ee"),
    ("CormorantGaramond-Italic.ttf", "0d914e7663b7a1429d06ec60a5c5bb026031a2ef"),
    ("cormorantgaramond-OFL.txt", "507d70f4565352dbfcf2dfc9b42eb092b57c0be8"),
    ("DMSans.ttf", "c672f98060af9b2c85fca704ebd5ad9a8717c1df"),
    ("dmsans-OFL.txt", "4430b85ac62998e2edb914360f9ebdfe43f4deaa"),
]


def main():
    folder = ROOT / "assets/fonts"
    folder.mkdir(parents=True, exist_ok=True)
    records = []
    for filename, blob in FILES:
        url = "https://api.github.com/repos/google/fonts/git/blobs/" + blob
        request = urllib.request.Request(url, headers={"User-Agent": "PortfolioAssetProvenance/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            document = json.load(response)
        assert document["encoding"] == "base64"
        payload = base64.b64decode(document["content"])
        assert hashlib.sha1(b"blob " + str(len(payload)).encode() + b"\0" + payload).hexdigest() == blob
        (folder / filename).write_bytes(payload)
        records.append({"file": "assets/fonts/" + filename, "source": url,
                        "git_blob": blob, "bytes": len(payload),
                        "sha256": hashlib.sha256(payload).hexdigest()})
    (folder / "sources.json").write_text(json.dumps(records, indent=2) + "\n",
                                         encoding="utf-8", newline="\n")
    print(json.dumps({"verified_files": len(records)}))


if __name__ == "__main__":
    main()
