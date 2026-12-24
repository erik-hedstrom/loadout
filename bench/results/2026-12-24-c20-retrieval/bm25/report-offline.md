# Sweep: bm25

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
| usefulLoaded | 23% (10/44), 13–37% | 21% (18/84), 14–31% | 22% (28/128), 16–30% |
| usefulAvailable | 23% (10/44), 13–37% | 21% (18/84), 14–31% | 22% (28/128), 16–30% |
| helpfulLoadedOnEssential | 25% (2/8), 7–59% | 50% (5/10), 24–76% | 39% (7/18), 20–61% |
| missedBetter | not shown | not shown | not shown |
| quietWhenNone | 78% (43/55), 66–87% | 84% (98/117), 76–89% | 82% (141/172), 76–87% |
| loadPrecision | 15% (10/65), 9–26% / 100% (65/65), 94–100% | 17% (19/114), 11–25% / 99% (113/114), 95–100% | 16% (29/179), 12–22% / 99% (178/179), 97–100% |
| unratedLoads | 55 | 94 | 149 |
| misleadingLoads | 0% (0/65), 0–6% | 0% (0/114), 0–3% | 0% (0/179), 0–2% |
| injectPrecision | — / — | — / — | — / — |
| avgLoaded | 0.66 | 0.57 | 0.60 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| web | 24 | 21 | 24% (5/21), 11–45% | 24% (5/21), 11–45% | 67% (2/3), 21–94% | 28% (5/18), 12–51% / 100% (18/18), 82–100% | 0% (0/18), 0–18% | not shown |
| backend | 19 | 12 | 17% (2/12), 5–45% | 17% (2/12), 5–45% | 86% (6/7), 49–97% | 11% (2/18), 3–33% / 100% (18/18), 82–100% | 0% (0/18), 0–18% | not shown |
| integrations | 19 | 7 | 29% (2/7), 8–64% | 29% (2/7), 8–64% | 75% (9/12), 47–91% | 11% (2/19), 3–31% / 100% (19/19), 83–100% | 0% (0/19), 0–17% | not shown |
| documents | 29 | 21 | 24% (5/21), 11–45% | 24% (5/21), 11–45% | 100% (8/8), 68–100% | 63% (5/8), 31–86% / 100% (8/8), 68–100% | 0% (0/8), 0–32% | not shown |
| business | 29 | 4 | 0% (0/4), 0–49% | 0% (0/4), 0–49% | 60% (15/25), 41–77% | 0% (0/25), 0–13% / 96% (24/25), 80–99% | 0% (0/25), 0–13% | not shown |
| data | 19 | 10 | 10% (1/10), 2–40% | 10% (1/10), 2–40% | 89% (8/9), 56–98% | 20% (1/5), 4–62% / 100% (5/5), 57–100% | 0% (0/5), 0–43% | not shown |
| ml | 14 | 7 | 14% (1/7), 3–51% | 14% (1/7), 3–51% | 71% (5/7), 36–92% | 7% (1/15), 1–30% / 100% (15/15), 80–100% | 0% (0/15), 0–20% | not shown |
| science | 10 | 4 | 75% (3/4), 30–95% | 75% (3/4), 30–95% | 100% (6/6), 61–100% | 80% (4/5), 38–96% / 100% (5/5), 57–100% | 0% (0/5), 0–43% | not shown |
| devops | 19 | 11 | 27% (3/11), 10–57% | 27% (3/11), 10–57% | 63% (5/8), 31–86% | 14% (3/21), 5–35% / 100% (21/21), 85–100% | 0% (0/21), 0–15% | not shown |
| security | 14 | 5 | 20% (1/5), 4–62% | 20% (1/5), 4–62% | 56% (5/9), 27–81% | 5% (1/19), 1–25% / 100% (19/19), 83–100% | 0% (0/19), 0–17% | not shown |
| debug | 14 | 8 | 38% (3/8), 14–69% | 38% (3/8), 14–69% | 67% (4/6), 30–90% | 20% (3/15), 7–45% / 100% (15/15), 80–100% | 0% (0/15), 0–20% | not shown |
| everyday | 33 | 0 | — | — | 97% (32/33), 85–99% | 0% (0/1), 0–79% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| media | 14 | 8 | 25% (2/8), 7–59% | 25% (2/8), 7–59% | 100% (6/6), 61–100% | 67% (2/3), 21–94% / 100% (3/3), 44–100% | 0% (0/3), 0–56% | not shown |
| writing | 14 | 0 | — | — | 93% (13/14), 69–99% | 0% (0/1), 0–79% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| productivity | 10 | 0 | — | — | 80% (8/10), 49–94% | 0% (0/2), 0–66% / 100% (2/2), 34–100% | 0% (0/2), 0–66% | not shown |
| apps | 10 | 10 | 0% (0/10), 0–28% | 0% (0/10), 0–28% | — | 0% (0/4), 0–49% / 100% (4/4), 51–100% | 0% (0/4), 0–49% | not shown |
| questions | 9 | 0 | — | — | 100% (9/9), 70–100% | — / — | — | not shown |

## Misses and misleading loads

- **c1-web-02** (web, judge: helpful) I want a simple portfolio site for my photography, with large images and a contact page. Assume the photographs should be the main focus, wi
  loaded: — · offered: — · judge: frontend-design, minimalist-ui, webapp-testing, frontend-ui-engineering
- **c1-web-04** (web, judge: none) Can you rewrite my homepage headline so it sounds less corporate? I want it to feel natural, clear, and approachable while preserving what m
  loaded: marketing-monday · offered: — · judge: —
- **c1-web-03** (web, judge: helpful) My checkout loses the shipping address when I go back a step. Find the cause and fix it. I expect an address I’ve entered to remain populate
  loaded: dogfood, debug, csharp-refactoring · offered: — · judge: systematic-debugging, debugging-and-error-recovery, webapp-testing, surgical-patch
- **c1-web-05** (web, judge: helpful) I need an accessible booking form with date selection, clear validation, and keyboard navigation. If this is an existing project, follow its
  loaded: — · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, web-design-guidelines
- **c1-web-06** (web, judge: helpful) My website feels slow on older phones. Identify the biggest bottlenecks and make practical improvements. I’m assuming I want targeted change
  loaded: — · offered: — · judge: web-perf, performance-optimization, browser-testing-with-devtools
- **c1-web-07** (web, judge: helpful) I’d like my bakery’s website to show today’s menu, opening hours, and directions without making visitors hunt around. Assume these are the m
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, accessibility-review
- **c1-web-09** (web, judge: essential) I want to turn this Figma layout into a responsive page using the conventions already in my React project. Inspect the existing components, 
  loaded: accessibility-review, impeccable · offered: — · judge: figma-implement-design, figma--openai, frontend-ui-engineering, webapp-testing
- **c1-web-10** (web, judge: helpful) My footer floats halfway up short pages. Fix the page layout so the footer sits at the bottom of the viewport when content is short and foll
  loaded: — · offered: — · judge: webapp-testing, surgical-patch
- **c1-web-12** (web, judge: helpful) Please review my pricing page and suggest ways to make the plan differences easier to understand. Evaluate the current copy, visual hierarch
  loaded: — · offered: — · judge: design-critique, ux-copy, landing-page-design
- **c1-web-13** (web, judge: helpful) I want users to filter my apartment listings by rent, neighborhood, and number of bedrooms without losing their selections when they refresh
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-11** (web, judge: helpful) I need a searchable documentation site with permanent links to individual sections. Check the existing project and documentation sources fir
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, documentation
- **c1-web-14** (web, judge: helpful) Help me write a friendly message for my site’s 404 page. I want visitors to understand that the page could not be found and have a clear way
  loaded: — · offered: — · judge: ux-copy
- **c1-web-16** (web, judge: helpful) I’d like a browser-based timer that keeps accurate time when I switch tabs and lets me name each session. Assume I mean an elapsed-time stop
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-17** (web, judge: helpful) I need to add Spanish to my existing website, including navigation, error messages, and language-specific URLs. Review the current framework
  loaded: brand-guidelines--getsentry · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-19** (web, judge: helpful) I want a Playwright test covering signup, email verification, and the first successful login using test accounts. Review the existing authen
  loaded: — · offered: — · judge: webapp-testing, playwright
- **c1-web-15** (web, judge: helpful) My Safari users can’t dismiss the signup modal. Reproduce the issue and repair the interaction. Inspect the modal implementation and its dis
  loaded: — · offered: — · judge: systematic-debugging, browser-testing-with-devtools, webapp-testing, accessibility-review
- **c1-web-22** (web, judge: helpful) I want customers to upload a CSV in their browser, preview the rows, and correct validation errors before submitting. Review the existing su
  loaded: fetch-and-send-data, xlsx, supabase-postgres-best-practices · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, api-and-interface-design
- **c1-backend-02** (backend, judge: helpful) Help me build an endpoint that accepts a CSV upload, validates each row, and returns errors with row numbers. First check the existing backe
  loaded: xlsx, fetch-and-send-data, hyperframes · offered: — · judge: api-and-interface-design, test-driven-development--addyosmani
- **c1-backend-04** (backend, judge: helpful) My login endpoint keeps returning 401 after a successful password check. Help me trace where authentication fails. Inspect the endpoint and 
  loaded: — · offered: — · judge: systematic-debugging, debugging-and-error-recovery, diagnosing-bugs
- **c1-backend-05** (backend, judge: helpful) I’d like a background job that emails customers when their invoices become overdue, without sending duplicate reminders. Check the existing 
  loaded: invoice-chase, ap-processor, smb-onboard · offered: — · judge: supabase-postgres-best-practices, test-driven-development--addyosmani
- **c1-backend-06** (backend, judge: none) I need rate limiting on my public API, with stricter limits for anonymous callers. Inspect the existing API, authentication flow, and deploy
  loaded: writing-mstest-tests · offered: — · judge: —
- **c1-backend-10** (backend, judge: helpful) Please help me design pagination for an activity feed where new records arrive while users browse. My goal is predictable browsing without d
  loaded: define-goal, database-lookup · offered: — · judge: api-and-interface-design
- **c1-backend-11** (backend, judge: helpful) My Node.js server's memory usage climbs all day. Help me investigate whether requests or background tasks are leaking memory.

Check the run
  loaded: — · offered: — · judge: diagnosing-bugs, investigate-first, systematic-debugging
- **c1-backend-12** (backend, judge: helpful) I want password reset links that expire after 30 minutes and can only be used once. Check my existing authentication, database, and email de
  loaded: — · offered: — · judge: security-and-hardening
- **c1-backend-15** (backend, judge: helpful) I'd like to compare REST and GraphQL for a small inventory application I'm planning. Help me choose an approach that fits the application's 
  loaded: — · offered: — · judge: api-and-interface-design, architecture
- **c1-backend-17** (backend, judge: helpful) My file download endpoint lets users guess other people's document IDs. Help me fix this so files are served only after the authenticated us
  loaded: gh-fix-ci, document-api-endpoint · offered: — · judge: security-review, django-access-review, security-and-hardening, test-driven-development--addyosmani
- **c1-backend-19** (backend, judge: helpful) Help me write integration tests for an order endpoint that reserves stock, records payment status, and rolls back when inventory is insuffic
  loaded: inventory-planner · offered: — · judge: testing-strategy, code-testing-agent
- **c1-integrations-02** (integrations, judge: helpful) Help me turn this contacts CSV into a clean import file for HubSpot, keeping phone numbers and removing duplicate email addresses.

Inspect 
  loaded: crm-autopilot · offered: — · judge: xlsx
- **c1-backend-18** (backend, judge: helpful) I want consistent JSON error responses across my FastAPI routes, including validation failures and unexpected exceptions.

Inspect the exist
  loaded: writing-mstest-tests · offered: — · judge: api-and-interface-design
- **c1-integrations-09** (integrations, judge: none) I want Stripe payment failures to create Zendesk tickets, with the customer email and invoice link included. Help me define and implement th
  loaded: ticket-deflector, invoice-chase, setup · offered: — · judge: —
- **c1-integrations-12** (integrations, judge: helpful) I need help designing a nightly sync from PostgreSQL to BigQuery that handles both updated rows and deleted records. I want a design I can i
  loaded: supabase-postgres-best-practices, incremental-implementation, azure-app-onboard · offered: — · judge: bigquery-basics, bigquery-optimization
- **c1-integrations-15** (integrations, judge: none) I want my RSS feeds collected into one daily email digest. Help me define a simple setup and explain what I need to configure. Ask for my fe
  loaded: digest · offered: — · judge: —
- **c1-integrations-16** (integrations, judge: helpful) Help me troubleshoot why Salesforce updates reach our billing system several hours late, using the logs I’ve pasted below. Trace the availab
  loaded: — · offered: — · judge: investigate-first
- **c1-integrations-18** (integrations, judge: none) I want a small Python script that reads an Excel file and uploads each valid row to our REST API, with a report of rejected rows.

Before fi
  loaded: xlsx, supabase-postgres-best-practices, azure-quotas · offered: — · judge: —
- **c1-integrations-19** (integrations, judge: helpful) I’m replacing an old accounting system. Help me plan the transfer of customers, invoices, and payment history, including checks that the tot
  loaded: ticket-deflector, invoice-chase, month-end-prep · offered: — · judge: reconciliation, migration, close-management
- **c1-integrations-14** (integrations, judge: helpful) I’m connecting two internal services and need a clear JSON payload contract for sending employee onboarding details between them. Help me de
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-documents-04** (documents, judge: helpful) I don't understand this insurance letter. Please explain in plain language what it means, what I need to do, and by when. Start with a short
  loaded: — · offered: — · judge: pdf
- **c1-documents-07** (documents, judge: helpful) I'd like a reusable invoice template for my freelance translation work, with clear fields for payment details and due dates. Include placeho
  loaded: — · offered: — · judge: xlsx, docx
- **c1-documents-06** (documents, judge: helpful) I have three versions of a policy document. Please compare all three and list every substantive change with its section number. Establish th
  loaded: spec-driven-development · offered: — · judge: docx, pdf
- **c1-documents-09** (documents, judge: helpful) I need this report shortened to two pages without losing its findings or recommendations. Preserve the meaning, key evidence, important qual
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-12** (documents, judge: essential) Please proofread my attached dissertation chapter for grammar and punctuation, preserving technical terminology and marking your changes. Ke
  loaded: — · offered: — · judge: docx
- **c1-documents-11** (documents, judge: essential) My PDF has blank pages scattered throughout. Remove those pages and return a cleaned PDF with every remaining page in its original order. I 
  loaded: — · offered: — · judge: pdf, pdf--openai
- **c1-documents-13** (documents, judge: helpful) I want a plain-English summary of this lease, especially the fees, renewal terms, and responsibilities. Use only the lease’s contents and id
  loaded: — · offered: — · judge: pdf, contract-review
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
- **c1-documents-23** (documents, judge: essential) My document's table of contents is out of date. Update it to match the actual headings and page numbers in the document. Preserve the existi
  loaded: — · offered: — · judge: docx
- **c1-documents-28** (documents, judge: helpful) I want a glossary of the acronyms in the supplied technical report, based strictly on the report itself. Review the full document, including
  loaded: — · offered: — · judge: pdf, liteparse, pdf--openai
- **c1-documents-27** (documents, judge: essential) Please permanently redact my name, address, phone number, and account numbers from the supplied PDF, including searchable text and document 
  loaded: — · offered: — · judge: pdf, pdf--openai
- **c1-documents-29** (documents, judge: essential) Please turn my event schedule into a polished, printable program with a welcome note and speaker biographies. Preserve the supplied session 
  loaded: — · offered: — · judge: pdf, docx, pdf--openai
- **c1-business-01** (business, judge: helpful) Help me prioritize my team’s work for next week and turn it into a realistic weekly plan. Start by asking for our task list, team availabili
  loaded: — · offered: — · judge: sprint-planning, capacity-plan
- **c1-business-03** (business, judge: none) I need a one-page business case for hiring a customer success manager at our 30-person software company. Assume the audience is our leadersh
  loaded: onboarding, data-manager-api-audience-ingestion · offered: — · judge: —
- **c1-business-05** (business, judge: none) Help me turn our vague goal of improving customer retention into exactly three measurable quarterly objectives. Start by clarifying our busi
  loaded: marketing-monday, smb-router, define-goal · offered: — · judge: —
- **c1-business-06** (business, judge: helpful) I want to understand who might buy a subscription service that delivers replacement air filters to homeowners. Assume I mean home HVAC filte
  loaded: — · offered: — · judge: customer-persona, market-research-reports
- **c1-business-09** (business, judge: helpful) I sell handmade furniture online. Help me identify customer segments worth considering and ways to test their demand cheaply. Ask for the pr
  loaded: — · offered: — · judge: customer-persona
- **c1-business-12** (business, judge: none) I need to choose between two suppliers: one is cheaper, while the other delivers faster and has fewer defects. Help me compare their total b
  loaded: what-if-oracle, lead-finder, template-comparison · offered: — · judge: —
- **c1-business-15** (business, judge: none) I manage twelve people across three time zones. Help me design a weekly operating rhythm that minimizes meetings while keeping work coordina
  loaded: digest, marketing-monday · offered: — · judge: —
- **c1-business-18** (business, judge: none) I need a launch plan for a bookkeeping service aimed at independent tradespeople, with milestones for the first ninety days. My goal is to v
  loaded: define-goal, onboarding, campaign-plan · offered: — · judge: —
- **c1-business-20** (business, judge: none) I want to identify the biggest assumptions in my business plan before I spend money building the product. Help me separate evidence from bel
  loaded: risk-assessment, doubt-driven-development, what-if-oracle · offered: — · judge: —
- **c1-business-19** (business, judge: none) Help me work out my break-even point. My monthly fixed costs are $8,000, and each sale contributes $40 after variable costs. Calculate the n
  loaded: policy-lookup, deal-slip-scenario · offered: — · judge: —
- **c1-business-26** (business, judge: none) My sales and support teams keep blaming each other for churn. Help me define shared responsibilities and a practical escalation process that
  loaded: customer-escalation, renewal-radar, lead-finder · offered: — · judge: —
- **c1-business-28** (business, judge: helpful) I’m launching a paid newsletter for restaurant owners. Help me estimate its addressable market using clearly stated assumptions, without pre
  loaded: what-if-oracle · offered: — · judge: market-research-reports
- **c1-business-29** (business, judge: none) I want to close an underperforming product line. Help me prepare a decision memo covering customer impact, team implications, and alternativ
  loaded: customer-escalation, data-context-extractor · offered: — · judge: —
- **c1-data-01** (data, judge: helpful) I need my contact list deduplicated by email, keeping the most recently updated entry for each address. Assume email matching ignores surrou
  loaded: — · offered: — · judge: xlsx
- **c1-business-27** (business, judge: none) I need a framework for ranking potential acquisition targets by strategic fit, integration difficulty, and financial attractiveness. Make it
  loaded: crap-score · offered: — · judge: —
- **c1-data-04** (data, judge: helpful) Help me standardize the dates in my spreadsheet without guessing whether ambiguous entries use day-first or month-first formatting. Assume t
  loaded: — · offered: — · judge: xlsx
- **c1-data-03** (data, judge: helpful) I've attached monthly sales data. I want to compare growth across regions and flag unusually large changes. Check the date coverage, sales u
  loaded: — · offered: — · judge: xlsx, explore-data, statistical-analysis--anthropics
- **c1-data-07** (data, judge: helpful) My expense categories are a mess. I want you to suggest a consistent grouping and flag transactions you can't confidently classify. Review t
  loaded: — · offered: — · judge: xlsx
- **c1-data-09** (data, judge: helpful) I have two customer CSVs and want to match records across them, separating confident matches from cases needing review. Inspect the availabl
  loaded: — · offered: — · judge: xlsx
- **c1-data-08** (data, judge: helpful) I need a chart showing how my weekly running distance changed over the last six months. Use the supplied running records and, unless another
  loaded: — · offered: — · judge: create-viz, data-visualization--anthropics, matplotlib
- **c1-data-12** (data, judge: helpful) Help me check this inventory export for negative quantities, missing product codes, and duplicate rows. Use only the supplied export and pre
  loaded: — · offered: — · judge: xlsx, explore-data
- **c1-data-11** (data, judge: none) I’d like a concise executive summary of the supplied quarterly performance table, centered on the three most important findings. Use only th
  loaded: financial-statements, performance-report · offered: — · judge: —
- **c1-data-15** (data, judge: helpful) Please reshape my supplied spreadsheet from one column per month into rows containing customer, month, and revenue. Inspect the headers to i
  loaded: — · offered: — · judge: xlsx
- **c1-data-19** (data, judge: helpful) I have a dataset with missing ages and incomes. I want you to assess the missingness patterns and recommend a treatment before changing any 
  loaded: — · offered: — · judge: exploratory-data-analysis, explore-data, statistical-analysis
- **c1-ml-02** (ml, judge: helpful) I have 800 labeled customer reviews and want help choosing a sensible baseline for sentiment classification. Check the label categories, cla
  loaded: — · offered: — · judge: scikit-learn
- **c1-ml-03** (ml, judge: none) My classifier gets 98% accuracy but misses most fraud cases. I want to understand why that can happen and which metrics should guide my deci
  loaded: cost-analysis · offered: — · judge: —
- **c1-ml-06** (ml, judge: helpful) My validation score seems suspiciously good. Review my preprocessing pipeline for data leakage and determine whether the score reflects perf
  loaded: vulnerability-triage-brocards · offered: — · judge: scikit-learn
- **c1-ml-08** (ml, judge: helpful) I've got unlabeled support tickets. Help me group them into useful topics and judge whether the clusters make sense.

Assume my goal is to i
  loaded: ticket-triage, ticket-deflector · offered: — · judge: scikit-learn, umap-learn, train-sentence-transformers
- **c1-ml-09** (ml, judge: helpful) I want to forecast weekly sales across 40 stores. Design a validation strategy that respects time order and handles stores with little histo
  loaded: what-if-oracle, inventory-planner · offered: — · judge: statsmodels, aeon
- **c1-ml-10** (ml, judge: helpful) My model works offline but performs badly after deployment. Help me investigate changes in input data and prediction quality, and identify t
  loaded: observability-and-instrumentation, test-gap-analysis, deal-slip-scenario · offered: — · judge: investigate-first
- **c1-ml-12** (ml, judge: helpful) I'm fine-tuning a text classifier on uneven class sizes. Help me compare weighted loss, oversampling, and collecting more examples, and deci
  loaded: — · offered: — · judge: experimental-design, statistical-analysis, transformers
- **c1-ml-13** (ml, judge: none) I want to run an ONNX model on a CPU-only service. Help me benchmark latency, memory use, and prediction consistency against the original mo
  loaded: build-perf-baseline, skill-creator, statistical-analysis · offered: — · judge: —
- **c1-science-08** (science, judge: helpful) Help me critically assess a study claiming that coffee improves memory. I want a practical checklist covering sample size and participant se
  loaded: — · offered: — · judge: scientific-critical-thinking
- **c1-devops-04** (devops, judge: helpful) I want my GitHub Actions workflow to test pull requests and deploy to staging only after merges. Check the existing workflow, test commands,
  loaded: azure-validate, csharp-refactoring, debug · offered: — · judge: ci-cd-and-automation, gha-security-review, gh-cli
- **c1-devops-05** (devops, judge: helpful) Help me figure out why my Kubernetes pods keep restarting after yesterday’s release. Start with diagnosis and preserve useful evidence befor
  loaded: — · offered: — · judge: gke-workload-troubleshooting, investigate-first, systematic-debugging
- **c1-devops-06** (devops, judge: helpful) I'd like a practical checklist for safely rotating database credentials across my production services. My goal is to replace the credentials
  loaded: deploy-checklist · offered: — · judge: runbook, change-request
- **c1-devops-08** (devops, judge: none) Can you review my Terraform plan for changes that might interrupt service? Ask me for the plan and any necessary configuration or workload c
  loaded: google-cloud-global-frontend-configuration, gke-service-networking · offered: — · judge: —
- **c1-devops-10** (devops, judge: helpful) I'm new to on-call work. Give me a beginner-friendly checklist for what to check first when an uptime alert fires. Organize it in the order 
  loaded: — · offered: — · judge: incident-response, runbook
- **c1-devops-11** (devops, judge: helpful) Help me stop secrets from appearing in my CI logs. Ask which CI platform I use and review relevant pipeline configuration and redacted log e
  loaded: — · offered: — · judge: ci-cd-and-automation, security-and-hardening, gha-security-review
- **c1-devops-13** (devops, judge: helpful) My staging environment behaves differently from production. Help me compare their configuration without exposing credentials and identify di
  loaded: — · offered: — · judge: investigate-first, systematic-debugging
- **c1-devops-14** (devops, judge: none) I'd like to schedule nightly PostgreSQL backups and verify that I can restore them. Help me turn this into a reliable, repeatable process fo
  loaded: gke-backup-dr · offered: — · judge: —
- **c1-devops-16** (devops, judge: helpful) Help me set useful CPU, memory, and error-rate alerts without waking me for every tiny spike. I want actionable alerts that catch sustained 
  loaded: gke-alert-configuration, agent-platform-alert-configuration, cloud-run-alert-configuration · offered: — · judge: observability-and-instrumentation
- **c1-devops-18** (devops, judge: none) I want my Docker Compose services to recover after a host reboot and retain their persistent data. Review my Compose configuration and host 
  loaded: azure-app-onboard-prereq, differential-review, coordinate-components · offered: — · judge: —
- **c1-security-01** (security, judge: none) Help me pick a strong password I can actually remember. I want a practical way to create a unique, memorable passphrase for one account with
  loaded: interview-me · offered: — · judge: —
- **c1-devops-19** (devops, judge: helpful) Please help me investigate why my deployment pipeline takes twenty minutes when the build itself finishes in three. I want an evidence-based
  loaded: — · offered: — · judge: ci-cd-and-automation, investigate-first
- **c1-security-04** (security, judge: helpful) Review my Express authentication routes for ways someone could bypass login or access another user's account. Start by identifying the route
  loaded: code-testing-agent, protected-vercel-deployments, property-patterns · offered: — · judge: security-review, security-best-practices, security-and-hardening
- **c1-security-06** (security, judge: none) Help me configure SSH on my Ubuntu server so only key-based logins are allowed. First check my Ubuntu and OpenSSH versions, effective SSH co
  loaded: vercel-cli-with-tokens, configure-auth, scaffold-dotnet-test-project · offered: — · judge: —
- **c1-security-05** (security, judge: none) I need a practical security checklist before I launch a small online store that accepts payments through Stripe. Assume I have a small team 
  loaded: ticket-deflector, ticket-triage, fictiv · offered: — · judge: —
- **c1-security-08** (security, judge: helpful) I'm sharing a PDF with a client, and I want to check that redacted text and hidden metadata won't expose confidential information. Assume I 
  loaded: — · offered: — · judge: pdf, pdf--openai
- **c1-security-09** (security, judge: helpful) Help me assess whether my company should allow employees to use personal phones for work email. I want a decision I can explain to leadershi
  loaded: developer-device-platform-basics, brief, source-driven-development · offered: — · judge: risk-assessment, compliance-check
- **c1-security-13** (security, judge: none) I want to check my AWS S3 configuration for buckets that accidentally allow public access. Help me define and carry out a read-only audit wi
  loaded: claude-settings-audit, google-cloud-storage-bucket-architect, hf-cloud-aws-context-discovery · offered: — · judge: —
- **c1-security-14** (security, judge: helpful) Draft a tabletop exercise for my team involving ransomware, unavailable backups, and a suspected customer data leak. Assume a 90-minute, dis
  loaded: — · offered: — · judge: incident-response
- **c1-debug-01** (debug, judge: helpful) My Python script hangs after printing 'connected.' Help me figure out exactly where it's getting stuck. Start by asking for the smallest use
  loaded: — · offered: — · judge: systematic-debugging, investigate-first, diagnosing-bugs
- **c1-debug-02** (debug, judge: helpful) I'm getting duplicate charges from my checkout flow when customers double-click Pay. Find the cause and fix it without breaking retries.

Tr
  loaded: writing-mstest-tests, code-testing-agent, scaffold-dotnet-test-project · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development
- **c1-debug-04** (debug, judge: helpful) I need help diagnosing a React form that clears every field whenever I change the dropdown. Ask for the form component, dropdown change hand
  loaded: — · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch
- **c1-debug-03** (debug, judge: none) My Wi-Fi works on my phone but not my laptop. Walk me through figuring out why, one manageable step at a time. First clarify my laptop's ope
  loaded: build-connector · offered: — · judge: —
- **c1-debug-08** (debug, judge: none) My Docker container exits immediately, but the same app runs locally. Help me find the difference causing it to stop. Ask for the Dockerfile
  loaded: azure-app-onboard-prereq, azure-validate · offered: — · judge: —
- **c1-debug-10** (debug, judge: helpful) My API sometimes returns yesterday’s data after an update. Please trace the cache invalidation path and fix the stale responses. Start with 
  loaded: document-api-endpoint, code-testing-agent, debugging-and-error-recovery · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch, investigate-first
- **c1-debug-13** (debug, judge: helpful) I want to fix a mobile menu that opens correctly but won’t close when I tap outside it or press Escape. Check the menu implementation, its e
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, frontend-ui-engineering
- **c1-everyday-17** (everyday, judge: none) I want a simple system for keeping track of bills without downloading another app. Assume I can use paper or a spreadsheet I already have; r
  loaded: ap-processor · offered: — · judge: —
- **c1-media-01** (media, judge: essential) I need a warmer edit of my portrait, with natural skin tones and less glare on my glasses. Use my original photo as the starting point; if i
  loaded: — · offered: — · judge: image-edit, nano-banana-edit, gpt-image-edit, relight
- **c1-media-05** (media, judge: helpful) I'd like a practical shot list for a 30-second video introducing my neighborhood bakery. Assume a welcoming tone and that I'm filming on a p
  loaded: — · offered: — · judge: storyboard-creation, video-ad-specs
- **c1-media-06** (media, judge: essential) I need accurate captions for my interview recording, delivered as an SRT file with speaker labels and timestamps. Transcribe the speech fait
  loaded: — · offered: — · judge: transcribe, speech-to-text, elevenlabs-stt
- **c1-media-08** (media, judge: essential) I want a mellow instrumental loop for my cooking videos, featuring acoustic guitar and no vocals. Assume a 20–30-second loop unless I specif
  loaded: — · offered: — · judge: ai-music, elevenlabs-music-generation, ai-music-generation, elevenlabs-music, ace-step
- **c1-media-11** (media, judge: helpful) I want my vacation clips turned into a one-minute montage, with gentle transitions and the original ocean sounds clearly audible. Assume the
  loaded: — · offered: — · judge: hyperframes, general-video, hyperframes-audio
- **c1-media-13** (media, judge: helpful) I'd like you to compare my two logo drafts for legibility at small sizes and explain which would work better on packaging. Examine the lette
  loaded: — · offered: — · judge: design-critique, logo-design-guide
- **c1-writing-07** (writing, judge: none) I need a subject line for an overdue invoice reminder. Assume this is a professional reminder to a customer, and keep the tone polite, clear
  loaded: invoice-chase · offered: — · judge: —
- **c1-productivity-07** (productivity, judge: none) Please draft a daily schedule for me as a freelancer working 9–5, with mornings reserved for client work and afternoons for sales and admini
  loaded: daily-briefing · offered: — · judge: —
- **c1-apps-01** (apps, judge: helpful) I want a simple app for tracking books I’ve read. Help me turn that into a small, usable first version. Assume it’s for personal use, with b
  loaded: — · offered: — · judge: lean-build, webapp-testing, frontend-ui-engineering
- **c1-productivity-10** (productivity, judge: none) I have eight hours left this week and need a realistic plan: a report that will take four hours is due Thursday, I need three hours of inter
  loaded: payroll-prep · offered: — · judge: —
- **c1-apps-02** (apps, judge: helpful) Help me build a shared grocery list where my housemates can add items, mark them bought, and see who changed what. Assume we need one househ
  loaded: — · offered: — · judge: lean-build, supabase, webapp-testing, frontend-ui-engineering
- **c1-apps-03** (apps, judge: helpful) I’m making a habit tracker and want encouraging reminder messages that don’t sound judgmental when I miss a day. Write a small set of concis
  loaded: — · offered: — · judge: ux-copy
- **c1-apps-04** (apps, judge: helpful) I need a small web app for splitting trip expenses among friends, including costs shared by only some people. Assume one currency per trip a
  loaded: — · offered: — · judge: lean-build, webapp-testing, property-based-testing
- **c1-apps-06** (apps, judge: helpful) I wanna track my plants and watering dates. Help me make a simple app where I can add a plant, record when I water it, and see its latest wa
  loaded: — · offered: — · judge: lean-build, frontend-ui-engineering, webapp-testing
- **c1-apps-07** (apps, judge: helpful) Please design a booking application for my community workshop, with equipment reservations, member accounts, and a clear way to prevent over
  loaded: — · offered: — · judge: spec-driven-development, write-spec, system-design
- **c1-apps-05** (apps, judge: helpful) My recipe app feels cluttered. Help me decide what belongs on the home screen and what can move into a menu. Start by checking the current s
  loaded: — · offered: — · judge: design-critique, ux-copy
- **c1-apps-08** (apps, judge: helpful) I’m building a family calendar, and I want to find out which features my relatives would actually use before deciding what to build. Write a
  loaded: interview-me · offered: — · judge: user-research
- **c1-apps-10** (apps, judge: helpful) I have a React budgeting app where editing a transaction updates the total twice. Show me how to reproduce and investigate the bug so I can 
  loaded: — · offered: — · judge: diagnosing-bugs, systematic-debugging, debugging-and-error-recovery, investigate-first
- **c1-apps-09** (apps, judge: helpful) Help me create an offline notes app that saves locally and lets me export everything as Markdown. My goal is a simple, dependable app for wr
  loaded: hyperframes-studio, agents-md, obsidian-markdown · offered: — · judge: webapp-testing, frontend-ui-engineering, verification-before-completion
