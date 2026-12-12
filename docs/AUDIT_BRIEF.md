# Audit loop — brief for the scheduled check

Runs `node scripts/audit.mjs` in `/workspace/access` every six hours until the submission deadline.

The audit is silent on success and wakes the agent only when something fails. On a wake:

1. Read the failure lines at the end of the printed log.
2. Reproduce locally with the same command.
3. Fix the cause — never the check — unless the check itself is wrong, in which case fix the check and say why.
4. Rebuild pages (`node scripts/build-pages.mjs`) if data or templates changed.
5. Commit and push, then re-run the audit twice to confirm stability.
6. Report to the owner only if the failure is real and unresolved after the fix, or if it touches a published number.

What the audit covers: panel arithmetic, panel shape (12 companies / 24 mints / 48 observations), census size (1,338), README table against evidence, study-page headline numbers, verify.mjs, htmlcheck.mjs, linkcheck.mjs, secret material in files, and deployable files present.

Pre-deadline state to preserve: only deployment, Monday's census and the recording should be outstanding. If the audit finds anything else, that is a regression.
