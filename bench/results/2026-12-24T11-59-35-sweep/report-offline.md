# Sweep: 2026-12-24T11-59-35-sweep

99 requests; offline scoring, no model calls, $0 scoring cost.
Request generation/expansion: gpt-6.1-sol (unverified).
Stored provenance: claude / opus, effort default. Warning: files producer is unverified; family separation is not established.
Blind answers reused from bench/results/2026-10-08T13-13-52-sweep/judge-blind.jsonl.
Prior ratings reused from bench/results/2026-10-08T13-13-52-sweep/judge-verdicts.jsonl.
Precision bounds: unrated loads counted not-useful / counted useful, each with a Wilson interval. Other usefulness metrics count known helpful skills only; misleading loads count known misleading ratings only. Missed better: not shown (requires adjudication of the current loaded set).
Routing cost $0.1167; mean 0.66 s per decision.
Coverage: every request judged blind; unrated loads retained in scores.

Percentages include 95% Wilson intervals; load-level intervals do not account for within-request correlation.

| | Dev | Test | All |
|---|---:|---:|---:|
| n | 99 | 0 | 99 |
| needed | 44 | 0 | 44 |
| usefulLoaded | 68% (30/44), 53–80% | — | 68% (30/44), 53–80% |
| usefulAvailable | 75% (33/44), 61–85% | — | 75% (33/44), 61–85% |
| helpfulLoadedOnEssential | 100% (8/8), 68–100% | — | 100% (8/8), 68–100% |
| missedBetter | not shown | not shown | not shown |
| quietWhenNone | 71% (39/55), 58–81% | — | 71% (39/55), 58–81% |
| loadPrecision | 66% (46/70), 54–76% / 76% (53/70), 65–84% | — / — | 66% (46/70), 54–76% / 76% (53/70), 65–84% |
| unratedLoads | 7 | 0 | 7 |
| misleadingLoads | 1% (1/70), 0–8% | — | 1% (1/70), 0–8% |
| injectPrecision | 80% (4/5), 38–96% / 80% (4/5), 38–96% | — / — | 80% (4/5), 38–96% / 80% (4/5), 38–96% |
| avgLoaded | 0.71 | 0.00 | 0.71 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| web | 8 | 7 | 43% (3/7), 16–75% | 57% (4/7), 25–84% | 0% (0/1), 0–79% | 63% (5/8), 31–86% / 63% (5/8), 31–86% | 13% (1/8), 2–47% | not shown |
| backend | 7 | 5 | 80% (4/5), 38–96% | 80% (4/5), 38–96% | 50% (1/2), 9–91% | 78% (7/9), 45–94% / 89% (8/9), 56–98% | 0% (0/9), 0–30% | not shown |
| integrations | 8 | 3 | 33% (1/3), 6–79% | 67% (2/3), 21–94% | 40% (2/5), 12–77% | 29% (2/7), 8–64% / 71% (5/7), 36–92% | 0% (0/7), 0–35% | not shown |
| documents | 10 | 9 | 89% (8/9), 56–98% | 89% (8/9), 56–98% | 100% (1/1), 21–100% | 100% (9/9), 70–100% / 100% (9/9), 70–100% | 0% (0/9), 0–30% | not shown |
| business | 7 | 1 | 0% (0/1), 0–79% | 100% (1/1), 21–100% | 50% (3/6), 19–81% | 0% (0/3), 0–56% / 0% (0/3), 0–56% | 0% (0/3), 0–56% | not shown |
| data | 4 | 2 | 100% (2/2), 34–100% | 100% (2/2), 34–100% | 0% (0/2), 0–66% | 50% (2/4), 15–85% / 50% (2/4), 15–85% | 0% (0/4), 0–49% | not shown |
| ml | 4 | 2 | 50% (1/2), 9–91% | 50% (1/2), 9–91% | 100% (2/2), 34–100% | 50% (1/2), 9–91% / 50% (1/2), 9–91% | 0% (0/2), 0–66% | not shown |
| science | 2 | 0 | — | — | 100% (2/2), 34–100% | — / — | — | not shown |
| devops | 8 | 4 | 75% (3/4), 30–95% | 75% (3/4), 30–95% | 50% (2/4), 15–85% | 78% (7/9), 45–94% / 89% (8/9), 56–98% | 0% (0/9), 0–30% | not shown |
| security | 4 | 1 | 100% (1/1), 21–100% | 100% (1/1), 21–100% | 100% (3/3), 44–100% | 100% (1/1), 21–100% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| debug | 5 | 3 | 100% (3/3), 44–100% | 100% (3/3), 44–100% | 50% (1/2), 9–91% | 78% (7/9), 45–94% / 89% (8/9), 56–98% | 0% (0/9), 0–30% | not shown |
| everyday | 10 | 0 | — | — | 90% (9/10), 60–98% | 0% (0/1), 0–79% / 0% (0/1), 0–79% | 0% (0/1), 0–79% | not shown |
| media | 6 | 3 | 100% (3/3), 44–100% | 100% (3/3), 44–100% | 100% (3/3), 44–100% | 100% (4/4), 51–100% / 100% (4/4), 51–100% | 0% (0/4), 0–49% | not shown |
| writing | 5 | 0 | — | — | 60% (3/5), 23–88% | 0% (0/3), 0–56% / 33% (1/3), 6–79% | 0% (0/3), 0–56% | not shown |
| productivity | 4 | 0 | — | — | 100% (4/4), 51–100% | — / — | — | not shown |
| apps | 4 | 4 | 25% (1/4), 5–70% | 25% (1/4), 5–70% | — | 100% (1/1), 21–100% / 100% (1/1), 21–100% | 0% (0/1), 0–79% | not shown |
| questions | 3 | 0 | — | — | 100% (3/3), 44–100% | — / — | — | not shown |

## Misses and misleading loads

- **c1-web-04** (web, judge: none) Can you rewrite my homepage headline so it sounds less corporate? I want it to feel natural, clear, and approachable while preserving what m
  loaded: content-creation, draft-content · offered: impeccable, ux-copy · judge: —
- **c1-web-10** (web, judge: helpful) My footer floats halfway up short pages. Fix the page layout so the footer sits at the bottom of the viewport when content is short and foll
  loaded: — · offered: — · judge: webapp-testing, surgical-patch
- **c1-web-16** (web, judge: helpful) I’d like a browser-based timer that keeps accurate time when I switch tabs and lets me name each session. Assume I mean an elapsed-time stop
  loaded: — · offered: — · judge: frontend-ui-engineering, webapp-testing
- **c1-web-22** (web, judge: helpful) I want customers to upload a CSV in their browser, preview the rows, and correct validation errors before submitting. Review the existing su
  loaded: collect-user-input · offered: frontend-ui-engineering · judge: frontend-ui-engineering, accessibility-review, webapp-testing, api-and-interface-design · misleading: collect-user-input
- **c1-web-24** (web, judge: helpful) I'd like a subtle page transition on my personal site that respects reduced-motion preferences and doesn't delay navigation. Review the exis
  loaded: — · offered: — · judge: vercel-react-view-transitions, frontend-ui-engineering, webapp-testing
- **c1-backend-02** (backend, judge: helpful) Help me build an endpoint that accepts a CSV upload, validates each row, and returns errors with row numbers. First check the existing backe
  loaded: — · offered: security-and-hardening, source-driven-development · judge: api-and-interface-design, test-driven-development--addyosmani
- **c1-backend-09** (backend, judge: none) I need a webhook receiver that verifies Stripe signatures and safely handles repeated events. Check my existing backend framework, persisten
  loaded: security-and-hardening · offered: source-driven-development, test-driven-development--addyosmani · judge: —
- **c1-integrations-04** (integrations, judge: none) I'm trying to send Shopify orders to our warehouse API, but failed requests keep creating duplicate shipments. Help me fix the retry logic s
  loaded: investigate-first · offered: systematic-debugging, debugging-and-error-recovery, test-driven-development--addyosmani, planning-and-task-breakdown · judge: —
- **c1-integrations-07** (integrations, judge: none) I need to move my Evernote notes into Notion without losing attachments or notebook groupings. Help me plan and carry out a migration that p
  loaded: migration, wizard · offered: planning-and-task-breakdown · judge: —
- **c1-integrations-08** (integrations, judge: helpful) I’ve got two customer spreadsheets, and I need help deciding which columns should match before I combine them. Ask me for the column headers
  loaded: — · offered: xlsx · judge: xlsx, explore-data
- **c1-integrations-12** (integrations, judge: helpful) I need help designing a nightly sync from PostgreSQL to BigQuery that handles both updated rows and deleted records. I want a design I can i
  loaded: architecture, brainstorming · offered: doubt-driven-development, sql-queries · judge: bigquery-basics, bigquery-optimization
- **c1-integrations-18** (integrations, judge: none) I want a small Python script that reads an Excel file and uploads each valid row to our REST API, with a report of rejected rows.

Before fi
  loaded: xlsx · offered: python-executor, interview-me, source-driven-development · judge: —
- **c1-documents-21** (documents, judge: helpful) I want a simple permission slip for my school's museum trip, including emergency contact and parent signature fields. Draft a clear, printab
  loaded: — · offered: — · judge: docx, pdf
- **c1-business-07** (business, judge: none) I've got too many meetings. Help me decide which ones my team can drop while preserving decisions, coordination, and accountability. Start b
  loaded: process-optimization · offered: — · judge: —
- **c1-business-09** (business, judge: helpful) I sell handmade furniture online. Help me identify customer segments worth considering and ways to test their demand cheaply. Ask for the pr
  loaded: — · offered: customer-persona, interview-me, user-research, product-brainstorming · judge: customer-persona
- **c1-business-17** (business, judge: none) My cofounder and I disagree about expanding internationally. Help me structure a discussion that ends with a clear decision while preserving
  loaded: consciousness-council · offered: notion-meeting-intelligence, idea-refine, scientific-brainstorming · judge: —
- **c1-business-25** (business, judge: none) I want to assess whether my company should centralize purchasing or let each branch choose its own vendors. Help me compare those options an
  loaded: consciousness-council · offered: risk-assessment, idea-refine · judge: —
- **c1-data-11** (data, judge: none) I’d like a concise executive summary of the supplied quarterly performance table, centered on the three most important findings. Use only th
  loaded: metrics-review · offered: analyze, performance-report, variance-analysis · judge: —
- **c1-data-16** (data, judge: none) I’m tracking support tickets and want the median resolution time by priority, with an explanation of how unresolved tickets affect interpret
  loaded: analyze · offered: explore-data, exploratory-data-analysis · judge: —
- **c1-ml-09** (ml, judge: helpful) I want to forecast weekly sales across 40 stores. Design a validation strategy that respects time order and handles stores with little histo
  loaded: aeon · offered: — · judge: statsmodels, aeon
- **c1-devops-08** (devops, judge: none) Can you review my Terraform plan for changes that might interrupt service? Ask me for the plan and any necessary configuration or workload c
  loaded: risk-assessment · offered: — · judge: —
- **c1-devops-11** (devops, judge: helpful) Help me stop secrets from appearing in my CI logs. Ask which CI platform I use and review relevant pipeline configuration and redacted log e
  loaded: — · offered: — · judge: ci-cd-and-automation, security-and-hardening, gha-security-review
- **c1-devops-14** (devops, judge: none) I'd like to schedule nightly PostgreSQL backups and verify that I can restore them. Help me turn this into a reliable, repeatable process fo
  loaded: runbook · offered: documentation, writing-plans · judge: —
- **c1-debug-09** (debug, judge: none) I’m baking bread, and my dough hasn’t risen after two hours. I used instant yeast and lukewarm water. Help me work through the likely causes
  loaded: investigate-first · offered: discernment-nudge · judge: —
- **c1-everyday-10** (everyday, judge: none) Help me write a return request for shoes that arrived in the wrong size. I want a short, polite but firm message I can send to the seller. E
  loaded: draft-response · offered: — · judge: —
- **c1-writing-04** (writing, judge: none) I’m announcing that my bakery will close on Mondays starting next month. Draft a friendly Instagram caption that clearly explains the change
  loaded: draft-content, ai-social-media-content · offered: social-content-engine · judge: —
- **c1-writing-07** (writing, judge: none) I need a subject line for an overdue invoice reminder. Assume this is a professional reminder to a customer, and keep the tone polite, clear
  loaded: draft-content · offered: invoice-chase, email-design, draft-response · judge: —
- **c1-apps-02** (apps, judge: helpful) Help me build a shared grocery list where my housemates can add items, mark them bought, and see who changed what. Assume we need one househ
  loaded: — · offered: — · judge: lean-build, supabase, webapp-testing, frontend-ui-engineering
- **c1-apps-04** (apps, judge: helpful) I need a small web app for splitting trip expenses among friends, including costs shared by only some people. Assume one currency per trip a
  loaded: — · offered: — · judge: lean-build, webapp-testing, property-based-testing
- **c1-apps-09** (apps, judge: helpful) Help me create an offline notes app that saves locally and lets me export everything as Markdown. My goal is a simple, dependable app for wr
  loaded: — · offered: — · judge: webapp-testing, frontend-ui-engineering, verification-before-completion
