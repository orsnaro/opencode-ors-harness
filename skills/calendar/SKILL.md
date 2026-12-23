---
name: calendar
description: Use before creating, updating, moving, or deleting calendar events; covers optional local conventions, timezone handling, conflict checks, and write approval.
---

# Calendar

This skill is instructions-only. It makes no assumption about which calendar
account, calendar ID, or provider is configured.

## Local conventions

If `~/.config/opencode/calendar.local.md` exists, read it before acting and
follow it. Keep personal conventions in that local file instead of this shared
skill: event title and description formats, default duration, reminder offsets,
preferred calendars, and any recurring-event practices.

When the local file is absent, use neutral defaults and ask the user about any
convention the request depends on.

## Timezone and conflicts

- Read the target calendar's timezone and use the calendar/account timezone for
  every date, time, recurrence rule, and reminder. Do not assume a timezone.
- Before creating an event or moving one, query free/busy for the target slot
  and report conflicts. For a move, check the new slot and the old slot.
- Treat recurring series and single events separately. Act on one occurrence
  through its instance when the user means one occurrence; change the series
  only when the user means the whole series.
- Resolve dates and relative phrases such as "next Tuesday" against the current
  date in the calendar timezone and state the resolved date and time.

## Approval and safety

- Ask the user before creating, updating, moving, or deleting any event unless
  they already approved that exact change.
- In the approval request, state the target calendar, title, start and end with
  timezone, recurrence, and reminders.
- Require explicit confirmation before deleting a series or changing an existing
  recurring rule.
- Never print credentials, access tokens, or secret values, and never put them
  in event fields, descriptions, or summaries.
- If the calendar is not configured, a tool fails, or credentials are missing,
  report the failure plainly and stop. Do not guess account or calendar IDs,
  endpoints, or credentials.
