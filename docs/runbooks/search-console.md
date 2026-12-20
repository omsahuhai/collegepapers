# Search discovery and Search Console

PRO-10 and the unified Main/ATKT subject archive are live on [www.collegepapers.site](https://www.collegepapers.site/). The `collegepapers.site` Domain property's ownership is already verified. Retain the existing DNS record. Domain verification, site crawlability and Google's indexing decisions are separate.

## Live SEO verification

- Confirm apex 308 to www, public robots advertising the [XML sitemap](https://www.collegepapers.site/sitemap.xml), and a successful parse of only canonical HTTPS academic URLs. If the eligible catalogue exceeds `45,000` URLs or `45 MiB`, confirm `/sitemap.xml` returns `<sitemapindex>` linking to `/sitemap/1.xml`, `/sitemap/2.xml`, etc., and that each child segment returns `Content-Type: application/xml; charset=utf-8` with `Cache-Control: no-store` while out-of-range segments and non-public hosts return `404` + `X-Robots-Tag: noindex, nofollow`. Compare discovery coverage against eligible public catalogue content (unified Main/ATKT academic visibility). No legacy category URLs, API or PDF URLs, filter parameters, dot-only subject slugs, or signed URLs belong in the sitemap.
- Fetch representative institution, offering, semester and subject pages with desktop and mobile crawler user agents. Check HTTP status, unique DB-driven metadata (including verified `district`/`state` and distinct subject codes), single `<h1>`, canonical equivalence (`canonical === sitemap loc`), Open Graph/Twitter card, homepage `WebSite` + `CollectionPage` JSON-LD, and academic `BreadcrumbList` + `CollectionPage` JSON-LD. Check that empty ancestors, empty subjects, dot-only slugs and admin routes remain `noindex`. Clean subject URLs should render all published academically relevant paper titles, exam groups and download links. Legacy `?category=private` URLs return the same archive with the clean canonical. Development discovery endpoints stay access-protected.
- Verify exclusions, canonical uniqueness, fail-closed `503` + `Retry-After: 60` behavior, and `<sitemapindex>` partitioning using synthetic fixtures before any release. [Caching and search discovery](../architecture/04-caching-and-performance.md).

## December 20 Main/ATKT release verification

The [protected production release](https://github.com/omsahuhai/collegepapers/actions/runs/50630411986) retained all 27 existing sitemap URLs. The Cyber Security subject displayed both CIA papers on its clean URL and historical `?category=private` URL. All 22 existing signed PDF downloads matched their pre-release checksums. ATKT-only and mixed archive discovery, canonical parity, rendered HTML, sitemap segmentation and errors were tested on disposable fixtures. Development access denial and noindex were verified. Search Console inspection, Google-selected canonicals and actual indexing remain follow-up work.

## December 18 SEO hotfix inspection

The launch audit found generic inventory-style metadata, no download anchors on an unfiltered subject archive, and individual shares excluded from indexing. The public sitemap listed 26 canonical academic URLs plus the homepage. Apex and www resolved to READY production deployment `dpl_4fNtY1XNtEenp6qBQZaKkUN5LPJF` from main `202b27e6048b5736687bb768071c1bb9411e6654`. Before changes, the live Software Engineering archive had zero download anchors without filters and two with `type=all&year=all`. Existing approved favicon and share PNG responded with the correct MIME types and matched repository bytes. The hotfix declares a stable 192px favicon, retains the share image and adds the existing preferred image to homepage CollectionPage metadata.

Search intent review used public results from [PRSUPapers](https://prsupapers.in/prsu/BCA-question-papers), [PRSU Notes](https://www.prsunotes.com/bca.html), [CG Universities](https://cguniversities.com/university/raipur/) and [PRSU Online](https://www.prsuonline.com/). The first three show course, semester, subject and/or session-based discovery for Raipur. PRSU Online identifies its university as Prof. Rajendra Singh University, Prayagraj, Uttar Pradesh. Use the verified location and degree abbreviation in Raipur pages, and the actual available examination sessions and types in subject metadata.

The hotfix is live on main `d1128e1` ([successful production workflow](https://github.com/omsahuhai/collegepapers/actions/runs/50249266937)). The six URLs below passed live HTTP 200, clean canonical and indexability checks. Inspect the six URLs recorded in the December 18 Search Console coverage drilldown export as crawled and currently not indexed:

- [PRSU Raipur colleges](https://www.collegepapers.site/institutions/prsu/colleges)
- [Model College, Hirapur](https://www.collegepapers.site/institutions/sagemmc)
- [BCA archive](https://www.collegepapers.site/institutions/sagemmc/bca)
- [BCA second semester](https://www.collegepapers.site/institutions/sagemmc/bca/2)
- [BCom archive](https://www.collegepapers.site/institutions/sagemmc/bcom)
- [BCom third semester](https://www.collegepapers.site/institutions/sagemmc/bcom/3)

Also inspect the [homepage](https://www.collegepapers.site/), [BCA third semester](https://www.collegepapers.site/institutions/sagemmc/bca/3) and [Software Engineering papers](https://www.collegepapers.site/institutions/sagemmc/bca/3/CASC-07). Inspect the clean canonical URLs and use filter queries and existing shared-paper URLs to validate their canonical/exclusion behavior.

1. Submit `https://www.collegepapers.site/sitemap.xml` in the existing Domain property's Sitemaps report.
2. Use URL Inspection's live test and request indexing for the homepage and priority verified academic pages. Monitor processing errors, Page Indexing and Core Web Vitals as data becomes available.

Google decides whether and when to crawl and index pages. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) · [URL Inspection](https://support.google.com/webmasters/answer/9012289/)
