"""Rebuild the data-free, standalone match companion in the repository root."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.portable import build


def export():
    return build("ground")


if __name__ == "__main__":
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "OFFBALL.html"
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(export())
    print("At the ground prepared in", path)
