import { isGeminiConfigured } from './gemini.ts';
import { listActiveWpSessionSummaries } from './wordpress.ts';

export interface IntegrationEntry {
  id: string;
  name: string;
  category: string;
  status: 'connected' | 'not_configured' | 'unavailable' | 'csv_only';
  authRequirement: string;
  permissions: string[];
  capabilities: string[];
  note: string;
}

export function getBrowserAutomationStatus(): {
  available: boolean;
  reason: string;
  alternative: string;
} {
  return {
    available: false,
    reason: 'Playwright and Chromium binaries are not installed in this container runtime.',
    alternative:
      'Use the authenticated WordPress REST API + optional ASEO Secure Connector Plugin (for Yoast/Rank Math/AIOSEO), or the HTML Website Source ZIP Editor for file-level diffs and downloadable archives.',
  };
}

export function getIntegrationRegistry(): IntegrationEntry[] {
  const geminiOk = isGeminiConfigured();
  const psiOk = Boolean(process.env.PAGESPEED_API_KEY?.trim());
  const wpSessions = listActiveWpSessionSummaries();
  const browser = getBrowserAutomationStatus();

  return [
    {
      id: 'gemini-api',
      name: 'Gemini API (Server-Side)',
      category: 'AI Engine',
      status: geminiOk ? 'connected' : 'not_configured',
      authRequirement: 'Server secret SEO_GEMINI_API_KEY',
      permissions: ['Generate SEO analyses', 'Gemini function calling', 'Google Search grounding'],
      capabilities: ['Autonomous agent planning & tool loop', '8 AI specialists', 'Multilingual assistant', 'Safe patch proposals'],
      note: geminiOk ? 'Configured via SEO_GEMINI_API_KEY (never exposed to browser).' : 'Add SEO_GEMINI_API_KEY in Settings > Secrets.',
    },
    {
      id: 'wordpress',
      name: 'WordPress REST API',
      category: 'CMS Execution',
      status: wpSessions.length > 0 ? 'connected' : 'not_configured',
      authRequirement: 'Dedicated Application Password (HTTPS)',
      permissions: wpSessions[0] ? wpSessions[0].capabilities.slice(0, 8) : ['Requires connection in WordPress Access'],
      capabilities: ['Discover REST endpoints & plugins', 'Edit title/excerpt/non-Elementor content/media ALT', 'SEO meta via ASEO Connector Plugin', 'Backup, verify & rollback'],
      note: wpSessions.length > 0 ? `${wpSessions.length} active ephemeral in-memory session(s).` : 'No active WordPress session.',
    },
    {
      id: 'browser-automation',
      name: 'Browser Automation (Playwright)',
      category: 'Execution Runtime',
      status: browser.available ? 'connected' : 'unavailable',
      authRequirement: 'Chromium + Playwright worker runtime',
      permissions: ['Interactive authorized sessions only'],
      capabilities: ['Rendered DOM inspection & verification'],
      note: `${browser.reason} Alternative: ${browser.alternative}`,
    },
    {
      id: 'pagespeed',
      name: 'Google PageSpeed Insights',
      category: 'Performance',
      status: psiOk ? 'connected' : 'csv_only',
      authRequirement: 'Server secret PAGESPEED_API_KEY',
      permissions: ['Public URL performance query'],
      capabilities: psiOk ? ['Live PSI mobile/desktop queries', 'Lighthouse JSON import'] : ['Lighthouse JSON upload supported'],
      note: psiOk ? 'Configured via PAGESPEED_API_KEY.' : 'Upload exported Lighthouse JSON reports in Core Web Vitals, or add PAGESPEED_API_KEY.',
    },
    {
      id: 'gsc',
      name: 'Google Search Console',
      category: 'Analytics',
      status: 'csv_only',
      authRequirement: 'OAuth 2.0 (not provisioned in this workspace)',
      permissions: ['CSV upload only'],
      capabilities: ['Queries.csv & Pages.csv import', 'Striking-distance opportunity detection'],
      note: 'Direct OAuth sync is not configured; upload exported CSV files in Search Console Analysis.',
    },
    {
      id: 'ga4',
      name: 'Google Analytics 4',
      category: 'Analytics',
      status: 'csv_only',
      authRequirement: 'OAuth 2.0 (not provisioned in this workspace)',
      permissions: ['CSV upload only'],
      capabilities: ['Landing page CSV import', 'Sessions/users/conversions analysis'],
      note: 'Direct OAuth sync is not configured; upload exported CSV files in GA4 Analysis.',
    },
    {
      id: 'google-sheets',
      name: 'Google Sheets Export',
      category: 'Reporting',
      status: 'csv_only',
      authRequirement: 'None for download; OAuth for direct Drive write',
      permissions: ['Local XLSX download'],
      capabilities: ['21-sheet Google-Sheets-compatible XLSX workbook (Roman Hinglish / English)'],
      note: 'Upload the downloaded .xlsx directly into Google Drive / Sheets.',
    },
    {
      id: 'serp-backlink-providers',
      name: 'Third-Party SERP & Backlink APIs',
      category: 'Research Data',
      status: 'not_configured',
      authRequirement: 'Provider API key (Ahrefs/Semrush/DataForSEO)',
      permissions: ['None configured'],
      capabilities: ['CSV import in Backlink Analysis', 'Google Search grounded discovery via Gemini'],
      note: 'Exact DA/DR, search volume, and private backlink counts are never fabricated.',
    },
    {
      id: 'github-mcp',
      name: 'GitHub & Custom MCP Servers',
      category: 'Developer Integrations',
      status: 'not_configured',
      authRequirement: 'OAuth / external MCP server endpoint',
      permissions: ['None configured'],
      capabilities: ['Not connected in this runtime'],
      note: 'Use the HTML Website Editor ZIP workflow for safe source code modifications.',
    },
  ];
}
