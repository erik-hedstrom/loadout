# Sweep: embeddings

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
| usefulLoaded | 25% (11/44), 15–39% | 19% (16/84), 12–29% | 21% (27/128), 15–29% |
| usefulAvailable | 25% (11/44), 15–39% | 19% (16/84), 12–29% | 21% (27/128), 15–29% |
| helpfulLoadedOnEssential | 38% (3/8), 14–69% | 40% (4/10), 17–69% | 39% (7/18), 20–61% |
| missedBetter | not shown | not shown | not shown |
| quietWhenNone | 78% (43/55), 66–87% | 83% (97/117), 75–89% | 81% (140/172), 75–87% |
| loadPrecision | 18% (12/65), 11–30% / 100% (65/65), 94–100% | 17% (19/113), 11–25% / 97% (110/113), 92–99% | 17% (31/178), 13–24% / 98% (175/178), 95–99% |
| unratedLoads | 53 | 91 | 144 |
| misleadingLoads | 0% (0/65), 0–6% | 1% (1/113), 0–5% | 1% (1/178), 0–3% |
| injectPrecision | — / — | — / — | — / — |
| avgLoaded | 0.66 | 0.56 | 0.59 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| web | 24 | 21 | 33% (7/21), 17–55% | 33% (7/21), 17–55% | 100% (3/3), 44–100% | 47% (8/17), 26–69% / 100% (17/17), 82–100% | 0% (0/17), 0–18% | not shown |
| backend | 19 | 12 | 8% (1/12), 1–35% | 8% (1/12), 1–35% | 86% (6/7), 49–97% | 8% (1/12), 1–35% / 100% (12/12), 76–100% | 0% (0/12), 0–24% | not shown |
| integrations | 19 | 7 | 43% (3/7), 16–75% | 43% (3/7), 16–75% | 58% (7/12), 32–81% | 17% (3/18), 6–39% / 100% (18/18), 82–100% | 0% (0/18), 0–18% | not shown |
| documents | 29 | 21 | 19% (4/21), 8–40% | 19% (4/21), 8–40% | 63% (5/8), 31–86% | 19% (4/21), 8–40% / 100% (21/21), 85–100% | 0% (0/21), 0–15% | not shown |
| business | 29 | 4 | 25% (1/4), 5–70% | 25% (1/4), 5–70% | 64% (16/25), 45–80% | 4% (1/23), 1–21% / 87% (20/23), 68–95% | 4% (1/23), 1–21% | not shown |
| data | 19 | 10 | 10% (1/10), 2–40% | 10% (1/10), 2–40% | 78% (7/9), 45–94% | 13% (1/8), 2–47% / 100% (8/8), 68–100% | 0% (0/8), 0–32% | not shown |
| ml | 14 | 7 | 29% (2/7), 8–64% | 29% (2/7), 8–64% | 57% (4/7), 25–84% | 8% (2/24), 2–26% / 100% (24/24), 86–100% | 0% (0/24), 0–14% | not shown |
| science | 10 | 4 | 0% (0/4), 0–49% | 0% (0/4), 0–49% | 100% (6/6), 61–100% | — / — | — | not shown |
| devops | 19 | 11 | 36% (4/11), 15–65% | 36% (4/11), 15–65% | 88% (7/8), 53–98% | 20% (5/25), 9–39% / 100% (25/25), 87–100% | 0% (0/25), 0–13% | not shown |
| security | 14 | 5 | 40% (2/5), 12–77% | 40% (2/5), 12–77% | 78% (7/9), 45–94% | 17% (2/12), 5–45% / 100% (12/12), 76–100% | 0% (0/12), 0–24% | not shown |
| debug | 14 | 8 | 0% (0/8), 0–32% | 0% (0/8), 0–32% | 100% (6/6), 61–100% | — / — | — | not shown |
| everyday | 33 | 0 | — | — | 97% (32/33), 85–99% | 0% (0/2), 0–66% / 100% (2/2), 34–100% | 0% (0/2), 0–66% | not shown |
| media | 14 | 8 | 25% (2/8), 7–59% | 25% (2/8), 7–59% | 100% (6/6), 61–100% | 100% (4/4), 51–100% / 100% (4/4), 51–100% | 0% (0/4), 0–49% | not shown |
| writing | 14 | 0 | — | — | 86% (12/14), 60–96% | 0% (0/3), 0–56% / 100% (3/3), 44–100% | 0% (0/3), 0–56% | not shown |
| productivity | 10 | 0 | — | — | 70% (7/10), 40–89% | 0% (0/8), 0–32% / 100% (8/8), 68–100% | 0% (0/8), 0–32% | not shown |
| apps | 10 | 10 | 0% (0/10), 0–28% | 0% (0/10), 0–28% | — | 0% (0/1), 0–79% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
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
- **c1-web-13** (web, judge: helpful) I want users to filter my apartment listings by rent, neighborhood, and number of bedrooms without losing their selections when they refresh
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-14** (web, judge: helpful) Help me write a friendly message for my site’s 404 page. I want visitors to understand that the page could not be found and have a clear way
  loaded: — · offered: — · judge: ux-copy
- **c1-web-16** (web, judge: helpful) I’d like a browser-based timer that keeps accurate time when I switch tabs and lets me name each session. Assume I mean an elapsed-time stop
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-17** (web, judge: helpful) I need to add Spanish to my existing website, including navigation, error messages, and language-specific URLs. Review the current framework
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-18** (web, judge: helpful) My blog posts look cramped. Improve the typography and spacing while keeping the site's existing visual identity. Review the article layout 
  loaded: — · offered: — · judge: frontend-design, webapp-testing, accessibility-review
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
  loaded: invoice-chase, ap-processor · offered: — · judge: supabase-postgres-best-practices, test-driven-development--addyosmani
- **c1-backend-10** (backend, judge: helpful) Please help me design pagination for an activity feed where new records arrive while users browse. My goal is predictable browsing without d
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-backend-11** (backend, judge: helpful) My Node.js server's memory usage climbs all day. Help me investigate whether requests or background tasks are leaking memory.

Check the run
  loaded: — · offered: — · judge: diagnosing-bugs, investigate-first, systematic-debugging
- **c1-backend-12** (backend, judge: helpful) I want password reset links that expire after 30 minutes and can only be used once. Check my existing authentication, database, and email de
  loaded: — · offered: — · judge: security-and-hardening
- **c1-backend-14** (backend, judge: none) I need my API to shut down gracefully, finish active requests, and close database connections. Check my runtime, server framework, database 
  loaded: thread-abort-migration, azure-compliance · offered: — · judge: —
- **c1-backend-15** (backend, judge: helpful) I'd like to compare REST and GraphQL for a small inventory application I'm planning. Help me choose an approach that fits the application's 
  loaded: labarchive-integration, bigquery-observability, restock · offered: — · judge: api-and-interface-design, architecture
- **c1-backend-16** (backend, judge: helpful) I need a migration that adds customer email uniqueness, with a plan for handling existing duplicate addresses. Check my database engine, cus
  loaded: — · offered: — · judge: migration, supabase-postgres-best-practices, deprecation-and-migration
- **c1-backend-17** (backend, judge: helpful) My file download endpoint lets users guess other people's document IDs. Help me fix this so files are served only after the authenticated us
  loaded: — · offered: — · judge: security-review, django-access-review, security-and-hardening, test-driven-development--addyosmani
- **c1-backend-19** (backend, judge: helpful) Help me write integration tests for an order endpoint that reserves stock, records payment status, and rolls back when inventory is insuffic
  loaded: restock, labarchive-integration, ticket-deflector · offered: — · judge: testing-strategy, code-testing-agent
- **c1-integrations-01** (integrations, judge: none) I want my Google Calendar events to show up in Outlook. Assume I want ongoing, one-way visibility in Outlook, with Google Calendar remaining
  loaded: schedule-meeting · offered: — · judge: —
- **c1-integrations-02** (integrations, judge: helpful) Help me turn this contacts CSV into a clean import file for HubSpot, keeping phone numbers and removing duplicate email addresses.

Inspect 
  loaded: — · offered: — · judge: xlsx
- **c1-backend-18** (backend, judge: helpful) I want consistent JSON error responses across my FastAPI routes, including validation failures and unexpected exceptions.

Inspect the exist
  loaded: dotnet-webapi · offered: — · judge: api-and-interface-design
- **c1-integrations-04** (integrations, judge: none) I'm trying to send Shopify orders to our warehouse API, but failed requests keep creating duplicate shipments. Help me fix the retry logic s
  loaded: restock, inventory-planner · offered: — · judge: —
- **c1-integrations-05** (integrations, judge: none) I want new GitHub issues posted in our Slack project channel. Assume I want a notification when an issue is opened, with its title, reposito
  loaded: gh-review-requests, slack, pr-to-video · offered: — · judge: —
- **c1-integrations-06** (integrations, judge: none) Help me draft an email asking our vendor for API documentation and sandbox access so I can evaluate and plan an integration. Assume I want a
  loaded: draft-outreach, job-post-builder, outreach-composer · offered: — · judge: —
- **c1-integrations-08** (integrations, judge: helpful) I’ve got two customer spreadsheets, and I need help deciding which columns should match before I combine them. Ask me for the column headers
  loaded: — · offered: — · judge: xlsx, explore-data
- **c1-integrations-09** (integrations, judge: none) I want Stripe payment failures to create Zendesk tickets, with the customer email and invoice link included. Help me define and implement th
  loaded: ticket-deflector · offered: — · judge: —
- **c1-integrations-16** (integrations, judge: helpful) Help me troubleshoot why Salesforce updates reach our billing system several hours late, using the logs I’ve pasted below. Trace the availab
  loaded: — · offered: — · judge: investigate-first
- **c1-integrations-14** (integrations, judge: helpful) I’m connecting two internal services and need a clear JSON payload contract for sending employee onboarding details between them. Help me de
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-documents-02** (documents, judge: helpful) I need a one-page project brief for replacing our customer support portal, covering goals, scope, risks, and success measures. Write it for 
  loaded: — · offered: — · judge: write-spec, doc-coauthoring
- **c1-documents-03** (documents, judge: essential) Please convert my attached Word document to PDF, preserving its layout and clickable links. Keep the page size, margins, fonts, headings, ta
  loaded: — · offered: — · judge: docx, pdf, pdf--openai
- **c1-documents-01** (documents, judge: none) Can you tidy up my meeting notes and pull out the decisions? Use the notes I provide, preserving their meaning while removing repetition and
  loaded: meeting-briefing, call-prep--anthropics, brief · offered: — · judge: —
- **c1-documents-04** (documents, judge: helpful) I don't understand this insurance letter. Please explain in plain language what it means, what I need to do, and by when. Start with a short
  loaded: — · offered: — · judge: pdf
- **c1-documents-07** (documents, judge: helpful) I'd like a reusable invoice template for my freelance translation work, with clear fields for payment details and due dates. Include placeho
  loaded: invoice-chase, tax-season-organizer, journal-entry · offered: — · judge: xlsx, docx
- **c1-documents-06** (documents, judge: helpful) I have three versions of a policy document. Please compare all three and list every substantive change with its section number. Establish th
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-09** (documents, judge: helpful) I need this report shortened to two pages without losing its findings or recommendations. Preserve the meaning, key evidence, important qual
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-12** (documents, judge: essential) Please proofread my attached dissertation chapter for grammar and punctuation, preserving technical terminology and marking your changes. Ke
  loaded: — · offered: — · judge: docx
- **c1-documents-11** (documents, judge: essential) My PDF has blank pages scattered throughout. Remove those pages and return a cleaned PDF with every remaining page in its original order. I 
  loaded: — · offered: — · judge: pdf, pdf--openai
- **c1-documents-13** (documents, judge: helpful) I want a plain-English summary of this lease, especially the fees, renewal terms, and responsibilities. Use only the lease’s contents and id
  loaded: — · offered: — · judge: pdf, contract-review
- **c1-documents-14** (documents, judge: none) Put my rough instructions into a clear, practical checklist that I can follow from start to finish. Preserve every requirement, warning, dea
  loaded: deploy-checklist, signature-request, goal-prompt · offered: — · judge: —
- **c1-documents-16** (documents, judge: helpful) Can you combine my five onboarding documents into one coherent handbook and remove repeated information? Assume the handbook is for new star
  loaded: — · offered: — · judge: docx
- **c1-documents-18** (documents, judge: essential) Fix the weird spacing in my resume so it looks consistent and professional. Check spacing between headings, paragraphs, bullet points, dates
  loaded: — · offered: — · judge: docx
- **c1-documents-19** (documents, judge: essential) I need the tables from my PDF exported to CSV, with one file per table and the original column headers retained. Extract every table in docu
  loaded: — · offered: — · judge: pdf, pdf--openai, liteparse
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
  loaded: venue-templates · offered: — · judge: pdf, docx, pdf--openai
- **c1-business-06** (business, judge: helpful) I want to understand who might buy a subscription service that delivers replacement air filters to homeowners. Assume I mean home HVAC filte
  loaded: — · offered: — · judge: customer-persona, market-research-reports
- **c1-business-09** (business, judge: helpful) I sell handmade furniture online. Help me identify customer segments worth considering and ways to test their demand cheaply. Ask for the pr
  loaded: — · offered: — · judge: customer-persona
- **c1-business-13** (business, judge: none) I want a simple SWOT analysis for my neighborhood dog-walking business. Organize it into strengths, weaknesses, opportunities, and threats, 
  loaded: competitor-teardown · offered: — · judge: —
- **c1-business-14** (business, judge: none) Help me draft a respectful message explaining why my team is postponing a project. I want to communicate the decision clearly, acknowledge i
  loaded: draft-response, draft-outreach, draft-offer · offered: — · judge: —
- **c1-business-15** (business, judge: none) I manage twelve people across three time zones. Help me design a weekly operating rhythm that minimizes meetings while keeping work coordina
  loaded: org-planning, lark-workflow-standup-report · offered: — · judge: —
- **c1-business-18** (business, judge: none) I need a launch plan for a bookkeeping service aimed at independent tradespeople, with milestones for the first ninety days. My goal is to v
  loaded: onboarding, plan-payroll, tax-season-organizer · offered: — · judge: —
- **c1-business-21** (business, judge: none) I'm preparing a board update. Help me organize it around performance, risks, decisions needed, and next quarter's priorities. Assume I need 
  loaded: performance-report, testing-strategy, stakeholder-update · offered: — · judge: —
- **c1-business-23** (business, judge: none) I need exactly five customer interview questions to learn why small retailers abandon inventory software. Assume I’m interviewing owners or 
  loaded: interview-me · offered: — · judge: — · misleading: interview-me
- **c1-business-25** (business, judge: none) I want to assess whether my company should centralize purchasing or let each branch choose its own vendors. Help me compare those options an
  loaded: vendor-review · offered: — · judge: —
- **c1-business-26** (business, judge: none) My sales and support teams keep blaming each other for churn. Help me define shared responsibilities and a practical escalation process that
  loaded: customer-escalation, comp-analysis, risk-assessment · offered: — · judge: —
- **c1-business-28** (business, judge: helpful) I’m launching a paid newsletter for restaurant owners. Help me estimate its addressable market using clearly stated assumptions, without pre
  loaded: — · offered: — · judge: market-research-reports
- **c1-business-29** (business, judge: none) I want to close an underperforming product line. Help me prepare a decision memo covering customer impact, team implications, and alternativ
  loaded: win-loss-review, close-plan, review-contract · offered: — · judge: —
- **c1-data-01** (data, judge: helpful) I need my contact list deduplicated by email, keeping the most recently updated entry for each address. Assume email matching ignores surrou
  loaded: — · offered: — · judge: xlsx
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
  loaded: performance-report, competitive-brief--anthropics · offered: — · judge: —
- **c1-data-14** (data, judge: none) My timestamps use different time zones. Convert entries with explicit UTC offsets to UTC and flag the rest for review. Use only the supplied
  loaded: migrate-static-to-wrapper · offered: — · judge: —
- **c1-data-15** (data, judge: helpful) Please reshape my supplied spreadsheet from one column per month into rows containing customer, month, and revenue. Inspect the headers to i
  loaded: month-end-prep, close-month · offered: — · judge: xlsx
- **c1-data-19** (data, judge: helpful) I have a dataset with missing ages and incomes. I want you to assess the missingness patterns and recommend a treatment before changing any 
  loaded: — · offered: — · judge: exploratory-data-analysis, explore-data, statistical-analysis
- **c1-ml-02** (ml, judge: helpful) I have 800 labeled customer reviews and want help choosing a sensible baseline for sentiment classification. Check the label categories, cla
  loaded: — · offered: — · judge: scikit-learn
- **c1-ml-04** (ml, judge: none) I want a PyTorch training loop for image classification with early stopping and checkpoints I can resume. Assume single-label multiclass cla
  loaded: run-train, stable-baselines3, minimal-run-and-audit · offered: — · judge: —
- **c1-ml-06** (ml, judge: helpful) My validation score seems suspiciously good. Review my preprocessing pipeline for data leakage and determine whether the score reflects perf
  loaded: pipeline-review, validate-data, scikit-survival · offered: — · judge: scikit-learn
- **c1-ml-08** (ml, judge: helpful) I've got unlabeled support tickets. Help me group them into useful topics and judge whether the clusters make sense.

Assume my goal is to i
  loaded: ticket-triage · offered: — · judge: scikit-learn, umap-learn, train-sentence-transformers
- **c1-ml-09** (ml, judge: helpful) I want to forecast weekly sales across 40 stores. Design a validation strategy that respects time order and handles stores with little histo
  loaded: inventory-planner, cash-flow-snapshot, plan-payroll · offered: — · judge: statsmodels, aeon
- **c1-ml-12** (ml, judge: helpful) I'm fine-tuning a text classifier on uneven class sizes. Help me compare weighted loss, oversampling, and collecting more examples, and deci
  loaded: test-tagging, analyzing-dotnet-performance, exp-test-maintainability · offered: — · judge: experimental-design, statistical-analysis, transformers
- **c1-ml-13** (ml, judge: none) I want to run an ONNX model on a CPU-only service. Help me benchmark latency, memory use, and prediction consistency against the original mo
  loaded: microbenchmarking, build-perf-baseline, build-perf-diagnostics · offered: — · judge: —
- **c1-ml-14** (ml, judge: none) I’m building recommendations from purchase history. Propose a simple baseline and an evaluation plan that avoids using future purchases. Ass
  loaded: performance-report, lead-finder, account-research--anthropics · offered: — · judge: —
- **c1-science-02** (science, judge: helpful) Help me design a fair experiment to test whether light color affects bean seedling growth, using materials I can get at a hardware store. As
  loaded: — · offered: — · judge: experimental-design
- **c1-science-06** (science, judge: helpful) I’m planning a yeast fermentation experiment. Help me choose temperature ranges, controls, and measurements that would make the results inte
  loaded: — · offered: — · judge: experimental-design
- **c1-science-08** (science, judge: helpful) Help me critically assess a study claiming that coffee improves memory. I want a practical checklist covering sample size and participant se
  loaded: — · offered: — · judge: scientific-critical-thinking
- **c1-science-10** (science, judge: helpful) I need to distinguish technical replicates from biological replicates before planning a cell culture experiment. Explain each in plain langu
  loaded: — · offered: — · judge: experimental-design, statistical-power, statistical-analysis
- **c1-devops-04** (devops, judge: helpful) I want my GitHub Actions workflow to test pull requests and deploy to staging only after merges. Check the existing workflow, test commands,
  loaded: git-workflow-and-versioning, yeet, azure-validate · offered: — · judge: ci-cd-and-automation, gha-security-review, gh-cli
- **c1-devops-06** (devops, judge: helpful) I'd like a practical checklist for safely rotating database credentials across my production services. My goal is to replace the credentials
  loaded: — · offered: — · judge: runbook, change-request
- **c1-devops-11** (devops, judge: helpful) Help me stop secrets from appearing in my CI logs. Ask which CI platform I use and review relevant pipeline configuration and redacted log e
  loaded: secret-serialization · offered: — · judge: ci-cd-and-automation, security-and-hardening, gha-security-review
- **c1-devops-13** (devops, judge: helpful) My staging environment behaves differently from production. Help me compare their configuration without exposing credentials and identify di
  loaded: platform-detection, test-gap-analysis · offered: — · judge: investigate-first, systematic-debugging
- **c1-devops-14** (devops, judge: none) I'd like to schedule nightly PostgreSQL backups and verify that I can restore them. Help me turn this into a reliable, repeatable process fo
  loaded: supabase-postgres-best-practices · offered: — · judge: —
- **c1-devops-17** (devops, judge: helpful) I'm moving my app to a new server and need a migration sequence that minimizes downtime. Help me establish the current architecture, deploym
  loaded: deprecation-and-migration, supabase-postgres-best-practices, msbuild-antipatterns · offered: — · judge: migration, runbook, deploy-checklist
- **c1-devops-16** (devops, judge: helpful) Help me set useful CPU, memory, and error-rate alerts without waking me for every tiny spike. I want actionable alerts that catch sustained 
  loaded: cloud-run-alert-configuration, agent-platform-alert-configuration, gke-alert-configuration · offered: — · judge: observability-and-instrumentation
- **c1-devops-19** (devops, judge: helpful) Please help me investigate why my deployment pipeline takes twenty minutes when the build itself finishes in three. I want an evidence-based
  loaded: — · offered: — · judge: ci-cd-and-automation, investigate-first
- **c1-security-04** (security, judge: helpful) Review my Express authentication routes for ways someone could bypass login or access another user's account. Start by identifying the route
  loaded: — · offered: — · judge: security-review, security-best-practices, security-and-hardening
- **c1-security-05** (security, judge: none) I need a practical security checklist before I launch a small online store that accepts payments through Stripe. Assume I have a small team 
  loaded: deploy-checklist, tax-season-organizer · offered: — · judge: —
- **c1-security-07** (security, judge: none) I want to remove API keys accidentally committed to my Git repository and understand which credentials I need to rotate. Treat the committed
  loaded: security-ownership-map, git-workflow-and-versioning, gha-security-review · offered: — · judge: —
- **c1-security-09** (security, judge: helpful) Help me assess whether my company should allow employees to use personal phones for work email. I want a decision I can explain to leadershi
  loaded: — · offered: — · judge: risk-assessment, compliance-check
- **c1-security-14** (security, judge: helpful) Draft a tabletop exercise for my team involving ransomware, unavailable backups, and a suspected customer data leak. Assume a 90-minute, dis
  loaded: vulnerability-triage-brocards, doubt-driven-development, secops-detection-engineering · offered: — · judge: incident-response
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
- **c1-debug-14** (debug, judge: helpful) My GitHub Actions build started failing after a dependency update. I want you to identify the breaking change and suggest the smallest relia
  loaded: — · offered: — · judge: gh-fix-ci, systematic-debugging, investigate-first
- **c1-everyday-10** (everyday, judge: none) Help me write a return request for shoes that arrived in the wrong size. I want a short, polite but firm message I can send to the seller. E
  loaded: restock, ticket-deflector · offered: — · judge: —
- **c1-media-01** (media, judge: essential) I need a warmer edit of my portrait, with natural skin tones and less glare on my glasses. Use my original photo as the starting point; if i
  loaded: — · offered: — · judge: image-edit, nano-banana-edit, gpt-image-edit, relight
- **c1-media-02** (media, judge: essential) Can you make me a spooky lighthouse illustration for a book cover, leaving room at the top for the title? Assume a vertical cover layout unl
  loaded: — · offered: — · judge: book-cover-design, ai-image-generation, imagegen, generate-image
- **c1-media-05** (media, judge: helpful) I'd like a practical shot list for a 30-second video introducing my neighborhood bakery. Assume a welcoming tone and that I'm filming on a p
  loaded: — · offered: — · judge: storyboard-creation, video-ad-specs
- **c1-media-08** (media, judge: essential) I want a mellow instrumental loop for my cooking videos, featuring acoustic guitar and no vocals. Assume a 20–30-second loop unless I specif
  loaded: — · offered: — · judge: ai-music, elevenlabs-music-generation, ai-music-generation, elevenlabs-music, ace-step
- **c1-media-11** (media, judge: helpful) I want my vacation clips turned into a one-minute montage, with gentle transitions and the original ocean sounds clearly audible. Assume the
  loaded: — · offered: — · judge: hyperframes, general-video, hyperframes-audio
- **c1-media-13** (media, judge: helpful) I'd like you to compare my two logo drafts for legibility at small sizes and explain which would work better on packaging. Examine the lette
  loaded: — · offered: — · judge: design-critique, logo-design-guide
- **c1-writing-07** (writing, judge: none) I need a subject line for an overdue invoice reminder. Assume this is a professional reminder to a customer, and keep the tone polite, clear
  loaded: invoice-chase, ap-processor · offered: — · judge: —
- **c1-writing-14** (writing, judge: none) Write a compassionate rejection note for a volunteer applicant whose availability doesn’t match our weekend shifts. Thank them for their int
  loaded: draft-outreach · offered: — · judge: —
- **c1-productivity-02** (productivity, judge: none) I have a proposal due Friday, overdue invoices, and six unread client emails. Help me decide what to tackle first today and turn that decisi
  loaded: invoice-chase, inbox-sweep, inbox-manager · offered: — · judge: —
- **c1-productivity-03** (productivity, judge: none) I keep forgetting monthly admin tasks. Make me a simple recurring checklist covering bills, expense reports, backups, and appointment bookin
  loaded: month-end-prep, close-management, close-month · offered: — · judge: —
- **c1-productivity-07** (productivity, judge: none) Please draft a daily schedule for me as a freelancer working 9–5, with mornings reserved for client work and afternoons for sales and admini
  loaded: daily-briefing, onboarding · offered: — · judge: —
- **c1-apps-01** (apps, judge: helpful) I want a simple app for tracking books I’ve read. Help me turn that into a small, usable first version. Assume it’s for personal use, with b
  loaded: deal-signals · offered: — · judge: lean-build, webapp-testing, frontend-ui-engineering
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
