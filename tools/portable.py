"""Build standalone local pages. Only At the ground can be shared. No web server required."""
import base64
import html as markup
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DESTINATION = ROOT / ".state" / "OFFBALL-Practice.html"


def asset(name, media):
    return "data:" + media + ";base64," + base64.b64encode((WEB / name).read_bytes()).decode()


def build(name="practice"):
    if name not in {"practice", "ground"}:
        raise ValueError("Unknown portable mode")
    required = {"practice": 4, "ground": 2}[name]
    page = (WEB / (name + ".html")).read_text()
    page = re.sub(r'^[ \t]*<nav class="routes".*?</nav>\n?', '', page, flags=re.S | re.M)
    page = page.replace("<title>Practice", "<title>Offline practice")
    # No network or external scripts. The file can even be used with storage denied.
    policy = ("default-src 'none'; connect-src 'none'; img-src data:; font-src data:; "
              "style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'")
    page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n'
                        f'<meta http-equiv="Content-Security-Policy" content="{policy}">')
    for name in re.findall(r'<link rel="stylesheet" href="([\w.-]+)">', page):
        css = (WEB / name).read_text()
        for font in ("inter.woff2", "geist-mono.woff2"):
            css = css.replace("url(" + font + ")", "url(" + asset(font, "font/woff2") + ")")
        page = page.replace(f'<link rel="stylesheet" href="{name}">', "<style>" + css + "</style>")
    page = page.replace('"mark.svg"', '"' + asset("mark.svg", "image/svg+xml") + '"')
    page = page.replace('"statsbomb.png"', '"' + asset("statsbomb.png", "image/png") + '"')
    scripts = []
    for name in re.findall(r'<script src="([\w.-]+)" defer></script>', page):
        code = (WEB / name).read_text()
        if "</script" in code.lower():
            raise ValueError("Unsafe inline source in " + name)
        page = page.replace(f'<script src="{name}" defer></script>', "")
        scripts.append("<script>" + code + "</script>")
    if len(scripts) != required or re.search(r'(?:src|href)="(?!data:)', page):
        raise ValueError("Unexpected external dependency in portable Practice")
    credits = "\n".join((WEB / f"{f}-LICENSE.txt").read_text() for f in ("inter", "geist-mono"))
    notices = '<pre hidden id="font-licenses">' + markup.escape(credits) + '</pre>'
    return page.replace("</body>", notices + "".join(scripts) + "</body>")


if __name__ == "__main__":
    content = build()
    DESTINATION.parent.mkdir(exist_ok=True)
    temp = DESTINATION.with_suffix(".tmp")
    temp.write_text(content)
    temp.replace(DESTINATION)
    print("Private practice copy prepared in", DESTINATION)
