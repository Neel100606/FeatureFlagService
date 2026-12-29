# Interview prep: notes on the files

This note explains the two interview files in this folder and how they fit together.

## The files

- **[INTERVIEW_PREP.md](INTERVIEW_PREP.md)** is the main interview document. It covers:
  - the project explained in three lengths (30 seconds, 2 minutes, 5 minutes);
  - the architecture, as a diagram and as a spoken walkthrough, for interviews without a whiteboard;
  - questions and answers on the flag engine, auth and tokens, SHA-256 and bcrypt, Redis, BullMQ, scheduling, the kill switch, the audit log and rollback, monitoring, testing, CI and the load test;
  - a table of tools with where each one is used and why it was chosen;
  - bugs worth telling as stories, and the known limits.
- **[architecture-simple.svg](architecture-simple.svg)** is the six-box diagram used in the interview document. It shows the dashboard, your app with the SDK, the API, PostgreSQL, Redis and the worker.
- **[architecture.svg](architecture.svg)** is the original, larger architecture diagram that was already in the repository. It is unchanged.

## How to use them

1. Read section 1 of `INTERVIEW_PREP.md` out loud until the 30-second and 2-minute versions feel natural.
2. Read section 2. Practise the spoken walkthrough without looking at the diagram.
3. Use section 3 as a question bank. Each answer starts with a one-sentence answer in bold.
4. Use section 5 for limits, and section 7 as a final read-through.

## A note on file names

An earlier version of the simple diagram was saved as `architecture.svg`, which overwrote the original. The original has been restored, and the simple diagram now lives in `architecture-simple.svg`. The interview document links to the simple one.
