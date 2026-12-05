# Operations dashboard

A morning review for the operations lead: which services need attention, and why.

## Run

Needs Node.js 22+.

```sh
npm run dashboard
```

Opens at [localhost:3000](http://127.0.0.1:3000). Run tests with `npm test`.

## Pages

- **Today:** services that need attention, all eight services at a glance, and this week vs. last week.
- **Service detail:** five charts for one service, with a date filter and a dashed "normal" line.
- **By day:** each service's failures and cost on one date, with search.
- **Data notes:** every problem found in the file and how it was handled.

API: `/api/usage?service=&from=&to=` (dates YYYY-MM-DD, inclusive) and `/api/records`.

## How a service gets flagged

Each day is compared with the 7 days before it (up to 2 missing days are skipped). A service is flagged when, on 4 of the last 7 days:

- the share of failed requests is at least 1.5× normal and 0.25 points higher, or
- the slowest-5% response time (p95) is at least 25% higher.

Weekends and single bad days don't trigger it. Severity is shown against the week before the problem started, so it isn't hidden as the rolling normal rises. Thresholds live in `lib/health.js`.

## Data decisions

The source file is never changed; cleaning happens in memory.

- Exact duplicate rows are counted once.
- A row whose service name differs only by case is counted as Unassigned.
- Missing p95 readings stay as gaps.
- Negative costs are kept in net cost.
- Rows with invalid values are left out and listed under Data notes.
- Weekly comparisons use only weekdays reported in both weeks.

## Known limits

- Services in several regions show no p95. Per-region p95 values can't be combined without raw request times.
- A problem lasting more than about two weeks becomes the new normal, and the alert clears.
- The integration test checks this file's totals, so it needs updating when the data changes.

## How I worked with Codex

Codex wrote most of the code. I decided what to build and checked what came back. I asked it to study the data and plan first, then pushed back where the plan didn't fit the lead: three numbers that each support a decision, an alert that also watches response time, and a rule that ignores weekends and one-off spikes. I set the thresholds after testing them on the data, then reviewed each round as the lead would and sent back what felt wrong.

## How I checked my work

- Recomputed the main numbers from the raw file; they match the page and API.
- Ran the rule on every 7-day window in October: only Search is flagged, from Oct 21.
- Tried edge-case filters and future versions of the file (new days, new services, bad rows, missing days).
- Reading it as the lead caught the biggest issue: Search was compared with a week that was already part of the problem, so a 6× rise looked small.

## One thing I'd change

A "Draft update" button that writes a short message to the affected team: what changed, by how much, and since when. Because the data is private, it would use only the summarised numbers, send nothing until the lead approves, post only to fixed team channels, and log every draft.
