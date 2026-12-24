# Habit Tracker: Missed-Day Reminder Messages

Pick one option per situation (A, B, or C) so the voice stays consistent across the app. Mix options only if you want variety, and keep the same tone when you do.

**Placeholders**
- `{habit}`: the habit's name, for example "Read 10 pages" or "Stretch for 5 minutes."

**Length**
- Titles: under 35 characters.
- Bodies: under 90 characters where possible, so they fit in a notification without truncation.

---

## 1. Missed one day

**Option A: Plain and kind**
- **Title:** Today's a fresh start
- **Body:** Didn't get to {habit} yesterday? That's okay. Want to log it today?

**Option B: Light and friendly**
- **Title:** Hi there
- **Body:** {habit} is still here whenever you're ready. Today works.

**Option C: Forward-focused**
- **Title:** Ready when you are
- **Body:** Yesterday is behind you. If {habit} fits into today, it's waiting.

---

## 2. Missed a few days (2 to 4)

**Option A: Check-in**
- **Title:** Checking in
- **Body:** It's been a few days since {habit}. Want to pick it back up with something small today?

**Option B: Offer to adjust**
- **Title:** Make it easier?
- **Body:** Quiet days happen. If {habit} feels like a lot right now, you can shrink it or take a pause.

**Option C: Simple invitation**
- **Title:** Still here with you
- **Body:** No need to catch up. One small step for {habit} today is plenty.

---

## 3. Returning after a longer break (about a week or more)

**Option A: Welcome back**
- **Title:** Welcome back
- **Body:** Good to see you again. Your habits are still here. Start wherever feels right.

**Option B: Fresh start, no catching up**
- **Title:** A fresh start is always open
- **Body:** Nothing to catch up on. Want to restart {habit}, or change it to suit where you are now?

**Option C: Gentle reset**
- **Title:** Hello again
- **Body:** Breaks are part of it. When you're ready, {habit} can be your first step back.

---

## Voice notes

**Words to avoid across all options**
- "Streak," "broken," "lost," "reset your progress," and "don't break the chain." These add pressure.
- "Missed" and "failed." These add guilt. "Didn't get to" is gentler.
- "You should" and "you need to." These sound like instructions.
- Any guess at the reason someone was away, such as "busy week" or "life gets hectic." Let the user supply the reason if they want to.

**Words that work well**
- "Still," "whenever," "when you're ready," "one small step," "wherever feels right."

**Timing (suggestions)**
- Send the one-day message only if the user has a reminder time set and has not logged the habit that day.
- Send the few-days message once, then wait at least 3 to 4 days before any follow-up.
- Send the returning message once, the first time the app opens after a longer gap. Do not repeat it.
- Give users a simple way to turn off or reduce these messages.

**Choosing a voice**
- Plain and direct: A in each section.
- Warm and light: B in each section.
- Calm and reflective: C in each section.
