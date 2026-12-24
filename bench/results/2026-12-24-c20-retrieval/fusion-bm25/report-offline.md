# Sweep: fusion-bm25

300 requests; offline scoring, no model calls, $0 scoring cost.
Request generation/expansion: gpt-6.1-sol (unverified).
Stored provenance: claude / opus, effort default. Warning: files producer is unverified; family separation is not established.
Blind answers reused from bench/results/2026-10-08T13-13-52-sweep/judge-blind.jsonl.
Prior ratings reused from bench/results/2026-10-08T13-13-52-sweep/judge-verdicts.jsonl.
Precision bounds: unrated loads counted not-useful / counted useful, each with a Wilson interval. Other usefulness metrics count known helpful skills only; misleading loads count known misleading ratings only. Missed better: not shown (requires adjudication of the current loaded set).
Routing cost $0.0000; mean 0.00 s per decision.
Coverage: every request judged blind; unrated loads retained in scores.

Percentages include 95% Wilson intervals; load-level intervals do not account for within-request correlation.

| | Dev | Test | All |
|---|---:|---:|---:|
| n | 99 | 201 | 300 |
| needed | 44 | 84 | 128 |
| usefulLoaded | 25% (11/44), 15–39% | 25% (21/84), 17–35% | 25% (32/128), 18–33% |
| usefulAvailable | 25% (11/44), 15–39% | 25% (21/84), 17–35% | 25% (32/128), 18–33% |
| helpfulLoadedOnEssential | 38% (3/8), 14–69% | 80% (8/10), 49–94% | 61% (11/18), 39–80% |
| missedBetter | not shown | not shown | not shown |
| quietWhenNone | 78% (43/55), 66–87% | 77% (90/117), 69–84% | 77% (133/172), 71–83% |
| loadPrecision | 18% (12/65), 11–30% / 100% (65/65), 94–100% | 19% (25/132), 13–26% / 95% (125/132), 89–97% | 19% (37/197), 14–25% / 96% (190/197), 93–98% |
| unratedLoads | 53 | 100 | 153 |
| misleadingLoads | 0% (0/65), 0–6% | 3% (4/132), 1–8% | 2% (4/197), 1–5% |
| injectPrecision | — / — | — / — | — / — |
| avgLoaded | 0.66 | 0.66 | 0.66 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| web | 24 | 21 | 24% (5/21), 11–45% | 24% (5/21), 11–45% | 67% (2/3), 21–94% | 31% (5/16), 14–56% / 81% (13/16), 57–93% | 19% (3/16), 7–43% | not shown |
| backend | 19 | 12 | 8% (1/12), 1–35% | 8% (1/12), 1–35% | 86% (6/7), 49–97% | 5% (1/22), 1–22% / 100% (22/22), 85–100% | 0% (0/22), 0–15% | not shown |
| integrations | 19 | 7 | 43% (3/7), 16–75% | 43% (3/7), 16–75% | 50% (6/12), 25–75% | 14% (3/22), 5–33% / 100% (22/22), 85–100% | 0% (0/22), 0–15% | not shown |
| documents | 29 | 21 | 33% (7/21), 17–55% | 33% (7/21), 17–55% | 88% (7/8), 53–98% | 50% (8/16), 28–72% / 94% (15/16), 72–99% | 0% (0/16), 0–19% | not shown |
| business | 29 | 4 | 0% (0/4), 0–49% | 0% (0/4), 0–49% | 68% (17/25), 48–83% | 0% (0/19), 0–17% / 89% (17/19), 69–97% | 5% (1/19), 1–25% | not shown |
| data | 19 | 10 | 10% (1/10), 2–40% | 10% (1/10), 2–40% | 67% (6/9), 35–88% | 11% (1/9), 2–44% / 89% (8/9), 56–98% | 0% (0/9), 0–30% | not shown |
| ml | 14 | 7 | 14% (1/7), 3–51% | 14% (1/7), 3–51% | 86% (6/7), 49–97% | 10% (1/10), 2–40% / 100% (10/10), 72–100% | 0% (0/10), 0–28% | not shown |
| science | 10 | 4 | 75% (3/4), 30–95% | 75% (3/4), 30–95% | 100% (6/6), 61–100% | 63% (5/8), 31–86% / 100% (8/8), 68–100% | 0% (0/8), 0–32% | not shown |
| devops | 19 | 11 | 27% (3/11), 10–57% | 27% (3/11), 10–57% | 63% (5/8), 31–86% | 14% (3/21), 5–35% / 100% (21/21), 85–100% | 0% (0/21), 0–15% | not shown |
| security | 14 | 5 | 40% (2/5), 12–77% | 40% (2/5), 12–77% | 56% (5/9), 27–81% | 13% (2/16), 3–36% / 100% (16/16), 81–100% | 0% (0/16), 0–19% | not shown |
| debug | 14 | 8 | 25% (2/8), 7–59% | 25% (2/8), 7–59% | 50% (3/6), 19–81% | 19% (3/16), 7–43% / 100% (16/16), 81–100% | 0% (0/16), 0–19% | not shown |
| everyday | 33 | 0 | — | — | 94% (31/33), 80–98% | 0% (0/3), 0–56% / 100% (3/3), 44–100% | 0% (0/3), 0–56% | not shown |
| media | 14 | 8 | 38% (3/8), 14–69% | 38% (3/8), 14–69% | 83% (5/6), 44–97% | 57% (4/7), 25–84% / 100% (7/7), 65–100% | 0% (0/7), 0–35% | not shown |
| writing | 14 | 0 | — | — | 79% (11/14), 52–92% | 0% (0/3), 0–56% / 100% (3/3), 44–100% | 0% (0/3), 0–56% | not shown |
| productivity | 10 | 0 | — | — | 80% (8/10), 49–94% | 0% (0/4), 0–49% / 100% (4/4), 51–100% | 0% (0/4), 0–49% | not shown |
| apps | 10 | 10 | 10% (1/10), 2–40% | 10% (1/10), 2–40% | — | 20% (1/5), 4–62% / 100% (5/5), 57–100% | 0% (0/5), 0–43% | not shown |
| questions | 9 | 0 | — | — | 100% (9/9), 70–100% | — / — | — | not shown |

## Misses and misleading loads

- **c1-web-02** (web, judge: helpful) I want a simple portfolio site for my photography, with large images and a contact page. Assume the photographs should be the main focus, wi
  loaded: — · offered: — · judge: frontend-design, minimalist-ui, webapp-testing, frontend-ui-engineering
- **c1-web-03** (web, judge: helpful) My checkout loses the shipping address when I go back a step. Find the cause and fix it. I expect an address I’ve entered to remain populate
  loaded: — · offered: — · judge: systematic-debugging, debugging-and-error-recovery, webapp-testing, surgical-patch
- **c1-web-05** (web, judge: helpful) I need an accessible booking form with date selection, clear validation, and keyboard navigation. If this is an existing project, follow its
  loaded: — · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, web-design-guidelines
- **c1-web-06** (web, judge: helpful) My website feels slow on older phones. Identify the biggest bottlenecks and make practical improvements. I’m assuming I want targeted change
  loaded: — · offered: — · judge: web-perf, performance-optimization, browser-testing-with-devtools
- **c1-web-08** (web, judge: none) Help me understand cookies versus local storage. Assume I know basic web concepts but haven’t worked much with browser storage.

Explain wha
  loaded: azure-storage · offered: — · judge: —
- **c1-web-07** (web, judge: helpful) I’d like my bakery’s website to show today’s menu, opening hours, and directions without making visitors hunt around. Assume these are the m
  loaded: brand-style, business-pulse · offered: — · judge: frontend-ui-engineering, webapp-testing, accessibility-review · misleading: business-pulse, brand-style
- **c1-web-09** (web, judge: essential) I want to turn this Figma layout into a responsive page using the conventions already in my React project. Inspect the existing components, 
  loaded: — · offered: — · judge: figma-implement-design, figma--openai, frontend-ui-engineering, webapp-testing
- **c1-web-10** (web, judge: helpful) My footer floats halfway up short pages. Fix the page layout so the footer sits at the bottom of the viewport when content is short and foll
  loaded: — · offered: — · judge: webapp-testing, surgical-patch
- **c1-web-12** (web, judge: helpful) Please review my pricing page and suggest ways to make the plan differences easier to understand. Evaluate the current copy, visual hierarch
  loaded: — · offered: — · judge: design-critique, ux-copy, landing-page-design
- **c1-web-13** (web, judge: helpful) I want users to filter my apartment listings by rent, neighborhood, and number of bedrooms without losing their selections when they refresh
  loaded: coordinate-components · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-11** (web, judge: helpful) I need a searchable documentation site with permanent links to individual sections. Check the existing project and documentation sources fir
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, documentation
- **c1-web-14** (web, judge: helpful) Help me write a friendly message for my site’s 404 page. I want visitors to understand that the page could not be found and have a clear way
  loaded: seo-ai-visibility, brand-guidelines--getsentry · offered: — · judge: ux-copy · misleading: brand-guidelines--getsentry
- **c1-web-16** (web, judge: helpful) I’d like a browser-based timer that keeps accurate time when I switch tabs and lets me name each session. Assume I mean an elapsed-time stop
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-17** (web, judge: helpful) I need to add Spanish to my existing website, including navigation, error messages, and language-specific URLs. Review the current framework
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-18** (web, judge: helpful) My blog posts look cramped. Improve the typography and spacing while keeping the site's existing visual identity. Review the article layout 
  loaded: blog-writing-guide, technical-blog-writing, draft-content · offered: — · judge: frontend-design, webapp-testing, accessibility-review
- **c1-web-19** (web, judge: helpful) I want a Playwright test covering signup, email verification, and the first successful login using test accounts. Review the existing authen
  loaded: — · offered: — · judge: webapp-testing, playwright
- **c1-web-22** (web, judge: helpful) I want customers to upload a CSV in their browser, preview the rows, and correct validation errors before submitting. Review the existing su
  loaded: — · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, api-and-interface-design
- **c1-backend-02** (backend, judge: helpful) Help me build an endpoint that accepts a CSV upload, validates each row, and returns errors with row numbers. First check the existing backe
  loaded: template-validation, xlsx, collect-user-input · offered: — · judge: api-and-interface-design, test-driven-development--addyosmani
- **c1-backend-04** (backend, judge: helpful) My login endpoint keeps returning 401 after a successful password check. Help me trace where authentication fails. Inspect the endpoint and 
  loaded: post-patch-validation, document-api-endpoint, secret-serialization · offered: — · judge: systematic-debugging, debugging-and-error-recovery, diagnosing-bugs
- **c1-backend-05** (backend, judge: helpful) I’d like a background job that emails customers when their invoices become overdue, without sending duplicate reminders. Check the existing 
  loaded: invoice-chase, ap-processor, plan-payroll · offered: — · judge: supabase-postgres-best-practices, test-driven-development--addyosmani
- **c1-backend-08** (backend, judge: none) I wanna stop duplicate orders when someone double-clicks checkout. Inspect the checkout flow, order creation, database constraints, and paym
  loaded: ticket-deflector · offered: — · judge: —
- **c1-backend-10** (backend, judge: helpful) Please help me design pagination for an activity feed where new records arrive while users browse. My goal is predictable browsing without d
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-backend-11** (backend, judge: helpful) My Node.js server's memory usage climbs all day. Help me investigate whether requests or background tasks are leaking memory.

Check the run
  loaded: — · offered: — · judge: diagnosing-bugs, investigate-first, systematic-debugging
- **c1-backend-12** (backend, judge: helpful) I want password reset links that expire after 30 minutes and can only be used once. Check my existing authentication, database, and email de
  loaded: azure-compliance · offered: — · judge: security-and-hardening
- **c1-backend-15** (backend, judge: helpful) I'd like to compare REST and GraphQL for a small inventory application I'm planning. Help me choose an approach that fits the application's 
  loaded: labarchive-integration, inventory-planner · offered: — · judge: api-and-interface-design, architecture
- **c1-backend-16** (backend, judge: helpful) I need a migration that adds customer email uniqueness, with a plan for handling existing duplicate addresses. Check my database engine, cus
  loaded: property-patterns, item-management, zeroize-audit · offered: — · judge: migration, supabase-postgres-best-practices, deprecation-and-migration
- **c1-backend-17** (backend, judge: helpful) My file download endpoint lets users guess other people's document IDs. Help me fix this so files are served only after the authenticated us
  loaded: document-api-endpoint · offered: — · judge: security-review, django-access-review, security-and-hardening, test-driven-development--addyosmani
- **c1-backend-19** (backend, judge: helpful) Help me write integration tests for an order endpoint that reserves stock, records payment status, and rolls back when inventory is insuffic
  loaded: inventory-planner, ticket-deflector, property-based-testing · offered: — · judge: testing-strategy, code-testing-agent
- **c1-integrations-01** (integrations, judge: none) I want my Google Calendar events to show up in Outlook. Assume I want ongoing, one-way visibility in Outlook, with Google Calendar remaining
  loaded: schedule-meeting · offered: — · judge: —
- **c1-integrations-02** (integrations, judge: helpful) Help me turn this contacts CSV into a clean import file for HubSpot, keeping phone numbers and removing duplicate email addresses.

Inspect 
  loaded: crm-autopilot, extension-points · offered: — · judge: xlsx
- **c1-backend-18** (backend, judge: helpful) I want consistent JSON error responses across my FastAPI routes, including validation failures and unexpected exceptions.

Inspect the exist
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-integrations-04** (integrations, judge: none) I'm trying to send Shopify orders to our warehouse API, but failed requests keep creating duplicate shipments. Help me fix the retry logic s
  loaded: ticket-deflector, azure-messaging · offered: — · judge: —
- **c1-integrations-03** (integrations, judge: none) I need a plain-English explanation of how webhooks differ from polling. Assume I understand basic apps and websites but have not worked with
  loaded: choose-zoom-approach · offered: — · judge: —
- **c1-integrations-09** (integrations, judge: none) I want Stripe payment failures to create Zendesk tickets, with the customer email and invoice link included. Help me define and implement th
  loaded: ticket-deflector, invoice-chase, ticket-triage · offered: — · judge: —
- **c1-integrations-12** (integrations, judge: helpful) I need help designing a nightly sync from PostgreSQL to BigQuery that handles both updated rows and deleted records. I want a design I can i
  loaded: supabase-postgres-best-practices, bigquery-observability, dbt-sf-to-bq-translator · offered: — · judge: bigquery-basics, bigquery-optimization
- **c1-integrations-15** (integrations, judge: none) I want my RSS feeds collected into one daily email digest. Help me define a simple setup and explain what I need to configure. Ask for my fe
  loaded: digest · offered: — · judge: —
- **c1-integrations-16** (integrations, judge: helpful) Help me troubleshoot why Salesforce updates reach our billing system several hours late, using the logs I’ve pasted below. Trace the availab
  loaded: — · offered: — · judge: investigate-first
- **c1-integrations-18** (integrations, judge: none) I want a small Python script that reads an Excel file and uploads each valid row to our REST API, with a report of rejected rows.

Before fi
  loaded: xlsx, contract-review · offered: — · judge: —
- **c1-integrations-14** (integrations, judge: helpful) I’m connecting two internal services and need a clear JSON payload contract for sending employee onboarding details between them. Help me de
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-documents-02** (documents, judge: helpful) I need a one-page project brief for replacing our customer support portal, covering goals, scope, risks, and success measures. Write it for 
  loaded: — · offered: — · judge: write-spec, doc-coauthoring
- **c1-documents-04** (documents, judge: helpful) I don't understand this insurance letter. Please explain in plain language what it means, what I need to do, and by when. Start with a short
  loaded: — · offered: — · judge: pdf
- **c1-documents-07** (documents, judge: helpful) I'd like a reusable invoice template for my freelance translation work, with clear fields for payment details and due dates. Include placeho
  loaded: — · offered: — · judge: xlsx, docx
- **c1-documents-06** (documents, judge: helpful) I have three versions of a policy document. Please compare all three and list every substantive change with its section number. Establish th
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-09** (documents, judge: helpful) I need this report shortened to two pages without losing its findings or recommendations. Preserve the meaning, key evidence, important qual
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-12** (documents, judge: essential) Please proofread my attached dissertation chapter for grammar and punctuation, preserving technical terminology and marking your changes. Ke
  loaded: — · offered: — · judge: docx
- **c1-documents-13** (documents, judge: helpful) I want a plain-English summary of this lease, especially the fees, renewal terms, and responsibilities. Use only the lease’s contents and id
  loaded: contract-review · offered: — · judge: pdf, contract-review
- **c1-documents-17** (documents, judge: helpful) I’m applying for a research grant. Draft a budget justification using the expenses and project description I’ve provided. Explain how each e
  loaded: — · offered: — · judge: research-grants
- **c1-documents-16** (documents, judge: helpful) Can you combine my five onboarding documents into one coherent handbook and remove repeated information? Assume the handbook is for new star
  loaded: — · offered: — · judge: docx
- **c1-documents-18** (documents, judge: essential) Fix the weird spacing in my resume so it looks consistent and professional. Check spacing between headings, paragraphs, bullet points, dates
  loaded: — · offered: — · judge: docx
- **c1-documents-19** (documents, judge: essential) I need the tables from my PDF exported to CSV, with one file per table and the original column headers retained. Extract every table in docu
  loaded: — · offered: — · judge: pdf, pdf--openai, liteparse
- **c1-documents-21** (documents, judge: helpful) I want a simple permission slip for my school's museum trip, including emergency contact and parent signature fields. Draft a clear, printab
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-25** (documents, judge: none) Help me draft a complaint letter about a washing machine that arrived damaged. I want a firm, polite letter to the retailer describing the d
  loaded: draft-offer · offered: — · judge: —
- **c1-documents-28** (documents, judge: helpful) I want a glossary of the acronyms in the supplied technical report, based strictly on the report itself. Review the full document, including
  loaded: — · offered: — · judge: pdf, liteparse, pdf--openai
- **c1-documents-29** (documents, judge: essential) Please turn my event schedule into a polished, printable program with a welcome note and speaker biographies. Preserve the supplied session 
  loaded: — · offered: — · judge: pdf, docx, pdf--openai
- **c1-business-01** (business, judge: helpful) Help me prioritize my team’s work for next week and turn it into a realistic weekly plan. Start by asking for our task list, team availabili
  loaded: — · offered: — · judge: sprint-planning, capacity-plan
- **c1-business-04** (business, judge: none) I’m torn between raising prices and cutting costs at my cleaning business. Walk me through the tradeoffs using my situation. Ask for our pri
  loaded: cost-analysis, cost-optimization · offered: — · judge: —
- **c1-business-05** (business, judge: none) Help me turn our vague goal of improving customer retention into exactly three measurable quarterly objectives. Start by clarifying our busi
  loaded: define-goal, marketing-monday, smb-onboard · offered: — · judge: —
- **c1-business-06** (business, judge: helpful) I want to understand who might buy a subscription service that delivers replacement air filters to homeowners. Assume I mean home HVAC filte
  loaded: — · offered: — · judge: customer-persona, market-research-reports
- **c1-business-09** (business, judge: helpful) I sell handmade furniture online. Help me identify customer segments worth considering and ways to test their demand cheaply. Ask for the pr
  loaded: — · offered: — · judge: customer-persona
- **c1-business-12** (business, judge: none) I need to choose between two suppliers: one is cheaper, while the other delivers faster and has fewer defects. Help me compare their total b
  loaded: inventory-planner · offered: — · judge: —
- **c1-business-18** (business, judge: none) I need a launch plan for a bookkeeping service aimed at independent tradespeople, with milestones for the first ninety days. My goal is to v
  loaded: onboarding, sprint-planning, campaign-plan · offered: — · judge: —
- **c1-business-20** (business, judge: none) I want to identify the biggest assumptions in my business plan before I spend money building the product. Help me separate evidence from bel
  loaded: doubt-driven-development, what-if-oracle, risk-assessment · offered: — · judge: —
- **c1-business-21** (business, judge: none) I'm preparing a board update. Help me organize it around performance, risks, decisions needed, and next quarter's priorities. Assume I need 
  loaded: performance-report, account-plan, meeting-briefing · offered: — · judge: —
- **c1-business-23** (business, judge: none) I need exactly five customer interview questions to learn why small retailers abandon inventory software. Assume I’m interviewing owners or 
  loaded: interview-me · offered: — · judge: — · misleading: interview-me
- **c1-business-26** (business, judge: none) My sales and support teams keep blaming each other for churn. Help me define shared responsibilities and a practical escalation process that
  loaded: customer-escalation, legal-risk-assessment, team-pipeline · offered: — · judge: —
- **c1-business-28** (business, judge: helpful) I’m launching a paid newsletter for restaurant owners. Help me estimate its addressable market using clearly stated assumptions, without pre
  loaded: — · offered: — · judge: market-research-reports
- **c1-data-01** (data, judge: helpful) I need my contact list deduplicated by email, keeping the most recently updated entry for each address. Assume email matching ignores surrou
  loaded: — · offered: — · judge: xlsx
- **c1-data-04** (data, judge: helpful) Help me standardize the dates in my spreadsheet without guessing whether ambiguous entries use day-first or month-first formatting. Assume t
  loaded: — · offered: — · judge: xlsx
- **c1-data-05** (data, judge: none) I want a quick summary of these survey responses, including common themes and a few representative quotes. Base the summary only on the supp
  loaded: discernment-nudge, synthesize-research · offered: — · judge: —
- **c1-data-03** (data, judge: helpful) I've attached monthly sales data. I want to compare growth across regions and flag unusually large changes. Check the date coverage, sales u
  loaded: — · offered: — · judge: xlsx, explore-data, statistical-analysis--anthropics
- **c1-data-07** (data, judge: helpful) My expense categories are a mess. I want you to suggest a consistent grouping and flag transactions you can't confidently classify. Review t
  loaded: — · offered: — · judge: xlsx
- **c1-data-09** (data, judge: helpful) I have two customer CSVs and want to match records across them, separating confident matches from cases needing review. Inspect the availabl
  loaded: — · offered: — · judge: xlsx
- **c1-data-08** (data, judge: helpful) I need a chart showing how my weekly running distance changed over the last six months. Use the supplied running records and, unless another
  loaded: marketing-monday · offered: — · judge: create-viz, data-visualization--anthropics, matplotlib
- **c1-data-12** (data, judge: helpful) Help me check this inventory export for negative quantities, missing product codes, and duplicate rows. Use only the supplied export and pre
  loaded: — · offered: — · judge: xlsx, explore-data
- **c1-data-11** (data, judge: none) I’d like a concise executive summary of the supplied quarterly performance table, centered on the three most important findings. Use only th
  loaded: performance-report, financial-statements · offered: — · judge: —
- **c1-data-15** (data, judge: helpful) Please reshape my supplied spreadsheet from one column per month into rows containing customer, month, and revenue. Inspect the headers to i
  loaded: — · offered: — · judge: xlsx
- **c1-data-17** (data, judge: none) I need my JSON records converted to CSV, with nested address fields flattened into clearly named columns such as address_street, address_cit
  loaded: instrument-data-to-allotrope · offered: — · judge: —
- **c1-data-19** (data, judge: helpful) I have a dataset with missing ages and incomes. I want you to assess the missingness patterns and recommend a treatment before changing any 
  loaded: — · offered: — · judge: exploratory-data-analysis, explore-data, statistical-analysis
- **c1-ml-02** (ml, judge: helpful) I have 800 labeled customer reviews and want help choosing a sensible baseline for sentiment classification. Check the label categories, cla
  loaded: — · offered: — · judge: scikit-learn
- **c1-ml-06** (ml, judge: helpful) My validation score seems suspiciously good. Review my preprocessing pipeline for data leakage and determine whether the score reflects perf
  loaded: — · offered: — · judge: scikit-learn
- **c1-ml-08** (ml, judge: helpful) I've got unlabeled support tickets. Help me group them into useful topics and judge whether the clusters make sense.

Assume my goal is to i
  loaded: ticket-triage, vulnerability-triage-brocards · offered: — · judge: scikit-learn, umap-learn, train-sentence-transformers
- **c1-ml-09** (ml, judge: helpful) I want to forecast weekly sales across 40 stores. Design a validation strategy that respects time order and handles stores with little histo
  loaded: inventory-planner, report-builder · offered: — · judge: statsmodels, aeon
- **c1-ml-10** (ml, judge: helpful) My model works offline but performs badly after deployment. Help me investigate changes in input data and prediction quality, and identify t
  loaded: test-gap-analysis, deal-slip-scenario · offered: — · judge: investigate-first
- **c1-ml-12** (ml, judge: helpful) I'm fine-tuning a text classifier on uneven class sizes. Help me compare weighted loss, oversampling, and collecting more examples, and deci
  loaded: — · offered: — · judge: experimental-design, statistical-analysis, transformers
- **c1-ml-13** (ml, judge: none) I want to run an ONNX model on a CPU-only service. Help me benchmark latency, memory use, and prediction consistency against the original mo
  loaded: build-perf-baseline, huggingface-best · offered: — · judge: —
- **c1-science-08** (science, judge: helpful) Help me critically assess a study claiming that coffee improves memory. I want a practical checklist covering sample size and participant se
  loaded: statistical-power · offered: — · judge: scientific-critical-thinking
- **c1-devops-01** (devops, judge: none) I need a Dockerfile for my Python API that runs as a non-root user. Check the project’s Python version, dependency files, startup command, a
  loaded: azure-app-onboard-prereq · offered: — · judge: —
- **c1-devops-04** (devops, judge: helpful) I want my GitHub Actions workflow to test pull requests and deploy to staging only after merges. Check the existing workflow, test commands,
  loaded: azure-validate, yeet, azure-app-onboard-prereq · offered: — · judge: ci-cd-and-automation, gha-security-review, gh-cli
- **c1-devops-05** (devops, judge: helpful) Help me figure out why my Kubernetes pods keep restarting after yesterday’s release. Start with diagnosis and preserve useful evidence befor
  loaded: — · offered: — · judge: gke-workload-troubleshooting, investigate-first, systematic-debugging
- **c1-devops-06** (devops, judge: helpful) I'd like a practical checklist for safely rotating database credentials across my production services. My goal is to replace the credentials
  loaded: deploy-checklist, verify-and-stop · offered: — · judge: runbook, change-request
- **c1-devops-10** (devops, judge: helpful) I'm new to on-call work. Give me a beginner-friendly checklist for what to check first when an uptime alert fires. Organize it in the order 
  loaded: — · offered: — · judge: incident-response, runbook
- **c1-devops-11** (devops, judge: helpful) Help me stop secrets from appearing in my CI logs. Ask which CI platform I use and review relevant pipeline configuration and redacted log e
  loaded: — · offered: — · judge: ci-cd-and-automation, security-and-hardening, gha-security-review
- **c1-devops-13** (devops, judge: helpful) My staging environment behaves differently from production. Help me compare their configuration without exposing credentials and identify di
  loaded: — · offered: — · judge: investigate-first, systematic-debugging
- **c1-devops-14** (devops, judge: none) I'd like to schedule nightly PostgreSQL backups and verify that I can restore them. Help me turn this into a reliable, repeatable process fo
  loaded: gke-backup-dr, cloud-sql-basics · offered: — · judge: —
- **c1-devops-16** (devops, judge: helpful) Help me set useful CPU, memory, and error-rate alerts without waking me for every tiny spike. I want actionable alerts that catch sustained 
  loaded: gke-alert-configuration, cloud-run-alert-configuration, agent-platform-alert-configuration · offered: — · judge: observability-and-instrumentation
- **c1-devops-18** (devops, judge: none) I want my Docker Compose services to recover after a host reboot and retain their persistent data. Review my Compose configuration and host 
  loaded: azure-app-onboard-prereq · offered: — · judge: —
- **c1-security-01** (security, judge: none) Help me pick a strong password I can actually remember. I want a practical way to create a unique, memorable passphrase for one account with
  loaded: interview-me · offered: — · judge: —
- **c1-devops-19** (devops, judge: helpful) Please help me investigate why my deployment pipeline takes twenty minutes when the build itself finishes in three. I want an evidence-based
  loaded: — · offered: — · judge: ci-cd-and-automation, investigate-first
- **c1-security-06** (security, judge: none) Help me configure SSH on my Ubuntu server so only key-based logins are allowed. First check my Ubuntu and OpenSSH versions, effective SSH co
  loaded: configure-auth, nuget-trusted-publishing, gh-address-comments · offered: — · judge: —
- **c1-security-07** (security, judge: none) I want to remove API keys accidentally committed to my Git repository and understand which credentials I need to rotate. Treat the committed
  loaded: git-workflow-and-versioning, secret-serialization, git-guardrails-claude-code · offered: — · judge: —
- **c1-security-08** (security, judge: helpful) I'm sharing a PDF with a client, and I want to check that redacted text and hidden metadata won't expose confidential information. Assume I 
  loaded: view-pdf · offered: — · judge: pdf, pdf--openai
- **c1-security-09** (security, judge: helpful) Help me assess whether my company should allow employees to use personal phones for work email. I want a decision I can explain to leadershi
  loaded: — · offered: — · judge: risk-assessment, compliance-check
- **c1-security-13** (security, judge: none) I want to check my AWS S3 configuration for buckets that accidentally allow public access. Help me define and carry out a read-only audit wi
  loaded: hf-cloud-aws-context-discovery, crm-hygiene-check, claude-settings-audit · offered: — · judge: —
- **c1-security-14** (security, judge: helpful) Draft a tabletop exercise for my team involving ransomware, unavailable backups, and a suspected customer data leak. Assume a 90-minute, dis
  loaded: — · offered: — · judge: incident-response
- **c1-debug-01** (debug, judge: helpful) My Python script hangs after printing 'connected.' Help me figure out exactly where it's getting stuck. Start by asking for the smallest use
  loaded: — · offered: — · judge: systematic-debugging, investigate-first, diagnosing-bugs
- **c1-debug-02** (debug, judge: helpful) I'm getting duplicate charges from my checkout flow when customers double-click Pay. Find the cause and fix it without breaking retries.

Tr
  loaded: exp-test-maintainability, pay-the-bills, mtp-hot-reload · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development
- **c1-debug-04** (debug, judge: helpful) I need help diagnosing a React form that clears every field whenever I change the dropdown. Ask for the form component, dropdown change hand
  loaded: coordinate-components, property-patterns · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch
- **c1-debug-03** (debug, judge: none) My Wi-Fi works on my phone but not my laptop. Walk me through figuring out why, one manageable step at a time. First clarify my laptop's ope
  loaded: build-connector · offered: — · judge: —
- **c1-debug-06** (debug, judge: none) I changed my Excel formula, and now every total is zero. Help me identify the likely mistake without overwriting my original data. Ask me fo
  loaded: writing-mstest-tests · offered: — · judge: —
- **c1-debug-07** (debug, judge: helpful) I’d like you to investigate why our nightly CSV import silently skips rows containing accented names and fix it with a regression test. Trac
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development, diagnosing-bugs
- **c1-debug-08** (debug, judge: none) My Docker container exits immediately, but the same app runs locally. Help me find the difference causing it to stop. Ask for the Dockerfile
  loaded: azure-app-onboard-prereq, azure-validate · offered: — · judge: —
- **c1-debug-10** (debug, judge: helpful) My API sometimes returns yesterday’s data after an update. Please trace the cache invalidation path and fix the stale responses. Start with 
  loaded: crm-hygiene-check · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch, investigate-first
- **c1-debug-13** (debug, judge: helpful) I want to fix a mobile menu that opens correctly but won’t close when I tap outside it or press Escape. Check the menu implementation, its e
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, frontend-ui-engineering
- **c1-everyday-17** (everyday, judge: none) I want a simple system for keeping track of bills without downloading another app. Assume I can use paper or a spreadsheet I already have; r
  loaded: ap-processor, pay-the-bills · offered: — · judge: —
- **c1-everyday-19** (everyday, judge: none) I can't find my wallet. Give me a systematic search plan that helps me avoid checking the same places repeatedly. Start with reconstructing 
  loaded: affirmations · offered: — · judge: —
- **c1-media-01** (media, judge: essential) I need a warmer edit of my portrait, with natural skin tones and less glare on my glasses. Use my original photo as the starting point; if i
  loaded: image-outpainting · offered: — · judge: image-edit, nano-banana-edit, gpt-image-edit, relight
- **c1-media-05** (media, judge: helpful) I'd like a practical shot list for a 30-second video introducing my neighborhood bakery. Assume a welcoming tone and that I'm filming on a p
  loaded: — · offered: — · judge: storyboard-creation, video-ad-specs
- **c1-media-07** (media, judge: none) My podcast audio has a steady hum. Help me remove it in Audacity while keeping the voices full and natural. Assume I am a beginner and give 
  loaded: elevenlabs-voice-isolator · offered: — · judge: —
- **c1-media-08** (media, judge: essential) I want a mellow instrumental loop for my cooking videos, featuring acoustic guitar and no vocals. Assume a 20–30-second loop unless I specif
  loaded: — · offered: — · judge: ai-music, elevenlabs-music-generation, ai-music-generation, elevenlabs-music, ace-step
- **c1-media-11** (media, judge: helpful) I want my vacation clips turned into a one-minute montage, with gentle transitions and the original ocean sounds clearly audible. Assume the
  loaded: — · offered: — · judge: hyperframes, general-video, hyperframes-audio
- **c1-media-13** (media, judge: helpful) I'd like you to compare my two logo drafts for legibility at small sizes and explain which would work better on packaging. Examine the lette
  loaded: — · offered: — · judge: design-critique, logo-design-guide
- **c1-writing-02** (writing, judge: none) Help me write an email declining a job offer while leaving the door open for future opportunities. I want to sound appreciative, professiona
  loaded: job-post-builder · offered: — · judge: —
- **c1-writing-07** (writing, judge: none) I need a subject line for an overdue invoice reminder. Assume this is a professional reminder to a customer, and keep the tone polite, clear
  loaded: invoice-chase · offered: — · judge: —
- **c1-writing-14** (writing, judge: none) Write a compassionate rejection note for a volunteer applicant whose availability doesn’t match our weekend shifts. Thank them for their int
  loaded: schedule-meeting · offered: — · judge: —
- **c1-productivity-02** (productivity, judge: none) I have a proposal due Friday, overdue invoices, and six unread client emails. Help me decide what to tackle first today and turn that decisi
  loaded: inbox-manager, ap-processor · offered: — · judge: —
- **c1-productivity-07** (productivity, judge: none) Please draft a daily schedule for me as a freelancer working 9–5, with mornings reserved for client work and afternoons for sales and admini
  loaded: daily-briefing, end-of-day · offered: — · judge: —
- **c1-apps-01** (apps, judge: helpful) I want a simple app for tracking books I’ve read. Help me turn that into a small, usable first version. Assume it’s for personal use, with b
  loaded: — · offered: — · judge: lean-build, webapp-testing, frontend-ui-engineering
- **c1-apps-02** (apps, judge: helpful) Help me build a shared grocery list where my housemates can add items, mark them bought, and see who changed what. Assume we need one househ
  loaded: — · offered: — · judge: lean-build, supabase, webapp-testing, frontend-ui-engineering
- **c1-apps-03** (apps, judge: helpful) I’m making a habit tracker and want encouraging reminder messages that don’t sound judgmental when I miss a day. Write a small set of concis
  loaded: — · offered: — · judge: ux-copy
- **c1-apps-04** (apps, judge: helpful) I need a small web app for splitting trip expenses among friends, including costs shared by only some people. Assume one currency per trip a
  loaded: — · offered: — · judge: lean-build, webapp-testing, property-based-testing
- **c1-apps-06** (apps, judge: helpful) I wanna track my plants and watering dates. Help me make a simple app where I can add a plant, record when I water it, and see its latest wa
  loaded: — · offered: — · judge: lean-build, frontend-ui-engineering, webapp-testing
- **c1-apps-07** (apps, judge: helpful) Please design a booking application for my community workshop, with equipment reservations, member accounts, and a clear way to prevent over
  loaded: onboarding · offered: — · judge: spec-driven-development, write-spec, system-design
- **c1-apps-05** (apps, judge: helpful) My recipe app feels cluttered. Help me decide what belongs on the home screen and what can move into a menu. Start by checking the current s
  loaded: — · offered: — · judge: design-critique, ux-copy
- **c1-apps-08** (apps, judge: helpful) I’m building a family calendar, and I want to find out which features my relatives would actually use before deciding what to build. Write a
  loaded: interview-me · offered: — · judge: user-research
- **c1-apps-09** (apps, judge: helpful) Help me create an offline notes app that saves locally and lets me export everything as Markdown. My goal is a simple, dependable app for wr
  loaded: — · offered: — · judge: webapp-testing, frontend-ui-engineering, verification-before-completion
