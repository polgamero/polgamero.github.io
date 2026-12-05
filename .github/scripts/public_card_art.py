"""Public-only verified card art policy for the Pages projection."""
import hashlib
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import quote, unquote, urlsplit

ORIGIN = 'https://artes.magiayleyenda.com.ar'
REPOSITORY = 'polgamero/polgamero.github.io'
IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'}


def art_url(path, policy):
    art = policy.get('cardArt', {})
    entry = art.get('files', {}).get(str(path))
    if not entry:
        return None
    directory, name = str(path).removeprefix('images/').split('/', 1)
    if art['provider'] == 'github-raw':
        return 'https://raw.githubusercontent.com/' + REPOSITORY + '/' + art['sourceCommit'] + '/argentinia/assets/' + quote(str(path), safe='/')
    return ORIGIN + '/card-art/v1/' + directory + '/' + entry['sha256'] + '/' + quote(name, safe='/')


def art_fallback(path, policy):
    art = policy['cardArt']
    return 'https://raw.githubusercontent.com/' + REPOSITORY + '/' + art['sourceCommit'] + '/argentinia/assets/' + quote(str(path), safe='/')


def validate_art_sources(repo, policy):
    art = policy.get('cardArt', {})
    if art.get('schemaVersion') != 1 or art.get('origin') != ORIGIN or art.get('provider') not in {'r2', 'github-raw'} or not re.fullmatch(r'[a-f0-9]{40}', art.get('sourceCommit', '')):
        raise ValueError('PUBLIC_ART_POLICY_INVALID')
    approval = json.loads((repo / '.github/public-card-art-approval.json').read_text(encoding='utf-8-sig'))
    files = art['files']
    fingerprint = hashlib.sha256(json.dumps(files, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
    if (approval.get('kind') != 'VERIFIED_PUBLIC_ART_PROJECTION' or approval['inventorySha256'] != art['inventorySha256'] or
        approval['origin'] != ORIGIN or approval['filesSha256'] != fingerprint or approval['objects'] != len(files) or
        approval['sourceCommit'] != art['sourceCommit'] or approval['bytes'] != sum(row['bytes'] for row in files.values())):
        raise ValueError('PUBLIC_ART_APPROVAL_MISMATCH')
    physical = set()
    for directory in ['cards', 'evolutions']:
        base = repo / 'argentinia/assets/images' / directory
        for path in base.rglob('*'):
            if not path.is_file() or path.suffix.lower() not in IMAGE_EXTENSIONS:
                continue
            rel = path.relative_to(repo / 'argentinia/assets').as_posix()
            physical.add(rel)
            row = files.get(rel)
            if path.is_symlink() or re.search(r'(^|/)disc_\d+', rel) or not row:
                raise ValueError('PUBLIC_ART_NOT_IN_VERIFIED_ALLOWLIST: ' + rel)
            if path.stat().st_size != row['bytes'] or hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
                raise ValueError('PUBLIC_ART_BYTES_CHANGED_REQUIRES_UPLOAD: ' + rel)
    if physical != set(files):
        raise ValueError('PUBLIC_ART_INVENTORY_FILES_MISSING')
    return approval


class RewriteArt(HTMLParser):
    def __init__(self, policy, markup):
        super().__init__(convert_charrefs=False)
        self.policy = policy
        self.edits = []
        self.offsets = [0]
        for line in markup.splitlines(keepends=True):
            self.offsets.append(self.offsets[-1] + len(line))

    def tag(self, tag, attrs):
        original = self.get_starttag_text()
        values = dict(attrs)
        fallback = None
        replacements = {}
        for name, value in attrs:
            if not value or (name not in {'src', 'href', 'content', 'poster'} and not (tag == 'object' and name == 'data')):
                continue
            if name == 'content' and values.get('property', values.get('name', '')) not in {'og:image', 'twitter:image'}:
                continue
            url = urlsplit(value)
            if url.query or url.fragment:
                continue
            if (url.scheme or url.netloc) and not (url.scheme in {'http', 'https'} and url.netloc in {'magiayleyenda.com.ar', 'www.magiayleyenda.com.ar'}):
                continue
            match = re.fullmatch(r'(?:\.{1,2}/|/)*assets/(images/(?:cards|evolutions)/.+)', unquote(url.path))
            if not match:
                continue
            asset = match[1]
            remote = art_url(asset, self.policy)
            if not remote:
                raise ValueError('PUBLIC_HTML_ART_NOT_VERIFIED: ' + asset)
            replacements[name] = remote
            if tag == 'img' and name == 'src' and self.policy['cardArt']['provider'] == 'r2':
                fallback = art_fallback(asset, self.policy)
        if not replacements:
            return
        if fallback:
            replacements.update(crossorigin='anonymous', **{'data-art-fallback': fallback,
                'onerror': "if(!this.dataset.artFallbackUsed){this.dataset.artFallbackUsed='1';this.style.display='';this.crossOrigin='anonymous';this.src=this.dataset.artFallback;}else{" + values.get('onerror', "this.style.display='none';") + "}"})
        elif tag == 'img':
            replacements['crossorigin'] = 'anonymous'
        seen = set()
        def replace(match):
            name = match['name'].lower()
            if name not in replacements:
                return match[0]
            seen.add(name)
            return match['name'] + '="' + html.escape(replacements[name], quote=True) + '"'
        # Preserve all other original spelling/spacing and boolean attributes.
        output = re.sub(r'''(?P<name>[\w:-]+)\s*=\s*(?:"[^"]*"|'[^']*')''', replace, original)
        extra = ''.join(' ' + name + '="' + html.escape(value, quote=True) + '"' for name, value in replacements.items() if name not in seen)
        output = re.sub(r'(/?>)$', lambda match: extra + match[1], output)
        line, column = self.getpos()
        start = self.offsets[line - 1] + column
        self.edits.append((start, start + len(original), output))

    def handle_starttag(self, tag, attrs): self.tag(tag, attrs)
    def handle_startendtag(self, tag, attrs): self.tag(tag, attrs)


def rewrite_art_html(markup, policy):
    parser = RewriteArt(policy, markup)
    parser.feed(markup)
    parser.close()
    # Modify only the identified start tags. Preserve script/style text,
    # comments, SVG case, doctypes and every unrelated byte verbatim.
    for start, end, replacement in reversed(parser.edits):
        markup = markup[:start] + replacement + markup[end:]
    return markup
