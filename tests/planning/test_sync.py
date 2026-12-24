import importlib.util
import unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('planning_sync', Path(__file__).parents[2] / 'scripts/planning/sync.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

class SyncTests(unittest.TestCase):
    def test_public_urls_only(self):
        for value in ['https://osu.edu.evil.test/', 'http://osu.edu/', 'https://user:pass@osu.edu/', 'https://osu.edu/?token=secret', 'https://localhost/', 'https://osu.edu:8443/']:
            with self.assertRaises(ValueError):
                sync.official_url(value)
        self.assertEqual(sync.official_url('https://molgen.osu.edu/sample-curriculum#x'), 'https://molgen.osu.edu/sample-curriculum')
    def test_extracts_links_without_scripts(self):
        parser = sync.Links()
        parser.feed('<script>secret</script><a href="/curriculum">Curriculum</a>')
        self.assertEqual(parser.links, ['/curriculum'])

class StructureTests(unittest.TestCase):
    def test_unknown_layout_stays_unpublished(self):
        spec = importlib.util.spec_from_file_location('structure', Path(__file__).parents[2] / 'scripts/planning/structure.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertEqual(module.structure(b'<h2>New unsupported layout</h2>', {'url':'https://molgen.osu.edu/sample-curriculum'}), [])
        self.assertEqual(module.credit_range('Elective 2-3 credits'), {'min':2,'max':3})
        self.assertIsNone(module.credit_range('Elective -'))

class TableAdapterTests(unittest.TestCase):
    def test_captioned_public_tables_are_pending_and_unknown_layouts_are_rejected(self):
        spec = importlib.util.spec_from_file_location('tables', Path(__file__).parents[2] / 'scripts/planning/table_adapter.py')
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        html = '<h1>Sample four-year plan</h1>' + ''.join('<table><caption>Year %s: %s</caption><tr><th>Course</th><th>Credits</th></tr><tr><td>CSE 2999H</td><td>3-4</td></tr></table>' % (year, term) for year in range(1,5) for term in ['Autumn','Spring'])
        record={'url':'https://example.osu.edu/sample', 'sha256':'a'*64, 'fetchedAt':'2026-01-01T00:00:00Z'}
        candidate=adapter.structure_tables(html.encode(),record)[0]
        self.assertEqual(candidate['reviewStatus'],'pending')
        self.assertIsNone(candidate['semesters'][0]['credits'])
        self.assertEqual(candidate['semesters'][0]['entries'][0]['credits'],{'min':3,'max':4})
        self.assertEqual(adapter.structure_tables(html.replace('CSE 2999H','CSE 2999H or MATH 2999').encode(),record),[])
        self.assertEqual(adapter.structure_tables(html.encode(),{**record,'url':'https://evil.example/'}),[])


class CheckpointTests(unittest.TestCase):
    url = 'https://example.osu.edu/synthetic'

    def setUp(self):
        import tempfile
        import json
        from argparse import Namespace
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        seeds = self.root / 'seeds.json'
        seeds.write_text(json.dumps({'sources': [{'url': self.url}]}))
        self.args = Namespace(output=self.folder.name, seeds=seeds, refresh=True, retry=True, limit=1, delay=2)
        self.body = (b'<p>TEST 1001</p>', 'text/html', self.url)

    def attempt(self, result):
        import json
        import contextlib
        from io import StringIO
        from unittest.mock import patch
        with contextlib.redirect_stdout(StringIO()), patch.object(sync.PublicFetcher, 'fetch', side_effect=[result]):
            sync.run(self.args)
        return json.loads((self.root / 'state.json').read_text())['sources'][self.url]

    def test_k1_timeout_retains_last_verified_bytes_and_distinct_attempts(self):
        first = self.attempt(self.body)
        timeout = self.attempt(TimeoutError('private text'))
        self.assertEqual(timeout['status'], 'pending')
        self.assertEqual(timeout.get('lastSuccess', {}).get('sha256'), first['sha256'])
        self.assertEqual(timeout['failure'], 'TimeoutError')
        self.assertNotIn('private text', repr(timeout))
        restored = self.attempt(self.body)
        self.assertEqual(restored['sha256'], first['sha256'])
        self.assertEqual([item['status'] for item in restored['attempts']], ['downloaded','pending','downloaded'])
        self.assertEqual(restored['reviewStatus'], 'pending')
        self.assertEqual(restored['versions'], [])
        changed = self.attempt((b'<p>TEST 1001 *except</p>', 'text/html', self.url))
        self.assertEqual([item['sha256'] for item in changed['versions']], [first['sha256']])

    def test_k02_304_requires_valid_cache_and_retries_are_bounded(self):
        from unittest.mock import patch
        from urllib.error import HTTPError
        from contextlib import redirect_stdout
        from io import StringIO
        first = self.attempt(self.body)
        error = lambda code: HTTPError(self.url, code, '', {'Retry-After':'3'}, None)
        current = self.attempt(error(304))
        self.assertEqual(current.get('sha256'), first['sha256'])
        (self.root / first['sha256']).unlink()
        self.args.auto_retry = True
        delays = []
        fetcher = sync.PublicFetcher(sleep=delays.append)
        with patch.object(fetcher,'fetch',side_effect=[error(304),error(429),self.body]) as fetch, redirect_stdout(StringIO()):
            sync.run(self.args, fetcher=fetcher)
        self.assertEqual(fetch.call_count, 3)
        self.assertTrue(any(wait >= 3 for wait in delays))
        self.assertEqual((self.root / first['sha256']).read_bytes(), self.body[0])
        with patch.object(fetcher,'fetch',side_effect=error(429)) as fetch, redirect_stdout(StringIO()):
            sync.run(self.args, fetcher=fetcher)
        self.assertEqual(fetch.call_count, 2)

    def test_k03_denials_and_login_documents_are_quarantined(self):
        from urllib.error import HTTPError
        for bad in [(b'<form><input type="password"></form>','text/html', self.url),
                    (b'<h1>Sign In</h1>', 'text/html', self.url),
                    (b'PKword','application/pdf',self.url), (b'X'*(sync.MAX_BYTES+1),'text/html',self.url),
                    (b'<p>OK</p>', 'text/html', 'https://example.osu.edu/?token=PRIVATE'),
                    (b'<p>OK</p>', 'image/jpeg', self.url), HTTPError(self.url,403,'',{},None),ValueError('robots denied')]:
            record = self.attempt(bad)
            self.assertNotIn('sha256',record)
            self.assertNotIn('PRIVATE',repr(record))
            self.assertEqual(record['reviewStatus'],'pending')
        self.assertEqual(record['access'],'restricted')

    def test_k11_recheck_is_not_starved_by_new_sources(self):
        from datetime import datetime,timezone
        now = datetime(2027,1,1,tzinfo=timezone.utc)
        old = {'checkedAt':'2026-11-15T00:00:00Z'}
        queue = [f'https://hot.osu.edu/{i}' for i in range(100)] + [self.url]
        self.assertEqual(sync.fair_queue(queue,{self.url: old},now)[0],self.url)
        order = sync.fair_queue(queue,{},now)
        self.assertIn(self.url,order[:2])

    def test_k04_course_count_is_visible_before_truncation(self):
        import sys
        sys.path.insert(0, str(Path(__file__).parents[2]/'scripts/planning'))
        import inventory
        row = inventory.document_metadata({'url':self.url},[{'kind':'text','text':' '.join(f'CSE {n}' for n in range(1000,2001))}])
        self.assertEqual(len(row['courseReferences']),1000)
        self.assertEqual(row.get('courseReferenceCount'),1001)
        self.assertIs(row.get('courseReferencesTruncated'),True)

    def test_k02_budget_covers_redirects_robots_and_actual_attempts(self):
        from unittest.mock import patch
        from email.message import Message
        from io import BytesIO
        from urllib.error import HTTPError
        headers = Message()
        headers['Content-Type'] = 'text/plain'
        robots = BytesIO(b'User-agent: *\nAllow: /')
        robots.headers = headers
        with patch.object(sync.Path, 'home', return_value=self.root), \
             patch.object(sync.socket,'getaddrinfo',return_value=[(None,None,None,None,('8.8.8.8',443))]):
            fetcher = sync.PublicFetcher(sleep=lambda _:None, budget=2)
            with patch.object(fetcher.opener,'open',side_effect=[robots,HTTPError(self.url,302,'',{'Location':'/redirect'},None)]) as calls:
                with self.assertRaises(sync.BudgetExceeded):
                    fetcher.fetch(self.url)
                self.assertEqual(calls.call_count,2)

    def test_k02_older_missing_body_is_recorded_even_after_rediscovery(self):
        first = self.attempt(self.body)
        (self.root/first['sha256']).unlink()
        other = self.attempt((b'<p>Changed</p>','text/html',self.url))
        self.assertIn(first['sha256'],other.get('missingAssets',[]))
        self.assertEqual(other['lastSuccess']['sha256'],other['sha256'])
        self.assertEqual(other['reviewStatus'],'pending')
