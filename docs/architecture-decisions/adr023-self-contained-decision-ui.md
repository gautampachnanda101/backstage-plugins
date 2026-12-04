---
id: adrs-adr023
title: 'ADR023: Decision screens are self-contained and leave other plugins alone'
description: The plugin ships its own decision UI on public Backstage APIs, never overrides stock plugins, and tracks new Backstage releases
status: accepted
date: 2026-12-04
---

> **Decision:** Decision screens (record page, health, dashboard, scorecard) live in this plugin and use only
> public Backstage APIs. The plugin does not override, restyle or replace any other plugin. Community plugins
> such as Tech Insights and Catalog Graph are optional companions, configured in app-config. The suite
> tracks new Backstage releases.

## Context

The demo showed stock pages (the Tech Insights scorecard list, the Catalog Graph card) that look wrong for
decision records. Changing them would mean patching other plugins, which breaks on every Backstage upgrade
and affects every other team using the app.

## Decision

- Decisions get their own components, for example the Health panel with Passed/Failed marks and words.
- Other plugins are only configured through documented extension config (filters, paths, relation pairs).
- Nothing is required from them: removing Tech Insights or Catalog Graph leaves the decisions screens working.
- CI runs the gate against the latest Backstage release; CNV-COMPAT-1..3 state the rules.

## Consequences

- Some duplication (our own health panel next to Tech Insights scorecards), accepted for isolation.
- Upgrades stay cheap because only public, versioned APIs are used.
