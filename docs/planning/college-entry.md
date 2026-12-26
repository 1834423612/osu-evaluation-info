# Major admission and registration

[简体中文](../zh-CN/planning/college-entry.md) · [Planner](guide.md) · [Reference data](reference.md)

## Exploring before declaring a major

Reviewed December 26, 2026 against the public BDP release02 directory and [OSU Exploration areas](https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-and-minors-by-area-of-focus/). Choose a field or search all degrees. Changing the field never changes an official program. The planner distinguishes general Exploration, six focus areas, college undecided records and pre-majors. A Planned audit cannot verify a declared major in an Official audit.

| BDP code | Area |
| --- | --- |
| EXPLORING | General exploration |
| AID-PRE | Arts, innovation and creativity |
| BCC-PRE | Behavior, culture and context |
| EDUPUB-PRE | Education and public service |
| HLTHPR-PRE | Health professions |
| MIEXPL-PRE | Management and industry |
| SCITEC-PRE | Science, technology and environment |

Of 206 undergraduate bachelor’s programs, 168 are named in the OSU sources, 36 have only related-field suggestions and two personalized degrees remain general. Of the 174 with a usable requirement tree, 76 span several fields. Degree pages without a usable tree remain available for inspection. A compact, versioned lookup is shared across plans. It adds no personal fields to a public table.

[EXP time limits](https://exploration.osu.edu/student-resources/exp-timeline/) count autumn and spring from actual EXP entry. First-year entrants have four terms, first-year honors students and athletes three, and students entering EXP through a campus change, transfer or major change two. A campus move during EXP does not restart that clock. [Admissions](https://undergrad.osu.edu/majors-and-academics/undecided) restricts international applicants from declaring EXP or undecided at application. The planner does not infer immigration status.

[Traditional BSN](https://nursing.osu.edu/degrees-programs/second-year-enrollment) requires seven prerequisite groups at C+ or higher, 30 hours and a 3.2 combined GPA. The published application deadline for autumn 2027 is February 1, 2027. Later cycles use no inferred deadline. [Pre-Nursing](https://nursing.osu.edu/academics/undergraduate/pre-nursing) has separate requirements. Declaration by the first Friday of spring provides priority. Students may still apply without it. An autumn start and the subsequent three-year sequence depend on admission and a Columbus route. An exam credit that counts toward BSN hours does not automatically count toward [campus change](https://campuschange.osu.edu/process.html).

Regional students can plan available preparation before committing to a move. The degree campus, college application and entry into a selective program remain separate. The planner marks conditional courses and their dependants. Internal transfers to [Biomedical Science](https://medicine.osu.edu/education/undergraduate/biomedical-science/admissions/faqs) stop before scheduling. Biomedical Engineering has a separate entry process. Recheck dates, availability and requirements when changing the target or the intended campus.

## Other college requirements

Reviewed 2026-12-25. The planner uses the public college, major, degree and planned campuses to show reminders. A preview cannot establish personal admission, workshop attendance or removal of a registration hold. Changing campuses, changing majors and transferring from another institution have different procedures. The [campus checklist](https://campuschange.osu.edu/process.html) also covers online Columbus classes.

## Choose your route

Select the current OSU or external transfer path in plan settings. If you leave it undecided, both starting points appear. Transfer credits and the campus teaching a class never select a path. The preview and v2 use the same current and upcoming reminders. Other paths remain available for reference. The v1 export keeps its original order.

For [current Fisher applicants](https://fisher.osu.edu/undergraduate/admissions/current-buckeyes), the 26 recognized credits can include qualifying exam and transfer credit. The 12 letter-graded OSU credits must be earned after high school. The 3.10 OSU GPA and writing and math grades are separate checks. The [Columbus campus change](https://campuschange.osu.edu/process.html) has its own 30 post-high-school credits excluding exams and a 2.0 OSU GPA. Missing evidence stays unverified. Meeting a threshold cannot establish admission, specialization or permission to register.

Dates use the preview timestamp in `America/New_York`. The recurring spring window falls in the preceding calendar year. Both endpoint dates count. Past windows move to reference. Confirm future dates with OSU. After changing to business, follow the first-term instructions. Only the course carries credit. Wait for email if the workshop dates are unknown.

## What the importer extracts

Run `node scripts/planning/college-entry.mjs` for a read-only comparison with the [OSU college directory](https://oaa.osu.edu/about-office/campuses-and-colleges), [current-student declarations](https://exploration.osu.edu/student-resources/declaring-a-major-or-premajor/), [external transfer criteria](https://undergrad.osu.edu/apply/transfer/admission-criteria/enrollment-criteria), [major entry categories](https://exploration.osu.edu/exploring/exploring-your-academic-options/majors-by-criteria-to-enter/), the campus checklist and both Fisher pages below. The importer requests public pages without sending student data. It extracts campus change, current-student and external transfer thresholds separately.

The importer discovers schools from section headings and extracts topics to check. It groups and deduplicates major listings by GPA, application, audition, portfolio or petition. This snapshot includes 15 colleges, 14 internal declaration sections, 16 transfer sections and 164 major or track names. Only a unique normalized title match selects a category. School-wide keywords may concern a different program. Fisher’s course code, credits, workshop duration, email timing, GPA, total and graded hours and application windows come directly from its page. The parser also verifies the first-term alternatives and lock condition.

When the comparison detects a change, review the source and bilingual explanations. Run `node scripts/planning/college-entry.mjs --write` to update the snapshot and inspect its diff. A failed fetch, a lost directory section or an unrecognized Fisher lock condition prevents replacement. The UI uses the published snapshot. The table below and department-specific details are separately reviewed explanations. Refreshing the sources does not rewrite those translations. Confirm cohort, track, capacity and policy changes with the relevant program.

## Checks by college

These are selected checkpoints. JD, OD and DVM have professional application routes. The table cannot place undergraduate courses. See also the [Chase Center curriculum](https://chasecenter.osu.edu/academics/our-major-and-minor).

| College | Check before applying |
| --- | --- |
| Arts and Sciences | [Psychology](https://psychology.osu.edu/undergraduate/academic-advising/declare-major) requires a Carmen module, a perfect quiz score, a survey and an appointment. [Communication and journalism](https://comm.osu.edu/undergraduate/pre-major/declaring) require the module and a later major application. |
| Fisher Business | [Current Buckeyes](https://fisher.osu.edu/undergraduate/admissions/current-buckeyes) changing to business must enroll in BUSADM 1200 or complete the two-hour, in-person workshop in their first Fisher term. Without the course, registration stays locked until attendance. [External transfers](https://fisher.osu.edu/undergraduate/admissions/future-students) have separate direct-entry criteria. |
| Dentistry | [Dental Hygiene](https://undergrad.osu.edu/majors-and-academics/majors/detail/44) has a separate professional application and at least 20 hours of observation. |
| Education and Human Ecology | [Meet an EHE advisor first](https://ehe.osu.edu/current-ehe-undergraduate-students/advising-basics/declaring-major-minor). Programs differ on automatic progression and competitive applications. |
| Engineering | [Limited-capacity majors](https://advising.engineering.osu.edu/enroll-engineering-program) require both the campus request and Request to Enroll for regional applicants. Check [Knowlton’s separate studio route](https://knowlton.osu.edu/campus-change). [CSE](https://cse.osu.edu/undergraduate/admission-major) and Engineering describe different pathways. Verify applicability before changing. |
| Food, Agricultural, and Environmental Sciences | [Professional Golf Management](https://undergrad.osu.edu/majors-and-academics/majors/detail/136) requires introductory coursework and handicap evidence. Confirm the correct unit for SENR or ATI transitions. |
| John Glenn Public Affairs | [Both Glenn majors](https://glenn.osu.edu/campus-change) require a move to Columbus to finish. |
| Moritz Law | [JD](https://gpadmissions.osu.edu/programs/program.aspx?prog=0241) uses professional admissions. [Pre-law](https://undergrad.osu.edu/majors-and-academics/majors/detail/132) allows different undergraduate majors. |
| Medicine | [Biomedical Science](https://medicine.osu.edu/education/undergraduate/biomedical-science/admissions/faqs) accepts entering first-year students only. [HRS](https://hrs.osu.edu/future-students/how-to-apply/undergraduate-students) has secondary applications unless directly admitted. |
| Nursing | [Pre-Nursing](https://nursing.osu.edu/academics/undergraduate/pre-nursing) has a spring priority date. [Second-year BSN](https://nursing.osu.edu/degrees-programs/second-year-enrollment) admission requires an application. |
| Optometry | [Pre-Optometry](https://undergrad.osu.edu/majors-and-academics/majors/detail/134) allows several undergraduate majors. Verify prerequisites before applying for the OD. |
| Pharmacy | [BSPS](https://pharmacy.osu.edu/education/undergraduate-programs/bachelor-science-pharmaceutical-sciences-bsps/admissions-1) lists a 2.5 cumulative GPA for internal changes and transfers. |
| Public Health | Compare the [handbook](https://cph.osu.edu/students/undergraduate/student-handbook/admissions) and [major change instructions](https://cph.osu.edu/future-students/undergraduate-admissions). Ask CPH about pre-major versus full admission when guidance differs. |
| Social Work | [Online BSSW](https://online.osu.edu/bachelors-degree/bs-social-work/) requires university admission before a transfer student can file the declaration. |
| Veterinary Medicine | [DVM prerequisites](https://vet.osu.edu/education/programs/dvm/admissions/prerequisites?page=0) must be complete by the end of the summer before autumn entry. |
