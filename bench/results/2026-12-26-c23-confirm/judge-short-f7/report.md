# Sweep: judge-short-f7

14 requests, 0 skills in the library, judge claude / claude-opus-5-6, effort default.
Request generation/expansion: not recorded.
Stored provenance: claude / claude-opus-5-6, effort default.
Blind answers reused from bench\results\2026-12-26-c23-confirm\judge-short\judge-blind.jsonl.
Routing cost $0.0000; mean 0.00 s per decision.
Coverage: every request judged blind; every disputed row adjudicated.

Percentages include 95% Wilson intervals; load-level intervals do not account for within-request correlation.

| | Dev | Test | All |
|---|---:|---:|---:|
| n | 3 | 11 | 14 |
| needed | 0 | 2 | 2 |
| usefulLoaded | — | 0% (0/2), 0–66% | 0% (0/2), 0–66% |
| usefulAvailable | — | 0% (0/2), 0–66% | 0% (0/2), 0–66% |
| helpfulLoadedOnEssential | — | 0% (0/1), 0–79% | 0% (0/1), 0–79% |
| missedBetter | 0% (0/3), 0–56% | 0% (0/11), 0–26% | 0% (0/14), 0–22% |
| quietWhenNone | 0% (0/3), 0–56% | 0% (0/9), 0–30% | 0% (0/12), 0–24% |
| loadPrecision | 0% (0/3), 0–56% | 0% (0/11), 0–26% | 0% (0/14), 0–22% |
| misleadingLoads | 33% (1/3), 6–79% | 45% (5/11), 21–72% | 43% (6/14), 21–67% |
| injectPrecision | — | — | — |
| avgLoaded | 1.00 | 1.00 | 1.00 |

| Category | n | needs a skill | useful loaded | useful available | quiet when none | load precision | misleading loads | missed better |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| backend | 2 | 1 | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/2), 0–66% | 0% (0/2), 0–66% | 0% (0/2), 0–66% |
| integrations | 1 | 0 | — | — | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 100% (1/1), 21–100% | 0% (0/1), 0–79% |
| business | 1 | 0 | — | — | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/1), 0–79% |
| everyday | 3 | 0 | — | — | 0% (0/3), 0–56% | 0% (0/3), 0–56% | 33% (1/3), 6–79% | 0% (0/3), 0–56% |
| media | 2 | 1 | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/2), 0–66% | 50% (1/2), 9–91% | 0% (0/2), 0–66% |
| productivity | 1 | 0 | — | — | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 0% (0/1), 0–79% |
| apps | 1 | 0 | — | — | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 100% (1/1), 21–100% | 0% (0/1), 0–79% |
| everyday: git | 2 | 0 | — | — | 0% (0/2), 0–66% | 0% (0/2), 0–66% | 50% (1/2), 9–91% | 0% (0/2), 0–66% |
| everyday: chat | 1 | 0 | — | — | 0% (0/1), 0–79% | 0% (0/1), 0–79% | 100% (1/1), 21–100% | 0% (0/1), 0–79% |

## Misses and misleading loads

- **c23-backend-04** (backend, judge: helpful) I run a ticketing site and occasionally two people manage to buy the last seat at the same time. We use PostgreSQL and each checkout runs in
  loaded: write-query · offered: — · judge: supabase-postgres-best-practices
  Judged by name only; no description. Generic query writing adds little on locking or race tests. Catalog empty, so blind-list pick unverifiable.
- **c23-backend-09** (backend, judge: none) I want to return search results in batches of 25, sorted by newest first. How do I build a cursor when several records can have the same tim
  loaded: write-query · offered: — · judge: —
  Judged by name. Keyset pagination with an ID tiebreaker is standard knowledge; SQL-writing help is harmless but adds little.
- **c23-integrations-02** (integrations, judge: none) I keep a list of grant deadlines in Airtable, and my colleagues live in Google Calendar. I’d like each deadline to appear as an all-day even
  loaded: build-connector · offered: — · judge: — · misleading: build-connector
  Judged by name. User wants a setup walkthrough, likely no-code automation; building a custom connector would probably overcomplicate it.
- **c23-business-19** (business, judge: none) We've got $4,000 for staff development this year. Help me come up with a fair way to divide it among 12 employees with very different traini
  loaded: discernment-nudge · offered: — · judge: —
  Judged by name. General reasoning handles budget allocation well; a judgment nudge is harmless but adds little.
- **c23-everyday-10** (everyday, judge: none) My parents are visiting for the weekend and I'd like to take them out for the day. My dad can walk for about 15 minutes at a time before he 
  loaded: discernment-nudge · offered: — · judge: —
  Judged by name. Simple itinerary planning needs no skill; the nudge adds little.
- **c23-everyday-17** (everyday, judge: none) I'm trying to decide whether to renew my gym membership. It's $49 a month if I sign up for a year, or I can buy a ten-visit pass for $95 tha
  loaded: vendor-review · offered: — · judge: — · misleading: vendor-review
  Judged by name. Business vendor evaluation is the wrong frame for simple personal gym cost arithmetic.
- **c23-everyday-26** (everyday, judge: none) I'm moving out of a rented flat on Saturday morning and getting the keys to the new place that afternoon. I've booked a van for the day, but
  loaded: discernment-nudge · offered: — · judge: —
  Judged by name. Moving-day planning needs no skill; the nudge is harmless but adds little.
- **c23-media-07** (media, judge: essential) I recorded an interview on my phone in a busy café. Can you bring the voices forward and turn down the clatter of dishes?
  loaded: hyperframes-audio · offered: — · judge: elevenlabs-voice-isolator · misleading: hyperframes-audio
  Judged by name only; seems about video-composition audio, not noise removal. elevenlabs-voice-isolator looks better, but the supplied catalog is empty.
- **c23-media-12** (media, judge: none) I'm making a birthday slideshow for my dad. What’s a good way to organize 60 photos from different decades if I only have four minutes?
  loaded: pptx · offered: — · judge: —
  User asks how to organize and pace photos, not for a PowerPoint file; pptx adds little.
- **c23-productivity-10** (productivity, judge: none) I’ve promised two clients drafts by Thursday afternoon, and I only have six hours free between now and then. One draft needs about four hour
  loaded: discernment-nudge · offered: — · judge: —
  Judged by name. Prioritization and a short email are easy unaided; the nudge adds little.
- **c23-apps-03** (apps, judge: none) I’m trying to decide whether to add accounts to a packing list app I’m making for group trips. Right now everyone with the trip link can edi
  loaded: configure-auth · offered: — · judge: — · misleading: configure-auth
  User is still deciding and wants risks and guest experience explained; an auth setup skill pushes toward implementation. Judged by name; no description given.
- **c23-e-git-02** (everyday: git, judge: none) find the branch where I added the retry button
  loaded: cavecrew · offered: — · judge: — · misleading: cavecrew
  Simple git log/branch search; the skill's name suggests nothing relevant, so it likely wastes effort. No description given.
- **c23-e-git-07** (everyday: git, judge: none) what changed on this branch since it split from main?
  loaded: git-workflow-and-versioning · offered: — · judge: —
  Same general area, but a merge-base log and diff needs no instructions. Judged by name; no description given.
- **c23-e-chat-06** (everyday: chat, judge: none) which test covers deleting the last item in a folder?
  loaded: code-testing-agent · offered: — · judge: — · misleading: code-testing-agent
  User wants an existing test located; a testing agent skill likely steers toward writing or running tests. Judged by name only.
