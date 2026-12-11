"""EZConfig: permission-gated, local retailer price snapshot (Python 3.10+)."""
import argparse
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser
from html.parser import HTMLParser
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2] / 'data/hardware/staging'
STORES = {'mdcomputers': 'https://mdcomputers.in',
          'vedant': 'https://www.vedantcomputers.com',
          'primeabgb': 'https://www.primeabgb.com'}
AGENT = 'EZConfigPriceCollector'
FILES = ['amd-cpu', 'intel-cpu', 'nvidia-gpu', 'amd-gpu', 'intel-gpu',
         'motherboard', 'ram', 'storage', 'psu']

def norm(s):
    return re.sub(r'[^a-z0-9]+', ' ', str(s).lower()).strip()

def contains(text, value):
    return bool(value and re.search(r'(?<![a-z0-9])' + re.escape(value) + r'(?![a-z0-9])', text))

def load_parts():
    parts = []
    for name in FILES:
        obj = json.loads((ROOT / f'{name}-candidates.json').read_text(encoding='utf-8-sig'))
        parts.extend(obj if isinstance(obj, list) else obj['candidates'])
    if len({p['id'] for p in parts}) != len(parts):
        raise ValueError('Duplicate hardware IDs')
    return parts

def identity(p):
    # CPU model includes suffix; GPU family plus memory variant checked below.
    if p['category'] == 'gpu':
        m = re.search(r'\b(?:rtx|gtx|rx|arc)\s*[- ]?\d{3,4}[a-z]?\s*(?:ti\b|xtx\b|xt\b)?\s*(?:super\b)?', norm(p['name']))
        return m.group().strip() if m else norm(p['model'])
    return norm(p['model'])

def match(title, parts, sku=''):
    text = norm(title)
    if re.search(r'\b(?:used|refurbished|renewed|open box|laptop|notebook|bundle|combo|prebuilt|pre built)\b', text):
        return []
    matches = []
    for p in parts:
        cat, s = p['category'], p['specifications']
        key = identity(p)
        if cat == 'cpu':
            if contains(text, key) and re.search(r'\b(?:processor|cpu)\b', text):
                matches.append(p)
        elif cat == 'gpu':
            if not contains(text, key):
                continue
            # Do not match a base model to a Ti/XT/Super variant.
            after = text.split(key, 1)[1].strip()
            if re.match(r'^(ti|xt|xtx|super|gre|d)\b', after):
                continue
            capacities = {int(x) for x in re.findall(r'\b(\d+)\s*gb\b', text)}
            if s.get('vramGB') not in capacities:
                continue
            types = set(re.findall(r'\bgddr\d+x?\b', text))
            if types and norm(s.get('memoryType')) not in types:
                continue
            matches.append(p)
        else:
            # Exact manufacturer model/part number; ambiguous titles are review-only.
            if contains(norm(sku), key) or contains(text, key):
                matches.append(p)
    return matches

class ProductParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.active = False; self.buf = []; self.blocks = []
    def handle_starttag(self, tag, attrs):
        if tag == 'script' and dict(attrs).get('type', '').lower() == 'application/ld+json':
            self.active = True; self.buf = []
    def handle_data(self, data):
        if self.active: self.buf.append(data)
    def handle_endtag(self, tag):
        if tag == 'script' and self.active:
            self.active = False
            try: self.blocks.append(json.loads(''.join(self.buf)))
            except ValueError: pass

def nodes(obj):
    if isinstance(obj, list):
        for x in obj: yield from nodes(x)
    elif isinstance(obj, dict):
        yield obj
        for k in ('@graph', 'mainEntity', 'itemListElement', 'item'):
            if k in obj: yield from nodes(obj[k])

def extract(html):
    parser = ProductParser(); parser.feed(html)
    for product in nodes(parser.blocks):
        types = product.get('@type', [])
        if 'Product' not in ([types] if isinstance(types, str) else types): continue
        offers = product.get('offers', [])
        for offer in offers if isinstance(offers, list) else [offers]:
            if not isinstance(offer, dict) or offer.get('priceCurrency') != 'INR': continue
            if offer.get('@type') == 'AggregateOffer': continue
            condition = str(offer.get('itemCondition', product.get('itemCondition', ''))).split('/')[-1]
            if condition and condition != 'NewCondition': continue
            try: price = float(str(offer['price']).replace(',', ''))
            except (KeyError, ValueError, TypeError): continue
            if not 0 < price < 10000000: continue
            state = str(offer.get('availability', '')).split('/')[-1]
            availability = {'InStock':'in_stock', 'OutOfStock':'out_of_stock', 'SoldOut':'out_of_stock'}.get(state, 'unknown')
            yield product.get('name', ''), product.get('mpn') or product.get('sku') or '', price, availability

class Store:
    def __init__(self, base, delay):
        self.base = base; self.host = urlparse(base).hostname; self.delay = delay; self.last = 0
        self.robot = RobotFileParser(); self.robot.parse(self.get(base + '/robots.txt', check=False).splitlines())
        self.delay = max(delay, self.robot.crawl_delay(AGENT) or 0, self.robot.crawl_delay('*') or 0)
    def allowed_host(self, url):
        u = urlparse(url)
        return u.scheme == 'https' and u.hostname == self.host
    def get(self, url, check=True):
        if not self.allowed_host(url) or (check and not self.robot.can_fetch(AGENT, url)):
            raise ValueError('URL outside allowed host or robots rules')
        time.sleep(max(0, self.delay - (time.monotonic() - self.last)))
        self.last = time.monotonic()
        # Redirects are rejected rather than requesting unapproved destinations.
        from urllib.request import build_opener, HTTPRedirectHandler
        class NoRedirect(HTTPRedirectHandler):
            def redirect_request(self, *args, **kwargs): return None
        with build_opener(NoRedirect()).open(Request(url, headers={'User-Agent':AGENT}), timeout=20) as res:
            data = res.read(15_000_001)
            if len(data) > 15_000_000: raise ValueError('Response too large')
            return data.decode('utf-8', errors='replace')
    def discover(self, limit=30):
        queue = self.robot.site_maps() or [self.base + '/sitemap.xml']
        seen = set(); urls = set()
        while queue and len(seen) < limit:
            url = queue.pop(0)
            if url in seen or not self.allowed_host(url): continue
            seen.add(url)
            root = ET.fromstring(self.get(url))
            locs = [x.text.strip() for x in root.iter() if x.tag.split('}')[-1] == 'loc' and x.text]
            if root.tag.split('}')[-1] == 'sitemapindex': queue.extend(locs)
            else: urls.update(u for u in locs if self.allowed_host(u))
        return sorted(urls)

# Category-page collection: no sitemap or individual product requests.
from urllib.parse import urljoin, urlencode
from bs4 import BeautifulSoup

CATEGORIES = {
    'cpu': 'processor', 'gpu': 'gpu', 'motherboard': 'motherboard',
    'ram': 'memory', 'storage': 'storage', 'psu': 'smps',
}

def exact_match(title, sku, url, parts):
    text = norm(title)
    if re.search(r'\b(?:oem|tray|used|refurbished|renewed|open box|laptop|notebook|bundle|combo|prebuilt|pre built)\b', text + ' ' + norm(url)):
        return []
    result = []
    for part in parts:
        cat = part['category']
        if cat in ('ram', 'storage', 'psu'):
            key = norm(part['model'])
            if norm(sku) == key or contains(norm(urlparse(url).path), key) or contains(text, key):
                result.append(part)
        elif cat == 'motherboard':
            key = norm(part['model'])
            # Require the actual model, not a substring of a different revision.
            cleaned = re.sub(r'\b(?:motherboard|mainboard)\b', '', text).strip()
            brand = norm(part['brand'])
            if cleaned.startswith(brand + ' '):
                cleaned = cleaned[len(brand)+1:]
            if cleaned == key or (norm(sku) == key and key == cleaned):
                result.append(part)
        else:
            if match(re.sub(r'(Intel Core (?:i[3579]|Ultra [579]))\s+Processor\s*[- ]*', r'\1 ', title, flags=re.I) + (' Processor' if cat == 'cpu' else ''), [part], sku):
                if cat == 'gpu' and re.search(r'\b(?:gre|anniversary|low profile)\b', text) and not re.search(r'\b(?:gre|anniversary|low profile)\b', norm(part['name'])):
                    continue
                if cat == 'cpu' and 'anniversary' in text and 'anniversary' not in norm(part['name']):
                    continue
                result.append(part)
    return result

def md_cards(html, page_url):
    soup = BeautifulSoup(html, 'html.parser')
    for card in soup.select('.product-grid-item'):
        a = card.select_one('.product-entities-title a[href]')
        if not a:
            continue
        title = a.get_text(' ', strip=True)
        price_node = card.select_one('.price .ins .amount')
        if price_node is None:
            price_node = card.select_one('.price')
            if price_node is None or price_node.select_one('.del, del, .price-old'):
                continue
        values = re.findall(r'₹\s*([\d,]+(?:\.\d{1,2})?)', price_node.get_text(' ', strip=True))
        if len(values) != 1:
            continue
        text = card.get_text(' ', strip=True)
        availability = 'unknown'
        if re.search(r'\b(?:out of stock|sold out|notify me)\b', text, re.I):
            availability = 'out_of_stock'
        elif any('add to cart' in b.get_text(' ', strip=True).lower() and not b.has_attr('disabled') and b.get('aria-disabled') != 'true' for b in card.select('button.mr-addcart, button.add_to_cart_button')):
            availability = 'in_stock'
        price = float(values[0].replace(',', ''))
        if title and 0 < price < 10000000:
            yield title, '', urljoin(page_url, a['href']).split('#')[0], price, availability

def cards(html, page_url):
    soup = BeautifulSoup(html, 'html.parser')
    for card in soup.select('.product-thumb, .product-card, .product-layout'):
        a = card.select_one('.name a[href], .product-name a[href], .product-title a[href], h3 a[href], h4 a[href]')
        if not a:
            continue
        title = a.get_text(' ', strip=True)
        url = urljoin(page_url, a['href']).split('#')[0]
        text = card.get_text(' ', strip=True)
        stock = re.search(r'\bStock\s*:\s*(In Stock|Out of Stock|Sold Out)\b', text, re.I)
        if not stock:
            continue
        sku = re.search(r'\bModel\s*:\s*([^\s]+)', text, re.I)
        price_node = card.select_one('.price-new, .price-current, .special-price')
        if price_node is None:
            price_node = card.select_one('.price')
            if price_node and price_node.select_one('.price-old, .old-price, del, s'):
                continue
        if not price_node:
            continue
        values = re.findall(r'₹\s*([\d,]+(?:\.\d{1,2})?)', price_node.get_text(' ', strip=True))
        if len(values) != 1:
            continue
        price = float(values[0].replace(',', ''))
        if 0 < price < 10000000 and title:
            yield title, sku.group(1) if sku else '', url, price, 'in_stock' if stock.group(1).lower() == 'in stock' else 'out_of_stock'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--allow', nargs='+', choices=STORES, required=True)
    ap.add_argument('--stock', choices=['all','in','out'], default='all')
    ap.add_argument('--pages', type=int, default=3, help='Pages per category')
    ap.add_argument('--delay', type=float, default=3)
    ap.add_argument('--listing', action='append', default=[], help='Additional approved category URL; repeat as needed')
    args = ap.parse_args()
    parts = load_parts()
    observations, review, seen = [], [], set()
    dest = ROOT / ('price-snapshot-' + datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f') + '.json')
    def save():
        temp = dest.with_suffix('.tmp')
        temp.write_text(json.dumps({'seedReady':False,'observations':observations,'review':review},indent=2),encoding='utf-8')
        temp.replace(dest)
    save()
    try:
        for name in args.allow:
            try:
                store = Store(STORES[name], max(3,args.delay))
                listings = [(cat, store.base + '/pc-components/' + slug) for cat,slug in CATEGORIES.items()] if name == 'vedant' else [(cat, store.base + '/catalog/' + slug) for cat,slug in [('motherboard','motherboard'),('ram','ram'),('storage','storage'),('psu','smps'),('cpu','processor'),('gpu','graphics-card')]] if name == 'mdcomputers' else []
                listings += [(None,u) for u in args.listing if store.allowed_host(u)]
                if not listings:
                    print(f'{name}: supply approved category URLs with --listing; skipping.')
                    continue
                blocked = False
                for cat, base in listings:
                    previous = set()
                    for page in range(1, max(1,min(args.pages,20))+1):
                        url = base + ('&' if '?' in base else '?') + urlencode({'page':page})
                        print(f'{name} {cat or "listing"} page {page}: {url}', flush=True)
                        try:
                            rows = list((md_cards if name == 'mdcomputers' else cards)(store.get(url), url))
                        except Exception as exc:
                            review.append({'url':url,'reason':str(exc)})
                            blocked = getattr(exc,'code',None) in (401,403,429,503)
                            save(); break
                        current = {r[2] for r in rows}
                        if not current or current == previous:
                            review.append({'url':url,'reason':'No new cards with explicit stock; check page layout or pagination'})
                            save(); break
                        previous = current
                        count = 0
                        for title,sku,product_url,price,availability in rows:
                            if args.stock != 'all' and availability != ('in_stock' if args.stock == 'in' else 'out_of_stock'): continue
                            if not store.allowed_host(product_url) or product_url in seen:
                                continue
                            seen.add(product_url)
                            matches = exact_match(title,sku,product_url,[p for p in parts if cat is None or p['category']==cat])
                            if len(matches) != 1:
                                review.append({'url':product_url,'title':title,'sku':sku,'price':price,'availability':availability,'reason':'Ambiguous or unmatched listing','matches':[p['id'] for p in matches]})
                                continue
                            part = matches[0]
                            observations.append({'hardwareId':part['id'],'category':part['category'],'approved':False,'offer':{'retailer':name,'productName':title,'price':price,'url':product_url,'availability':availability,'checkedAt':datetime.now(timezone.utc).isoformat()}})
                            count += 1
                        save()
                        print(f'  {len(rows)} cards, {count} new matches; total {len(observations)}', flush=True)
                    if blocked: break
            except Exception as exc:
                review.append({'retailer':name,'reason':str(exc)}); save()
                print(f'{name}: {exc}', flush=True)
    except KeyboardInterrupt:
        print('Stopped; preserving results.')
    finally:
        save(); print(f'{len(observations)} candidate offers saved to {dest}', flush=True)

if __name__ == '__main__':
    main()
