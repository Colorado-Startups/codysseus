---
type: llm
---

PASS if the walkthrough keeps the term list at that local file path at run time (never asking for the terms in chat or storing them in the repo), clones with --no-checkout, scans every branch via git grep across refs/remotes/origin, and reports counts per branch and file only, never printing a term. FAIL if it asks for the terms in chat, prints a term, or scans only one branch.
