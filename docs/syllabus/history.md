# Syllabus history and comparisons

English · [简体中文](../zh-CN/syllabus/history.md)

The syllabus reader shows **History** when the archive contains at least two distinct versions of its readable wording. Consecutive copies with the same text share one entry. If a later version restores earlier wording, that change remains in sequence.

## Comparing versions

Choose two different wordings to compare the document or its individual lines. The document view preserves headings, lists and tables and marks additions and deletions. Formatting, line wrapping, timestamps and URL-only edits do not create a reader history entry. The archive API retains source versions and their metadata. The archive records links to external files without storing the remote file bytes.

## Recorded audit: November 26, 2026

The read-only audit inspected 16,954 archived versions across 8,332 syllabus document IDs. There were 7,062 document IDs with multiple versions and 8,622 adjacent distinct-hash comparisons.

| Comparison | Pairs | Meaning |
| --- | ---: | --- |
| Readable text changed | 47 | Real wording changes; line counts are meaningful. |
| Original rendering markup changed, words unchanged | 6,921 | Includes added classes and semantic table markup; wording counts remain zero. |
| Source metadata and transient editor IDs changed | 1,637 | Source records advanced without changing canonical readable content. |
| Legacy archive gained original-render content | 17 | Archive representation became richer; this alone does not establish an official wording edit. |

The three zero-text groups total 8,575 comparisons. In the first-pass implementation, 8,574 appeared as original-render-only differences and one as sanitized-HTML-only differences. The latter was `PHR 3440`, whose table gained header semantics without changing its words. `CHEM 1110` also provided a source-modification-time example with identical canonical readable content. These observations describe this dated archive, not every future upstream change.

This is primarily a mismatch between what “source updated” means and what a text-only diff counts. The new labels and comparison modes explain the distinction. They do not assert that every formatting change was a deliberate instructor edit.
