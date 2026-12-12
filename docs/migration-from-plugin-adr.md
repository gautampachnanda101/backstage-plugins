# Moving from plugin-adr

You can run `@backstage-community/plugin-adr` and these plugins side by side, and move over when you are ready.
Your ADR files stay where they are. Nothing in your repositories has to change.

## What carries over

- **The location annotation.** Entities that use `backstage.io/adr-location` are found and scanned the same way.
- **Your files.** MADR 2 and MADR 3 files are read as they are, without the new front matter.
- **Your folders.** The default folders `docs/adr` and `docs/decisions` are found without any setting.

## What is different

- ADRs and RFCs become catalog entities of their own kinds, so you can search, link and filter them like other
  catalog items. Add the two kinds to `catalog.rules` (see [Install and try it](user-guide/install.md)).
- Records have a status, an owner and a lifecycle that you can configure. Add `status` and `owner` to a record's
  front matter to use them.
- Reading a repository needs a `decisionRecords.privacy.identitySalt` setting. See the
  [Settings reference](user-guide/configure.md).
- Search: plugin-adr also shows search results of the type `adr`, and it shows ours too, without the status,
  the repository or diagram matches. If you use the [search module](../plugins/search-backend-module-decision-records/README.md),
  switch the plugin-adr result item off in your app configuration, and do not run plugin-adr's search collator
  next to ours, because both index the type `adr`:

  ```yaml
  app:
    extensions:
      - search-result-list-item:adr: false
  ```

## Steps

1. Install the packages as in [Install and try it](user-guide/install.md). Leave plugin-adr in place.
2. Point `decisionRecords.discovery.repos` at the repositories your catalog entities already use, or let
   discovery follow the annotations in your catalog.
3. Open the Decisions page and check that your existing ADRs appear.
4. When you are happy, remove the plugin-adr packages and its entity tab from your app.
   The `backstage.io/adr-location` annotations can stay.

## Going back

Re-add the plugin-adr packages. Your repositories were never changed, so there is nothing to undo.
