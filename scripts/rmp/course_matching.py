"""Evidence-based course identity resolution. Never fuzzy-match catalog numbers."""

from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from functools import lru_cache
from typing import Iterable

VERSION = "catalog-evidence-v5"
COMPACT_DECIMAL = re.compile(r"([A-Z]{2,40})([0-9]{4})([0-9]{2})([A-Z]{0,2})")
STOP = {"and", "of", "the", "department", "school", "college", "for", "in"}

SEMESTER_START = "2012-06-18"
FISHER_RENAME = "https://fisher.osu.edu/news/fisher-announces-renamed-department-focusing-operations-and-business-analytics"
FISHER_COURSES = "https://fisher.osu.edu/people/draper.34"
COURSE_EQUIVALENCES = {
    "BIOLOGY1113": ("https://registrar.osu.edu/media/1526/q2s_guide.pdf#page=50",
                    "https://news.osu.edu/ohio-state-marks-400th-commencement/"),
    "BUSOBA2320": ("https://files.fisher.osu.edu/public/2320_fall_2017.pdf", FISHER_RENAME, FISHER_COURSES),
    "BUSOBA7334": ("https://registrar.osu.edu/media/2057/feb2019.pdf#page=2", FISHER_RENAME, FISHER_COURSES,
                   "https://registrar.osu.edu/policies-information/about-the-university-registrar/archives/academic-calendar-5-year-view-2018-2023/"),
}
BUSINESS_SHORTHAND = {"BMGT2320", "BMNGT2320", "BUSMG2320"}
REVIEWED_TOKENS = {"BIO113", "BUSMGT2320", "BUSMGT7334"} | BUSINESS_SHORTHAND


def course_token(value: str | None) -> str:
    return re.sub(r"[^A-Z0-9.]", "", unicodedata.normalize("NFKC", value or "").upper())


def course_parts(value: str | None) -> tuple[str, str] | None:
    match = re.fullmatch(r"([A-Z]{0,40})(\d{3,5}(?:\.\d{1,3})?[A-Z]{0,2})", course_token(value))
    return (match[1], match[2]) if match else None


def words(value: str) -> tuple[str, ...]:
    folded = unicodedata.normalize("NFKD", value).casefold()
    return tuple(word for word in re.findall(r"[a-z]+", folded) if word not in STOP)


def prefix_alignment(value: str, pieces: tuple[str, ...]) -> bool:
    """Initials and ordered word prefixes, with no invented synonym dictionary."""
    @lru_cache(None)
    def visit(index: int, offset: int) -> bool:
        if offset == len(value):
            return index >= 2
        if index == len(pieces):
            return False
        return any(
            value.startswith(pieces[index][:length], offset) and visit(index + 1, offset + length)
            for length in range(1, min(len(pieces[index]), len(value) - offset) + 1)
        )
    return bool(pieces) and len(value) >= 2 and visit(0, 0)


class SubjectLexicon:
    def __init__(self, labels: Iterable[tuple[str, str]]):
        self.labels: dict[str, set[str]] = defaultdict(set)
        for code, label in labels:
            self.labels[course_token(code)].add(label or code)
        self.codes = set(self.labels)

    @lru_cache(maxsize=4096)
    def resolve(self, value: str) -> frozenset[str]:
        token = course_token(value)
        if not token:
            return frozenset()
        if token in self.codes:
            return frozenset({token})
        query_words = words(value)
        compact = "".join(query_words) or token.lower()
        matches, exact_labels = set(), set()
        for code, labels in self.labels.items():
            if len(token) >= 2 and code.startswith(token):
                matches.add(code)
            for label in labels:
                pieces = words(label)
                full = "".join(pieces)
                if compact == full:
                    exact_labels.add(code)
                if compact == full or (len(compact) >= 3 and full.startswith(compact)):
                    matches.add(code)
                elif len(pieces) > 1 and prefix_alignment(compact, pieces):
                    matches.add(code)
        return frozenset(exact_labels or matches)


def reviewed_course_equivalence(token, available, lexicon, department, taught, period):
    """Resolve a reviewed course label after ordinary matching, never to establish identity."""
    if token not in REVIEWED_TOKENS or not period:
        return None
    prefix, number = course_parts(token)
    # A literal or competing campus course takes precedence over a historical reading.
    if token in available or any(code + number in available for code in lexicon.resolve(prefix)):
        return None
    first_day, last_day = period
    if token == "BIO113":
        if last_day >= SEMESTER_START or lexicon.resolve(department) != {"BIOLOGY"}:
            return None
        target, reason = "BIOLOGY1113", "quarter_course_equivalent"
    else:
        target = "BUSOBA" + number
        if first_day < ("2019-05-08" if number == "7334" else SEMESTER_START):
            return None
        reason = "renamed_course_subject"
        if token in BUSINESS_SHORTHAND:
            same_number = {key for key in taught if (parts := course_parts(key)) and parts[1] == number}
            if prefix in lexicon.codes or same_number != {target}:
                return None
            reason = "verified_legacy_shorthand"
    if target not in available:
        return None
    return {"state": "accepted", "course_key": target, "reason": reason, "candidates": [target]}


def resolve_course(
    raw: str, available: set[str], lexicon: SubjectLexicon, *,
    department: str = "", taught: set[str] | None = None,
) -> dict:
    """An alias needs the exact number and a unique catalog-backed subject.

    Taught-course evidence can disambiguate abbreviations; known official subject
    codes never expand into another subject. For an already verified identity,
    number-only values use official taught subjects before department context.
    A compact four-digit course with a two-digit decimal suffix can recover
    its missing separator against official campus evidence. Passing `taught` must
    never be used to establish that same identity from numeric labels.
    """
    token = course_token(raw)
    compact = COMPACT_DECIMAL.fullmatch(token)
    if compact:
        prefix, whole, decimal, suffix = compact.groups()
        restored = resolve_course(prefix + whole + "." + decimal + suffix, available, lexicon,
                                  department=department, taught=taught)
        literal = {code + whole + decimal + suffix for code in lexicon.resolve(prefix)} & available
        base = resolve_course(prefix + whole + suffix, available, lexicon,
                              department=department, taught=taught)
        bases = set(base["candidates"]) & available
        if base["course_key"]:
            bases.add(base["course_key"])
        target = restored["course_key"]
        # A compact suffix can be a section number if the undotted base is a
        # real course. Same-campus teaching evidence can separate the variants.
        taught_keys = taught or set()
        ambiguous_base = target is not None and bool(bases) and (
            target not in taught_keys or not bases.isdisjoint(taught_keys)
        )
        if literal or ambiguous_base:
            candidates = literal | bases | set(restored["candidates"])
            if target:
                candidates.add(target)
            return {"state": "ambiguous", "course_key": None, "reason": "compact_decimal_collision",
                    "candidates": sorted(candidates)}
        return {**restored, "reason": "compact_decimal"} if restored["state"] == "accepted" else restored
    parsed = course_parts(token)
    result = {"state": "unresolved", "course_key": None, "reason": "invalid_course", "candidates": []}
    if not parsed:
        return result
    prefix, number = parsed
    if prefix in lexicon.codes:
        canonical = prefix + number
        if canonical in available:
            return {**result, "state": "accepted", "course_key": canonical, "reason": "exact"}
        return {**result, "reason": "outside_official_evidence"}
    taught_subjects = {parts[0] for key in taught or set() if (parts := course_parts(key))}
    subjects = lexicon.resolve(prefix) if prefix else taught_subjects or lexicon.resolve(department)
    if not subjects:
        return {**result, "reason": "unknown_subject" if prefix else "missing_subject"}
    if prefix:
        academic = lexicon.resolve(department)
        context = academic | taught_subjects
        if context:
            subjects = subjects & context
            if not subjects:
                return {**result, "reason": "conflicting_subject_evidence"}
        elif len(subjects) > 1:
            # A mistyped number must not turn a Biology review into a Biomedical
            # Science review just because that other subject offers the number.
            return {**result, "state": "ambiguous", "reason": "ambiguous_subject",
                    "candidates": sorted(subject + number for subject in subjects)}
    candidates = {subject + number for subject in subjects} & available
    if not prefix and not taught_subjects:
        return {**result, "state": "ambiguous" if len(candidates) > 1 else "unresolved",
                "reason": "unverified_subject" if candidates else "outside_official_evidence",
                "candidates": sorted(candidates)}
    supported = candidates & (taught or set())
    if prefix and len(supported) == 1:
        candidates = supported
    if len(candidates) == 1:
        return {
            **result, "state": "accepted", "course_key": next(iter(candidates)),
            "reason": "subject_alias" if prefix else "number_with_verified_subject" if taught_subjects else "number_with_department",
            "candidates": sorted(candidates),
        }
    return {
        **result, "state": "ambiguous" if candidates else "unresolved",
        "reason": "ambiguous_subject" if candidates else "outside_official_evidence",
        "candidates": sorted(candidates),
    }
