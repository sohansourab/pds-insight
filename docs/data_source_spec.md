# PDS Insight — data source specification

## Current status (2026-12-16)

- Five DFPD Foodgrains Bulletin editions (May–September 2026) are pinned in
  `config/editions.json`, ingested with SHA-256 and byte-count verification,
  extracted, and imported into PostgreSQL: 3,960 observations for 36
  State/UT geographies, with 2 blank cells and 2 provisional observations.
- October 2026 is treated as a Draft and is not imported. No October
  observations exist in the database.
- No merged cross-edition series is presented. Editions, monthly and cumulative
  windows, and measures remain separate.
- The State/UT “Distribution” measure still does not reconcile across editions:
  117 matches, 325 mismatches, and 2 not-comparable comparisons out of 444.
  No distribution series or chart is shown.
- Reuse permission from DFPD has not been confirmed; export is disabled.
- The Phase 0 history below is retained. Its statements describe the source
  review as of 2026-12-10 and are superseded by this status section where they
  say that only one edition was inspected or that ingestion must not be built.

**Phase 0 review status:** source discovery only, with page contents fetched on
**2026-12-10**. These observations describe what the official pages exposed at
that time; they do not establish that every underlying system or record is
available.

## Evidence convention

- **Verified on page** means visible in the retrieved page or its linked-page
  description. It does not mean that underlying records were independently
  validated.
- **Unverified** identifies information that the page did not establish, or
  which could not be checked. Do not treat it as a data fact.

## Sources

### 1. NFSA Foodgrains Bulletin

- **Official URL:** <https://nfsa.gov.in/foodgrains-bulletin>
- **Purpose — verified on page:** Department of Food & Public Distribution
  monthly bilingual publication covering production, procurement, stocks,
  allocation, offtake, prices, subsidy and PDS beneficiaries.
- **Publication/version — verified on page:** The page labels its latest
  edition “August 2026,” says it is monthly, bilingual, PDF, 37 pages and
  4.6 MB. It gives no exact publication/release date. The contents list
  allocation/offtake comparisons for 2023-24 to 2026-27 (up to July 2026) and
  state-wise allocation, offtake and distribution under NFSA/PMGKAY for
  August 2026 and up to August 2026. These are table descriptions, not
  independently verified records or column definitions.
- **Geography and fields — verified only at table-title level:** All-India and
  state-wise tables are listed. Relevant listed topics include allocation,
  offtake and distribution; exact dimensions, field names, grain units and
  definitions were not visible in the page contents.
- **Access and extraction:** The HTML page and contents were retrievable. It
  offers a PDF link and a “Download” link, but the listed PDF URL returned
  **404** when checked on 2026-12-10. The HTML contents are extractable; the
  numerical tables are not verified as accessible or reliably extractable.
  No spreadsheet download was observed. Do not build an ingestion process
  around the broken PDF link until availability and versioning are checked.
- **Update frequency:** Monthly, as stated on the page. Historical archive
  completeness was not verified.
- **Provenance:** Preserve edition, source page, table/page reference, retrieval
  date, and the original document/version when obtainable. Exact publication
  date is not stated on the page.
- **Data-quality concerns for the August 2026 edition:** Its PDF contents,
  table headers, units, definitions, publication-update history and exact publication
  date remain unverified. Do not infer values from table titles.
- **DFPD-hosted edition independently retrieved:** The Department's official
  domain also serves a May 2026 bulletin at
  <https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e362a0a-a5b9-45e1-9956-131f4a9c8755_Foodgrains%20Bulletin%20For%20May,%202026.pdf>.
  This is a different, earlier edition than the August 2026 NFSA-page link.
  On 2026-12-10 the PDF was retrieved successfully with `curl`, identified by
  `pdfinfo` as 37 pages, and its text layer was extracted with `pdftotext`.
  The edition is labelled May 2026; PDF metadata shows a modification date of
  2026-06-10, which is not an independently stated publication date. No
  spreadsheet was observed.
- **Definitions and inspected tables in that edition:** The glossary on
  printed page 2 (PDF page 5) defines allocation as foodgrains allocated from
  the Central Pool to State governments for further distribution, and
  offtake/lifting as the quantity lifted by State governments from the
  Central Pool for further distribution. No definition of the State/UT
  table's “Distribution” measure was found in the glossary, table headings or
  notes after checking the extracted bulletin text. The glossary defines
  “Distribution Cost” as costs from a storage point to designated depots, and
  the bulletin has a separate “Portability Distribution” section; neither
  establishes the meaning of this State/UT quantity.
  - Printed page 14 (PDF page 17) is headed “FOODGRAINS ALLOCATION, OFFTAKE
    AND RATES ... (In lakh tons).” Its row labels are Year and Allocation /
    Offtake. The column groups are TPDS/NFSA, NFSA (Tide Over), WBNP/ICDS,
    PM POSHAN, Hostels and Welfare institutions, Scheme for adolescent Girls
    (SAG), natural Calamity/Drought/etc, festivals/Add. Allocation, Defence
    Allocation/ITBP, OMSS(D), WFP/Export, and Total; most groups split into
    Rice and Wheat, with a Grand Total. It is an all-schemes comparative
    table. The word “RATES” in the heading has no separately identifiable
    rate column in the extracted header.
  - **Earlier-year summary in this edition — visually verified
    2026-12-10:** The printed page 14 (PDF page 17) lists Allocation and
    Offtake for 2023-24, 2024-25, 2025-26 and 2026-27, with Rice, Wheat, Total
    and Grand Total columns in lakh tons. Source `*` and `**` markers are
    retained. The printed footnote specifies different 2025-26 offtake
    cutoffs for TPDS and OWS; it does not establish full coverage for every
    marked row. This is historical summary material inside one bulletin, not
    a verified cross-edition series.
  - Printed pages 15–16 (PDF pages 18–19) have State/UT rows and nested
    Allocation, Offtake and Distribution columns. Allocation and Offtake
    each show NFSA AAY, PHH, Tide over and Total; Distribution shows NFSA
    AAY, PHH and Total. The row headers are “S. No.” and
    “States/Uts”; the two tables each show 36 numbered State/UT rows plus a
    Total row. The table labels the unit “in thousand tons.” Page 15 is for
    May 2026; page 16 is “upto” May 2026. Their column groups and listed
    geography match within this edition, but that does not establish
    consistency across editions. These tables do not show a separate
    rice/wheat split in the extracted headers.
  - Printed page 21 (PDF page 24) is a separate State-wise allocation/offtake
    table for Welfare Institutions/SC/ST/OBC Hostel Schemes, with Rice,
    Wheat and Total columns for each measure and “Figures in thousand tons.”
    Its Hindi heading says 2025-26 while its English heading says 2026-27.
- **Period/version inconsistency:** The contents page (PDF page 1) describes
  the comparative table as 2020-21 to 2025-26, up to April 2026; printed
  page 14 instead says 2022-23 to 2026-27 in English (the Hindi heading says
  2023-24 to 2026-27), and the visible year rows begin at 2023-24. Its
  footnote separately says 2025-26 offtake under TPDS and OWS runs through
  May and April 2026, respectively. The contents page labels the state
  tables 2025-26, while printed pages 15–16 label them 2026-27. Resolve
  these conflicts with DFPD before comparing periods. PDF text extraction
  succeeds, but table structure and these header/period conflicts require
  manual validation before treating the extraction as a dataset.
- **DFPD archive and cross-edition check (retrieved 2026-12-10):** The
  Department's official archive at <https://dfpd.gov.in/archives/hi>, last
  updated 10 Dec 2026 according to the page, has 178 total entries. Filtering
  for the title “खाद्य बुलेटिन” shows February 2024 and two separate November
  2024 entries, each labelled PDF and 0 KB. The exact linked files all returned
  HTTP 404 when retrieved:
  - November 2024 entry 1:
    <https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/6367c810-8d9d-4ac7-98cd-67bba947fb00_Foodgrain%20Bulletin%20fot%20November,%202024.pdf>
  - February 2024:
    <https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/5f3ac875-b2a4-4a46-b143-de5638a1aae9_Foodgrain%20Bulletin%20for%20February,2024.pdf>
  - November 2024 entry 2:
    <https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e0ba45f-affc-4309-8a2d-f6c8d01156b7_Foodgrain%20Bulletin%20fot%20November,%202024.pdf>
  The duplicate November listings have different file identifiers; the archive
  does not explain whether they represent later updates. DFPD's legacy
  <https://dfpd.gov.in/home/FoodGrainArchive?language=1> lists February 2024
  and older editions, but its download cells were blank during this check.
  Neither archive provided a retrievable earlier edition for table comparison.
- **DFPD Food Grain Bulletin listing endpoint (retrieved 2026-12-17):** The
  current official listing is served as an HTML table by
  `POST https://dfpd.gov.in/Home/SelectCategoryData` with form fields
  `SelectCategory=5` (category "Food Grain Bulletin" from
  `/Home/BindCategryReport?languageId=1`) and `languageId=1`. The response
  listed 142 bulletin entries, newest first. The newest entry was October 2026,
  uploaded 13 Nov 2026, at
  <https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/1b5db9b4-ca3d-4a80-b41c-74d4a8f93560_Food%20Bulletin%20For%20October,%202026.pdf>.
  The May-September 2026 entries matched the URLs pinned in
  `config/editions.json`; older entries included April 2026 back to 2015, with
  two May 2015 entries (one labelled Corrigendum). The listing reports title,
  upload date, and PDF link but no checksum. October 2026 was not downloaded or
  inspected; `scripts/check_bulletins.py` reports it as an unconfigured new
  edition and fails until it is reviewed and pinned.
- **Later-edition retrieval failure:** The NFSA bulletin page still identifies
  August 2026 as its latest edition and links
  <https://nfsa.gov.in/documents/Foodgrains_Bulletin_August_2026.pdf>. That
  exact link returned HTTP 404 on 2026-12-10; the edition's PDF contents could
  not be checked. Accordingly, May 2026 is the only edition among these
  candidates successfully retrieved and inspected. No cross-edition
  comparison of headers, State/UT coverage, schemes, units or period
  conventions is verified.
- **Machine-readable alternative:** No official spreadsheet or downloadable
  machine-readable bulletin table was verified. The DFPD statistics page did
  not expose a catalogue or records; OGD candidate resource pages did not
  expose downloadable resources or field metadata. A PDF publication or
  catalogue listing alone does not establish an extractable historical
  dataset.

### 2. NFSA Allocation & Distribution references

- **Official URL:** <https://nfsa.gov.in/allocation-distribution>
- **Purpose — verified on page:** A reference section for central allocation,
  State allocation orders, distribution monitoring and scheme-wise offtake.
  It says transactional values and reporting periods should be displayed with
  their source and last-refresh date.
- **Linked official pages:**
  - <https://nfsa.gov.in/central-allocation> describes central allocation
    references and approved orders, and says to identify the authorised CALLOC
    source; no working source link or source system was exposed.
  - <https://nfsa.gov.in/state-allocation-orders> describes State/UT orders
    and amendments by scheme and period.
  - <https://nfsa.gov.in/distribution-monitoring> describes approved
    monitoring information against allocation.
  - <https://nfsa.gov.in/scheme-offtake> describes scheme-wise offtake
    references and links to authorised source systems.
- **Fields/geography/time — page descriptions only:** These pages identify
  allocation, orders, distribution monitoring and offtake as subject matter;
  State/UT is named for state orders. No actual records, column names,
  quantities, units, reporting periods or populated filters were exposed by
  the retrieved pages. The state page mentions filters “where supported by
  the CMS”; this does not verify that those filters or datasets are available.
- **Access and extraction:** HTML pages were retrievable, but the linked pages
  contained general descriptions and no data table or downloadable record in
  the retrieved content. Reliable extraction, downloadable files and
  automated-access permission are unverified. Do not infer or construct an API
  endpoint.
- **Publication/update date:** No record-level publication or refresh date was
  visible. Update frequency is unknown.
- **Data-quality concerns:** The page requires source and period attribution,
  and says provisional/final status should be identified for offtake, but
  actual source links, statuses and reporting conventions were not verified.

### 3. DFPD Statistics

- **Official URL:** <https://dfpd.gov.in/statistics/en>
- **Purpose — verified in official-page indexed text:** The Statistics
  Division is responsible for statistical evaluation of NFSA, preparation of
  the Department's monthly Foodgrains Bulletin, integration of datasets and
  statistical support to other divisions. The direct browser/web fetch at
  this URL exposed only the toll-free banner (and the browser reported a page
  error); these responsibilities were visible in the official page's
  indexed text, not the directly rendered page.
- **Fields, geography, period, units, frequency and publication date:** Not
  verified.
- **Access and extraction:** A page fetch was possible, but it did not expose a
  statistics catalogue or records. This may reflect page rendering or
  retrieval limitations; it is not evidence that the department has no
  statistics. Downloads and reliable extraction are unverified.
- **Data-quality/reuse concerns:** No data or dataset metadata was available to
  assess. The Department's terms page is
  <https://dfpd.gov.in/terms-of-use/en>; a direct fetch redirected to the
  department home page during this review, so its reuse terms were not
  verified. Ownership or government status alone is not an open-data licence.

### 4. Open Government Data (OGD) Platform India

- **Portal:** <https://data.gov.in/>
- **Candidate resource — search-index evidence only:**
  <https://tn.data.gov.in/resource/stateut-wise-allocation-lifting-and-distribution-foodgrains-under-pmgkay-during-2020-and>
  is titled “State/UT-wise Allocation, Lifting and Distribution of Foodgrains
  under PMGKAY during 2020 and 2021.” Search-index snippets describe
  State/UT-level fields for allocation, lifting and distribution in MT, with
  some lifting/distribution fields marked provisional, and identify a Rajya
  Sabha question as source. These details were not visible on the live page:
  direct page fetch exposed only the portal shell, and the browser page showed
  no resource content. The snippets also gave conflicting publication dates.
  No downloadable resource, publisher metadata, resource update history,
  complete field list or actual records were independently verified.
- A second search-index candidate,
  <https://punjab.data.gov.in/resource/stateuts-wise-allocation-and-offtake-foodgrains-rice-wheat-under-targeted-public>,
  is titled as State/UT rice/wheat allocation and offtake for 2018-19 to
  2021-22. On 2026-12-10 its official page title loaded in the browser, but the
  resource body and download were absent; the live HTML fetch exposed portal
  chrome only. Search-index metadata reports a 0-byte file and says
  granularity and source-resource/API details are NA. No actual fields or
  records were verified, so it is not a usable historical dataset.
- **Coverage, units and update frequency:** The PMGKAY candidate's search
  snippets suggest 2020/2021 and MT, but these remain unverified. Do not infer
  actual coverage, completeness, update cadence or regional comparability
  from a catalog title or search result.
- **Reuse:** The OGD portal footer observed on a candidate page says published
  datasets/resources and metadata are licensed under the Government Open Data
  License-India. The resource pages did not render their own terms or
  metadata. Fetching <https://data.gov.in/Godl> returned 403 on 2026-12-10;
  verify the applicable licence on the actual resource before reuse.
- **Conclusion:** No OGD candidate is confirmed as a downloadable,
  field-verified dataset in this review. A search result is not sufficient
  evidence of a usable resource.

### 5. IMPDS ePoS-based Distribution Dashboard

- **Official URL:** <https://impds.nic.in/sale/>
- **Purpose — verified on page:** Page title identifies an “Automated
  (ePoS-based) Distribution Dashboard” for distribution of foodgrains under
  NFSA.
- **Fields visible in the retrieved dashboard:** Counts labelled total
  e-transactions and authentication modes; ration-card type, card and
  beneficiary counts; transacted-card and transaction counts by regular,
  intra-state and inter-state categories; and distributed quantity by
  commodity. The page labels distributed quantity in **MT**. A state-wise
  report link is present. These are dashboard labels, not validated
  definitions or downloadable datasets.
- **Geography:** India-level summary and State/UT labels were visible. The
  page also displayed active/total district and Fair Price Shop counts, but
  district-level historical records were not verified.
- **Time period:** The main page showed a “November-2026” selection and
  month/year controls. The public State-wise report allows selection of
  months and years 2023–2026. Selecting October 2025 and submitting the form
  returned State/UT rows. This confirms a populated historical report for
  that period only; it does not establish completeness for all selectable
  periods. No clear last-refresh timestamp was visible.
- **State-wise report fields and scope:** The report is titled “Ration Card
  Report - State wise.” Its headers are State, Total Ration Card, Total
  Beneficiary, Total Aadhaar Seeded Ration Card and Total Aadhaar Seeded
  Beneficiary, with AAY, PHH and Total subcolumns. These are card/beneficiary
  measures, not allocation, offtake or foodgrain distribution quantities.
- **Access and export:** The public report rendered state rows for October
  2025 and displayed an “Excel” control. The export was not clicked, so a
  working download is unverified. The browser reported a DataTables Buttons
  initialization error on the report page. No CSV export, stable extraction
  across periods, or automated-access permission was verified. Do not infer
  an API or bypass authentication/access controls.
- **Publication/update frequency:** Not stated. The displayed calendar
  selection is not a publication date or proof of the data refresh date.
- **Data-quality concerns:** The main dashboard's retrieved distribution
  display included a blank commodity label and quantity formatting that
  appeared inconsistent. The accessible historical state report is not a
  historical grain-flow table. Validate labels, totals, units and period
  semantics against an authoritative report before using dashboard values.

## Reuse and licensing

- NFSA's <https://nfsa.gov.in/policies/copyright-policy> says portal reuse is
  governed by the Department's approved copyright policy and applicable law;
  it directs users to obtain permission for third-party material and says the
  final policy text and any reuse licence require Department approval. No
  blanket open-data licence was established in this review.
- DFPD's archive footer displays a copyright notice, but no bulletin-specific
  reuse licence was found. Direct fetches of DFPD's
  <https://dfpd.gov.in/copyright-policy/hi> and
  <https://dfpd.gov.in/terms-of-use/hi> exposed only the toll-free number, not
  policy text. Recheck with the Department; do not infer permission for bulk
  extraction or redistribution from publication or public visibility. No reuse
  terms were verified for IMPDS. The OGD portal footer refers to GODL-India,
  but candidate resource-level terms could not be checked. Confirm applicable
  terms with the responsible department before reproducing or redistributing
  material.

## Provenance requirements before implementation

For each retained publication or extract, record its exact source URL, source
title/system, edition or reporting period, source publication/refresh date if
shown, retrieval timestamp, retrieval method, original file or page snapshot,
and any stated update/provisional status. Preserve source values and units;
record any later parsing or normalization separately. Do not silently replace
an earlier publication with a later update.

## Questions requiring manual verification

1. Can DFPD resolve the May 2026 bulletin's conflicting year labels and
   confirm the exact period, definition and interpretation of its “Distribution”
   columns and “RATES” heading? Can the August 2026 PDF linked by NFSA be
   restored, and what are its table headers, units, release date and later updates?
2. Can DFPD restore the February and November 2024 archive links, explain the
   duplicate November listings, and provide an authoritative, versioned set of
   earlier and later monthly bulletins? The checked links do not establish a
   comparable historical series.
3. Which authorised systems/files actually supply CALLOC, State allocation,
   distribution and scheme-wise offtake records? What access method, terms,
   update cadence, periods, units and provisional/final conventions apply?
4. Can the OGD PMGKAY candidate page be made accessible with its actual
   downloadable resource, publisher, full field metadata, update history and
   applicable GODL terms? Is it complete and comparable for both years?
5. What statistics and downloadable files are intended at the DFPD statistics
   URL, and can they be reliably retrieved without relying on an inaccessible
   page rendering?
6. For IMPDS, what do its transaction/distribution fields mean, what period
   does each aggregate cover, when is it refreshed, and can users export
   historical State/UT grain-flow records in a documented permitted format?
7. What reuse licence or written permission applies to each source, including
   bulletin tables and IMPDS dashboard values?
8. How are State/UT boundary/name changes, grain/commodity categories,
   scheme changes and changed reporting periods represented across sources?

No sample records, API endpoints, access permissions or numeric findings are
asserted in this specification.

## DFPD contact and data-request route

**Checked 2026-12-10.** DFPD's official Statistics page identifies the
Statistics Division as the unit preparing the monthly Foodgrains Bulletin, but
does not expose a direct contact in the retrieved content. DFPD's official
Contact Us page is <https://dfpd.gov.in/contact-us/en>. Its indexed page
content lists the following; the direct page did not render its contact body
during this check, so confirm the current listing before use:

- **Public Distribution:** Sh. Ravi Shanakar (spelling as listed), Joint
  Secretary; +91-11-23382625; email displayed as
  `jspd [dot] fpd [at] nic [dot] in`. The page does not identify this office
  as the Statistics Division or as a bulletin-specific contact.
- **Public Grievance:** Ms. Nandita Mishra, Senior Economic Advisor;
  +91-11-23070371; email displayed as
  `nandita [dot] mishra [at] nic [dot] in`. This is labelled for public
  grievances, not as a data-request contact.
- The listed office address is Dr. Rajendra Prasad Road, Krishi Bhawan,
  New Delhi - 110001.

DFPD's official <https://dfpd.gov.in/right-to-information/en> page lists a
form for seeking information under the RTI Act, RTI Online (described as a
Department of Personnel & Training initiative), and RTI request/appeal
management information. The page body did not render in the direct browser or
fetch check; these items were visible in the official page's indexed text.
DFPD's <https://dfpd.gov.in/CPIO/hi> page lists a 1 October 2026 entry for an
updated CPIO/Appellate Authority list and links this PDF:
<https://dfpd.gov.in/WriteReadData/Other/185df5b6-6362-4b25-8188-fa27daac5d18_Updated%20List%20of%20AAs%20and%20CPIOs%20as%20on%2028.09.2026%20(1).pdf>.
The PDF was retrieved successfully (10 pages, 2,644,189 bytes), but its
image-only pages yielded no extractable text. The appropriate CPIO for the
Statistics Division could not therefore be verified here. The RTI route is a
documented formal information-request process, not confirmation that the
requested data exists, is downloadable, or will be released. No separate
public data-request portal or bulletin-specific contact was verified.

### Draft request — for human review only; not sent

**To:** Statistics Division, Department of Food and Public Distribution

**Address:** Dr. Rajendra Prasad Road, Krishi Bhawan, New Delhi - 110001

**Subject:** Request for Foodgrains Bulletin versions, reporting-period
clarification and data-use terms

Dear Sir/Madam,

I am researching allocation, offtake and distribution reporting in the
Department's Foodgrains Bulletins. I would be grateful for clarification and
guidance on access to the relevant official publications:

1. Please provide the versioned monthly Foodgrains Bulletins from April 2020
   through August 2026, inclusive, or identify the earliest-to-latest
   editions retained and list any missing months. If an authorized
   machine-readable equivalent is available, please identify its official
   source, format, fields, geographic coverage, reporting periods, units,
   access method and update history.
2. In the May 2026 bulletin, please confirm the definitive fiscal-year and
   reporting-period labels for the comparative table (printed page 14 / PDF
   page 17), the State/UT NFSA tables (printed pages 15–16 / PDF pages
   18–19), and the Welfare Institutions/Hostel Schemes table (printed page
   21 / PDF page 24). The contents and table pages contain conflicting or
   bilingual year labels. Please state the intended period for each table
   and whether any edition has been updated or superseded.
3. Please define operationally what the State/UT NFSA tables' “Distribution”
   columns measure, including the point in the supply chain, population or
   scheme coverage, reporting period, unit, source system and whether the
   measure is distinct from allocation and offtake.
4. Please identify the publication and version history, including release
   dates, version identifiers, provisional/final conventions, and any
   updated or replacement files relevant to these tables.
5. Please state the applicable reuse terms for analysis, bulk extraction,
   attribution and redistribution of the bulletins or any supplied
   machine-readable resource, and whether written permission is required.

If any requested material is unavailable, I would appreciate a note identifying
the unavailable periods and the appropriate published access route. This
request is for clarification and access guidance; it does not assume that a
machine-readable dataset exists or that reuse permission has been granted.

Thank you,

[Name]

[Affiliation, if applicable]

[Reply contact]

Before any submission, confirm the official contact listing and, if using a
formal RTI request, identify the appropriate CPIO from the current DFPD list
and follow the linked official RTI process. This draft has not been sent and
no form has been submitted.

## Current primary-source recommendation

Retain the **DFPD Foodgrains Bulletin, May 2026 edition, printed pages 14–16**
as the sole verified bulletin candidate for manual source-definition and
extraction testing. Its retrievable 37-page PDF contains an all-schemes
allocation/offtake comparison and State/UT allocation, offtake and
source-labelled distribution tables for May and through May. The glossary
defines allocation and offtake. This publication aligns more directly with
the intended measures than the accessible IMPDS historical report, which
contains card/beneficiary counts, and is more verifiable than the OGD search
candidates.

**Conclusion: partially verified as a source publication; a comparable
historical series remains blocked.** Only the May 2026 edition was retrieved
and inspected; its page 14 contains source-reported earlier-year all-scheme
totals, but those rows do not establish cross-edition comparability.
The earlier DFPD archive PDFs and later NFSA-linked August 2026 PDF returned
404; no machine-readable bulletin resource was verified; and May's period
labels conflict while the State/UT “Distribution” measure remains undefined.
The next defensible step is to request from DFPD the restored/versioned
bulletins or an authorized machine-readable table, a definitive reporting
period for each table, and the operational definition and reuse terms for
“Distribution.” Do not select or publish a multi-year analytical dataset
until those points and cross-edition consistency are verified.
