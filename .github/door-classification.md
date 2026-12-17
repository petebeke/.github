# Which petebeke/.github changes may merge without an approval

Read by the door check from the base branch. Changing this file needs a `door:one-way` PR.

A PR is `door:two-way` only if every changed path matches the `two-way` list, none matches the
`one-way` list, no test is removed or renamed, and the PR body has a line
`Reversible because: <reason>`. Everything else is `door:one-way`. This starter rule is deliberately
narrow: documentation only. Widen it with a one-way PR once the real change classes are known.

```two-way
docs/**
*.md
```

```one-way
.github/**
**/DECISIONS.md
Dockerfile
railway.toml
**/.env*
**/*credential*
**/*secret*
**/*.sql
```

```tests
tests/**
**/*.test.*
**/*_test.*
**/test_*.py
```
