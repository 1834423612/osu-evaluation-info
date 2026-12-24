#!/usr/bin/env python3
"""Checkpointed anonymous discovery of public OSU academic documents."""
import argparse
from collections import defaultdict, deque
from contextlib import contextmanager
from email.utils import parsedate_to_datetime
import hashlib
import os
import random
import tempfile
import ipaddress
import json
import re
import socket
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.robotparser import RobotFileParser

AGENT = 'OSUCurriculumResearch/2.0'
MAX_BYTES = 8 * 1024 * 1024
DOMAINS = ('osu.edu', 'ohio-state.edu')
INTEREST = re.compile(r'curricul|program|major|four.year|4.year|sample|semester|advising|undergrad|bachelor|degree|\.pdf(?:\?|$)', re.I)
EXCLUDE = re.compile(r'/(?:user|login|logout|wp-admin|wp-json|news|events?|calendar|giving|donate|employment|research|graduate)(?:/|$)|\.pdf\.pdf$', re.I)


def official_url(value):
    value = value.strip()
    if any(ord(c) < 32 for c in value):
        raise ValueError("Control characters are not accepted")
    u = urlsplit(value)
    host = (u.hostname or '').lower()
    if (u.scheme != 'https' or not any(host == d or host.endswith('.' + d) for d in DOMAINS)
            or u.username or u.password or u.port not in (None, 443)
            or re.search(r'(?:^|\.)(?:degreeplanner|webauth|idp|shibboleth|buckeyelink)\.', host)
            or EXCLUDE.search(u.path)):
        raise ValueError('Only public OSU academic HTTPS URLs are accepted')
    query = parse_qsl(u.query, keep_blank_values=True)
    # Only explicit public PDF revision identifiers; never signed/authenticated links.
    if query and not (len(query) == 1 and query[0][0] == 'VersionId'
                      and re.fullmatch(r'[A-Za-z0-9_.-]{1,160}', query[0][1])
                      and u.path.lower().endswith('.pdf')):
        raise ValueError('Unrecognized public query')
    return urlunsplit(('https', host, u.path or '/', urlencode(query), ''))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.entries = []
        self.anchor = None
        self.parts = []
        self.ignored = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'nav', 'footer'):
            self.ignored += 1
        if tag == 'a' and not self.ignored:
            self.anchor = dict(attrs).get('href')
            self.parts = []
            if self.anchor:
                self.links.append(self.anchor)
    def handle_data(self, data):
        if self.anchor and not self.ignored:
            self.parts.append(data)
    def handle_endtag(self, tag):
        if tag == 'a' and self.anchor:
            self.entries.append({'href': self.anchor, 'label': ' '.join(' '.join(self.parts).split())[:240]})
            self.anchor = None
        if tag in ('script', 'style', 'nav', 'footer'):
            self.ignored = max(0, self.ignored - 1)


def discover(data, url):
    parser = Links()
    parser.feed(data.decode('utf-8', errors='replace'))
    found = {}
    for item in parser.entries:
        try:
            candidate = official_url(urljoin(url, item['href']))
        except ValueError:
            continue
        if candidate != url and INTEREST.search(candidate + ' ' + item['label']):
            found[candidate] = {'url': candidate, 'label': item['label']}
    return sorted(found.values(), key=lambda x: (not bool(re.search(r'/majors/detail/|\.pdf(?:\?|$)', x['url'])), x['url']))


def atomic_json(path, value):
    atomic_bytes(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


def atomic_bytes(path, content):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        try:
            temp.write(content)
            temp.flush()
            os.fsync(temp.fileno())
            temp.close()
            os.replace(temp.name, path)
        finally:
            Path(temp.name).unlink(missing_ok=True)


@contextmanager
def exclusive(path):
    # A kernel lock has no stale lease after a crash. All writers run on Linux/WSL.
    import fcntl
    with path.open('a+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield lock


def verified(folder, record):
    key = record.get('sha256', '')
    if not isinstance(key, str) or not re.fullmatch('[a-f0-9]{64}', key):
        return False
    path = folder / key
    return (not path.is_symlink() and path.is_file() and 0 < path.stat().st_size <= MAX_BYTES
            and hashlib.sha256(path.read_bytes()).hexdigest() == key)


def validate_body(data, media, word=False):
    if not data or len(data) > MAX_BYTES:
        raise ValueError('Invalid source size')
    if media == 'text/html':
        if re.search(br'<input[^>]*password|<(?:title|h1)[^>]*>\s*(?:login|log in|sign in|authentication required)|shibboleth\.sso/|<form[^>]*(?:login|signin)', data, re.I):
            raise PermissionError('Restricted page')
        if b'<' in data[:4096] and not data.startswith((b'%PDF-', b'PK')):
            return
    if media == 'application/pdf' and data.startswith(b'%PDF-') and b'%%EOF' in data[-4096:]:
        return
    if word and media == 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' and data.startswith(b'PK\x03\x04'):
        return
    raise ValueError('Unexpected public document')


class BudgetExceeded(Exception):
    pass


def fair_queue(urls, records, now):
    groups = defaultdict(deque)
    def priority(url):
        checked = records.get(url, {}).get('checkedAt')
        wait = (now - datetime.fromisoformat(checked)).total_seconds() if checked else 0
        # Overdue rechecks precede discoveries. Then serve one per host per round.
        return (0 if wait >= 30 * 86400 else 2 if checked else 1, -wait)
    for url in sorted(urls, key=priority):
        groups[urlsplit(url).netloc].append(url)
    ordered = []
    while groups:
        for host in list(groups):
            ordered.append(groups[host].popleft())
            if not groups[host]:
                del groups[host]
    return ordered


def backoff(error, now):
    code = getattr(error, 'code', None)
    if code != 429 and not (isinstance(code,int) and 500 <= code < 600) and not isinstance(error, TimeoutError):
        return None
    value = (getattr(error, 'headers', None) or {}).get('Retry-After', '')
    try:
        seconds = int(value) if value.isdigit() else (parsedate_to_datetime(value) - now).total_seconds()
    except (TypeError, ValueError, OverflowError):
        seconds = 0
    # Defer long waits to another authorized run. Never shorten Retry-After.
    return max(2, seconds) + random.uniform(0, .5)


class PublicFetcher:
    def __init__(self, delay=2, opener=None, *, sleep=time.sleep, clock=time.time, budget=2000):
        self.delay = max(2, delay)
        self.sleep, self.clock, self.budget = sleep, clock, budget
        self.requests = 0
        self.condition = {}
        self.response_headers = {}
        self.opener = opener or build_opener(NoRedirect())
        self.robots = {}
        self.last_request = 0
    def raw(self, url, delay=None):
        if self.requests >= self.budget:
            raise BudgetExceeded()
        for address in socket.getaddrinfo(urlsplit(url).hostname, 443, type=socket.SOCK_STREAM):
            if not ipaddress.ip_address(address[4][0]).is_global:
                raise ValueError('Non-public destination')
        shared = Path.home() / '.cache' / 'waho-planning-hosts'
        shared.mkdir(parents=True, exist_ok=True, mode=0o700)
        with exclusive(shared / hashlib.sha256(urlsplit(url).netloc.encode()).hexdigest()) as lock:
            lock.seek(0)
            last = float(lock.read() or 0)
            interval = max(self.delay, delay or 0)
            self.sleep(max(0, min(interval, interval - (self.clock() - last))))
            lock.seek(0)
            lock.truncate()
            lock.write(str(self.clock()))
            lock.flush()
        self.requests += 1
        headers = {'User-Agent': AGENT, 'Accept': 'text/html,application/pdf;q=0.9,text/plain;q=0.5'}
        conditional = self.condition.get(url, {})
        for field, name in [('etag', 'If-None-Match'), ('modified', 'If-Modified-Since')]:
            value = conditional.get(field)
            if value and re.fullmatch('[ -~]{1,300}',value):
                headers[name] = value
        with self.opener.open(Request(url, headers=headers), timeout=20) as response:
            self.response_headers = {k: response.headers[v] for k, v in [('etag','ETag'), ('modified','Last-Modified')]
                                     if re.fullmatch('[ -~]{1,300}',response.headers.get(v,''))}
            data = response.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise ValueError('Source exceeds size limit')
            return data, response.headers.get_content_type()
    def policy(self, url):
        origin = urlsplit(url).netloc
        if origin not in self.robots:
            robot = RobotFileParser()
            try:
                data, _ = self.raw('https://' + origin + '/robots.txt')
                robot.parse(data.decode('utf-8', errors='replace').splitlines())
            except HTTPError as error:
                if error.code in (404, 410):
                    robot.parse([])
                else:
                    raise
            self.robots[origin] = robot
        robot = self.robots[origin]
        if not robot.can_fetch(AGENT, url):
            raise ValueError('robots denied')
        delay = robot.crawl_delay(AGENT) or robot.crawl_delay('*') or 0
        if delay > 60:
            raise ValueError('Crawl delay exceeds runner budget')
        return delay
    def fetch(self, url):
        visited = set()
        for _ in range(5):
            url = official_url(url)
            if url in visited:
                raise ValueError('Redirect loop')
            visited.add(url)
            delay = self.policy(url)
            try:
                data, media_type = self.raw(url, delay)
                return data, media_type, url
            except HTTPError as error:
                error.close()
                if error.code not in (301, 302, 303, 307, 308):
                    raise
                url = official_url(urljoin(url, error.headers.get('Location', '')))
        raise ValueError('Too many redirects')


def run(args, *, fetcher=None, clock=lambda: datetime.now(timezone.utc)):
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    with exclusive(out / '.sync.lock'):
        return _run(args, fetcher, clock)


def _run(args, fetcher, clock):
    seeds = json.loads(Path(args.seeds).read_text(encoding='utf-8-sig'))
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    state_path = out / 'state.json'
    state = json.loads(state_path.read_text(encoding='utf-8')) if state_path.exists() else {'sources': {}}
    source_id = getattr(args, 'source_id', None)
    queue = [official_url(x['url']) for x in seeds['sources'] if not source_id or x.get('id') == source_id]
    if source_id and not queue:
        raise ValueError('Unknown source ID')
    for url in ([] if source_id else state.get('discovered', [])):
        try:
            queue.append(official_url(url))
        except ValueError:
            continue  # Older checkpoints may include now-excluded links.
    queue = list(dict.fromkeys(queue))
    queued = set(queue)
    def enqueue(record, data):
        if record.get('contentType') != 'text/html':
            return
        record['links'] = discover(data, record.get('resolvedUrl', record['url']))
        for link in record['links']:
            if not source_id and link['url'] not in queued:
                queued.add(link['url'])
                queue.append(link['url'])
    for record in state['sources'].values():
        versions = [*record.get('versions', []), record]
        digests = [v['sha256'] for v in versions if v.get('sha256')] + record.get('missingAssets',[])
        missing = [digest for digest in dict.fromkeys(digests) if not verified(out,{'sha256':digest})]
        if missing:
            record['missingAssets'] = missing
        else:
            record.pop('missingAssets',None)
        record.pop('lastSuccess', None)
        for version in reversed(versions):
            if verified(out, version):
                record['lastSuccess'] = asset_ref(version)
                break
        if record.get('sha256') and verified(out,record):
            enqueue(record, (out / record['sha256']).read_bytes())
    now = clock()
    if args.refresh:
        queue = fair_queue(queue, state['sources'], now)
    budget = getattr(args,'request_budget',None) or args.limit * 4
    fetcher = fetcher or PublicFetcher(args.delay,budget=budget)
    attempted = 0
    for url in queue:
        old = state['sources'].get(url, {})
        if old.get('status') == 'downloaded' and verified(out,old) and not args.refresh:
            continue
        if old.get('status') == 'pending' and not args.retry and not args.refresh:
            continue
        if old.get('retryAfter',0) > clock().timestamp():
            continue
        if attempted >= args.limit or fetcher.requests >= budget:
            break
        attempted += 1
        record = {'url': url, 'checkedAt': clock().isoformat(), 'reviewStatus': 'pending', 'parserStatus': 'unsupported',
                  'attempts':old.get('attempts', []), 'versions':old.get('versions', [])}
        if old.get('missingAssets'):
            record['missingAssets'] = old['missingAssets']
        previous = old.get('lastSuccess')
        if previous:
            record['lastSuccess'] = previous
        fetcher.condition = {previous.get('resolvedUrl',url): previous} if previous else {}
        retried = unconditional = False
        while True:
            attempt = {'at':clock().isoformat(),'status':'pending'}
            record['attempts'].append(attempt)
            try:
                try:
                    data, media_type, resolved = fetcher.fetch(url)
                except HTTPError as error:
                    error.close()
                    if error.code != 304:
                        raise
                    attempt['httpStatus'] = 304
                    if previous and error.url == previous.get('resolvedUrl',url) and verified(out, previous):
                        data = (out / previous['sha256']).read_bytes()
                        media_type, resolved = previous['contentType'], previous.get('resolvedUrl',url)
                    elif not unconditional:
                        fetcher.condition = {}
                        unconditional = True
                        attempt['failure'] = 'MissingCachedBody'
                        continue
                    else:
                        raise
                resolved = official_url(resolved)
                validate_body(data, media_type)
                digest = hashlib.sha256(data).hexdigest()
                if not verified(out, {'sha256': digest}):
                    atomic_bytes(out / digest, data)
                if digest in record.get('missingAssets',[]):
                    record['missingAssets'].remove(digest)
                if previous and previous['sha256'] != digest:
                    record['versions'].append(previous)
                record['versions'] = list({v['sha256']:asset_ref(v) for v in record['versions']
                                            if v.get('sha256') and v['sha256'] != digest}.values())
                record.update(status='downloaded', sha256=digest, contentType=media_type,
                              resolvedUrl=resolved, fetchedAt=record['checkedAt'])
                if attempt.get('httpStatus') == 304:
                    record.update(previous)
                else:
                    record.update(fetcher.response_headers)
                attempt.update(status='downloaded',sha256=digest)
                record['lastSuccess'] = asset_ref(record)
                enqueue(record, data)
                break
            except Exception as error:
                code = getattr(error, 'code', None)
                if isinstance(code, int):
                    attempt['httpStatus'] = code
                attempt['failure'] = type(error).__name__
                wait = backoff(error,clock())
                if wait is not None and not retried and wait <= 60 and fetcher.requests < budget and getattr(args,'auto_retry',False):
                    retried = True
                    fetcher.sleep(wait)
                    continue
                if wait is not None and (code == 429 or wait > 60):
                    record['retryAfter'] = clock().timestamp() + wait
                record.update({k:v for k,v in attempt.items() if k != 'at'})
                restricted = code == 403 or isinstance(error,PermissionError) or str(error) == 'robots denied'
                record['access'] = 'restricted' if restricted else 'removed' if code in (404,410) else 'unconfirmed'
                if previous and all(v.get('sha256') != previous['sha256'] for v in record['versions']):
                    record['versions'].append(previous)
                break
        state['sources'][url] = record
        state['discovered'] = list(dict.fromkeys(state.get('discovered',[]) + queue))
        atomic_json(state_path, state)
    atomic_json(state_path, state)
    counts = {status: sum(r['status'] == status for r in state['sources'].values()) for status in ('downloaded', 'pending')}
    waited = [max(0, (now - datetime.fromisoformat(v['checkedAt'])).days)
              for v in state['sources'].values() if v.get('checkedAt')]
    summary = {**counts, 'longestWaitDays':max(waited,default=0), 'missingAssets':sum(len(v.get('missingAssets',[])) for v in state['sources'].values()), 'attempted': attempted, 'requests':fetcher.requests, 'budget':budget,
               'discovered': len(queue), 'unvisited': len(queued - state['sources'].keys()), 'reviewed': 0}
    atomic_json(out / 'run-summary.json', summary)
    print(json.dumps(summary))
    return summary


def asset_ref(record):
    return {k:record[k] for k in ('url','sha256','contentType','resolvedUrl','fetchedAt','etag','modified') if k in record}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seeds', default='data/planning/sources.json')
    parser.add_argument('--output', default='.planning-cache')
    parser.add_argument('--delay', type=float, default=2)
    parser.add_argument('--limit', type=int, default=100)
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('--retry', action='store_true', help='Explicitly retry failed URLs')
    parser.add_argument('--source-id')
    parser.add_argument('--request-budget',type=int)
    parser.add_argument('--auto-retry', action='store_true')
    args = parser.parse_args()
    if args.request_budget is not None and not 1 <= args.request_budget <= 8000:
        parser.error('request-budget must be 1..8000')
    if args.delay < 1 or not 1 <= args.limit <= 2000:
        parser.error('delay must be >=1 second; limit must be 1..2000')
    run(args)
