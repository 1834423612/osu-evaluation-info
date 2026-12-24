#!/usr/bin/env python3
"""Refresh only manually inspected, explicitly semester-based public samples."""
from inspected_pdf_adapter import structure_music, structure_engineering, structure_nursing, structure_knowlton, structure_public_health
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from cse_adapter import structure_cse
from grid_adapter import structure_grid
from html_schedule_adapter import structure_html
from inventory import document_metadata, html_blocks
from pdf_adapter import structure_math_schedule
from structure import structure
from sync import PublicFetcher, atomic_bytes, atomic_json, exclusive, official_url, validate_body, verified

ROOT = Path(__file__).resolve().parents[2]


def fetch_sources(registry, folder, refresh, delay, request_budget=2000):
    folder.mkdir(parents=True, exist_ok=True)
    with exclusive(folder / '.sync.lock'):
        return _fetch(registry, folder, refresh, delay, request_budget)


def _fetch(registry, folder, refresh, delay, request_budget):
    checkpoint = folder / 'state.json'
    state = json.loads(checkpoint.read_text()) if checkpoint.exists() else {'sources': {}}
    fetcher = PublicFetcher(delay, budget=request_budget)
    failures = []
    urls = [s['url'] for s in registry['sources']]
    attachments = [s['downloadUrl'] for s in registry['sources'] if s.get('downloadUrl')]
    urls.extend(attachments)
    for value in dict.fromkeys(urls):
        url = official_url(value)
        old = state['sources'].get(url, {})
        if old.get('status') == 'downloaded' and not refresh and verified(folder,old):
            continue
        checked = datetime.now(timezone.utc).isoformat()
        try:
            data, media, resolved = fetcher.fetch(url)
            validate_body(data,media,word=value in attachments and value.endswith('.docx') and resolved == url)
            if value in attachments and not media.endswith('.document'):
                raise ValueError('Unexpected attachment type')
            digest = hashlib.sha256(data).hexdigest()
            atomic_bytes(folder / digest,data)
            versions = old.get('versions', [])
            if old.get('sha256') and old['sha256'] != digest:
                versions = versions + [{k: v for k, v in old.items() if k != 'versions'}]
            state['sources'][url] = {'url': url, 'resolvedUrl': resolved, 'sha256': digest,
                'contentType': media, 'fetchedAt': checked, 'checkedAt': checked,
                'status': 'downloaded', 'versions': versions, 'reviewStatus':'pending',
                'lastSuccess':{'url':url, 'sha256':digest, 'fetchedAt':checked}}
        except Exception as error:
            state['sources'][url] = {**old, 'url': url, 'checkedAt': checked,
                'status': 'pending', 'failure': type(error).__name__}
            failures.append(url)
        atomic_json(checkpoint, state)
    if failures:
        raise RuntimeError(f'Refresh incomplete. Existing outputs retained. Failed sources: {len(failures)}')
    print(json.dumps({'registeredSources': len(urls), 'cachedVersions': len(state['sources'])}))


def group_choices(candidate):
    for semester in candidate['semesters']:
        grouped = []
        for entry in semester['entries']:
            if entry['evidence'].startswith('•'):
                if not grouped or ':' not in grouped[-1]['evidence']:
                    raise ValueError('Unattached source alternative')
                grouped[-1]['evidence'] += ' ' + entry['evidence']
            else:
                grouped.append(entry.copy())
        semester['entries'] = grouped
    return candidate


def build_samples(registry, folder):
    state = json.loads((folder / 'state.json').read_text())
    candidates, documents, programs = [], [], []
    for source in registry['sources']:
        record = state['sources'][source['url']]
        if record.get('status') != 'downloaded':
            raise ValueError('Source refresh incomplete')
        data = (folder / record['sha256']).read_bytes()
        if hashlib.sha256(data).hexdigest() != record['sha256']:
            raise ValueError('Cached source digest mismatch')
        extracted = {}
        if record['contentType'] == 'application/pdf':
            extracted = json.loads((folder / 'extracted' / (record['sha256'] + '.json')).read_text())
            blocks = extracted['blocks']
        else:
            blocks = html_blocks(data)
        metadata = document_metadata(record, blocks, source['program'])
        metadata['documentKind'] = 'sample-plan'
        adapter = source['adapter']
        if adapter.startswith('cse-'):
            found = structure_cse(data, record, source)
        elif adapter == 'earth-grid':
            found = [group_choices(c) for c in structure_grid(data, record, metadata)]
        elif adapter in ('paired-years', 'year-lists'):
            found = structure_html(data, record, source)
        elif adapter == 'music-pdf':
            found = structure_music(extracted, record, source)
        elif adapter == 'engineering-pdf':
            found = structure_engineering(extracted, record, source)
        elif adapter in ('nursing-pdf','knowlton-pdf','public-health-pdf'):
            found = {'nursing-pdf':structure_nursing,'knowlton-pdf':structure_knowlton,'public-health-pdf':structure_public_health}[adapter](extracted, record, source)
        elif adapter == 'math-pdf':
            found = structure_math_schedule(extracted, record, metadata)
        elif adapter == 'molgen-list':
            found = structure(data, record)
        else:
            raise ValueError('Unimplemented inspected adapter')
        expected_terms = source.get('expectedTerms', [8] * source['expectedSamples'])
        if len(found) != source['expectedSamples'] or [len(c['semesters']) for c in found] != expected_terms or any(not all(s['entries'] for s in c['semesters']) for c in found):
            raise ValueError('Sample layout changed: ' + source['id'])
        for ordinal, candidate in enumerate(found):
            candidate['program'] = source['program']
            candidate['geSystem'] = source.get('geSystem')
            candidate['campus'] = source.get('campus', candidate.get('campus'))
            candidate['scheduleScope'] = source.get('scheduleScope', 'degree-plan')
            if source.get('academicYear'): candidate['academicYear'] = source['academicYear']
            candidate['id'] += '-inspected-v3'
            candidate['version'] = record['sha256'][:16] + '-' + adapter + '-v3-' + str(ordinal)
            candidate['evidence'].append(source['structure'])
            if source.get('comparison'):
                candidate['evidence'].append(source['comparison'])
        candidates.extend(found)
        identity = hashlib.sha256((record['url'] + '\n' + record['sha256']).encode()).hexdigest()[:24]
        program_id = hashlib.sha256(source['id'].encode()).hexdigest()[:16]
        documents.append({'id': identity, 'url': record['url'], 'resolvedUrl': record['resolvedUrl'],
            'sha256': record['sha256'], 'fetchedAt': record['fetchedAt'], 'mediaType': record['contentType'],
            'programIds': [program_id], 'reviewStatus': 'pending', **metadata,
            'pageCount': extracted.get('pageCount')})
        programs.append({'id': program_id, 'name': source['program'], 'college': source['college'],
            'category': None, 'indexUrl': source.get('landingUrl', source['url']),
            'documentIds': [identity], 'coverage': 'references'})
    first = documents[0]
    directory = {'schemaVersion': 1, 'coverage': 'partial',
        'generatedAt': max(d['fetchedAt'] for d in documents),
        'index': {k: first[k] for k in ('url', 'sha256', 'fetchedAt')},
        'programs': programs, 'documents': documents, 'pending': [],
        'counts': {'inspectedPrograms': len(programs), 'semesterSamples': len(candidates)}}
    return candidates, directory


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('fetch', 'structure'))
    parser.add_argument('--cache', default='.planning-cache/samples')
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('--delay', type=float, default=2)
    parser.add_argument('--request-budget', type=int, default=2000)
    parser.add_argument('--source-id')
    parser.add_argument('--college')
    args = parser.parse_args()
    if not 1 <= args.request_budget <= 8000:
        parser.error('request-budget must be 1..8000')
    if args.delay < 1:
        parser.error('delay must be at least one second')
    registry = json.loads((ROOT / 'data/planning/sample-sources.json').read_text())
    folder = Path(args.cache)
    if args.action == 'fetch':
        registry['sources'] = [item for item in registry['sources']
                               if (not args.source_id or item['id'] == args.source_id)
                               and (not args.college or item['college'] == args.college)]
        if not registry['sources']:
            parser.error('No registered sources match')
        fetch_sources(registry, folder, args.refresh, args.delay, args.request_budget)
    else:
        candidates, directory = build_samples(registry, folder)
        atomic_json(ROOT / 'data/planning/curricula.json', candidates)
        atomic_json(ROOT / 'data/planning/sample-directory.json', directory)
        print(json.dumps({'samples': len(candidates), 'semesters': sum(len(c['semesters']) for c in candidates)}))
