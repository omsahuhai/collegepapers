# Search Console setup

The `collegepapers.site` Domain property ownership is already verified. Retain the existing DNS verification record. After the founder approves the PRO-9 production release and it is promoted, use the Google account that administers CollegePapers.

1. Confirm that the apex redirects to `https://www.collegepapers.site/`, the public homepage loads without authentication, and `https://www.collegepapers.site/robots.txt` identifies `https://www.collegepapers.site/sitemap.xml`. Open the sitemap and confirm its entries are public canonical HTML pages.
2. Submit `https://www.collegepapers.site/sitemap.xml` in the Sitemaps report. Review processing errors after Google fetches it.
3. Use URL Inspection's live test for the homepage and one to three published academic pages from the sitemap. Check access, indexing directives, declared canonical and rendered content. Request indexing for important pages and monitor Page Indexing and Sitemaps.
4. Review Performance and Core Web Vitals when field data becomes available. Inspect representative mobile pages and check development and administrative pages remain protected.

Google chooses whether and when to crawl and index pages. A sitemap submission and indexing request do not guarantee a search result or a date.

The public sitemap is generated from currently reachable catalogue entries and the default regular student's published, institution-eligible papers. Empty or private-only subject archives are excluded and noindexed. The sitemap uses the existing catalogue readers and their current response limits. Large catalogues can require pagination or sitemap partitioning before all routes can be enumerated. An unavailable visibility service returns a temporary sitemap error. Existing catalogue readers can return an empty subject list on a subject-query error, so sitemap completeness should be monitored against the public catalogue.

Google references: [ownership verification](https://support.google.com/webmasters/answer/9008080), [sitemap submission](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [URL Inspection](https://support.google.com/webmasters/answer/9012289/), [site names](https://developers.google.com/search/docs/appearance/site-names), and [breadcrumbs](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb).
