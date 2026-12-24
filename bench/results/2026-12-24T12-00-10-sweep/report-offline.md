# Sweep: 2026-12-24T12-00-10-sweep

300 requests; offline scoring, no model calls, $0 scoring cost.
Request generation/expansion: gpt-6.1-sol (unverified).
Stored provenance: claude / opus, effort default. Warning: files producer is unverified; family separation is not established.
Blind answers reused from bench/results/2026-10-08T13-13-52-sweep/judge-blind.jsonl.
Prior ratings reused from bench/results/2026-10-08T13-13-52-sweep/judge-verdicts.jsonl.
Precision bounds: unrated loads counted not-useful / counted useful, each with a Wilson interval. Other usefulness metrics count known helpful skills only; misleading loads count known misleading ratings only. Missed better: not shown (requires adjudication of the current loaded set).
Routing cost $0.3553; mean 0.71 s per decision.
Coverage: every request judged blind; unrated loads retained in scores.

Percentages include 95% Wilson intervals; load-level intervals do not account for within-request correlation.

| | Dev | Test | All |
|---|---:|---:|---:|
| n | 99 | 201 | 300 |
| needed | 44 | 84 | 128 |
| usefulLoaded | 45% (20/44), 32–60% | 52% (44/84), 42–63% | 50% (64/128), 41–59% |
| usefulAvailable | 55% (24/44), 40–68% | 56% (47/84), 45–66% | 55% (71/128), 47–64% |
| helpfulLoadedOnEssential | 75% (6/8), 41–93% | 90% (9/10), 60–98% | 83% (15/18), 61–94% |
| missedBetter | not shown | not shown | not shown |
| quietWhenNone | 87% (48/55), 76–94% | 85% (99/117), 77–90% | 85% (147/172), 79–90% |
| loadPrecision | 66% (23/35), 49–79% / 77% (27/35), 61–88% | 68% (48/71), 56–77% / 77% (55/71), 66–86% | 67% (71/106), 58–75% / 77% (82/106), 69–84% |
| unratedLoads | 4 | 7 | 11 |
| misleadingLoads | 0% (0/35), 0–10% | 0% (0/71), 0–5% | 0% (0/106), 0–3% |
| injectPrecision | 100% (1/1), 21–100% / 100% (1/1), 21–100% | 83% (5/6), 44–97% / 100% (6/6), 61–100% | 86% (6/7), 49–97% / 100% (7/7), 65–100% |
| avgLoaded | 0.35 | 0.35 | 0.35 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| web | 24 | 21 | 38% (8/21), 21–59% | 43% (9/21), 24–63% | 67% (2/3), 21–94% | 83% (10/12), 55–95% / 92% (11/12), 65–99% | 0% (0/12), 0–24% | not shown |
| backend | 19 | 12 | 50% (6/12), 25–75% | 58% (7/12), 32–81% | 86% (6/7), 49–97% | 67% (6/9), 35–88% / 78% (7/9), 45–94% | 0% (0/9), 0–30% | not shown |
| integrations | 19 | 7 | 57% (4/7), 25–84% | 71% (5/7), 36–92% | 75% (9/12), 47–91% | 50% (4/8), 22–78% / 63% (5/8), 31–86% | 0% (0/8), 0–32% | not shown |
| documents | 29 | 21 | 48% (10/21), 28–68% | 57% (12/21), 37–76% | 100% (8/8), 68–100% | 83% (10/12), 55–95% / 83% (10/12), 55–95% | 0% (0/12), 0–24% | not shown |
| business | 29 | 4 | 75% (3/4), 30–95% | 75% (3/4), 30–95% | 64% (16/25), 45–80% | 42% (5/12), 19–68% / 67% (8/12), 39–86% | 0% (0/12), 0–24% | not shown |
| data | 19 | 10 | 80% (8/10), 49–94% | 80% (8/10), 49–94% | 56% (5/9), 27–81% | 57% (8/14), 33–79% / 57% (8/14), 33–79% | 0% (0/14), 0–22% | not shown |
| ml | 14 | 7 | 43% (3/7), 16–75% | 43% (3/7), 16–75% | 86% (6/7), 49–97% | 50% (3/6), 19–81% / 67% (4/6), 30–90% | 0% (0/6), 0–39% | not shown |
| science | 10 | 4 | 100% (4/4), 51–100% | 100% (4/4), 51–100% | 100% (6/6), 61–100% | 100% (4/4), 51–100% / 100% (4/4), 51–100% | 0% (0/4), 0–49% | not shown |
| devops | 19 | 11 | 64% (7/11), 35–85% | 73% (8/11), 43–90% | 100% (8/8), 68–100% | 89% (8/9), 56–98% / 100% (9/9), 70–100% | 0% (0/9), 0–30% | not shown |
| security | 14 | 5 | 60% (3/5), 23–88% | 60% (3/5), 23–88% | 67% (6/9), 35–88% | 63% (5/8), 31–86% / 63% (5/8), 31–86% | 0% (0/8), 0–32% | not shown |
| debug | 14 | 8 | 13% (1/8), 2–47% | 13% (1/8), 2–47% | 67% (4/6), 30–90% | 33% (1/3), 6–79% / 67% (2/3), 21–94% | 0% (0/3), 0–56% | not shown |
| everyday | 33 | 0 | — | — | 100% (33/33), 90–100% | — / — | — | not shown |
| media | 14 | 8 | 75% (6/8), 41–93% | 88% (7/8), 53–98% | 100% (6/6), 61–100% | 86% (6/7), 49–97% / 100% (7/7), 65–100% | 0% (0/7), 0–35% | not shown |
| writing | 14 | 0 | — | — | 100% (14/14), 78–100% | — / — | — | not shown |
| productivity | 10 | 0 | — | — | 90% (9/10), 60–98% | 0% (0/1), 0–79% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| apps | 10 | 10 | 10% (1/10), 2–40% | 10% (1/10), 2–40% | — | 100% (1/1), 21–100% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| questions | 9 | 0 | — | — | 100% (9/9), 70–100% | — / — | — | not shown |

## Misses and misleading loads

- **c1-web-02** (web, judge: helpful) I want a simple portfolio site for my photography, with large images and a contact page. Assume the photographs should be the main focus, wi
  loaded: — · offered: — · judge: frontend-design, minimalist-ui, webapp-testing, frontend-ui-engineering
- **c1-web-01** (web, judge: helpful) Help me fix my mobile navbar. I’m assuming this is an existing site, so first check the current implementation and identify what breaks at n
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, accessibility-review, browser-testing-with-devtools
- **c1-web-03** (web, judge: helpful) My checkout loses the shipping address when I go back a step. Find the cause and fix it. I expect an address I’ve entered to remain populate
  loaded: — · offered: — · judge: systematic-debugging, debugging-and-error-recovery, webapp-testing, surgical-patch
- **c1-web-04** (web, judge: none) Can you rewrite my homepage headline so it sounds less corporate? I want it to feel natural, clear, and approachable while preserving what m
  loaded: draft-content · offered: content-creation · judge: —
- **c1-web-05** (web, judge: helpful) I need an accessible booking form with date selection, clear validation, and keyboard navigation. If this is an existing project, follow its
  loaded: — · offered: — · judge: frontend-ui-engineering, accessibility-review, webapp-testing, web-design-guidelines
- **c1-web-07** (web, judge: helpful) I’d like my bakery’s website to show today’s menu, opening hours, and directions without making visitors hunt around. Assume these are the m
  loaded: impeccable · offered: design-taste-frontend · judge: frontend-ui-engineering, webapp-testing, accessibility-review
- **c1-web-10** (web, judge: helpful) My footer floats halfway up short pages. Fix the page layout so the footer sits at the bottom of the viewport when content is short and foll
  loaded: — · offered: — · judge: webapp-testing, surgical-patch
- **c1-web-11** (web, judge: helpful) I need a searchable documentation site with permanent links to individual sections. Check the existing project and documentation sources fir
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing, documentation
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
- **c1-web-23** (web, judge: helpful) My website's search results show outdated page titles. Investigate the metadata and indexing setup to identify the cause. First establish wh
  loaded: — · offered: seo-audit, investigate-first, seo-ai-visibility, diagnosing-bugs · judge: seo-audit, seo-ai-visibility, investigate-first
- **c1-backend-02** (backend, judge: helpful) Help me build an endpoint that accepts a CSV upload, validates each row, and returns errors with row numbers. First check the existing backe
  loaded: — · offered: — · judge: api-and-interface-design, test-driven-development--addyosmani
- **c1-backend-05** (backend, judge: helpful) I’d like a background job that emails customers when their invoices become overdue, without sending duplicate reminders. Check the existing 
  loaded: — · offered: — · judge: supabase-postgres-best-practices, test-driven-development--addyosmani
- **c1-backend-09** (backend, judge: none) I need a webhook receiver that verifies Stripe signatures and safely handles repeated events. Check my existing backend framework, persisten
  loaded: security-and-hardening · offered: — · judge: —
- **c1-backend-15** (backend, judge: helpful) I'd like to compare REST and GraphQL for a small inventory application I'm planning. Help me choose an approach that fits the application's 
  loaded: — · offered: — · judge: api-and-interface-design, architecture
- **c1-backend-17** (backend, judge: helpful) My file download endpoint lets users guess other people's document IDs. Help me fix this so files are served only after the authenticated us
  loaded: — · offered: — · judge: security-review, django-access-review, security-and-hardening, test-driven-development--addyosmani
- **c1-backend-18** (backend, judge: helpful) I want consistent JSON error responses across my FastAPI routes, including validation failures and unexpected exceptions.

Inspect the exist
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-backend-19** (backend, judge: helpful) Help me write integration tests for an order endpoint that reserves stock, records payment status, and rolls back when inventory is insuffic
  loaded: tdd · offered: code-testing-agent, testing-strategy · judge: testing-strategy, code-testing-agent
- **c1-integrations-07** (integrations, judge: none) I need to move my Evernote notes into Notion without losing attachments or notebook groupings. Help me plan and carry out a migration that p
  loaded: migration · offered: wizard, planning-and-task-breakdown · judge: —
- **c1-integrations-08** (integrations, judge: helpful) I’ve got two customer spreadsheets, and I need help deciding which columns should match before I combine them. Ask me for the column headers
  loaded: — · offered: xlsx · judge: xlsx, explore-data
- **c1-integrations-09** (integrations, judge: none) I want Stripe payment failures to create Zendesk tickets, with the customer email and invoice link included. Help me define and implement th
  loaded: brainstorming · offered: writing-plans · judge: —
- **c1-integrations-11** (integrations, judge: none) I wanna dump my saved Pocket links into a CSV. Help me figure out what export or saved-data options I have available, without assuming I can
  loaded: xlsx · offered: — · judge: —
- **c1-integrations-12** (integrations, judge: helpful) I need help designing a nightly sync from PostgreSQL to BigQuery that handles both updated rows and deleted records. I want a design I can i
  loaded: architecture · offered: brainstorming · judge: bigquery-basics, bigquery-optimization
- **c1-integrations-14** (integrations, judge: helpful) I’m connecting two internal services and need a clear JSON payload contract for sending employee onboarding details between them. Help me de
  loaded: — · offered: — · judge: api-and-interface-design
- **c1-documents-02** (documents, judge: helpful) I need a one-page project brief for replacing our customer support portal, covering goals, scope, risks, and success measures. Write it for 
  loaded: — · offered: — · judge: write-spec, doc-coauthoring
- **c1-documents-03** (documents, judge: essential) Please convert my attached Word document to PDF, preserving its layout and clickable links. Keep the page size, margins, fonts, headings, ta
  loaded: — · offered: — · judge: docx, pdf, pdf--openai
- **c1-documents-04** (documents, judge: helpful) I don't understand this insurance letter. Please explain in plain language what it means, what I need to do, and by when. Start with a short
  loaded: — · offered: — · judge: pdf
- **c1-documents-06** (documents, judge: helpful) I have three versions of a policy document. Please compare all three and list every substantive change with its section number. Establish th
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-07** (documents, judge: helpful) I'd like a reusable invoice template for my freelance translation work, with clear fields for payment details and due dates. Include placeho
  loaded: — · offered: — · judge: xlsx, docx
- **c1-documents-09** (documents, judge: helpful) I need this report shortened to two pages without losing its findings or recommendations. Preserve the meaning, key evidence, important qual
  loaded: — · offered: scientific-writing · judge: docx, pdf
- **c1-documents-12** (documents, judge: essential) Please proofread my attached dissertation chapter for grammar and punctuation, preserving technical terminology and marking your changes. Ke
  loaded: — · offered: scientific-writing, docx · judge: docx
- **c1-documents-13** (documents, judge: helpful) I want a plain-English summary of this lease, especially the fees, renewal terms, and responsibilities. Use only the lease’s contents and id
  loaded: contract-review · offered: — · judge: pdf, contract-review
- **c1-documents-16** (documents, judge: helpful) Can you combine my five onboarding documents into one coherent handbook and remove repeated information? Assume the handbook is for new star
  loaded: documentation · offered: knowledge-synthesis, docx · judge: docx
- **c1-documents-21** (documents, judge: helpful) I want a simple permission slip for my school's museum trip, including emergency contact and parent signature fields. Draft a clear, printab
  loaded: — · offered: — · judge: docx, pdf
- **c1-documents-28** (documents, judge: helpful) I want a glossary of the acronyms in the supplied technical report, based strictly on the report itself. Review the full document, including
  loaded: — · offered: scientific-writing · judge: pdf, liteparse, pdf--openai
- **c1-business-05** (business, judge: none) Help me turn our vague goal of improving customer retention into exactly three measurable quarterly objectives. Start by clarifying our busi
  loaded: define-goal · offered: interview-me · judge: —
- **c1-business-08** (business, judge: none) I need an agenda for a two-hour strategy workshop with six department heads, ending with agreed priorities and owners. Assume I will facilit
  loaded: notion-meeting-intelligence · offered: — · judge: —
- **c1-business-09** (business, judge: helpful) I sell handmade furniture online. Help me identify customer segments worth considering and ways to test their demand cheaply. Ask for the pr
  loaded: — · offered: product-brainstorming, idea-refine · judge: customer-persona
- **c1-business-12** (business, judge: none) I need to choose between two suppliers: one is cheaper, while the other delivers faster and has fewer defects. Help me compare their total b
  loaded: vendor-review · offered: — · judge: —
- **c1-business-15** (business, judge: none) I manage twelve people across three time zones. Help me design a weekly operating rhythm that minimizes meetings while keeping work coordina
  loaded: process-optimization · offered: — · judge: —
- **c1-business-17** (business, judge: none) My cofounder and I disagree about expanding internationally. Help me structure a discussion that ends with a clear decision while preserving
  loaded: notion-meeting-intelligence · offered: — · judge: —
- **c1-business-18** (business, judge: none) I need a launch plan for a bookkeeping service aimed at independent tradespeople, with milestones for the first ninety days. My goal is to v
  loaded: planning-and-task-breakdown · offered: — · judge: —
- **c1-business-22** (business, judge: none) I run an agency with uneven workloads. Help me decide when to hire employees versus use freelancers, balancing cost, delivery quality, flexi
  loaded: capacity-plan · offered: — · judge: —
- **c1-business-23** (business, judge: none) I need exactly five customer interview questions to learn why small retailers abandon inventory software. Assume I’m interviewing owners or 
  loaded: user-research · offered: — · judge: —
- **c1-business-26** (business, judge: none) My sales and support teams keep blaming each other for churn. Help me define shared responsibilities and a practical escalation process that
  loaded: process-doc · offered: process-optimization, doc-coauthoring · judge: —
- **c1-data-01** (data, judge: helpful) I need my contact list deduplicated by email, keeping the most recently updated entry for each address. Assume email matching ignores surrou
  loaded: — · offered: — · judge: xlsx
- **c1-data-05** (data, judge: none) I want a quick summary of these survey responses, including common themes and a few representative quotes. Base the summary only on the supp
  loaded: synthesize-research, research-synthesis · offered: user-research · judge: —
- **c1-data-07** (data, judge: helpful) My expense categories are a mess. I want you to suggest a consistent grouping and flag transactions you can't confidently classify. Review t
  loaded: — · offered: — · judge: xlsx
- **c1-data-11** (data, judge: none) I’d like a concise executive summary of the supplied quarterly performance table, centered on the three most important findings. Use only th
  loaded: metrics-review, analyze · offered: variance-analysis · judge: —
- **c1-data-16** (data, judge: none) I’m tracking support tickets and want the median resolution time by priority, with an explanation of how unresolved tickets affect interpret
  loaded: analyze · offered: — · judge: —
- **c1-data-17** (data, judge: none) I need my JSON records converted to CSV, with nested address fields flattened into clearly named columns such as address_street, address_cit
  loaded: xlsx · offered: polars · judge: —
- **c1-ml-05** (ml, judge: none) I'm predicting house prices and want to understand when I should use linear regression versus a random forest. Explain the trade-offs in ter
  loaded: scikit-learn · offered: — · judge: —
- **c1-ml-06** (ml, judge: helpful) My validation score seems suspiciously good. Review my preprocessing pipeline for data leakage and determine whether the score reflects perf
  loaded: — · offered: investigate-first · judge: scikit-learn
- **c1-ml-08** (ml, judge: helpful) I've got unlabeled support tickets. Help me group them into useful topics and judge whether the clusters make sense.

Assume my goal is to i
  loaded: synthesize-research · offered: research-synthesis · judge: scikit-learn, umap-learn, train-sentence-transformers
- **c1-ml-09** (ml, judge: helpful) I want to forecast weekly sales across 40 stores. Design a validation strategy that respects time order and handles stores with little histo
  loaded: aeon · offered: — · judge: statsmodels, aeon
- **c1-ml-12** (ml, judge: helpful) I'm fine-tuning a text classifier on uneven class sizes. Help me compare weighted loss, oversampling, and collecting more examples, and deci
  loaded: — · offered: — · judge: experimental-design, statistical-analysis, transformers
- **c1-devops-02** (devops, judge: helpful) My deploy broke; help me roll back safely and restore service. First establish the deployment platform, affected environment, symptoms, curr
  loaded: shipping-and-launch · offered: — · judge: incident-response, debugging-and-error-recovery, deploy-checklist
- **c1-devops-04** (devops, judge: helpful) I want my GitHub Actions workflow to test pull requests and deploy to staging only after merges. Check the existing workflow, test commands,
  loaded: — · offered: — · judge: ci-cd-and-automation, gha-security-review, gh-cli
- **c1-devops-05** (devops, judge: helpful) Help me figure out why my Kubernetes pods keep restarting after yesterday’s release. Start with diagnosis and preserve useful evidence befor
  loaded: — · offered: debugging-and-error-recovery, investigate-first, debug, gke-workload-troubleshooting · judge: gke-workload-troubleshooting, investigate-first, systematic-debugging
- **c1-devops-11** (devops, judge: helpful) Help me stop secrets from appearing in my CI logs. Ask which CI platform I use and review relevant pipeline configuration and redacted log e
  loaded: — · offered: — · judge: ci-cd-and-automation, security-and-hardening, gha-security-review
- **c1-security-05** (security, judge: none) I need a practical security checklist before I launch a small online store that accepts payments through Stripe. Assume I have a small team 
  loaded: security-and-hardening · offered: — · judge: —
- **c1-security-06** (security, judge: none) Help me configure SSH on my Ubuntu server so only key-based logins are allowed. First check my Ubuntu and OpenSSH versions, effective SSH co
  loaded: runbook · offered: migration, doubt-driven-development · judge: —
- **c1-security-08** (security, judge: helpful) I'm sharing a PDF with a client, and I want to check that redacted text and hidden metadata won't expose confidential information. Assume I 
  loaded: — · offered: — · judge: pdf, pdf--openai
- **c1-security-12** (security, judge: none) Help me write a policy for securely disposing of old laptops and backup drives. Assume this is for a small organization unless I provide dif
  loaded: process-doc · offered: documentation · judge: —
- **c1-security-14** (security, judge: helpful) Draft a tabletop exercise for my team involving ransomware, unavailable backups, and a suspected customer data leak. Assume a 90-minute, dis
  loaded: documentation · offered: — · judge: incident-response
- **c1-debug-01** (debug, judge: helpful) My Python script hangs after printing 'connected.' Help me figure out exactly where it's getting stuck. Start by asking for the smallest use
  loaded: — · offered: — · judge: systematic-debugging, investigate-first, diagnosing-bugs
- **c1-debug-02** (debug, judge: helpful) I'm getting duplicate charges from my checkout flow when customers double-click Pay. Find the cause and fix it without breaking retries.

Tr
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development
- **c1-debug-04** (debug, judge: helpful) I need help diagnosing a React form that clears every field whenever I change the dropdown. Ask for the form component, dropdown change hand
  loaded: — · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch
- **c1-debug-05** (debug, judge: helpful) My tests pass individually but fail when run together. I want you to identify the shared state causing the failures and fix the root cause. 
  loaded: — · offered: — · judge: systematic-debugging, test-anti-patterns, diagnosing-bugs, surgical-patch
- **c1-debug-06** (debug, judge: none) I changed my Excel formula, and now every total is zero. Help me identify the likely mistake without overwriting my original data. Ask me fo
  loaded: debugging-and-error-recovery · offered: xlsx, debug, lark-sheets · judge: —
- **c1-debug-07** (debug, judge: helpful) I’d like you to investigate why our nightly CSV import silently skips rows containing accented names and fix it with a regression test. Trac
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, test-driven-development, diagnosing-bugs
- **c1-debug-08** (debug, judge: none) My Docker container exits immediately, but the same app runs locally. Help me find the difference causing it to stop. Ask for the Dockerfile
  loaded: debug · offered: debugging-and-error-recovery · judge: —
- **c1-debug-10** (debug, judge: helpful) My API sometimes returns yesterday’s data after an update. Please trace the cache invalidation path and fix the stale responses. Start with 
  loaded: — · offered: — · judge: systematic-debugging, diagnosing-bugs, surgical-patch, investigate-first
- **c1-debug-13** (debug, judge: helpful) I want to fix a mobile menu that opens correctly but won’t close when I tap outside it or press Escape. Check the menu implementation, its e
  loaded: — · offered: — · judge: systematic-debugging, surgical-patch, frontend-ui-engineering
- **c1-media-05** (media, judge: helpful) I'd like a practical shot list for a 30-second video introducing my neighborhood bakery. Assume a welcoming tone and that I'm filming on a p
  loaded: — · offered: — · judge: storyboard-creation, video-ad-specs
- **c1-media-08** (media, judge: essential) I want a mellow instrumental loop for my cooking videos, featuring acoustic guitar and no vocals. Assume a 20–30-second loop unless I specif
  loaded: — · offered: ai-music, elevenlabs-music-generation, elevenlabs-music, ai-music-generation · judge: ai-music, elevenlabs-music-generation, ai-music-generation, elevenlabs-music, ace-step
- **c1-productivity-02** (productivity, judge: none) I have a proposal due Friday, overdue invoices, and six unread client emails. Help me decide what to tackle first today and turn that decisi
  loaded: smb-router · offered: business-pulse, daily-briefing · judge: —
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
- **c1-apps-08** (apps, judge: helpful) I’m building a family calendar, and I want to find out which features my relatives would actually use before deciding what to build. Write a
  loaded: — · offered: — · judge: user-research
- **c1-apps-09** (apps, judge: helpful) Help me create an offline notes app that saves locally and lets me export everything as Markdown. My goal is a simple, dependable app for wr
  loaded: — · offered: — · judge: webapp-testing, frontend-ui-engineering, verification-before-completion
- **c1-apps-10** (apps, judge: helpful) I have a React budgeting app where editing a transaction updates the total twice. Show me how to reproduce and investigate the bug so I can 
  loaded: — · offered: — · judge: diagnosing-bugs, systematic-debugging, debugging-and-error-recovery, investigate-first
