---
'@gpachnanda/plugin-decision-records': patch
'@gpachnanda/plugin-decision-records-common': patch
'@gpachnanda/plugin-catalog-backend-module-decision-records': patch
---

Fixes found by running the demo image. The organisation and sort selects of the Engagement page now sit in one aligned row. Fenced code blocks in a record are boxed and can be scrolled with the keyboard. Template files such as `adr-template.md` and `adr000-template.md` are no longer read as decisions. The default template no longer overrides detection, so a record laid out differently from the Rust or MADR template is no longer scored against it and shown at 0% complete. Two RFC templates were added so that real layouts are recognised: `rfc-rust-legacy` for the Rust layout before 2018 and `rfc-proposal` for free-form proposals such as Kotlin KEEPs.
