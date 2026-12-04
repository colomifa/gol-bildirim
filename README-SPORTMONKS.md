# Sportmonks integration notes

This branch is an isolated provider copy. The original `main` branch and existing production Railway projects are not changed.

## Environment

Required for the live app:
- `SPORTMONKS_TOKEN`: Sportmonks Football API v3 token.
- `BOT_TOKEN`, `CHAT_ID`, `PANEL_PASSWORD`: existing Telegram and panel settings.
- `COMPARISON_API_URL`, `COMPARISON_API_TOKEN`: point to the isolated comparison service.

Recommended:
- `DATA_DIR=/data` with a persistent Railway volume mounted at `/data`.
- `SPORTMONKS_LEAGUE_IDS`: optional comma-separated Sportmonks league IDs. Do not reuse API-Football league IDs.
- `SPORTMONKS_BOOKMAKER_ID`: optional Sportmonks bookmaker ID. Do not reuse an API-Football bookmaker ID.

## Data mapping

- Live fixtures use `/livescores/inplay`; daily fixtures use `/fixtures/date/{date}`.
- Fixture IDs are stored with the `sm:` namespace so they cannot collide with API-Football IDs in the comparison database.
- Participants, states, scores, periods, events, statistics, and fixture xG are normalized into the app's existing internal schema.
- Statistics are mapped from Sportmonks statistic type names. Missing or unsupported values remain absent/null; they are not fabricated as zero.
- Standings and standard pre-match/in-play odds are mapped. Team-season profile summaries are intentionally left unavailable until their distinct Sportmonks statistic types have a verified mapping.

## Live xG requirement

Sportmonks documents that live xG requires the **xG Advanced** add-on. The **xG Basic** add-on supplies xG after the match, not during live play. This application retains its existing xG-required notification gate, so live goal alerts will remain blocked if the subscription does not return live xG.

## Validation

Run `npm test` and `node --check server.js`. The tests use sanitized fixture examples and do not contact Sportmonks or Telegram.
