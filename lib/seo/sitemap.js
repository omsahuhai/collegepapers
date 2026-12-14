import 'server-only';
import { discoverEligibleCatalogue } from './discovery.js';
import {
  DEFAULT_SITEMAP_PAGE_SIZE,
  MAX_SITEMAP_XML_BYTES,
  MAX_TOTAL_SITEMAP_LOCATIONS,
  buildSitemapIndexXml,
  buildUrlsetXml,
  escapeXml,
  getConfiguredSitemapPageSize,
  partitionSitemapLocations,
  resolveSitemapXmlResponse,
} from './sitemap-xml.mjs';

export {
  DEFAULT_SITEMAP_PAGE_SIZE,
  MAX_SITEMAP_XML_BYTES,
  MAX_TOTAL_SITEMAP_LOCATIONS,
  buildSitemapIndexXml,
  buildUrlsetXml,
  escapeXml,
  getConfiguredSitemapPageSize,
  partitionSitemapLocations,
  resolveSitemapXmlResponse,
};

export async function sitemapLocations() {
  const { locations } = await discoverEligibleCatalogue();
  if (locations.length > MAX_TOTAL_SITEMAP_LOCATIONS) {
    throw new Error('Sitemap exceeds supported size');
  }
  return locations;
}
