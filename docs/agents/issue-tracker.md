# Issue tracker: GitHub

Specs and tickets live in GitHub Issues for `dizel852/iina-lingualeo-plugin`. Use `gh` and pass `--repo dizel852/iina-lingualeo-plugin` when operating on issues, so that a clone of a fork does not target the upstream repo by mistake.

- Publish a spec or ticket with `gh issue create --title "..." --body-file -`. Read it with `gh issue view <number> --json number,title,body,labels,comments`.
- Use GitHub sub-issues for parent–child relationships and native issue dependencies for blockers. On `gh` 2.94+, use `--parent` and `--blocked-by` on `gh issue create`, or `--add-sub-issue` and `--add-blocked-by` on `gh issue edit`. If native relationships are unavailable, put `Part of #<parent>` and `Blocked by: #<number>` in the child body as applicable. A ticket can start when all its blockers are closed.
- Follow [triage labels](triage-labels.md) when setting or changing issue status. When closing a ticket, leave a comment explaining why.

**PRs as a request surface: no.** Pull requests are not part of the issue triage queue.
