"""Rebuild the OSU Registrar's 2014 conversion data from the original PDF.

python -m pip install PyMuPDF==1.26.7
python scripts/catalog/extract_quarter_semester.py /path/to/q2s_guide.pdf --output /path/to/import
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re


SOURCE = "https://registrar.osu.edu/media/1526/q2s_guide.pdf"
SOURCE_SHA = "4048f20b4a33af1238b09d047821f748a99460eec30b71ac1693035e41b446d4"
TERM_NUMBER = re.compile(r"\d{4}(?:\.\d{1,3})?[A-Z]{0,3}")
# Quarter spellings printed in the guide, including subjects that changed names.
# These are source strings for parsing, not aliases for current OSU departments.
SUBJECTS = """AcctMIS AEDEcon AEE AeroEng AfAmASt AfAmSt AgrComm AgSysMgt AirSci AlliMed Anatomy
AnimSci AnmlTec Anthrop Arab Arabic Arch Art ArtEduc ArtsCol ArtsSci ASC ASL Astron AthTrng AtmosSc
Aviation Aviatn Biochem Biology BiomedE BiomSci Biophys BioSci BioStat BioTech BMI BusAdm BusFin BusMgt
BusMHR BusML BusTec ChBE Chem Chemistry ChemPhy Chinese CivilEn CivilEng Classics Com Comm CompStd
ConSci ConSysMt CRP CRPlan CrpSoil CSCFmFnS CSE CSFsnRtS CSHspMg Czech Dance Dent DentHyg Design DH Dutch
EALL EarthSc EarthSci ECE Econ EduPAES EduPL EduTL EEOB EEurLL EmergMed Engineer English Engr EnGraph
EngTech ENR Entomol Entomology EnvEng EnvSci EnvScT EPL Exp FABEng FAES FCSEd FdScTe FilmStd French
GenBiol GenChem GenComm GenHum GenMath GenSSc GenStds GeodSci GeodSciE GeodSciM Geog Georgian German
Goeg GradSch Greek HA Hausa HCS HDFS Hebrew HIMS Hindi HisArt HistArt History Honors HortTec HumanEc HumCol
HumnNtr Hungarin IBGP IndStds IntMed IntStd IntStds ISE Italian Japanese Japenese JewsHst JewshSt Korean
LArch Latin Linguist M&L Math MatScEn MBA MCDBio MdrnGgrk MdrnGrk MechEng MedColl MedDiet Medieval
MedTech Mgt Micrbiol Microbiol MilSci MolBioC MolBioCh MolGen MT Music MVIMG NavalSc NELC Neuro NeuroGSP
NeuroSc NeurSgy NuclrEn Nursing NursPrct OccTher Optomtry OSBP Pathol Pdatrics Persian Pharm Pharmacy
Pharmcol Philos Physics Physio PhysioCB PhysMed PhysTher PlntBio PlntPth Polish PolitSc PolitSci Portgese
Psych PubAfrs PubHBio PubHEHS PubHEpi PubHHBP PubHHMP PubHlth PubPolM Quechua Radiolg Radiolgy RadSci
RadTech RespTher Romanian RomLing RurlSoc Russian Sanskrit SBSCol Scandnav Scholars Shona Slavic Socio
Sociol SocWork Somali Spanish SphHrng SphHrrng SrbCroa Stat Surgery Swahili Swedish SWK TecPhys Theatre
Tibetan Turkish Twi Urdu Uzbek VetBios VetClin VetPrev VisSci VMColl WeldEng WGSSt Yiddish Yoruba Zulu""".split()
SUBJECTS += ["ANIM SCI", "Bus Fin", "Edu TL", "EDU T&L", "EDU P&L", "HUMN NTR", "Mol Gen", "Political Science"]
SUBJECT = "(?:" + "|".join(map(re.escape, sorted(SUBJECTS, key=len, reverse=True))) + ")"
NUMBER = r"(?:[HEI]?\d{2,3}(?:\.(?:\d{1,3}|xx))?[A-Z]{0,2})"
REFERENCE = re.compile(
    rf"(?<![A-Za-z0-9.])(?:(?P<subject>{SUBJECT}(?:/{SUBJECT})*)(?:\s+honors\b)?\s*:?\s*)?"
    rf"(?P<number>{NUMBER})(?![\w]|\.\d)", re.I)
NOTE = re.compile(r"\*+\s*(?=(?:CONVERSION|CONVESION|EQUIVALENCY)\s+NOTE|For degree audit)", re.I)
QUALIFIER = re.compile(r"\b(?:credit|content|equivalent|formerly|replaces?|modified|modification|portion|"
                       r"combination|prereq|conversion|sequence becomes|adaptation|was taught)\b", re.I)
YEARS = re.compile(r"(?<![\d.])(?:\d{3}\s*[-–]\s*\d{4}|\d{4}\s*[-–]\s*\d{3})(?!\d)|"
                   r"(?:A\.D\.|B\.C\.)\s*\d{2,3}\s*[-–]\s*\d{2,3}")


def source_blocks(document):
    """Read down the left column, then down the right, carrying subject headings."""
    subject = None
    groups, coverage = [], []
    for page_number, page in enumerate(document, 1):
        if page_number <= 2:
            coverage.append({"page": page_number, "kind": "cover" if page_number == 1 else "introduction",
                             "groups": 0, "quarterEquivalentHeadings": 0})
            continue
        spans = [s for b in page.get_text("dict")["blocks"] for line in b.get("lines", [])
                 for s in line["spans"] if s["text"].strip()]
        printed = [s["text"].strip() for s in spans if s["origin"][1] <= 60 and round(s["size"]) == 11]
        if printed != [str(page_number - 2)]:
            raise ValueError(f"Unexpected printed page number at PDF page {page_number}: {printed}")
        headings = sum(s["text"].strip() == "Quarter Equivalent:" for s in spans)
        running_header = [s["text"].strip() for s in spans if round(s["size"]) == 14]
        columns = [s for s in spans if s["origin"][1] > 60]
        ordinal = 0
        for s in sorted(columns, key=lambda v: (v["origin"][0] > 300, round(v["origin"][1], 2), v["origin"][0])):
            text = s["text"].strip()
            size, x = round(s["size"]), round(s["origin"][0])
            if size == 11 and x in (48, 316):
                subject = text
            elif size == 8 and x in (48, 316) and TERM_NUMBER.fullmatch(text):
                ordinal += 1
                groups.append({"group": f"p{page_number}-{ordinal}", "page": page_number,
                               "semester": {"subject": subject, "number": text}, "body": [], "markers": 0})
            elif size == 8 and x in (87, 355) and "title" not in groups[-1]["semester"]:
                groups[-1]["semester"]["title"] = text
            elif size == 7 and s["font"] == "TT228t00" and text == "Quarter Equivalent:":
                groups[-1]["markers"] += 1
            elif size == 7 and s["font"] == "TT1BBt00" and x in (48, 316):
                groups[-1]["body"].append(text)
            else:
                raise ValueError(f"Unaccounted text on page {page_number}: {text}")
        if headings != ordinal or not ordinal or running_header != [groups[-ordinal]["semester"]["subject"]]:
            raise ValueError(f"Page {page_number} has {headings} equivalent labels for {ordinal} course blocks")
        coverage.append({"page": page_number, "printedPage": int(printed[0]), "kind": "courses",
                         "firstSubject": running_header[0], "lastSubject": groups[-1]["semester"]["subject"],
                         "groups": ordinal, "quarterEquivalentHeadings": headings})
    for group in groups:
        if group["markers"] != 1 or not all(group["semester"].get(k) for k in ("subject", "number", "title")) or not group["body"]:
            raise ValueError(f"Incomplete guide block {group['group']}")
    return groups, coverage


def quarter_references(body, *, explicit_only=False):
    """Index course mentions in the equivalency text, excluding the degree-audit note."""
    references = []
    # Keep offsets against the actual source. Years in History/Music titles
    # (e.g. A.D. 180-476) and 18th/20th centuries are not course numbers.
    searchable = YEARS.sub(lambda m: " " * len(m[0]), body)
    # The printed "andEarthSci" and ".Art" have no normal word boundary.
    searchable = re.sub(r"\band(?=EarthSci\s+\d)", "   ", searchable)
    searchable = re.sub(r"^\.(?=[A-Za-z])", " ", searchable)
    matches = list(REFERENCE.finditer(searchable))
    explicit_subjects = {m["subject"] for m in matches if m["subject"]}
    for match in matches:
        number = match["number"]
        subject = match["subject"] or ""
        before = body[:match.start()]
        if re.search(r"\d(?:th|nd|st|rd)$", number) or (explicit_only and not subject):
            continue
        # Unlabelled two-digit years, credits and sequence counts aren't course IDs.
        if not subject and not re.search(r"\d{3}", number):
            continue
        if not subject:
            previous = references[-1] if references else None
            gap = body[previous[1]:match.start()] if previous else before
            if previous and re.fullmatch(r"\s*(?:[,;/&–-]|\b(?:and|or|through|to|all|part|of)\b|\s)*", gap, re.I):
                subject = previous[2]
            elif before.endswith(("A.D. ", "B.C. ")) or re.search(r"\b(?:year|since|in)\s+$", before, re.I):
                continue
            elif re.search(r"\bbeyond\s+$|\beliminates the need to have both\b[^.]*$", before, re.I):
                continue
            elif len(explicit_subjects) == 1 and (
                # One unambiguous subject with a list of titled or repeated
                # numbers in the same block, never a guessed semester prefix.
                body[match.end():].lstrip().startswith(":")
                or any(m["subject"] and m["number"].upper() == number.upper() for m in matches)
            ):
                subject = next(iter(explicit_subjects))
        references.append((match.start(), match.end(), subject, number))

    courses = {}
    for i, (start, end, subject, number) in enumerate(references):
        rest = body[end:references[i + 1][0] if i + 1 < len(references) else len(body)]
        # Only a printed delimiter establishes a catalog title. Preserve the
        # whole source text separately even when it contains no titled entry.
        title = ""
        stripped = rest.strip()
        if stripped.startswith(":") or (re.match(r"^(?:[-,]\s*)?[A-Z][a-z]", stripped)
                                        and not QUALIFIER.search(stripped)):
            title = stripped.lstrip(":,- ").strip()
            title = re.split(r";|\.\s+(?=[A-Z])|\s+\((?:modified|provides|new |formerly)", title, maxsplit=1)[0]
            title = re.sub(r"(?:,\s*)?(?:\band|\bor|\band part of|\band a portion of)\s*$", "", title).strip(" ,;.")
        subjects = subject.split("/") if subject else [""]
        # Two subject codes followed by two numbers do not identify which
        # department owns each number. Preserve the joint expression.
        if "/" in subject and (body[end:end + 1] == "/" or (start and body[start - 1] == "/")):
            subjects = [subject]
        for printed_subject in subjects:
            key = (printed_subject.upper(), number.upper())
            if key not in courses or (title and not courses[key]["title"]):
                courses[key] = {"subject": printed_subject, "number": number, "title": title}
    return list(courses.values())


def rows_for(group):
    raw = " ".join(group["body"])
    marker = NOTE.search(raw)
    body = raw[:marker.start()].strip() if marker else raw
    note = raw[marker.start():] if marker else ""
    note_references = quarter_references(note, explicit_only=True) if note else []
    references = quarter_references(body)
    # The guide explicitly defines the inclusive AEDEcon .01–.08 range.
    # Preserve shared wording without assigning an individual topic to a suffix.
    decimal_range = re.fullmatch(rf"({SUBJECT})\s+(\d{{3}})\.(\d{{2}})-\.(\d{{2}}):.*", body, re.I)
    if decimal_range:
        subject, base, start, end = decimal_range.groups()
        references = [{"subject": subject, "number": f"{base}.{i:02d}", "title": "",
                       "sourceRange": f"{base}.{start}-.{end}"} for i in range(int(start), int(end) + 1)]
    if not references:
        relation = "narrative"
    elif (note or QUALIFIER.search(body) or not REFERENCE.match(body)
          or any(not ref["subject"] for ref in references)
          or re.search(r"\.\s+[A-Z]", body)):
        relation = "qualified"
    elif len(references) > 1:
        relation = "multiple"
    else:
        relation = "listed"
    for ref in references or [None]:
        yield {"group": group["group"], "page": group["page"], "quarter": ref, "semester": group["semester"],
               "relation": relation, "raw": raw, "note": note, "noteReferences": note_references}


def build(pdf, destination):
    import pymupdf
    fingerprint = sha256(pdf.read_bytes()).hexdigest()
    if fingerprint != SOURCE_SHA:
        raise ValueError("The input differs from the reviewed Registrar edition; review its layout before rebuilding")
    with pymupdf.open(pdf) as document:
        groups, pages = source_blocks(document)
    if len(pages) != 405 or len(groups) != 11847:
        raise ValueError("The reviewed edition must contain 405 pages and 11,847 course blocks")
    rows = [row for group in groups for row in rows_for(group)]
    # Supply search context separately when the guide omits the quarter
    # subject. Even a unanimous section is not an explicitly printed pairing.
    chapter_subjects = {}
    for row in rows:
        if (ref := row["quarter"]) and ref["subject"]:
            chapter_subjects.setdefault(row["semester"]["subject"], set()).add(ref["subject"].upper())
    for row in rows:
        section = row["semester"]["subject"]
        if (ref := row["quarter"]) and not ref["subject"] and chapter_subjects.get(section) == {section}:
            ref["subjectContext"] = section
    by_page = Counter(r["page"] for r in rows)
    group_relations = {row["group"]: row["relation"] for row in rows}
    for page in pages:
        page["rows"] = by_page[page["page"]]
    output = "".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows).encode()
    manifest = {"schemaVersion": 1, "sourceUrl": SOURCE, "sourceSha256": fingerprint,
                "title": "Quarter to Semester Conversion Guide", "published": "2014-08-07", "equivalenciesAsOf": "2014-07-03",
                "pageCount": len(pages), "groupCount": len(groups), "rowCount": len(rows),
                "datasetSha256": sha256(output).hexdigest(),
                "semesterSubjects": sorted({g["semester"]["subject"] for g in groups}),
                "relationsByGroup": dict(sorted(Counter(group_relations.values()).items())),
                "rowsWithoutQuarterNumber": sum(row["quarter"] is None for row in rows),
                "rowsWithoutQuarterSubject": sum(bool(row["quarter"]) and not row["quarter"]["subject"] for row in rows),
                "rowsWithSubjectContext": sum("subjectContext" in (row["quarter"] or {}) for row in rows),
                "pages": pages,
                "limitations": [
                    "Page numbers are one-based PDF pages. The printed number is two less on course pages.",
                    "A group is one printed semester course block. Multiple quarter references in a group are not independent grants of credit.",
                    "The guide lists semester offerings with quarter-equivalency text. It is not an exhaustive catalog of discontinued quarter courses.",
                    "Source abbreviations and spelling are retained. An empty subject or title was not identified in the source. A null quarter retains a narrative block.",
                    "subjectContext is only a search hint for an unlabelled number when every explicit old subject in the section matches the printed semester subject. sourceRange identifies members of an expressly listed decimal range.",
                    "Raw contains the complete equivalency text with PDF line wraps joined. Note retains the marked conversion or degree-audit note.",
                    "noteReferences indexes only explicitly subject-labelled quarter numbers inside the note. Mentions may be conditional or excluded, and are never additional equivalences.",
                    "Relations describe the guide text only. Conditions, exclusions, sequence requirements and notes must be read together before applying a conversion.",
                ]}
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "quarter-semester.jsonl").write_bytes(output)
    (destination / "manifest.json").write_bytes((json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode())
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--output", type=Path, required=True, help="Directory for the JSONL and manifest import files")
    args = parser.parse_args()
    result = build(args.pdf, args.output)
    print(json.dumps({k: result[k] for k in ("pageCount", "groupCount", "rowCount", "datasetSha256")}))
