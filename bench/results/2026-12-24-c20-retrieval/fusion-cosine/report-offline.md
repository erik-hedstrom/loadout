# Sweep: fusion-cosine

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
| usefulLoaded | 23% (10/44), 13–37% | 20% (17/84), 13–30% | 21% (27/128), 15–29% |
| usefulAvailable | 23% (10/44), 13–37% | 20% (17/84), 13–30% | 21% (27/128), 15–29% |
| helpfulLoadedOnEssential | 50% (4/8), 22–78% | 60% (6/10), 31–83% | 56% (10/18), 34–75% |
| missedBetter | not shown | not shown | not shown |
| quietWhenNone | 78% (43/55), 66–87% | 85% (100/117), 78–91% | 83% (143/172), 77–88% |
| loadPrecision | 15% (10/65), 9–26% / 98% (64/65), 92–100% | 22% (22/99), 15–31% / 99% (98/99), 94–100% | 20% (32/164), 14–26% / 99% (162/164), 96–100% |
| unratedLoads | 54 | 76 | 130 |
| misleadingLoads | 0% (0/65), 0–6% | 1% (1/99), 0–6% | 1% (1/164), 0–3% |
| injectPrecision | — / — | — / — | — / — |
| avgLoaded | 0.66 | 0.49 | 0.55 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| web | 24 | 21 | 19% (4/21), 8–40% | 19% (4/21), 8–40% | 100% (3/3), 44–100% | 42% (5/12), 19–68% / 100% (12/12), 76–100% | 0% (0/12), 0–24% | not shown |
| backend | 19 | 12 | 8% (1/12), 1–35% | 8% (1/12), 1–35% | 100% (7/7), 65–100% | 11% (1/9), 2–44% / 100% (9/9), 70–100% | 0% (0/9), 0–30% | not shown |
| integrations | 19 | 7 | 29% (2/7), 8–64% | 29% (2/7), 8–64% | 67% (8/12), 39–86% | 11% (2/18), 3–33% / 100% (18/18), 82–100% | 0% (0/18), 0–18% | not shown |
| documents | 29 | 21 | 24% (5/21), 11–45% | 24% (5/21), 11–45% | 88% (7/8), 53–98% | 33% (5/15), 15–58% / 100% (15/15), 80–100% | 0% (0/15), 0–20% | not shown |
| business | 29 | 4 | 50% (2/4), 15–85% | 50% (2/4), 15–85% | 64% (16/25), 45–80% | 14% (3/21), 5–35% / 95% (20/21), 77–99% | 5% (1/21), 1–23% | not shown |
| data | 19 | 10 | 20% (2/10), 6–51% | 20% (2/10), 6–51% | 78% (7/9), 45–94% | 25% (3/12), 9–53% / 92% (11/12), 65–99% | 0% (0/12), 0–24% | not shown |
| ml | 14 | 7 | 14% (1/7), 3–51% | 14% (1/7), 3–51% | 57% (4/7), 25–84% | 5% (1/20), 1–24% / 100% (20/20), 84–100% | 0% (0/20), 0–16% | not shown |
| science | 10 | 4 | 0% (0/4), 0–49% | 0% (0/4), 0–49% | 83% (5/6), 44–97% | 0% (0/1), 0–79% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| devops | 19 | 11 | 45% (5/11), 21–72% | 45% (5/11), 21–72% | 88% (7/8), 53–98% | 19% (5/27), 8–37% / 100% (27/27), 88–100% | 0% (0/27), 0–12% | not shown |
| security | 14 | 5 | 20% (1/5), 4–62% | 20% (1/5), 4–62% | 78% (7/9), 45–94% | 14% (1/7), 3–51% / 100% (7/7), 65–100% | 0% (0/7), 0–35% | not shown |
| debug | 14 | 8 | 13% (1/8), 2–47% | 13% (1/8), 2–47% | 100% (6/6), 61–100% | 33% (1/3), 6–79% / 100% (3/3), 44–100% | 0% (0/3), 0–56% | not shown |
| everyday | 33 | 0 | — | — | 94% (31/33), 80–98% | 0% (0/4), 0–49% / 100% (4/4), 51–100% | 0% (0/4), 0–49% | not shown |
| media | 14 | 8 | 38% (3/8), 14–69% | 38% (3/8), 14–69% | 100% (6/6), 61–100% | 83% (5/6), 44–97% / 100% (6/6), 61–100% | 0% (0/6), 0–39% | not shown |
| writing | 14 | 0 | — | — | 93% (13/14), 69–99% | 0% (0/3), 0–56% / 100% (3/3), 44–100% | 0% (0/3), 0–56% | not shown |
| productivity | 10 | 0 | — | — | 70% (7/10), 40–89% | 0% (0/6), 0–39% / 100% (6/6), 61–100% | 0% (0/6), 0–39% | not shown |
| apps | 10 | 10 | 0% (0/10), 0–28% | 0% (0/10), 0–28% | — | — / — | — | not shown |
| questions | 9 | 0 | — | — | 100% (9/9), 70–100% | — / — | — | not shown |

## Misses and misleading loads

- **c1-web-02** (web, judge: helpful) I want a simple portfolio site for my photography, with large images and a contact page. Assume the photographs should be the main focus, wi
  loaded: — · offered: — · judge: frontend-design, minimalist-ui, webapp-testing, frontend-ui-engineering
- **c1-web-01** (web, judge: helpful) Help me fix my mobile navbar. I’m assuming this is an existing site, so first check the current implementation and identify what breaks at n
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, accessibility-review, browser-testing-with-devtools
- **c1-web-03** (web, judge: helpful) My checkout loses the shipping address when I go back a step. Find the cause and fix it. I expect an address I’ve entered to remain populate
  loaded: — · offered: — · judge: systematic-debugging, debugging-and-error-recovery, webapp-testing, surgical-patch
- **c1-web-05** (web, judge: helpful) I need an accessible booking form with date selection, clear validation, and keyboard navigation. If this is an existing project, follow its
  loaded: — · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, web-design-guidelines
- **c1-web-07** (web, judge: helpful) I’d like my bakery’s website to show today’s menu, opening hours, and directions without making visitors hunt around. Assume these are the m
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, accessibility-review
- **c1-web-10** (web, judge: helpful) My footer floats halfway up short pages. Fix the page layout so the footer sits at the bottom of the viewport when content is short and foll
  loaded: — · offered: — · judge: webapp-testing, surgical-patch
- **c1-web-12** (web, judge: helpful) Please review my pricing page and suggest ways to make the plan differences easier to understand. Evaluate the current copy, visual hierarch
  loaded: — · offered: — · judge: design-critique, ux-copy, landing-page-design
- **c1-web-13** (web, judge: helpful) I want users to filter my apartment listings by rent, neighborhood, and number of bedrooms without losing their selections when they refresh
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-11** (web, judge: helpful) I need a searchable documentation site with permanent links to individual sections. Check the existing project and documentation sources fir
  loaded: exa-search, search · offered: — · judge: frontend-ui-engineering, webapp-testing, documentation
- **c1-web-14** (web, judge: helpful) Help me write a friendly message for my site’s 404 page. I want visitors to understand that the page could not be found and have a clear way
  loaded: — · offered: — · judge: ux-copy
- **c1-web-16** (web, judge: helpful) I’d like a browser-based timer that keeps accurate time when I switch tabs and lets me name each session. Assume I mean an elapsed-time stop
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-17** (web, judge: helpful) I need to add Spanish to my existing website, including navigation, error messages, and language-specific URLs. Review the current framework
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-18** (web, judge: helpful) My blog posts look cramped. Improve the typography and spacing while keeping the site's existing visual identity. Review the article layout 
  loaded: — · offered: — · judge: frontend-design, webapp-testing, accessibility-review
- **c1-web-19** (web, judge: helpful) I want a Playwright test covering signup, email verification, and the first successful login using test accounts. Review the existing authen
  loaded: — · offered: — · judge: webapp-testing, playwright
- **c1-web-15** (web, judge: helpful) My Safari users can’t dismiss the signup modal. Reproduce the issue and repair the interaction. Inspect the modal implementation and its dis
  loaded: — · offered: — · judge: systematic-debugging, browser-testing-with-devtools, webapp-testing, accessibility-review
- **c1-web-23** (web, judge: helpful) My website's search results show outdated page titles. Investigate the metadata and indexing setup to identify the cause. First establish wh
  loaded: — · offered: — · judge: seo-audit, seo-ai-visibility, investigate-first
- **c1-web-22** (web, judge: helpful) I want customers to upload a CSV in their browser, preview the rows, and correct validation errors before submitting. Review the existing su
  loaded: — · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, api-and-interface-design
- **c1-backend-02** (backend, judge: helpful) Help me build an endpoint that accepts a CSV upload, validates each row, and returns errors with row numbers. First check the existing backe
  loaded: — · offered: — · judge: api-and-interface-design, test-driven-development--addyosmani
- **c1-backend-04** (backend, judge: helpful) My login endpoint keeps returning 401 after a successful password check. Help me trace where authentication fails. Inspect the endpoint and 
  loaded: — · offered: — · judge: systematic-debugging, debugging-and-error-recovery, diagnosing-bugs
- **c1-backend-05** (backend, judge: helpful) I’d like a background job that emails customers when their invoices become overdue, without sending duplicate reminders. Check the existing 
  loaded: invoice-chase, ap-processor, plan-payroll · offered: — · judge: supabase-postgres-best-practices, test-driven-development--addyosmani
- **c1-backend-10** (backend, judge: helpful) Please help me design pagination for an activity feed where new records arrive while users browse. My goal is predictable browsing without d
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-backend-11** (backend, judge: helpful) My Node.js server's memory usage climbs all day. Help me investigate whether requests or background tasks are leaking memory.

Check the run
  loaded: gke-ai-troubleshooting-tpu-metrics-monitoring · offered: — · judge: diagnosing-bugs, investigate-first, systematic-debugging
- **c1-backend-12** (backend, judge: helpful) I want password reset links that expire after 30 minutes and can only be used once. Check my existing authentication, database, and email de
  loaded: azure-compliance · offered: — · judge: security-and-hardening
- **c1-backend-15** (backend, judge: helpful) I'd like to compare REST and GraphQL for a small inventory application I'm planning. Help me choose an approach that fits the application's 
  loaded: labarchive-integration, inventory-planner, benchling-integration · offered: — · judge: api-and-interface-design, architecture
- **c1-backend-16** (backend, judge: helpful) I need a migration that adds customer email uniqueness, with a plan for handling existing duplicate addresses. Check my database engine, cus
  loaded: — · offered: — · judge: migration, supabase-postgres-best-practices, deprecation-and-migration
- **c1-backend-17** (backend, judge: helpful) My file download endpoint lets users guess other people's document IDs. Help me fix this so files are served only after the authenticated us
  loaded: — · offered: — · judge: security-review, django-access-review, security-and-hardening, test-driven-development--addyosmani
- **c1-backend-19** (backend, judge: helpful) Help me write integration tests for an order endpoint that reserves stock, records payment status, and rolls back when inventory is insuffic
  loaded: — · offered: — · judge: testing-strategy, code-testing-agent
- **c1-integrations-01** (integrations, judge: none) I want my Google Calendar events to show up in Outlook. Assume I want ongoing, one-way visibility in Outlook, with Google Calendar remaining
  loaded: schedule-meeting · offered: — · judge: —
- **c1-integrations-02** (integrations, judge: helpful) Help me turn this contacts CSV into a clean import file for HubSpot, keeping phone numbers and removing duplicate email addresses.

Inspect 
  loaded: — · offered: — · judge: xlsx
- **c1-backend-18** (backend, judge: helpful) I want consistent JSON error responses across my FastAPI routes, including validation failures and unexpected exceptions.

Inspect the exist
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-integrations-05** (integrations, judge: none) I want new GitHub issues posted in our Slack project channel. Assume I want a notification when an issue is opened, with its title, reposito
  loaded: gh-review-requests, gh-address-comments, pr-link-issue · offered: — · judge: —
- **c1-integrations-06** (integrations, judge: none) Help me draft an email asking our vendor for API documentation and sandbox access so I can evaluate and plan an integration. Assume I want a
  loaded: draft-outreach, draft-offer, outreach-composer · offered: — · judge: —
- **c1-integrations-08** (integrations, judge: helpful) I’ve got two customer spreadsheets, and I need help deciding which columns should match before I combine them. Ask me for the column headers
  loaded: — · offered: — · judge: xlsx, explore-data
- **c1-integrations-09** (integrations, judge: none) I want Stripe payment failures to create Zendesk tickets, with the customer email and invoice link included. Help me define and implement th
  loaded: ticket-deflector, invoice-chase, ticket-triage · offered: — · judge: —
- **c1-integrations-12** (integrations, judge: helpful) I need help designing a nightly sync from PostgreSQL to BigQuery that handles both updated rows and deleted records. I want a design I can i
  loaded: supabase-postgres-best-practices, bigquery-observability, dbt-sf-to-bq-translator · offered: — · judge: bigquery-basics, bigquery-optimization
- **c1-integrations-16** (integrations, judge: helpful) Help me troubleshoot why Salesforce updates reach our billing system several hours late, using the logs I’ve pasted below. Trace the availab
  loaded: — · offered: — · judge: investigate-first
- **c1-integrations-14** (integrations, judge: helpful) I’m connecting two internal services and need a clear JSON payload contract for sending employee onboarding details between them. Help me de
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-documents-02** (documents, judge: helpful) I need a one-page project brief for replacing our customer support portal, covering goals, scope, risks, and success measures. Write it for 
  loaded: campaign-plan, brief · offered: — · judge: write-spec, doc-coauthoring
- **c1-documents-03** (documents, judge: essential) Please convert my attached Word document to PDF, preserving its layout and clickable links. Keep the page size, margins, fonts, headings, ta
  loaded: — · offered: — · judge: docx, pdf, pdf--openai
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
  loaded: — · offered: — · judge: pdf, contract-review
- **c1-documents-17** (documents, judge: helpful) I’m applying for a research grant. Draft a budget justification using the expenses and project description I’ve provided. Explain how each e
  loaded: — · offered: — · judge: research-grants
- **c1-documents-16** (documents, judge: helpful) Can you combine my five onboarding documents into one coherent handbook and remove repeated information? Assume the handbook is for new star
  loaded: — · offered: — · judge: docx
- **c1-documents-18** (documents, judge: essential) Fix the weird spacing in my resume so it looks consistent and professional. Check spacing between headings, paragraphs, bullet points, dates
  loaded: — · offered: — · judge: docx
- **c1-documents-20** (documents, judge: none) Please turn my interview transcript into a readable Q&A, removing filler words without changing what either speaker meant. Keep the original
  loaded: discernment-nudge, interview-me · offered: — · judge: —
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
- **c1-business-03** (business, judge: none) I need a one-page business case for hiring a customer success manager at our 30-person software company. Assume the audience is our leadersh
  loaded: case-study-writing · offered: — · judge: —
- **c1-business-06** (business, judge: helpful) I want to understand who might buy a subscription service that delivers replacement air filters to homeowners. Assume I mean home HVAC filte
  loaded: — · offered: — · judge: customer-persona, market-research-reports
- **c1-business-09** (business, judge: helpful) I sell handmade furniture online. Help me identify customer segments worth considering and ways to test their demand cheaply. Ask for the pr
  loaded: — · offered: — · judge: customer-persona
- **c1-business-14** (business, judge: none) Help me draft a respectful message explaining why my team is postponing a project. I want to communicate the decision clearly, acknowledge i
  loaded: compose-outreach, draft-offer, draft-content · offered: — · judge: —
- **c1-business-18** (business, judge: none) I need a launch plan for a bookkeeping service aimed at independent tradespeople, with milestones for the first ninety days. My goal is to v
  loaded: onboarding, sprint-planning · offered: — · judge: —
- **c1-business-21** (business, judge: none) I'm preparing a board update. Help me organize it around performance, risks, decisions needed, and next quarter's priorities. Assume I need 
  loaded: performance-report, account-plan, meeting-briefing · offered: — · judge: —
- **c1-business-22** (business, judge: none) I run an agency with uneven workloads. Help me decide when to hire employees versus use freelancers, balancing cost, delivery quality, flexi
  loaded: cost-estimation, hiring-screener, cost-optimization · offered: — · judge: —
- **c1-business-23** (business, judge: none) I need exactly five customer interview questions to learn why small retailers abandon inventory software. Assume I’m interviewing owners or 
  loaded: interview-me · offered: — · judge: — · misleading: interview-me
- **c1-business-25** (business, judge: none) I want to assess whether my company should centralize purchasing or let each branch choose its own vendors. Help me compare those options an
  loaded: vendor-review · offered: — · judge: —
- **c1-business-26** (business, judge: none) My sales and support teams keep blaming each other for churn. Help me define shared responsibilities and a practical escalation process that
  loaded: customer-escalation · offered: — · judge: —
- **c1-business-29** (business, judge: none) I want to close an underperforming product line. Help me prepare a decision memo covering customer impact, team implications, and alternativ
  loaded: close-plan, month-end-prep · offered: — · judge: —
- **c1-data-01** (data, judge: helpful) I need my contact list deduplicated by email, keeping the most recently updated entry for each address. Assume email matching ignores surrou
  loaded: — · offered: — · judge: xlsx
- **c1-data-02** (data, judge: none) I want my messy meeting notes turned into a clear table of decisions, owners, and deadlines. Extract confirmed decisions and their associate
  loaded: meeting-briefing, schedule-meeting · offered: — · judge: —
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
  loaded: item-management · offered: — · judge: xlsx, explore-data
- **c1-data-11** (data, judge: none) I’d like a concise executive summary of the supplied quarterly performance table, centered on the three most important findings. Use only th
  loaded: performance-report, metrics-review · offered: — · judge: —
- **c1-data-15** (data, judge: helpful) Please reshape my supplied spreadsheet from one column per month into rows containing customer, month, and revenue. Inspect the headers to i
  loaded: month-end-prep, close-month · offered: — · judge: xlsx
- **c1-ml-02** (ml, judge: helpful) I have 800 labeled customer reviews and want help choosing a sensible baseline for sentiment classification. Check the label categories, cla
  loaded: — · offered: — · judge: scikit-learn
- **c1-ml-04** (ml, judge: none) I want a PyTorch training loop for image classification with early stopping and checkpoints I can resume. Assume single-label multiclass cla
  loaded: run-train, skill-improver · offered: — · judge: —
- **c1-ml-06** (ml, judge: helpful) My validation score seems suspiciously good. Review my preprocessing pipeline for data leakage and determine whether the score reflects perf
  loaded: scikit-survival, pipeline-review, validate-data · offered: — · judge: scikit-learn
- **c1-ml-08** (ml, judge: helpful) I've got unlabeled support tickets. Help me group them into useful topics and judge whether the clusters make sense.

Assume my goal is to i
  loaded: ticket-triage · offered: — · judge: scikit-learn, umap-learn, train-sentence-transformers
- **c1-ml-09** (ml, judge: helpful) I want to forecast weekly sales across 40 stores. Design a validation strategy that respects time order and handles stores with little histo
  loaded: inventory-planner, restock · offered: — · judge: statsmodels, aeon
- **c1-ml-10** (ml, judge: helpful) My model works offline but performs badly after deployment. Help me investigate changes in input data and prediction quality, and identify t
  loaded: test-gap-analysis, statistical-analysis, deal-slip-scenario · offered: — · judge: investigate-first
- **c1-ml-12** (ml, judge: helpful) I'm fine-tuning a text classifier on uneven class sizes. Help me compare weighted loss, oversampling, and collecting more examples, and deci
  loaded: — · offered: — · judge: experimental-design, statistical-analysis, transformers
- **c1-ml-13** (ml, judge: none) I want to run an ONNX model on a CPU-only service. Help me benchmark latency, memory use, and prediction consistency against the original mo
  loaded: build-perf-baseline, huggingface-best, technology-selection · offered: — · judge: —
- **c1-ml-14** (ml, judge: none) I’m building recommendations from purchase history. Propose a simple baseline and an evaluation plan that avoids using future purchases. Ass
  loaded: lead-finder, inventory-planner, huggingface-best · offered: — · judge: —
- **c1-science-02** (science, judge: helpful) Help me design a fair experiment to test whether light color affects bean seedling growth, using materials I can get at a hardware store. As
  loaded: — · offered: — · judge: experimental-design
- **c1-science-03** (science, judge: none) I want to understand what a small p-value tells me and why it doesn’t prove a scientific hypothesis. Explain this in plain English, assuming
  loaded: statistical-analysis · offered: — · judge: —
- **c1-science-06** (science, judge: helpful) I’m planning a yeast fermentation experiment. Help me choose temperature ranges, controls, and measurements that would make the results inte
  loaded: — · offered: — · judge: experimental-design
- **c1-science-08** (science, judge: helpful) Help me critically assess a study claiming that coffee improves memory. I want a practical checklist covering sample size and participant se
  loaded: — · offered: — · judge: scientific-critical-thinking
- **c1-science-10** (science, judge: helpful) I need to distinguish technical replicates from biological replicates before planning a cell culture experiment. Explain each in plain langu
  loaded: — · offered: — · judge: experimental-design, statistical-power, statistical-analysis
- **c1-devops-04** (devops, judge: helpful) I want my GitHub Actions workflow to test pull requests and deploy to staging only after merges. Check the existing workflow, test commands,
  loaded: azure-validate, yeet, azure-app-onboard-prereq · offered: — · judge: ci-cd-and-automation, gha-security-review, gh-cli
- **c1-devops-06** (devops, judge: helpful) I'd like a practical checklist for safely rotating database credentials across my production services. My goal is to replace the credentials
  loaded: deploy-checklist, vendor-check · offered: — · judge: runbook, change-request
- **c1-devops-08** (devops, judge: none) Can you review my Terraform plan for changes that might interrupt service? Ask me for the plan and any necessary configuration or workload c
  loaded: code-review--anthropics, azure-deploy, gke-productionize · offered: — · judge: —
- **c1-devops-11** (devops, judge: helpful) Help me stop secrets from appearing in my CI logs. Ask which CI platform I use and review relevant pipeline configuration and redacted log e
  loaded: secret-serialization, cloud-logging-configuration-basics · offered: — · judge: ci-cd-and-automation, security-and-hardening, gha-security-review
- **c1-devops-13** (devops, judge: helpful) My staging environment behaves differently from production. Help me compare their configuration without exposing credentials and identify di
  loaded: platform-detection · offered: — · judge: investigate-first, systematic-debugging
- **c1-devops-16** (devops, judge: helpful) Help me set useful CPU, memory, and error-rate alerts without waking me for every tiny spike. I want actionable alerts that catch sustained 
  loaded: gke-alert-configuration, cloud-run-alert-configuration, agent-platform-alert-configuration · offered: — · judge: observability-and-instrumentation
- **c1-devops-19** (devops, judge: helpful) Please help me investigate why my deployment pipeline takes twenty minutes when the build itself finishes in three. I want an evidence-based
  loaded: — · offered: — · judge: ci-cd-and-automation, investigate-first
- **c1-security-04** (security, judge: helpful) Review my Express authentication routes for ways someone could bypass login or access another user's account. Start by identifying the route
  loaded: — · offered: — · judge: security-review, security-best-practices, security-and-hardening
- **c1-security-05** (security, judge: none) I need a practical security checklist before I launch a small online store that accepts payments through Stripe. Assume I have a small team 
  loaded: deploy-checklist, signature-request · offered: — · judge: —
- **c1-security-07** (security, judge: none) I want to remove API keys accidentally committed to my Git repository and understand which credentials I need to rotate. Treat the committed
  loaded: git-workflow-and-versioning, secret-serialization · offered: — · judge: —
- **c1-security-08** (security, judge: helpful) I'm sharing a PDF with a client, and I want to check that redacted text and hidden metadata won't expose confidential information. Assume I 
  loaded: — · offered: — · judge: pdf, pdf--openai
- **c1-security-09** (security, judge: helpful) Help me assess whether my company should allow employees to use personal phones for work email. I want a decision I can explain to leadershi
  loaded: — · offered: — · judge: risk-assessment, compliance-check
- **c1-security-14** (security, judge: helpful) Draft a tabletop exercise for my team involving ransomware, unavailable backups, and a suspected customer data leak. Assume a 90-minute, dis
  loaded: discernment-nudge, business-pulse · offered: — · judge: incident-response
- **c1-debug-01** (debug, judge: helpful) My Python script hangs after printing 'connected.' Help me figure out exactly where it's getting stuck. Start by asking for the smallest use
  loaded: — · offered: — · judge: systematic-debugging, investigate-first, diagnosing-bugs
- **c1-debug-02** (debug, judge: helpful) I'm getting duplicate charges from my checkout flow when customers double-click Pay. Find the cause and fix it without breaking retries.

Tr
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development
- **c1-debug-04** (debug, judge: helpful) I need help diagnosing a React form that clears every field whenever I change the dropdown. Ask for the form component, dropdown change hand
  loaded: — · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch
- **c1-debug-05** (debug, judge: helpful) My tests pass individually but fail when run together. I want you to identify the shared state causing the failures and fix the root cause. 
  loaded: — · offered: — · judge: systematic-debugging, test-anti-patterns, diagnosing-bugs, surgical-patch
- **c1-debug-07** (debug, judge: helpful) I’d like you to investigate why our nightly CSV import silently skips rows containing accented names and fix it with a regression test. Trac
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development, diagnosing-bugs
- **c1-debug-10** (debug, judge: helpful) My API sometimes returns yesterday’s data after an update. Please trace the cache invalidation path and fix the stale responses. Start with 
  loaded: — · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch, investigate-first
- **c1-debug-13** (debug, judge: helpful) I want to fix a mobile menu that opens correctly but won’t close when I tap outside it or press Escape. Check the menu implementation, its e
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, frontend-ui-engineering
- **c1-everyday-10** (everyday, judge: none) Help me write a return request for shoes that arrived in the wrong size. I want a short, polite but firm message I can send to the seller. E
  loaded: ticket-deflector, inventory-planner · offered: — · judge: —
- **c1-everyday-17** (everyday, judge: none) I want a simple system for keeping track of bills without downloading another app. Assume I can use paper or a spreadsheet I already have; r
  loaded: ap-processor, pay-the-bills · offered: — · judge: —
- **c1-media-01** (media, judge: essential) I need a warmer edit of my portrait, with natural skin tones and less glare on my glasses. Use my original photo as the starting point; if i
  loaded: — · offered: — · judge: image-edit, nano-banana-edit, gpt-image-edit, relight
- **c1-media-05** (media, judge: helpful) I'd like a practical shot list for a 30-second video introducing my neighborhood bakery. Assume a welcoming tone and that I'm filming on a p
  loaded: — · offered: — · judge: storyboard-creation, video-ad-specs
- **c1-media-08** (media, judge: essential) I want a mellow instrumental loop for my cooking videos, featuring acoustic guitar and no vocals. Assume a 20–30-second loop unless I specif
  loaded: — · offered: — · judge: ai-music, elevenlabs-music-generation, ai-music-generation, elevenlabs-music, ace-step
- **c1-media-11** (media, judge: helpful) I want my vacation clips turned into a one-minute montage, with gentle transitions and the original ocean sounds clearly audible. Assume the
  loaded: — · offered: — · judge: hyperframes, general-video, hyperframes-audio
- **c1-media-13** (media, judge: helpful) I'd like you to compare my two logo drafts for legibility at small sizes and explain which would work better on packaging. Examine the lette
  loaded: — · offered: — · judge: design-critique, logo-design-guide
- **c1-writing-07** (writing, judge: none) I need a subject line for an overdue invoice reminder. Assume this is a professional reminder to a customer, and keep the tone polite, clear
  loaded: invoice-chase, ap-processor, inbox-sweep · offered: — · judge: —
- **c1-productivity-02** (productivity, judge: none) I have a proposal due Friday, overdue invoices, and six unread client emails. Help me decide what to tackle first today and turn that decisi
  loaded: inbox-manager, ap-processor, invoice-chase · offered: — · judge: —
- **c1-productivity-04** (productivity, judge: none) My meetings run from 10 a.m. to 3 p.m. tomorrow. Help me fit in two hours of writing, lunch, and a school pickup at 4:30 p.m. Treat the meet
  loaded: schedule-meeting, daily-briefing · offered: — · judge: —
- **c1-productivity-07** (productivity, judge: none) Please draft a daily schedule for me as a freelancer working 9–5, with mornings reserved for client work and afternoons for sales and admini
  loaded: daily-briefing · offered: — · judge: —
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
  loaded: — · offered: — · judge: spec-driven-development, write-spec, system-design
- **c1-apps-05** (apps, judge: helpful) My recipe app feels cluttered. Help me decide what belongs on the home screen and what can move into a menu. Start by checking the current s
  loaded: — · offered: — · judge: design-critique, ux-copy
- **c1-apps-08** (apps, judge: helpful) I’m building a family calendar, and I want to find out which features my relatives would actually use before deciding what to build. Write a
  loaded: — · offered: — · judge: user-research
- **c1-apps-10** (apps, judge: helpful) I have a React budgeting app where editing a transaction updates the total twice. Show me how to reproduce and investigate the bug so I can 
  loaded: — · offered: — · judge: diagnosing-bugs, systematic-debugging, debugging-and-error-recovery, investigate-first
- **c1-apps-09** (apps, judge: helpful) Help me create an offline notes app that saves locally and lets me export everything as Markdown. My goal is a simple, dependable app for wr
  loaded: — · offered: — · judge: webapp-testing, frontend-ui-engineering, verification-before-completion
