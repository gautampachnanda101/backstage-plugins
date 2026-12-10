---
'@gpachnanda/plugin-decision-records': patch
'@gpachnanda/plugin-decision-records-backend': patch
---

Fix the template completeness on the Quality page, which showed 60% as 6000%. Waits read as days or years ("5.8 years of 14 days") instead of thousands of hours, in the table and in the action text. The Dashboard says the first read may still be running when there are no records yet.

The charts use colour: a six-hue palette for bars, lines, gauge, stacked bars and heatmap, each at least 3:1 against both white and black. Patterns, markers, dashes and text still carry the meaning, so nothing depends on colour alone.

Charts are drawn at their natural size with rounded marks, thin pale patterns and no black outlines. Stacked bars write each segment's value and share above it and its name below it.
