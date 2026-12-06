# Product

<!-- impeccable:product-schema 1 -->

English · [简体中文](PRODUCT.zh-CN.md) · [Design system](DESIGN.md) · [Documentation](docs/README.md)

## Platform

web

## Users

Readers researching Ohio State University courses and instructors and organizing course choices, semester plans and calendars. Administrators review source associations and maintain the service through separate account permissions.

## Product Purpose

WahO! is a responsive English and Simplified Chinese course workspace. Readers search the catalog, inspect sections and syllabi, compare separately labelled evaluation sources, and save or plan their choices.

## Operating Context

Course search is the home page. The faculty library, saved workspace, planning, calendar, reference guides and methods are connected tasks. Favorites work on the device without an account; account sync and public sharing require explicit actions. Translation is requested while reading and retains the source on failure.

## Capabilities and Constraints

- Official catalog and syllabus reads have separately labelled archived fallbacks. Enrollment is a separate fresh official read.
- Official SEI and SSLE evaluations retain their instruments and identities. RMP profiles and reviews are a separate source. Equal names or course labels do not establish an official teaching assignment.
- Saved items, collections, planning and calendar data use existing versioned formats. Sync conflicts require explicit choices; imports and mutations preserve capacity and transaction rules.
- Verified accounts and current database roles govern production administration. Administrators can grant time-limited AI access to read or publish course bindings, or review proposals before applying them.
- PostgreSQL supports historical data and complete catalog browsing. Browser storage supports durable local work. Some official and translation services may be unavailable.

## Brand Commitments

The English name is WahO!; the Chinese name is `蛙O！`. Existing frog artwork is a supporting asset. Both languages use direct labels for actions, facts and status. Avoid institutional endorsement claims or invented evidence.

## Evidence on Hand

Source contracts and limitations are documented in [catalog operations](docs/catalog/operations.md), [evaluation methods](docs/evaluations/methodology.md), [RMP mapping](docs/rmp/mapping.md) and [syllabus operations](docs/syllabus/operations.md). Dated audits and local benchmarks describe recorded conditions rather than guaranteed current coverage or performance.

## Product Principles

- Preserve source identity, date and uncertainty when they affect a decision.
- Keep local work usable and make uploads, publishing and conflict resolution explicit.
- Preserve existing saved formats and documented API contracts during compatible improvements.
- Protect private identity and security data independently from optional public attribution.

## Accessibility & Inclusion

Support English and Simplified Chinese, responsive layouts, keyboard operation, visible focus and reduced motion. Keep controls understandable without color alone and reading content available when optional services fail.
