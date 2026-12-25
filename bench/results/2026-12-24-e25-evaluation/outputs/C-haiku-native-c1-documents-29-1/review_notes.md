# Program review notes: Spring Civic Innovation Forum 2027 (sample)

## Deliverable status

| Item | Status |
|---|---|
| `event_program.html` (editable source and print layout) | Done. Open in any editor or browser. |
| Print-ready PDF | **Not produced.** This session had no shell or converter, so I could not render a PDF. Print steps are below. |
| Visual check of page breaks | **Not verified.** I wrote the layout from the CSS without rendering it. Check the print preview. |
| Sample inputs | `input_schedule.csv`, `input_speakers.md`, `input_event_details.md` |

## Assumptions to confirm before final print

1. **Paper size:** US Letter (8.5 x 11 in). For A4, change `size: 8.5in 11in;` to `size: A4;` in the `@page` rule.
2. **Audience:** Local government staff, nonprofit leaders, civic technologists, and community members.
3. **Branding:** None supplied. The layout uses a neutral slate-teal palette and no logos.
4. **Tone:** Welcoming and professional.
5. **Welcome note signatory:** Dana Okafor, as Forum Chair. Confirm the name and title.
6. **Bio style:** Third person, no pronouns (names are repeated instead), 25 to 45 words each, with session mentions at the end. This avoids guessing pronouns.

## Gaps (need information before printing)

| # | Where | Missing |
|---|---|---|
| 1 | Schedule, 13:00 Accessible Forms | Facilitator |
| 2 | Schedule, 15:30 Networking Reception | Location (room or area) and any description |
| 3 | Schedule, 13:00 Lightning Talks | Run order and topic for each talk (Jun Watanabe, Fatima Haddad) |
| 4 | Bios: Ben Cole | Credentials and background beyond role and employer. Bio is very short. |
| 5 | Bios: Fatima Haddad, Jun Watanabe | Talk topics |
| 6 | Bios: Maya Lindqvist | Title of the service design handbook |
| 7 | Bios: Lena Park, Samuel Reyes, Tom Adeyemi | Additional background facts (bios are short) |
| 8 | Cover | On-the-day contact name and phone |
| 9 | Cover | Accessibility services: captioning, step-free access, quiet room |
| 10 | Event details | Registration/check-in information, parking and transit, event website or hashtag |
| 11 | Photos | None supplied for any speaker |

Nothing was invented to fill these gaps. Each one is highlighted in yellow in the HTML (class `tbc`). Remove the highlight, or the placeholder text, once resolved.

## Conflicts

1. **Priya Raman and Tom Adeyemi are double-booked, 10:30 to 11:00.**
   - *Open Data, Trusted Data* (Main Hall, 10:15 to 11:00) lists both.
   - *Procurement for Small Vendors* (Room 102, 10:30 to 11:15) also lists both.
   - Fix by changing one session's time or speakers. Until then, the program shows the overlap with a note.

No room double-bookings were found. The Main Hall, Room 101, and Room 102 sessions do not overlap in time.

## Print steps (Chrome or Edge)

1. Open `event_program.html` in Chrome or Edge.
2. Press Ctrl+P.
3. Destination: **Save as PDF**.
4. Paper size: **Letter**.
5. Margins: **Default**. The page CSS sets its own margins.
6. Scale: **100%**.
7. Turn on **Background graphics**. The table rules and highlights depend on it.
8. Turn on **Headers and footers** only if you want the browser's own header and footer. The page footer (event name and page number) comes from the page CSS and works in Chrome.

Check the preview for: no session row split across pages; the schedule table starts on page 2; each bio stays whole; the welcome page fits on one page.

## Editing

- The file is plain HTML. Any text editor can change it.
- To produce a Word file, open the HTML in Word and use Save As, choosing Word Document (.docx). Check the layout afterward, because Word does not render the print CSS exactly.
- Keep session times and speaker names identical in `input_schedule.csv` and the HTML if you edit one of them.
