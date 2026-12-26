# Security

## Reporting a vulnerability

Please don't open a public issue. On this repository's **Security** tab, choose **Report a vulnerability**:
only the maintainer sees the report. Say what an attacker could do and how to repeat it.

Try things out on a copy of your own (`npm run dev`, or the Docker image), not on play.peresypkin.dev:
people are playing there.

Only the latest version, the one on `main`, gets fixes.

## What the game protects

- **Other players' cards.** Each phone gets its own copy of the room; who the spy is never reaches the
  wrong browser before the results.
- **Packs and companies.** Their owner is the browser that holds a random token. The database stores
  only its SHA-256.
- **Rooms and statistics.** They open with a four-letter code, so wrong codes are limited per address.
- **Players' words.** Names, questions and answers never go into the logs. IP addresses are neither
  logged nor stored.

Known and accepted: anyone who has a company's code can see its statistics, just as they can join its room.
