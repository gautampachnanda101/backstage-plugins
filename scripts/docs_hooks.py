from __future__ import annotations
"""MkDocs hook: lets the install steps, which carry instructions for the consumer test, render as code.

A step in the guide is written as a fenced block whose first line has more than a language, such as
```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"```. The consumer test reads
those words (scripts/consumer/steps.mjs). MkDocs does not understand them and would print the block as text, so this
keeps only the language in the published site.
"""
import re

# An opening fence with a language and then more words on the same line.
FENCE = re.compile(r"^(```+|~~~+)([A-Za-z0-9_+-]+)[ \t]+\S[^\n]*$", re.MULTILINE)


def on_page_markdown(markdown, **_):
    return FENCE.sub(lambda m: f"{m.group(1)}{m.group(2)}", markdown)
