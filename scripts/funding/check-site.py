"""Static-file checks. Does not open or inspect a browser."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import re
import sys

output, repo = map(Path, sys.argv[1:3])


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.refs, self.assets = [], [], []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if a.get('href', '').startswith('#') and len(a['href']) > 1:
            self.refs.append(a['href'][1:])
        if tag in {'script', 'img', 'link'}:
            self.assets.append(a.get('src') or a.get('href') or '')
        if tag == 'meta' and a.get('name') == 'funding-data':
            self.assets.append(a['content'])


for name in ['index.html', 'foerderungen.html']:
    page = Page()
    content = (output / name).read_text()
    page.feed(content)
    assert len(page.ids) == len(set(page.ids)), f'{name}: duplicate IDs'
    assert all(ref in page.ids for ref in page.refs), f'{name}: broken fragment'
    for ref in page.assets:
        parsed = urlsplit(ref)
        if not parsed.scheme and not parsed.netloc and parsed.path:
            path = unquote(parsed.path).lstrip('/')
            assert (output / path).is_file() or (repo / path).is_file(), f'{name}: missing {path}'
    assert '{{' not in content, f'{name}: unresolved placeholder'
    assert not re.search(r'[\t ]+$', content, re.M), f'{name}: trailing whitespace'
    assert '•' not in content and '·' not in content, f'{name}: forbidden copy separator'
    assert 'funding-data' in content, f'{name}: missing release data'
css = (repo / 'assets/css/funding.css').read_text()
assert css.count('{') == css.count('}'), 'CSS braces'
print('Generated pages: IDs, fragments, asset paths, placeholders and CSS valid')
