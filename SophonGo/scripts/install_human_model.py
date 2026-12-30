"""Install the pinned, commercially permitted KataGo Human SL network."""
import hashlib
import os
from pathlib import Path
from urllib.request import Request, urlopen

SHA256 = "637746e44f0efe00ad1245a50aa9bbf0716efe364c43965ead97bd6835d84ab5"
URL = "https://github.com/lightvector/KataGo/releases/download/v1.15.0/b18c384nbt-humanv0.bin.gz"


def main():
    os.umask(0o077)
    data = Path(os.environ.get("SOPHON_GO_DATA", str(Path.home() / ".local/share/sophon-go")))
    target = data / "downloads/b18c384nbt-humanv0.bin.gz"
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        if hashlib.sha256(target.read_bytes()).hexdigest() != SHA256:
            raise RuntimeError("Existing human model differs; inspect before replacing it")
        print("Pinned human model already verified")
        return
    staged = target.with_name(target.name + f".{os.getpid()}.tmp")
    try:
        request = Request(URL, headers={"User-Agent": "SophonGo-model-installer"})
        with urlopen(request, timeout=120) as response, staged.open("xb") as output:
            while chunk := response.read(2**20):
                output.write(chunk)
        if hashlib.sha256(staged.read_bytes()).hexdigest() != SHA256:
            raise RuntimeError("Human model checksum mismatch")
        staged.replace(target)
    finally:
        staged.unlink(missing_ok=True)
    print("Pinned human model installed and verified")


if __name__ == "__main__":
    main()
