"""HTML extraction using the standard library; optional pypdf for official guidelines."""
import io
import json
import re
import sys
from html.parser import HTMLParser


class Extractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.parts = []
        self.links = []
        self.anchor = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        # ASP.NET providers wrap their entire public page in <form>; keep its text.
        ignored = tag in {"script", "style", "nav", "footer", "noscript", "svg"}
        ignored |= bool(re.search(r"cookie|consent|breadcrumb|navigation|newsletter|elementor-location-header|elementor-location-footer|main-menu|primary-menu|region-header|menu-item", attrs.get("id", "") + " " + attrs.get("class", ""), re.I))
        ignored |= bool(self.stack and self.stack[-1][1])
        if tag not in {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}:
            self.stack.append((tag, ignored))
        if not ignored:
            if tag == "a":
                self.anchor = {"url": attrs.get("href", ""), "text": ""}
            if tag in {"p", "div", "li", "tr", "br", "h1", "h2", "h3", "h4", "section", "article", "td", "th"}:
                self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            self.links.append(self.anchor)
            self.anchor = None
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break
        if tag in {"p", "div", "li", "tr", "h1", "h2", "h3", "section", "article", "td", "th"}:
            self.parts.append("\n")

    def handle_data(self, text):
        if not self.stack or not self.stack[-1][1]:
            self.parts.append(text)
            if self.anchor:
                self.anchor["text"] += text


raw = sys.stdin.buffer.read(12 * 1024 * 1024)
if sys.argv[1] == "pdf":
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(raw))
    if len(reader.pages) > 180:
        raise ValueError("PDF exceeds page limit")
    text = "\n".join(page.extract_text() or "" for page in reader.pages)
    links = []
else:
    parser = Extractor()
    html = raw.decode("utf-8", errors="replace")
    # Embedded scripts may contain HTML templates (including a chatbot's <main>).
    html = re.sub(r'<(script|style)\b[^>]*>.*?</\1\s*>', '', html, flags=re.I | re.S)
    mains = list(re.finditer(r'<main\b[^>]*>(.*?)</main\s*>', html, re.I | re.S))
    main = max(mains, key=lambda match: len(match.group(1))) if mains else None
    body = re.search(r'<body\b[^>]*>(.*?)</body\s*>', html, re.I | re.S)
    parser.feed(main.group(1) if main else body.group(1) if body else html)
    text = "".join(parser.parts)
    links = parser.links
lines = [re.sub(r"\s+", " ", line).strip() for line in text.replace("\u00ad", "").splitlines()]
print(json.dumps({"text": "\n".join(line for line in lines if line), "links": links}, ensure_ascii=False))
