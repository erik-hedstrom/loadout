# Northgate Tech Summit 2027 — Program: flags and next steps

**Status: draft. Not yet rendered.** The build script and inputs are ready. The Word file and PDF have not been generated, because this session cannot run commands (no shell). Steps to produce them are below.

## 1. Decisions I made (confirm or redirect)

| Item | What I assumed | Why |
|---|---|---|
| Paper size | US Letter, 8.5 × 11 in, 0.75 in margins | No size was supplied. Switch to A4 by changing `PAGE_W`/`PAGE_H` in `build/build_program.js`. |
| Audience | Civic technologists, developers, data practitioners and public-sector colleagues | Inferred from the sample session titles. Confirm. |
| Branding | None supplied. Neutral navy and grey palette, no logos | Nothing to match. Send a logo, colours or fonts and I will apply them. |
| Tone | Welcoming and professional | Default, as requested. |
| Draft marker | Red "DRAFT FOR REVIEW — NOT FOR PRINT" header | Set `"draft": false` in `inputs/event-details.json` before printing. |
| Missing values | Shown as "To be confirmed" in grey italics, never invented | Keeps the printed program honest about what is still open. |

## 2. Conflicts found in the schedule

- **Room 2 double-booking, 13:30–13:45.** Session B2 (Ben Kowalczyk, 13:00–13:45) and the Sponsor Demo: Field Data Kit (13:30–14:00) both use Room 2. The 15-minute overlap cannot be right. Move one of them, or move the demo to another room.

No other clashes: I checked each speaker's and room's entries. Dana Okafor (09:00, 11:15, 16:15), Priya Raman (09:15, 11:15), Marcus Lindqvist (10:15, 14:00) and Sofia Alvarez (10:15, 15:30) have no overlapping sessions.

## 3. Gaps to fill before printing

| # | Gap | Where it shows | What I need |
|---|---|---|---|
| 1 | Tom Whitaker has no biography facts | Speakers page: "Biography to be supplied." | Two or three facts (role, organisation, relevant work), approved by Tom |
| 2 | Session B1 (Data Cleaning in Spreadsheets) has no speaker | Schedule, 13:00 Room 3 | Speaker name, or confirm it is a self-led workshop |
| 3 | Lightning Talks (3 × 5 min) have no speakers | Schedule, 14:00 Main Hall | Speaker names and talk titles. Also confirm whether the 45-minute slot includes Q&A |
| 4 | Sponsor Demo has no named presenter | Schedule, 13:30 Room 2 | Name of the sponsor contact, and sponsor wording or logo if sponsors are acknowledged |
| 5 | Venue address | Cover | Full street address |
| 6 | Contact email or phone | Not shown yet | Whether attendees should have a contact point on the program |
| 7 | Speaker facts in the sample | All bios | The sample facts are invented (e.g., "over twelve years"). Replace them with real facts from each speaker. I will not write credentials that you have not supplied. |
| 8 | Welcome note sign-off | Welcome page | Confirm Dana Okafor as signatory and approve the wording. The note is drafted from the event information only. |

## 4. Build steps (run from `work/loadout`)

1. Fill in the inputs in `inputs/event-details.json`, then set `"draft": false` when ready to print.
2. Create the Word file:
   `node build/build_program.js`
   This needs the `docx` npm package, which should be preinstalled. If it is not, run `npm install docx` first.
3. Create the PDF with LibreOffice, using the skill's converter:
   `python "$ROOT\home\library\skills\docx\scripts\office\soffice.py" --headless --convert-to pdf Event_Program.docx`
   This writes `Event_Program.pdf` next to the Word file.
4. Check the layout: `pdftoppm -jpeg -r 100 Event_Program.pdf page`, then look at each page. Confirm the schedule table does not split a session across pages and that the speakers start on a new page.

## 5. Deliverables

- `Event_Program.docx`: editable master (to be generated)
- `Event_Program.pdf`: print-ready export (to be generated)
- `inputs/event-details.json`: all content, the single source for both files
- `build/build_program.js`: rebuilds the Word file from the inputs
