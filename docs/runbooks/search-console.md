# Search discovery and Search Console

PRO-9 is live on [www.collegepapers.site](https://www.collegepapers.site/). The `collegepapers.site` Domain property's ownership is already verified. Retain the existing DNS record. **The founder deferred manual sitemap submission and indexing requests until PRO-10 is deployed and verified.** Domain verification, site crawlability and Google's indexing decisions are separate.

## Live SEO verification

- Confirm apex 308 to www, public robots advertising the [XML sitemap](https://www.collegepapers.site/sitemap.xml), and a successful parse of only canonical HTTPS academic URLs. Compare discovery coverage against eligible public catalogue content. No private pages, API or PDF URLs, filter parameters, or signed URLs belong in the sitemap.
- Fetch representative institution, offering, semester and subject pages with desktop and mobile crawler user agents. Check HTTP status, unique metadata, canonical equivalence, Open Graph/Twitter card, homepage WebSite JSON-LD, and academic BreadcrumbList JSON-LD. Check that private/empty archives and admin routes remain noindex and that Development discovery endpoints stay access-protected.
- For PRO-10, define approved page types, stable path and collision rules, and minimum eligible content. Test exclusions and canonical uniqueness using synthetic fixtures. Preserve existing paper authorization and publish rules. Measure representative sitemap and route performance and plan pagination or sitemap partitioning if the eligible catalogue warrants it. [Caching and search discovery](../architecture/04-caching-and-performance.md).

## After PRO-10 verification

1. Submit `https://www.collegepapers.site/sitemap.xml` in the existing Domain property's Sitemaps report.
2. Use URL Inspection's live test and request indexing for the homepage and priority verified academic pages. Monitor processing errors, Page Indexing and Core Web Vitals as data becomes available.

Google decides whether and when to crawl and index pages. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) · [URL Inspection](https://support.google.com/webmasters/answer/9012289/)
