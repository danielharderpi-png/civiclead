# Changelog

All notable changes to CivicLead are documented in this file.

## [1.1.0] - 2026-12-01

### Ease-of-Use & Visual Redesign
- **Clean, Bright Light Workspace:** Redesigned every screen and modal with a soft light-gray canvas, crisp white rounded cards, readable typography (`Plus Jakarta Sans`), pill navigation, and calm indigo/emerald actions—replacing the dark terminal-style layout.
- **Plain-English Interface:** Renamed technical labels across the app into everyday language (**Find Leads**, **Email Drafts**, **My Business**, **AI Settings**, **To Send**, **Sent & Skipped**, **Mark as Sent**, and friendly writing-quality tips).
- **Gentle First-Run Onboarding:** Removed the auto-opening API configuration modal on launch and added a simple 3-field Quick-Setup card (*Business Name*, *Your Name*, *What do you offer?*) on **Find Leads** when starting fresh.
- **Technical Settings Tucked Away:** Moved API keys, custom endpoints, search provider settings, RFC 2822 / MIME previews, crawl logs, MX details, and JSON profile backup/reset into collapsible **Advanced / Technical Settings** panels so everyday users only see what they need.
- **Inbox-Style Email Drafts:** Streamlined the review workspace into a clean 2-pane inbox with a focused email editor, a compact **Details** toggle, a collapsible quality check pill, and a **More** overflow menu.
- **Unified Leads & Search Flow:** Moved industry suggestion chips to a full-width row beneath the search bar, simplified the **Your Leads** table columns, and placed the primary **Write Emails** action directly above your leads list.

## [1.0.0] - 2026-11-28

### Initial Release
- Local-first B2B business discovery, website contact crawler with DNS MX verification, three-mode AI outreach generation (Manual Batch, Local LLM, External API), deliverability guardrails, RFC 2822 draft staging, and standalone Windows `CivicLead.exe` packaging.
