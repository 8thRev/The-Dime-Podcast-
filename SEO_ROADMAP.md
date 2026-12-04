# SEO & LLM Reach Roadmap

Single source of truth for sequencing SEO/LLM-discoverability work across
`app/` (the Next.js site) and `bot/` (the transcript pipeline that feeds it).
Update checkboxes as items ship; add new phases below rather than rewriting
history. Don't duplicate this plan in code comments — it goes stale the
moment an item ships and stops being useful.

## Shipped

- [x] `PodcastEpisode` JSON-LD schema (`app/lib/schema.ts`) — audio, ListenAction, author
- [x] `FAQPage` JSON-LD schema — AI-generated Q&A pairs per episode, the schema type most likely to get lifted into Google AI Overviews and LLM answer engines
- [x] `VideoObject` schema for YouTube-sourced video pages
- [x] AI-generated transcript pipeline (`bot/transcript_pipeline.py`) — full cleaned transcript, takeaways, quotes, FAQ, topics per episode, written to `app/content/transcripts/*.json`
- [x] Canonical URLs, OG/Twitter meta tags, AI-content disclosure component
- [x] XML sitemap + robots.txt (`next-sitemap`)
- [x] Related-episodes internal linking by shared tags
- [x] Robust YouTube-to-RSS episode matching (`bot/simplecast_feed.py`) — guest name + rarity-weighted title-word overlap + date proximity, so the transcript pipeline actually attaches generated content to the right episode page even when YouTube and RSS titles/guest credits diverge
- [x] Fix transcript pipeline JSON truncation — switched to streaming + raised `TRANSCRIPT_MAX_TOKENS` (`bot/transcript_claude_client.py`)
- [x] Topic hub pages (`/topics/[topic]`) aggregating episodes by the fixed topic taxonomy (`app/lib/topics.ts`, `app/src/pages/topics/`). Episode tags now link to their hub page when transcript-derived topics are available, falling back to plain (non-linked) RSS keyword spans for episodes without transcript coverage yet, since those have no hub page to link to.
- [x] `llms.txt` at the site root (`app/src/pages/llms.txt.js`) — dynamically generated per-request from current episode/topic/transcript data, so it never goes stale
- [x] `Person` schema for guests in the `PodcastEpisode` JSON-LD (`contributor`, with `worksFor`) — `app/lib/schema.ts` (`worksFor` only for curated companies since 2026-10-01, see below.)
- [x] `BreadcrumbList` schema on episode and topic pages
- [x] Speaker attribution on pull quotes — `quotes` is now `{speaker, quote}[]` instead of a flat string array (prompt, type, and rendering all updated; the one already-published transcript was migrated in place)
- [x] Host speaker label in `cleaned_transcript` now says "Bryan Fields" instead of generic "Host"
- [x] Fixed the Ahrefs-flagged site-wide issues: duplicate `<meta name="description">` (removed the global default from `_document.js` that duplicated every page's own tag), uncapped title/description length on episode and video pages, invalid `"Podcast"` schema.org type (→ `PodcastSeries`), non-ISO-8601 `duration` in JSON-LD, missing viewport meta tag
- [x] Missing canonical tag on video pages and `/guests`; `/videos`, `/topics`, `/guests` added to Header/Footer nav (were sitemap-only orphans); heading hierarchy fixed (h1→h2, no more h1→h3 skips) across episode, video, home, and about pages
- [x] `CollectionPage`/`ItemList` schema on `/episodes`, `/videos`, `/topics`; `WebSite`+`SearchAction` schema on home; `Person` schema for both hosts on `/about`; `AggregateRating` on the podcast schema (sourced from the existing `PODCAST_RATING`)
- [x] Visible "Mentioned in This Episode" entity list on episode pages (previously only in JSON-LD, invisible to plain-text LLM crawlers)
- [x] Explicit AI-crawler allow rules in `robots.txt`/`next-sitemap.config.js` (GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot, etc.); `/llms.txt` links to `/about`, `/videos`, `/guests`; excluded from the XML sitemap (it's not an indexable HTML page)
- [x] GA4 moved from a raw `<script>` in `_document.js` to `next/script` (`_app.js`); baseline security headers (`next.config.js`); ESLint config added (`next/core-web-vitals`)
- [x] Video legacy-slug 301 redirect, mirroring the existing episode-slug redirect
- [x] Real per-episode sitemap `lastmod` (from the RSS `pubDate`, via `next-sitemap.config.js`'s `transform`) instead of a single build timestamp for every URL — video/topic/static URLs still fall back to build time (see Hub layer below)
- [x] Real site search wired to the `SearchAction` schema — `/episodes` now reads the `?q=` param (seeds + syncs the URL) so the `WebSite`/`SearchAction` JSON-LD (`app/lib/schema.ts`) resolves to a real, shareable, crawlable result page instead of a dead endpoint. Match broadened beyond title/guest to transcript topics + AI summary via a build-time `searchText` field, and the `/episodes` list props were slimmed (dropped the unused full `showNotes` HTML) — page payload fell from ~1.31 MB to ~225 kB (`app/src/pages/episodes.js`) **Correction (2026-10-01):** "crawlable" was wrong. `/episodes` is a static page, so the filter only ran in the browser and every `?q=` request served the full list to anything without JavaScript. Fixed by the server rendered search below.
- [x] Answer-first ordering — the AI TL;DR now renders above the audio player and RSS description on episode pages (`app/src/pages/episodes/[slug].js`), putting the citable summary in the first ~30% of the page where AI answer engines pull from
- [x] `llms.txt` now emits per-episode key takeaways + FAQ (Q/A) for transcribed episodes, not just the one-line summary (`app/src/pages/llms.txt.js`) — more answer-shaped, citable text for LLM crawlers
- [x] YouTube video listing switched from `search.list` (100 quota units/page) to the uploads-playlist `playlistItems.list` (1 unit/page) — a full back-catalog pull drops from ~600 units to ~6 (`app/lib/youtube.ts`). Note: video detail pages still need `YOUTUBE_API_KEY` set in the build env to generate + enter the sitemap (currently 0 `/videos/[slug]` URLs without it)
- [x] Guest entity pages (`/guests/[slug]`, `app/lib/guests.ts`) — derived entirely from the guest/company data `lib/rss.ts` already extracts per episode, no new data source needed. Each page gets `Person` + `BreadcrumbList` schema, an initials-avatar (no photo — see note below), and a full linked list of that guest's episodes. The existing `/guests` "Past Guests Include" ticker now links every name with a matching profile instead of showing dead text, and the episode-detail guest byline links to the guest's page. Deliberately *not* done: pulling headshots from LinkedIn or elsewhere on the web — that's a scraping-ToS and copyright/right-of-publicity problem at this scale, not a code problem, so guests get an initials avatar instead (same pattern as `Testimonials.js`). If real, rights-cleared photos are ever supplied for specific guests, they can be wired in the same way `testimonials.json`'s `photo` field already is.
- [x] Fixed guest `company`/`companyUrl` attribution in `extractCompanyFromShowNotes()` (`app/lib/rss.ts`) — it used to scan the *entire* episode show notes for the first link not on `SKIP_DOMAINS`, which on ~150 of 303 episodes (any without a "Guest Links" section) landed on the "Newton Insights" sponsor read or "Eighth Revolution" footer link and published that as the guest's company on their entity page. Detection is now scoped to the show notes' "Guest Links" section specifically (bounded by the "Our Links" heading or the boilerplate Twitter/Eighth-Revolution links, both of which vary in markup across episodes), and falls back to no company rather than a wrong one when that section is absent. Verified against all 303 live feed items. **Superseded (2026-10-01):** scoping the detection fixed which link was found, but the company *name* was still derived from that link's domain, which published ~126 guessed employers. See the agent readiness fixes below.
  - Follow-up fix after re-verifying against the live feed: two different guest links glued together with no separator (e.g. a LinkedIn URL immediately followed by `https://theflowery.co/`) were being truncated down to just the first one, silently dropping a real company link on the "Ilya Shmidt" episode; a small number of episodes wrap guest links in an email-tracking redirect (Streak's `streaklinks.com/<id>/<url-encoded-destination>`), which published the redirect host itself ("Streaklinks") as the company instead of the actual destination (AYR Wellness, on the David Goubert episode); and `hostnameToCompanyName()` left a literal dot in the label for subdomained hosts (`en.wikipedia.org` → "En.wikipedia", `mitchellosak.substack.com` → "Mitchellosak.substack"). All three are fixed in `app/lib/rss.ts` and re-verified against all 303 live feed items with zero regressions on the other 128 previously-correct results.
- [x] Fixed live 404s on 7 of 287 `/videos/[slug]` pages (`app/lib/youtube.ts`). Root cause: `fetchAllVideoIds`/`fetchVideoDetails` silently swallowed YouTube API errors — a bare `console.error` + `break`/`catch` that returned whatever had been collected so far, indistinguishable from "the rest of the channel doesn't exist." Once a transient hiccup (quota, 5xx) hit *during* an ISR background regeneration for a specific video page, `getVideoBySlug` returning `null` made `getStaticProps` return `notFound: true`, which permanently overwrote that page's previously-good cached HTML with a 404 — confirmed live (all 7 URLs 404'd consistently across repeated requests, and the video itself is still public on YouTube). Both fetch functions now throw on API failure instead, so Next.js keeps serving the last good page and retries on the next request rather than caching a false 404; per-item processing is now wrapped so one malformed item (missing `statistics`, missing `thumbnails.high`) can't cascade into dropping every video after it in the fetch order. Also added a conversion CTA to `/videos` (`app/src/pages/videos.js`), which previously had no capture mechanism at all. Went with a "Subscribe on YouTube" button (`?sub_confirmation=1` deep link) rather than email: video-page visitors have already shown video intent, so a one-click platform-native subscribe matches that better than an email form, and the site's email list ("First Principles") is a distinct written-analysis product, not an episode-alert feed, so wiring it up here would have overpromised on what signing up gets you.

- [x] Templated Newton Insights sponsor slot on **all 303** episode pages (`app/lib/sponsor.ts`, `app/src/components/SponsorSlot.js`, wired in `app/src/pages/episodes/[slug].js`), plus a `sponsor` Organization node on the episode `PodcastEpisode` JSON-LD (`app/lib/schema.ts`). Newton is a sister company (both it and The Dime are Eighth Revolution LLC) and this site's search authority is meant to route to Newton. Before this, the only Newton link on the site came from per-episode Simplecast show notes — present on **48 of 303** episodes. Specifics worth keeping:
  - Target is `https://www.newton-insights.com/?utm_source=Thedime&utm_medium=referral&utm_campaign=episode_sponsor` — Newton's **homepage**. An earlier revision of this block pointed at `/request-demo`; it was retargeted before merge and the full reasoning lives in the header comment of `app/lib/sponsor.ts`. Short version: 303 templated site-wide links carrying commercial anchors into a conversion page is a recognizable manipulative-link footprint; the homepage is the hub that distributes authority to the rest of the Newton site anyway (its internal links to `/request-demo` were `<button onClick>` handlers no crawler could follow, which has since been fixed on the Newton side); and a listener mid-episode is cold traffic for whom a demo form is a high-commitment ask. Anchors were rewritten brand-led to match.
  - UTM params, not the shorter `?ref=dime` this block first used. GA4 only auto-parses `utm_*`, and the `rel="noreferrer"` below strips the Referer header — so `?ref=dime` would have landed all 303 links in GA4 as **direct traffic**, unattributable. `utm_source` reuses the existing `Thedime` value so reporting stays continuous; the distinct medium/campaign separate this templated slot from the hand-written show-note reads. No SEO cost: Newton's homepage serves a self-referencing canonical, so the parameterized URL consolidates.
  - `rel="noopener noreferrer"`, deliberately **no `nofollow`** — passing equity is the entire point, and the relationship is disclosed in the block itself ("Episode Sponsor · Newton Insights").
  - Anchor text is picked from 10 descriptive variants (and the lead paragraph from 3) by hashing the episode slug — **deterministic, not random**. 303 byte-identical anchors read as machine link-building, and a random per-render pick would produce a server/client hydration mismatch. Verified distribution across the 303 built pages: 18–41 uses per anchor, and a given episode renders the same anchor on every rebuild.
  - **Duplicate handling**: on the 48 episodes whose show-notes HTML already renders the sponsor read, the block collapses to a compact one-line credit (`compact` prop, driven by `showNotesMentionSponsor()`) so the same pitch doesn't appear twice on one page. Verified in built HTML: 255 pages full mode, 48 compact — exactly the 48 that carry the read.
  - The `sponsor` node uses `@id: https://www.newton-insights.com/#organization`, the same `@id` the Newton site emits for its own Organization, so the two sites' JSON-LD resolve to one entity instead of two look-alikes. Verified all 303 `PodcastEpisode` blocks parse and carry it, with the existing FAQ/Breadcrumb blocks intact.
- [x] **UTM tagging on every outbound link the site renders** (`app/lib/utm.ts`, applied in `app/lib/rss.ts`, `app/lib/newsletter.ts`, `app/lib/sponsor.ts`). Before this, exactly **one** URL on the site carried UTM params — the sponsor slot above. Everything else was unattributable for the reason already documented there: GA4 only auto-parses `utm_*`, and `rel="noopener noreferrer"` strips the Referer header, so an untagged outbound link lands in the destination's Direct bucket with nothing to attribute it to. That covered the 18 Newton links inside newsletter editions (7 of them pointing at the `/benchmark` conversion page), every link inside the Simplecast show-notes HTML, and every auto-detected guest company link. `docs/analytics-spec.md` Part 5.2 had flagged the resulting Direct-traffic pool as the highest-value outstanding item. Specifics worth keeping:
  - **The show-notes links are tagged at build time, not in Simplecast.** The episode page renders the feed's `<content:encoded>` HTML verbatim, and `lib/rss.ts` already post-processed that string twice (`unescapeMarkdownUnderscores`, `normalizeCohostName`), so one more pass tags every link on ~303 episode pages with **no Simplecast edits and no resync**. This does not reach Apple/Spotify listeners, who get Simplecast's copy directly — that half stays manual, and `docs/utm-conventions.md` carries the strings for it.
  - **A link that already has any `utm_` param is never touched.** This is what lets the automatic pass and hand-tagging in Simplecast coexist: hand-written always wins, nothing is ever double-tagged, and there is no migration or ordering problem. It also protects params that arrived with the data (e.g. share-sheet URLs carrying their own `utm_source`). Load-bearing in practice, not just in theory — the audit found **41 Newton links already hand-tagged in the live feed** with `utm_medium=pod&utm_campaign=simple_link`, all correctly left alone. (The earlier repo-wide grep missed these because show-notes HTML is fetched from Simplecast at build time and exists nowhere in the repo.)
  - **`NEVER_TAG_HOSTS`** — Apple, Spotify, YouTube, LinkedIn, X, Instagram, Facebook, TikTok, Simplecast, Kit, and our own domains. Those platforms strip or ignore `utm_*` and give publishers no campaign reporting on inbound params, so tagging only uglifies the URL in the one place (show notes) where readers see it raw. Tagging an *internal* link would be actively harmful: it starts a new GA4 session and overwrites the visitor's real acquisition source.
  - `utm_source` stays **`Thedime`** everywhere, matching the value the existing show-note reads already used, so reporting stays continuous. Distinct mediums keep the four surfaces separable: `referral`/`episode_sponsor` (templated slot), `show_notes`/`episode_show_notes` (in-notes links), `referral`/`guest_link` (company links), `newsletter`/`first_principles` (edition bodies). `utm_content` carries the episode or edition slug so a click resolves to one page.
  - Ordering constraint in `lib/rss.ts`: `extractCompanyFromShowNotes()` and the meta `description` are both derived from the **untagged** HTML. The tagging only rewrites href attribute values, so descriptions were unaffected either way — deriving from the raw copy makes that a structural guarantee rather than a coincidence.
  - `SPONSOR_URL` and `SPONSOR_ORG_ID` stay untagged: they feed JSON-LD, where a tracking param would break entity reconciliation against Newton's own Organization node.
  - **Dead 8th Rev links found and unlinked, as a direct result of the audit.** `eighthrevolution.com/the-dime/` was in the show-notes boilerplate of **all 304** episodes and `/monthly-report/` (on both `eighthrevolution.com` and `8threv.com`) on ~216 each — every episode page was rendering at least one dead outbound link, most three, all 404. Verified 2026-08-06 that both domains resolve to an AWS load balancer (`Server: awselb/2.0`), not this deployment: that origin 301s its own root to dimepodcast.com but 404s every deeper path, so the host rules in `next.config.js` never fire and cannot repair them (the note at `next.config.js:41` still holds). `repairDeadLinks()` in `app/lib/rss.ts` now fixes them at render time, splitting on what the surrounding copy is: `/the-dime/` is **unlinked with its text kept** (the "At Eighth Revolution (8th Rev), we provide services from capital to cannabinoid…" credit reads fine as prose), while `/monthly-report/` is **retargeted to `/newsletter`** — that anchor reads "Sign up for our playbook here:", so unlinking it would have left a CTA promising a link that isn't there on ~216 pages, and the First Principles newsletter is the monthly report's successor. The retarget is a site-relative path rather than an absolute dimepodcast.com URL: it makes this a true internal link with no cross-origin hop, keeps working on preview deployments, and stays out of `withUtm`'s reach (tagging an internal link would start a fresh GA4 session and overwrite the visitor's real acquisition source). The bare domain root is deliberately excluded — it still resolves. **Ordering constraint:** this must run *after* `extractCompanyFromShowNotes()`, which uses the `eighthrevolution.com` href as the end-boundary of the "Guest Links" section; stripping the anchors first would break guest-company detection across a large share of episodes. Confirmed pre-existing rot rather than a tagging regression by comparing bare vs parameterized status codes (identical 404s). Note this fixes **only the website** — the same links are live in Apple/Spotify show notes, the YouTube descriptions, and old LinkedIn posts, none reachable from this repo; a 301 on that load balancer is the one change that would fix all surfaces at once.
  - **Not** added to `verify-site.mjs` — a network request per third-party destination fails the "cheap" leg of the bar below. `scripts/audit-outbound-links.mjs` runs on demand instead, classifying every rendered outbound link as tagged / hand-tagged / skipped-by-design / **unexplained** and failing on the last bucket or on a campaign that doesn't belong to the page it renders on. It imports the real `isNeverTagHost` rather than keeping its own host list, so the audit can't drift into checking the tagging against itself.
- [x] Host-level 301 for the `eighthrevolution.com` alias domain (`app/next.config.js` `redirects()` with a `has` host condition, both apex and `www`). That host is aliased onto this same deployment: its homepage served the Dime homepage, but `/episodes`, `/episodes/<slug>`, `/guests`, `/topics`, `/about`, and `/newsletter` all 404'd on it — crawl budget and any inbound equity going into dead URLs. Uses `statusCode: 301` rather than `permanent: true` (which Next emits as a 308); both are permanent to Google, but 301 needs no qualification for older crawlers and link tools. Loop safety is structural, not incidental: Next compiles `has` host values to `new RegExp("^" + value + "$")` against the lowercased, port-stripped Host header, and the dots are escaped — so `dimepodcast.com`/`www.dimepodcast.com`, the destination, can never match. Verified against a real `next start` with forged Host headers: 301 for apex/`www`/mixed-case/with-port `eighthrevolution.com` (query strings preserved), 200 and no redirect for both dimepodcast.com forms.

- [x] **First Principles archive at `/newsletter/[slug]`** — infrastructure for re-homing the 31 LinkedIn newsletter editions onto the site as human-written articles (`app/lib/newsletter.ts`, `app/src/pages/newsletter/`, `createArticleSchema()` in `app/lib/schema.ts`). `/newsletter` went from a bare ConvertKit signup form to an archive index over the editions, keeping the signup above the fold. Specifics worth keeping:
  - **Why this is worth doing at all, given the editions are already published on LinkedIn.** The Google case is the weaker half: LinkedIn published first and outweighs this domain, so a verbatim mirror risks being filtered as the duplicate. The decisive argument is GEO, not SEO — **LinkedIn blocks AI crawlers** (GPTBot/ClaudeBot/etc. are disallowed in their robots.txt, and newsletter articles gate to non-logged-in fetchers), so 31 pieces of the best human-written analysis produced by this show are currently invisible to every answer engine. This site already carries explicit AI-crawler allow rules and an `llms.txt`. Moving them here is a pure win on that axis regardless of how the Google side lands.
  - Self-canonical, **not** canonical-to-LinkedIn. Pointing the canonical at LinkedIn would forfeit the entire exercise. The on-site version is instead made the *richer* one — episode/guest/topic cross-links, Article schema, an archive it belongs to — rather than a byte-identical copy. `linkedinUrl` frontmatter renders a visible "Originally published on LinkedIn" credit for provenance; it is deliberately not a `rel=canonical`.
  - **These are the only human-written long-form pages on the site.** Everything else of length (transcripts, TL;DRs, takeaways, FAQ) is AI-generated from audio and carries `<AIDisclosure>`. The edition template deliberately does **not** render that banner, uses a `Person` byline, and gets `Article` schema with no `disclaimer` field. `llms.txt` lists the First Principles section *above* Topics and Episodes and labels it "Not AI-generated" — the distinction is the point.
  - **`episodeSlug` frontmatter is the load-bearing field.** It is what makes these 31 pages reinforce the existing 303-episode graph instead of sitting beside it as orphans: the edition links to its episode, and the episode page gains an "analysis behind this episode" block placed alongside the audio player and video cross-link (the third format of the same conversation). Guest entity pages gain a "Written analysis" section, topic hubs gain an "Analysis on <topic>" block *above* the episode list — a topic hub is otherwise a bare list of links with no prose an answer engine can quote. All four resolve in `getStaticProps`, so the links are in **server** HTML, and all four render nothing when no edition matches.
  - Schema uses `isPartOf: CreativeWorkSeries "First Principles"` so the editions read as one named publication rather than N loose posts, and `about: PodcastEpisode` restating the episode relationship for machines.
  - Payload discipline: `toSummary()` strips the markdown body on every list/cross-link surface. Without it `/newsletter` would ship 31 × ~600 words of unrendered prose into `__NEXT_DATA__` — the same trap already fixed on `/episodes` and still open on the episode detail page (see the 2026-07-27 note below).
  - **Ingestion**: `app/scripts/import-linkedin-editions.mjs` converts the Articles folder from a LinkedIn data export into `content/newsletter/*.md`, guessing each edition's episode via rarity-weighted (IDF) title-word overlap against the live RSS feed plus a full-guest-name fast path — the same principle as `bot/simplecast_feed.py`'s `Matcher`, reimplemented small rather than shared, since the two run in different languages over different inputs. A low-confidence or ambiguous match leaves `episodeSlug` **blank** and writes a `<!-- REVIEW: -->` comment into the file rather than committing a confident guess: a blank cross-link is recoverable, one pointing at the wrong conversation is not. `topics` is left empty by design — it has to come from the fixed taxonomy the `/topics` hubs are built on, and an invented tag would create a hub-less topic linking nowhere.
  - Verified with a temporary fixture edition (deleted before commit): Article + BreadcrumbList JSON-LD parse; all four cross-link directions present in server HTML; an unrelated episode renders no block; real frontmatter `lastmod` in the sitemap; `npm run build && checkseo` green **both** with the fixture and with `content/newsletter/` empty (the clean-degrade path, same contract as `videoEpisodeMap.ts`).
- [x] **Edition signups, sharing and audio; latest edition on the homepage** (Oct 14, 2026). Edition pages gained a "Get it by email" link under the byline (to the end form, not a form of its own), a second signup form after the paragraph that passes half the words (only on editions of 450+ words, 8 of 35 today, via `renderMarkdownSplit()` in `app/lib/newsletter.ts`), a share row (copy link, LinkedIn, X, email, phone share sheet; plain links, no third-party script), and a native audio player for the episode in the "Written after" box. The homepage shows the latest edition in the newsletter band with read and listen links, and under the hero's newest episode when the two pair. Tracking in `docs/analytics-spec.md` (implementation status table).
- [x] **All 31 editions imported** (`app/content/newsletter/*.md`). The newsletter is **"Unpacking Cannabis — First Principles"**, published under the **The Dime Podcast company page** (LinkedIn org 28969050), not Bryan's member account — which is why the personal LinkedIn data export came back with none of them and `scripts/import-linkedin-editions.mjs` had nothing to convert. They were pulled through a logged-in browser session instead. Dates span 2025-08-28 → 2026-05-27; every edition trails its episode by 0–7 days, which was used as the independent check on each episode match.
  - Cleanup applied uniformly on import: LinkedIn profile/company links flattened to plain text (they were **relative** `/in/...` hrefs that would have rendered as broken *internal* links on this domain), the "Apple Links | Spotify Links | YouTube Links" footer dropped (redundant with the episode cross-link block), and the trailing "Bryan Fields" sign-off removed (the page has a byline). Genuine external links — `newton-insights.com`, `active710.com` — are kept and followable.
  - Verified against a running server, all 31: article page 200 with self-canonical + `Article` + `BreadcrumbList` schema and **no** AI-disclosure banner; episode page links back; every topic hub listed in frontmatter links to it; 31/31 in `llms.txt`; 31 sitemap URLs with real frontmatter `lastmod` and zero duplicates; `npm run build && checkseo` green.
  - **Two guest cross-links don't resolve, both from a pre-existing `extractGuest()` bug in `app/lib/rss.ts` — not from this work.** 13 of 222 guest pages have malformed slugs; three are outright wrong, taking a title fragment instead of a name: `playbook-for-cannabis-building-trust-through-tech-ft-ashwin-raj` (should be `ashwin-raj`), `cannabis-model-is-disrupting-the-industry-ft-obie-strickler` (should be `obie-strickler`), and `helping-cannabis-start-ups-light-up` (a tagline, not a person). Separately, episodes whose titles carry no "ft." credit — e.g. the Cheech & Chong episode with Jonathan Black — produce no guest entity at all. The edition frontmatter deliberately carries the **correct human name** in both cases, so these cross-links wire themselves up the moment `extractGuest()` is fixed. Worth fixing on its own merits: those are three wrong-and-indexed entity pages.
- [x] **Fixes from an independent adversarial review of the above.** Measured before → after against served HTML:
  - **Truncated titles: 20 → 0.** `buildPageTitle()` gives the page-specific part a 41-character budget once `" — The Dime Podcast"` is appended. Episode titles fit; LinkedIn-style editorial headlines don't, and the cut landed mid-keyword — `THC Is Just an Ingredient — How Schedule…` amputated immediately before **"III"**, `There Is No Playbook for New York…` dropped **"Cannabis"**, and `Vertical Integration Isn't Strategy —…` ended on a dangling em dash. `og:title` and `twitter:title` carried the same mangled string, so every share card was broken too. Added a `metaTitle` frontmatter field used for the meta tags only, with `title` still driving the `<h1>` and listings, and wrote a ≤41-char value for all 31 that leads with the category term rather than the curiosity hook (only 12 of 31 headlines contained *any* of cannabis/THC/CBD/hemp).
  - **Truncated descriptions: 12 → 0.** Rewritten by hand rather than left for `truncateDescription` to amputate. Two also closed real keyword gaps found by the review: **"cannabis banking" appeared zero times across all 31 files** despite the payments edition being the best-fit page for that query, and the CBD edition never said **"Schedule III"** even though its episode is literally *"Schedule III Changes Everything"*.
  - **Editions with zero inbound links from other editions: 26 → 0** (range 0–30 → 1–9). "More First Principles" took the 4 newest editions, so those 4 absorbed every internal link in the set and the other 26 got none. Now `getRelatedEditions()` sorts by shared topics, tie-broken by *ring distance in publication order* — the ring is what guarantees no orphan, since an edition sharing no topic with anyone is still its neighbours' nearest tie. Plain recency as the tie-break still left 2 of 31 unlinked.
  - **A title fragment was being published as a person's name.** The edition page took the guest from `episode.guest` (RSS-derived) instead of the frontmatter, so the Lyft edition rendered a link labelled *"Playbook for Cannabis: Building Trust Through Tech ft. Ashwin Raj"* — as visible body copy and as anchor text on a brand-new indexable page — while the correct name sat unused in frontmatter. Now prefers frontmatter, and only renders a link when a guest entity page actually exists for that name (otherwise plain text, so a correct-but-pageless name like Ashwin Raj can't publish a 404). The link appears on its own once `extractGuest()` is fixed.
  - **Duplicate `og:type` on every page of the site: 31 → 0 (sitewide).** `_document.js` declared an `og:type` default while `SeoHead` emits a per-page one, and next/head isn't deduped against `next/document`'s Head — the exact trap the file's own comment warns about for `<meta name="description">`. Pre-existing, affected every page, not just these.
  - **The homepage claim was false.** `/` and `/newsletter` both promised "NO SPONSORSHIP CONTENT. NO PARTNER PROMOTIONS." while 18 of the 31 editions carry Newton reads. Reworded to "NO THIRD-PARTY SPONSORSHIPS. NO PAID PLACEMENTS." — accurate, since Newton is a sister company rather than a paid placement. The homepage newsletter band also now links to the archive, which it didn't.
  - Also: `h1 → h3` heading skip fixed in the Schedule III edition, and `getAllEditions()` memoized (it re-read and re-parsed all 31 files on every call — once per episode page, guest page and topic hub).
  - **Correction to the note above**: the `extractGuest()` damage is larger than first measured — **29** slugs carry role/company junk (not 13), **5** aren't people at all (`las-vegas-newest-attraction`, `helping-cannabis-start-ups-light-up`), **Kim Rivers is split** across `kim-rivers-part-1`/`part-2` with no canonical, and **74 of 303** episodes produce no guest entity. Deferred to its own branch — it's a 222-page entity refactor, not a content change.
  - **Correction on LinkedIn gating**: the articles are *not* auth-gated. A plain fetch returns HTTP 200 with the full body; they're blocked by robots.txt only. The GEO argument is unaffected (LinkedIn disallows GPTBot, ClaudeBot, PerplexityBot, CCBot, Google-Extended *and* `*`), but **Googlebot is explicitly allowed**, so the Google-side duplicate-content risk is realer than first stated. Since the on-site copies are near-verbatim, the cross-links and schema are chrome rather than substantive differentiation — the answer-first summary + FAQ blocks below are what would actually make the on-site version a different document.
- [x] Fixed duplicate URLs in the XML sitemap, found while verifying the above. All **9** static pages (`/`, `/episodes`, `/videos`, `/topics`, `/guests`, `/about`, `/newsletter`, `/privacy`, `/terms`) were emitted **twice** — once by `additionalPaths()` with its hand-set priority, once by next-sitemap's own page scan with the config default — so which priority Google honoured was arbitrary, and the entire point of `additionalPaths()` was being coin-flipped away on every build. The two copies also carried different `lastmod` timestamps. `transform()` now returns `null` for those paths so only the intentional version survives, and the list lives in one `STATIC_PAGES` const instead of being duplicated between the two functions. Sitemap went 852 → 843 URLs, zero duplicates, all 9 intended priorities intact. Pre-existing, not introduced by the newsletter work.

- [x] **Part 6 of `docs/analytics-spec.md` — all eight SEO/GEO gaps** (branch `seo-geo-part6`). Per-gap departures are tabulated in that doc's implementation-status section; what's worth keeping here is what the exercise found:
  - **`llms.txt` split into `/llms.txt` (17.9KB) + `/llms-full.txt` (699KB)**, shared builder in `app/lib/llms.js` so the two can't drift. The single file had reached 714KB, which is not a large index but a silently truncated one. Both unbounded lists it draws from are now capped — 25 recent episodes, 12 recent essays, descriptions cut to 200 chars (topics stay uncapped: a fixed taxonomy of 20 is bounded by the content model, and truncating it would make the hub list wrong rather than shorter). **`verify-site.mjs` check 14 asserts the 20KB budget**, and it earned its keep immediately: the first implementation came in at 39.6KB, because the AI episode summaries average **773 characters** each and 25 of those lines are 23KB on their own.
  - **Gap 2 ("llms.txt is stale, move generation into the build") is wrong and was not implemented.** The file has always been server-rendered per request from live RSS; the 304-vs-306 discrepancy was a stale CDN copy under `s-maxage=3600`. Doing what the spec asks would have made it *staler* — regenerating on deploy instead of hourly. The count now reads `episodes.length` so it matches the list beneath it.
  - **9 AI crawlers added to robots.txt**, including `OAI-SearchBot`, which is what backs ChatGPT *search* citations and is a different agent from `GPTBot`. The list is now split into retrieval vs training groups in `next-sitemap.config.js`: allowing only `GPTBot` was opting into training and out of the thing that actually sends referrals.
  - **287 `<video:video>` sitemap entries.** `<video:description>` is capped at 2048 characters and **235 of 287 catalogue descriptions exceed it** (max 4,993) because they carry the full YouTube description including chapters and links. An over-length field makes Google reject the whole entry, so they're truncated at the last whole word. This also gave video URLs a real `lastmod` from the committed catalogue — closing the "video lastmod is the build timestamp" item in the Hub layer below **without** the YouTube Data API call that item assumed it needed.
  - **`Clip` key-moment schema on 263 of 287 video pages**, parsed from the chapter list in each upload's own description (`app/lib/chapters.ts`) rather than from `raw_captions_srt` — captions carry timings but no section names, so titles would have had to be invented. 31 descriptions list chapters running past the upload's own duration (the list was written against a longer cut); the overrunning tail is dropped rather than discarding an otherwise good list. Chapters render visibly too, since structured data is supposed to describe what's on the page. Two things an independent review caught before merge: **`Clip.url` has to share the video page's own path** (a youtube.com watch URL, the natural choice because it seeks natively, makes the entire `hasPart` array ineligible), so clips point at `/videos/<slug>?t=N` and the page now honours `?t=` by passing `start=` to the embed; and **61 of 287 descriptions write chapter *ranges*** (`00:00 - 03:04 Title`), whose end timestamp was being glued to the front of 658 clip names — offsets were right, labels were not. Both fixed and re-verified across all 4,070 clips.
  - **Transcripts now render on video pages** — but the spec's "You already have every transcript" is false. **112 of 287** video pages get one. The ceiling is transcript coverage (116 of 304 episodes), i.e. the backfill in "MVP — now" below, not this work. FAQPage schema stays exclusive to the episode page: two URLs claiming the same Q&A pairs is the duplication Google actually collapses, unlike a shared transcript on two self-canonical, mutually-linked pages answering watch vs read intent.
  - **`interactionStatistic` is wired but inert until the next `video-catalog.yml` run.** `content/videos.json` only stores the display string (`"1.2K views"`), and parsing that back would publish 1,249 as a confident 1,200. `viewCountRaw` was added to the catalogue generator; the schema and sitemap both omit the node until it appears, so nothing is wrong in the meantime — it just isn't there yet. No local YouTube API key, so it could not be backfilled in this branch.
  - **Two site feeds**: `/rss.xml` (50 newest episodes) and `/newsletter/rss.xml` (all 32 essays), with `/feed` and `/feed.xml` 301'ing to the former. Neither carries an `<enclosure>` and `verify-site.mjs` asserts they never will — a site feed that looks like the podcast feed is how an aggregator ends up republishing the show from the wrong URL. The Simplecast feed keeps the unqualified "RSS" title in `_document.js`.
  - Verified against a running production build: `npm run build` green, `verify-site.mjs` **PASS** (19/19 routes covered, 902 sitemap URLs, 0 duplicates, 0 non-200, 80-page crawl clean), both feeds parse with `rss-parser`, and every new JSON-LD block parses with the expected keys.
- [x] **Automatic indexing for new First Principles editions** (`.github/workflows/index-new-pages.yml`, `bot/index_new_pages.py`). After each successful Vercel production deploy, the workflow finds any newsletter markdown that was added or changed. It checks the edition, its related episode page and `/newsletter` all serve 200, then submits them to **IndexNow** (Bing, Yandex and the other participating engines; Bing is what ChatGPT search and Copilot draw on). The key file is `app/public/c75b5bdcf73876e49ba9bf0f8a001402.txt`. It also resubmits `sitemap.xml` to Search Console. Things worth knowing:
  - **Google has no automated "Request indexing" for articles.** The Indexing API is only allowed for JobPosting and BroadcastEvent pages. Resubmitting the sitemap, plus internal links from `/newsletter`, the episode page and the guest page, is the automated limit. For a page that matters, Search Console's "Request indexing" button is still worth a click.
  - **The Google leg is best-effort.** Resubmitting a sitemap needs the `webmasters` scope and Full or Owner permission on the property. The SEO report's service account may only have read access, so a failure shows as a warning on the run and doesn't fail the job.
  - It triggers on `deployment_status`, not `push`, to keep video-catalog's "no workflow triggers on push" loop-safety invariant. Daily catalog deploys trigger it too, but they have no edition changes, so it exits in seconds. `workflow_dispatch` accepts paths for a manual resubmit.

- [x] **Weekly Report v2, Phase 1: AI and search visibility measured every Monday** (`bot/weekly_report.py`, spec `docs/report-v2-spec.md`). Writes `data/weekly/YYYY-MM-DD.json` and `data/reach.csv` from the existing SEO report workflow. The GEO work above now has a scoreboard:
  - **AI citation rate**: a fixed panel of questions (`data/ai_prompts.csv`) asked to Claude with web search each week, recording whether the answer cites dimepodcast.com or The Dime's YouTube videos, and which competitor domains get cited instead. AI assistants do not expose user prompts, so this is the direct measure.
  - **AI referrals** to the site (GA4 "AI Assistant" channel plus known assistant domains, with landing pages) and to YouTube videos (external referrer detail). Replaces the one number `ai_referrer_sessions()` gave the old report.
  - **Search**: YouTube search views (49 percent of episode video views in the first pull), branded vs non branded Google queries, question style queries as the AI Mode proxy, and YouTube thumbnail impressions and CTR from a Reporting API job.
  - First pull found GA4 total sessions are about 90 percent bot traffic (Direct, landing on "/", under 3 seconds of engagement), so only Organic Search and AI Assistant sessions are trusted as site numbers.

- [x] **Agent readiness (queued ahead of Report v2 Phases 2 and 3, order in `docs/report-v2-spec.md`).** Crawlers are served well (SSR pages, `llms.txt`, AI crawlers allowed, IndexNow). Agents acting for people are not: the guest and sponsor forms silently discard any submission that fills the hidden "Website" honeypot, which agents and autofill do; `llms-full.txt` is 861 KB and growing; nothing records which pages agents fetch. In order: fix the honeypots (shipped, PR #62), log agent visits into the weekly snapshot (**shipped**: `app/src/middleware.js` counts fetches by 24 known agents into Upstash Redis, read by `bot/agent_visits_client.py`; the retrieval class fetch count is a reach column), `.md` page variants and per topic `llms.txt` (shipped, see below), agent actions and sponsor facts in `llms.txt` (**shipped**: `/llms.txt` and `/llms-full.txt` open with a "For agents acting for a person" section giving the guest pitch and sponsorship inquiry endpoints, exact field names, limits, status codes, the email fallbacks and the instruction to omit the hidden anti-spam field, plus a "Sponsorship facts" section with only what `/sponsorship` already states; prices and asset counts come from `app/lib/sponsorOffer.js`, shared with the page, and the Apple rating from `app/lib/ratings.ts`, so nothing in it can drift from the site; the recent episode list dropped from 25 to 15 to pay for it), then an MCP server over the catalogue. (**shipped**, see the 2026-10-01 entry below.)

- [x] **Quick wins from the external growth audit (2026-09-16, branch `site-audit-quick-wins`).** The audit (v1.1, "Prepared by Alfred") was partly wrong about the site: it reported no Apple/Spotify path on the homepage (the hero has icon-only buttons) and no guest-pitch form (`/guests` has one), and it recommended Podcast schema that had already shipped. What it got right:
  - **"Weekly" was false.** The latest episode was Aug 4, 2026, and the four before it ran 2–3 weeks apart. Cadence claims were softened on home, about, sponsorship, `/videos` and the `/newsletter` meta description rather than removed outright ("Since 2020 · On Air", "Conversations with…"). **Still open:** the Kit form's own success message ("Look out for new releases every week!") lives in the verbatim embed in `ConvertKitEmbed.js` and has to be changed in Kit first, then re-copied.
  - **Rating is now fetched, not hand-typed.** `lib/ratings.ts` reads `content/ratings.json`, which `scripts/update-apple-ratings.mjs` refreshes daily (`.github/workflows/apple-ratings.yml`) by summing every Apple storefront's show page. Apple ratings are per-country, and the figure had drifted: the hard-coded 115 didn't match Apple's 114 (US 108, CA 3, AU 1, DE 1, PH 1). The script refuses to publish if the US page can't be read or if the count drops by more than 5, keeps a storefront's last figures when a fetch fails, and only commits on change.
  - **Newsletter signup on every episode page**, after the show notes, tracked as `signup_location: episode_inline` (already a registered value) with `episode_slug`.
  - **The site never linked its own social accounts**, which is why the audit marked LinkedIn "not found." Instagram and the LinkedIn company page (`/company/the-dime-podcast`, org 28969050) were added to the footer and to the Organization `sameAs`. **Facebook is still missing**: the page URL couldn't be confirmed from outside a login wall.
  - Nav label "Guests" → **"Be a Guest"** (the bare label read as a list of past guests), plus a soft "Already a listener?" Apple-rating note on `/guests`. The longer label crowded the nav at 481–720px, so the hamburger breakpoint moved from 480 to 720.

- [x] **Markdown page variants and per topic `llms.txt` (agent readiness, step 3).** Every episode, guest, First Principles edition and topic hub now has a plain text twin at its own URL plus `.md` (`/episodes/<slug>.md`, `/guests/<slug>.md`, `/newsletter/<slug>.md`, `/topics/<topic>.md`), served as `text/markdown` by `app/src/pages/api/markdown/[kind]/[slug].js` behind a rewrite in `next.config.js`, and built in `app/lib/markdown.js` from the same loaders the HTML pages use so the two cannot drift. Each carries title, one line summary, date, guest, canonical URL, audio and video links; episodes add show notes, takeaways, FAQ and the transcript under an AI note, editions carry the essay verbatim with a byline and no disclosure. Each HTML page links its twin with `<link rel="alternate" type="text/markdown">` (via `SeoHead`), and a request for the HTML URL with `Accept: text/markdown` is 302'd to the `.md` (a routing-layer redirect, so the CDN's cached HTML is never touched). `/topics/<slug>/llms.txt` is one topic's index (episodes with one line summaries, essays, and every entry's `.md` URL), built by `buildTopicLlms` in `app/lib/llms.js` from the same line builders as `/llms.txt`; the biggest hubs come to about 43 KB against 861 KB for the full catalogue. `/llms.txt` and `robots.txt` state the `.md` rule and the per topic index once each, as a rule rather than per line, which keeps the index at 18.2 KB of its 20 KB budget. `verify-site.mjs` check 14 now fetches one `.md` of each kind, one topic index, and the `Accept` redirect. The MCP server shipped 2026-10-01, see below.
- [x] **Agent readiness fixes from the 2026-10-01 adversarial audit (branch `agent-readiness-fixes`).** Four items, each measured against the live site before the change:
  - **Guest entities.** `company` and `Person.worksFor` now come only from `GUEST_COMPANY_MAP` in `app/lib/rss.ts`. The show notes' guest link is kept and shown as its hostname (`crescolabs.com`), labelled as a link, never as an employer. Before, ~126 of 250 guest pages published a name mashed out of a domain (`Crescolabs`, `Iheartjane`, personal sites like `Williemckenzie`), and `/guests/jamie-pearson` named an old episode's link as his employer while his own show notes said New Holland Group. URLs in JSON-LD and in every `.md` (show-notes links included) are stripped of `utm_*` (`withoutUtm()` in `app/lib/utm.ts`); the HTML pages keep their tags for click attribution. The guest link is taken from the guest's newest episode only, never backfilled from an older one, and the `Guest Links` detection now also matches the `<h2>` heading used since September 2026. Shown in HTML as "Show notes link: <host>". Every guest `Person` now carries `@id` `/guests/<slug>#person` and `url`, on the guest page and as the episode's `contributor`, so the two resolve to one entity; the placeholder `Guest` is no longer emitted as a Person. **Open:** fill `GUEST_COMPANY_MAP` with confirmed current employers; until then most guests show no company, which is the honest state.
  - **Server rendered search.** `/episodes?q=` is rewritten (`beforeFiles`, `next.config.js`) to `app/src/pages/episodes/search.js`, which renders only the matches, noindex, canonical `/episodes`. `/episodes.md` and `/episodes.md?q=` serve the archive and its results as Markdown; `Accept: text/markdown` on `/episodes?q=` 302s there. One word-AND search (`app/lib/episodeSearch.js`) runs on the server, in the browser and in MCP, so results never change on hydration. Terms are letters and digits in any script; a query with no searchable word returns nothing rather than everything; whitespace and control characters are collapsed and the Markdown heading puts the query in a code span, so a query cannot write its own Markdown onto the page. Typing in the box updates the URL with `history.replaceState` and triggers no server render, and every completed navigation re-reads `q`, so the header's Episodes link clears a search. The global `<meta name="robots" content="index, follow">` was removed from `_document.js` because it sat beside the per-page noindex as a second, conflicting tag.
  - **MCP server** at `/mcp` (`app/src/pages/api/mcp.js`): stateless Streamable HTTP, read only, no auth, tools `search_episodes`, `get_episode`, `get_page`, `list_topics`, `list_writing`. Documents are the same Markdown as the `.md` pages (builders moved to `app/lib/markdownDocs.js`), so the AI disclosure travels with them. Submissions are deliberately not tools: they reach a person's inbox. Batches are capped at 5 messages (an uncapped batch could run for 48 s and return 18 MB) and refused outright from clients that negotiated 2025-06-18 or later, where batching is gone from the spec. Rate limited to 60 requests a minute per client in the existing Upstash store, keyed on an HMAC of the IP under its own secret `MCP_RATE_LIMIT_SECRET` (never the store token, which the store sees) that expires with the window, failing open if the store is down. **Set `MCP_RATE_LIMIT_SECRET` in Vercel or there is no limit.** Client IP comes from Vercel's own headers on Vercel and the socket elsewhere. `Origin` policy: absent or any origin with a scheme and host is allowed (a public read-only server, extensions and editor webviews included); `null`, `file:` and hostless origins get 403. Search queries are stripped of every format character (including the Unicode tag block, which can hide an instruction in the echoed heading). A native form post gets a small HTML page back instead of raw JSON.
  - **Inquiry forms.** One spec, `app/lib/inquiryFields.js`, drives API validation, both forms' `maxLength` and the field text in `llms.txt`. The guest form's limits rose to match (pitch 1,000 to 4,000) because the documented limits were the ones agents follow. Over-length input is now a 400 with a `fields` array naming each problem instead of a silent cut and a 200. Both forms show which fields a 400 named, and both now carry `method="post"` and an `action`: before, a submit before hydration did a GET that put the email in the URL, which the page_view then sent to GA. A submission sent under 2 seconds after page load is delivered with a `[Check: ...]` subject prefix instead of being discarded behind a fake success, which is what a browser agent filling the form programmatically used to get. The honeypot still discards.
  - `scripts/verify-site.mjs`: `/episodes?q=280e`, `/episodes.md` and `/episodes.md?q=280e` are sampled, and check 15 accepts a page file reached only through a rewrite when its public URL is sampled (`REWRITTEN_ROUTE_SAMPLES`).

- [x] **The Answers column (`/answers`), written by the Isaac Burner bot.** A third content type at `app/content/answers/*.md`, loaded by `app/lib/answers.ts` and rendered by `app/src/pages/answers/[slug].js`. Each post answers one question, takes a position, and cites the episodes it drew from. Written by `bot/isaac_blogger.py` twice a week and **opened as a pull request**, never pushed to main.

  - **Why this is the highest-leverage GEO item that was left.** `FAQPage` was the site's strongest answer-engine asset and it existed on exactly one page type, gated behind transcript coverage (143 of 304 episodes). The column produces `FAQPage` pages that are not gated on anything except a question worth answering, and unlike an episode page it targets a question directly rather than a conversation that happens to contain one. Every post emits `FAQPage` (the headline question plus 2 to 4 related pairs, rendered visibly on the page, because schema whose answers are not visible is a structured-data violation) alongside `Article` via the new `createAnswerSchema()`.

  - **The disclosure is the design, not decoration.** The site's whole credibility split is that AI text carries `<AIDisclosure>` and human text does not, and `llms.txt` labels First Principles "Not AI-generated" directly above everything else. A named byline on AI-written opinion would quietly break that claim for every section below it. So: the byline is "Isaac Burner, AI analyst for The Dime" and that qualifier travels with it on the page, in the `.md` twin and in `llms.txt`; `createAnswerSchema()` sets `author` to the Organization rather than fabricating a `Person`, puts the persona in `creditText`, and carries a `disclaimer`. The Answers section in `llms.txt` is titled "Answers (AI written column)" and sits below First Principles.

  - **Grounding is enforced in code, not asked for in the prompt.** `rank_sources()` scores the catalogue against the question by term overlap and requires at least two distinct question terms and 40% of them before a question is used at all, so a query the catalogue cannot support produces no post rather than a generic one. `validate_post()` then rejects off-taxonomy topics, a cited slug that was not in the source material, an episode listed in frontmatter but never linked in the body, a body outside 350 to 700 words, and a title that is not a question. This is what keeps the column on the right side of Google's scaled content abuse policy: the cadence is two a week, every post is grounded in proprietary transcripts, and a human merges it.

  - **Accuracy gates (added after the Sep 30, 2026 audit).** Six forced runs produced five posts, and a line by line check against the transcripts found a fault in every one: a figure credited to a guest that only an AI summary said, an invented detail, a host's line attributed to a guest, a pre 2024 statistic presented as current, and a June 2025 special session described as upcoming. The writer had only ever seen the transcript pipeline's AI notes, and 408 of the 725 "verbatim quotes" in those notes are not in the transcript. Now: ranking adds BM25 over the full transcripts to the notes score; the writer gets dated, speaker labelled transcript excerpts as its only evidence and only the quotes that verify; `unverified_quotes()` checks every quotation in code; `stale_reason()` refuses a time sensitive post whose newest source is over 6 months old; and a Haiku fact check reads the full cited transcripts and rejects the post on any unsupported, misattributed or stale claim. Estimated at about $0.085 a post (writer about $0.05, check about $0.035), to be confirmed from the first `api-usage` artifact. **Open**: the paraphrased quotes also render on episode pages as quotes; that is a transcript pipeline fix, not this one.

  - **Question source.** Search Console queries from the last 90 days that are question shaped, get at least 2 impressions, and sit worse than average position 5. That is demand that exists and is currently landing on somebody else's page. Search Console is optional; a missing service account or an API outage falls through to unanswered FAQ pairs from transcripts of episodes the column has not cited yet, so a run degrades rather than fails.

  - **`/llms.txt` gets a pointer, not a listing.** The index was at 18.2 KB of its 20 KB budget and this column grows every few days, so listing the questions there would have passed on the day it shipped and failed the build within a month. The questions are listed in full at `/llms-full.txt` and in each topic's own index. The index is now 18.5 KB.

  - Wired into the sitemap (`/answers` at 0.8, posts at 0.7 with a real frontmatter `lastmod`), `robots.txt`, the `.md` rewrite and `Accept` negotiation, the per topic `llms.txt`, and `verify-site.mjs` checks 14 and 15. **Open**: `/answers` is linked sitewide from the footer only, not the header nav (seven items already), and topic hub *pages* list a topic's editions but not its answers, though the topic `llms.txt` does. Both are worth revisiting once the column has a body of posts. A Kit signup block on the post page is also deliberately deferred: `signup_location` is an enumerated GA4 dimension and a sixth value has to be registered first.

## Guardrails — how new pages stay correct

Every page renders `<SeoHead>` (`app/src/components/SeoHead.js`) instead of a hand-rolled `next/head` block. It owns title/description truncation (`truncateTitle`/`truncateDescription` in `app/lib/schema.ts`), the canonical tag, and OG/Twitter tags — so a new page can't reintroduce the duplicate-description or uncapped-length bugs by construction. Two enforcement layers back this up:

- **Lint**: `app/.eslintrc.json` restricts importing `next/head` outside `SeoHead.js` itself.
- **Build tripwire**: `npm run checkseo` (wired into `npm run build` via `app/package.json`) statically scans every page file and fails the build if anything imports `next/head` directly or renders a raw `<title>`/`<meta name="description">` tag. See `app/scripts/check-seo.mjs`.
- **Layout tripwire**: `npm run checklayout` (also wired into `npm run build`) statically scans every page, component and `globals.css` for the six source patterns behind the October 2026 design audit's defects: text under 12px, a page section with its own fixed 48px gutter instead of the `.wrap` shell, an inline `1fr 1fr` grid with no phone fallback, the display serif below 18px, a page that never uses the shell, and a text colour token (or the link hover colour) under 4.5:1 on any page background. See `app/scripts/check-layout.mjs`. It reads source, so it costs nothing and stays out of the capped rendered suite below.
- **Rendered-output suite**: `npm run verify` (`app/scripts/verify-site.mjs`), run in CI by [.github/workflows/site-checks.yml](.github/workflows/site-checks.yml). The two layers above read page *source*; this one reads *rendered HTML* from a built, running site, which is the only place a whole class of bug is visible at all — the duplicate `og:type` that shipped sitewide was invisible to a static scan because `_document.js` and `SeoHead.js` each emitted a legitimate-looking one.

New pages: add them to this list, don't hand-roll `<head>` tags, and this stays true without anyone having to remember to re-audit.

### The verification suite

16 checks: build-asset integrity and build-ID coherence; sitemap 200s, duplicate `<loc>`s and the 9 `STATIC_PAGES`; the full retired-slug redirect table (49 rows) including that each destination itself returns 200; an internal-link crawl; per-page head invariants (exactly one `<title>`/description/canonical/`og:type`, correct canonical, length caps, a resolving `og:image`); JSON-LD presence and parseability; `/robots.txt`, `/llms.txt`, `/sitemap.xml`, one `.md` page variant of each kind and one per topic `llms.txt` (each with its content type, plus the `Accept: text/markdown` redirect), no placeholder URLs in the agent text files, every topic index `robots.txt` advertises, and one episode count across `/llms.txt` and `/episodes`; and that the running site was built from the commit we expect.

That last one (check 16) answers a different question from the other fifteen. They all ask "is this site healthy?"; a Vercel build that fails after a bot commit leaves the *previous* deploy serving, which is perfectly healthy and completely stale — every URL 200s and the nightly goes green while `main` is not live. `scripts/write-build-info.mjs` writes `public/build-info.json` during `npm run build`, and the nightly production leg passes `--expect-commit=$GITHUB_SHA` (only on `main` — asserting it from a feature branch would be a guaranteed false red). A mismatch waits 90s before failing, so a deploy still in flight doesn't redden the run.

`npm run verify -- --mode=full --base=https://www.dimepodcast.com` points it at production. CI runs `--mode=sample` on PRs and the full sweep nightly at 16:00 UTC against both a fresh build and production — the nightly production leg exists because `video-catalog`, `transcript-pipeline` and `video-episode-map` commit straight to `main` and never pass through the PR gate.

Sample mode reads one URL per page type (15 pages); **full mode reads every URL in the sitemap** — all 899 — for the head, JSON-LD, asset and og:image checks too, not just for the sitemap 200s. Full mode takes ~16s locally. An early version scoped those checks to the 15-page sample in *both* modes, which meant the nightly production run — the only coverage for the three bots — inspected 15 pages out of 899, and 884 pages could have had a wrecked canonical with the run still green.

**Required status check.** This only functions as a gate if `Site Checks / verify` is a required status check on `main` in the repo's branch-protection settings. Without that it is a report that turns red and blocks nothing. (Relatedly, the workflow deliberately has no `paths:` filter — a filtered workflow never reports a status on PRs it skips, so as a required check it would hang every PR that doesn't touch `app/`.)

Three things worth knowing before changing it:

- **Every count-based check needs a lower bound.** `0 assets, 0 broken` prints the same green as `26 assets, 0 broken`. Each of these was demonstrated to pass while badly broken before floors were added: a build emitting no JavaScript, a sitemap that lost 286 URLs to a partial YouTube pull, a site with every internal link stripped, and every page's structured data deleted. `MIN_SITEMAP_URLS`, `MIN_CRAWLED`, `MIN_REDIRECTS` and the `assets.length === 0` / `buildIds.size === 0` arms exist for that reason — raise them when the site grows, lower them only deliberately. The redirect floor is load-bearing in a subtler way: `next.config.js` and the verifier share one table, so deleting rows removes them from the expectation *and* the site simultaneously, and only the floor notices.
- **A regex that misses must fail, not skip.** Check 10 originally read `if (canonical && …)`, so when its `rel`-before-`href` pattern didn't match it silently checked nothing — every canonical on the site could point at another domain and the run stayed green. Absence is now a failure, and both attribute orders are matched.

- **Check 15 is what keeps the suite honest.** It walks `src/pages/` and fails if any route has no sample URL covering it, so adding `src/pages/companies/[slug].js` without adding a sample URL fails the build rather than silently going unchecked. This is the mechanism; the list below is only the judgement it can't automate. Feature-gated routes (the Table for Six pilot under `/dinner`, which 404s while `DINNER_ENABLED` is unset) are covered by `GATED_ROUTE_SAMPLES`: check 15 requests every one and fails on a 5xx or no answer in either gate state, and when the gate is on the public dinner pages join the head-checked sample. The token and admin pages never do, because they are noindex and carry no canonical on purpose.
- **Check 1 cannot detect deploy skew, by construction.** Ahrefs reported 823 "links to broken JavaScript" in Aug 2026. Every one was a chunk from a *previous* build: the crawler read HTML under build A and fetched assets after build B replaced them, which is guaranteed to happen when two scheduled jobs redeploy production daily. The site was fine — all 899 URLs and every asset on the live build returned 200. **Do not weaken check 1 to make an external crawler's number go to zero**; nothing inside a single run can distinguish a genuinely broken build from a crawl that straddled a deploy, which is precisely why check 3 re-reads the build ID before believing a production failure.

### The bar for adding a check

The failure mode of a suite like this is bloat — it grows to 60 checks, takes 20 minutes, someone marks it non-blocking, and it stops mattering. A new check goes in only if **all three** hold:

1. **It's a sitewide invariant** — one rule covering every page, not an assertion about one page's content. "Every page has exactly one canonical" qualifies; "the about page mentions Newton" does not.
2. **It has already broken in production once, or it guards a dependency we don't control.** Every current check meets this: the duplicate `og:type` shipped sitewide, the sitemap really did emit 9 duplicate URLs (852 → 843), and `DEFAULT_OG_IMAGE` really is a Simplecast CDN URL that breaks the day the cover art is re-uploaded. No speculative checks.
3. **It's cheap** — HTTP-level, no new npm dependency, no headless browser.

**Deliberately not covered**: content correctness (that's the transcript pipeline's job), visual/CSS regressions, per-page copy, anything needing a browser, and anything that only reproduces on Vercel rather than `next start`.

**Budget**: sample mode stays under 6 minutes and the suite stays under ~20 checks. Breach either and something existing gets retired to make room, or the check doesn't go in. Without a number, "don't go overboard" is unenforceable.

One trap, learned the hard way: **measure lengths on decoded text**. An apostrophe serialises as `&#x27;` — 6 characters of markup for 1 of text — so a correctly-truncated 155-character description reads as 165 raw. The first run of check 11 failed on a page that was perfectly correct. And the cap is 70, not the commonly-cited 60: `buildPageTitle()` budgets 70 on purpose, because Google indexes the whole title and only truncates it for display (see the comment at `app/lib/schema.ts:35`).

**Publish written analysis here first, LinkedIn second.** The 31 backfilled editions inherit a duplicate-origin problem that can't be undone — LinkedIn's copy is older and on a stronger domain. Every edition from now on should go live at `/newsletter/<slug>` before or on the same day it posts to LinkedIn, with the LinkedIn version linking back to it. That makes this domain the demonstrable original and stops the problem recurring 31 more times.

## Success metrics — what "done" looks like

Baseline snapshot to be taken from a fresh Ahrefs re-crawl + Google Search Console export right after this branch ships (external tools, can't be pulled from inside a coding session):

- Ahrefs duplicate-description / description-too-long / title-too-long counts → 0
- GSC Coverage: `/videos`, `/topics`, `/guests` indexed-and-crawled, not just "discovered"
- GSC Performance: average position + clicks/impressions trending up month-over-month (the real organic-traffic signal)
- Core Web Vitals (mobile) in the "Good" band; Lighthouse SEO 100 / Best Practices 90+
- LLM/AI-referrer traffic (ChatGPT/Perplexity/Claude referrers in GA4/Vercel Analytics) — expect near-zero today, track as a leading indicator that the llms.txt + structured-data work is paying off

Re-check at +30 days (crawl-level fixes should be visible) and +60-90 days (organic traffic trend, which lags further behind).

## Checkpoints — dated targets for the 30-day content push

Run `python bot/coverage_report.py` to produce every leading metric below in
one shot. It reads `app/content/transcripts/*.json` + the live RSS feed, so
the measurement can't drift between checkpoints the way a hand-assembled
audit does. `--census` adds the YouTube reachability ceiling (needs OAuth,
spends quota — see the script docstring).

### Baseline — 2026-07-23

| Metric | Value |
|---|---|
| Published episodes | 303 |
| Episodes with a transcript | **63 (20.8%)** — 36 `youtube_captions`, 27 `riverside_transcript` |
| FAQ pairs / takeaways / quotes | 536 / 504 / 315 |
| Transcript words | 386,439 |
| Per-episode average | 8.5 FAQ, 8.0 takeaways, ~6,134 words |
| Companies with ≥2 episodes | 82 (of 500 distinct) |
| People with ≥2 episodes | 30 (of 236 distinct) |
| Distinct topics | 20 |

At full coverage those extrapolate to ~2,578 FAQ pairs and ~1.86M indexed
words — that ceiling, not a traffic number, is what the backfill is
actually buying.

### Day 1 gates

- [x] **External audit follow-ups, Sept 2026: agent index accuracy, topic briefs, schema, subscribe path.**
  - **"Per topic llms.txt 404s" was a placeholder, not a missing route.** Every `/topics/<slug>/llms.txt` served 200. `robots.txt` and `/llms.txt` described them with a literal `<slug>` pattern, the audit tool stripped it as an HTML tag, and got `/topics//llms.txt` (the "double slash") and `/episodes/.md`, which do 404. Neither file now contains an angle bracket placeholder: `robots.txt` lists every topic index by real URL (computed at build from published transcripts in `next-sitemap.config.js`), each topic line in `/llms.txt` carries its own index URL, and the `.md` example is a real episode. Paying for the ~1.5 KB of topic URLs cost four First Principles lines in `/llms.txt` (12 to 8; every edition is still in its topic index and in `/llms-full.txt`).
  - **"Stale episode counts" was two definitions, not staleness.** `/llms.txt` counted the list (305); the homepage and `/episodes` counted the highest Simplecast `itunes:episode` number (307), which has gaps. The HTML was the one overstating. Every "N episodes" claim now uses `episodes.length`; the highest number survives only as the "Ep. N" label. The llms header also states how many episodes have transcripts (143 of 305), since topic counts only cover those.
  - **Check 14 gained two assertions** (both regressions shipped to production, so they meet the bar): no `/<placeholder>` URL segment in `robots.txt`, `/llms.txt` or `/llms-full.txt`, every topic index `robots.txt` advertises returns 200, and the count in `/llms.txt` equals the one on `/episodes`.
  - **Topic briefs.** `bot/isaac_blogger.py` now writes, after its post, up to four briefs per run to `app/content/topic-briefs/<topic-slug>.md`: a five section synthesis (short version, agreement, disagreement, how the view changed, what it means for operators) of **every** transcribed episode on the topic, with its date, its AI notes (summary, takeaways, FAQ, labelled orientation only), its verified quotes and two transcript excerpts picked by the topic's terms. The largest topic is ~116K tokens, so nothing is trimmed today; past `ISAAC_BRIEF_SOURCE_CHARS` the oldest episodes lose FAQ, then takeaways, then quotes, then excerpts, never the summary. Topics with no brief go first, then any that have gained three or more episodes since theirs. `validate_brief()` rejects wrong section structure, links that are not source episodes, fewer than a quarter of the topic cited (4 to 15), more than 18 cited (so the fact check fits one Haiku call), and any quotation of three or more words that is not word for word in a cited transcript. It then gets the same fact check as a post, against the full transcripts of every cited episode, and is not written on any unsupported, misattributed or stale claim. The writer gets the same time rules as a post. Briefs render **only** in `/topics/<slug>/llms.txt` (no HTML page), under the Isaac Burner byline and an AI disclosure, and ride in the same pull request as the post. **Open**: whether a reviewed brief also earns a place on the topic hub page itself.
  - **Structured data.** `PodcastEpisode` now carries `@id`, `episodeNumber`, `duration`, `inLanguage`, `image`, `partOfSeries` (the homepage `PodcastSeries` by `@id`, with `webFeed`) and, where a transcript exists, `audio.transcript`. `PodcastSeries` gains `@id`, `webFeed` and `sameAs` for Apple, Spotify and YouTube.
  - **Subscribe path.** A Subscribe row (Apple Podcasts, Spotify, YouTube, RSS feed) sits under every episode's player, tracked as `link_location: episode_page`, and the footer's Listen column gains the Simplecast RSS feed. All of it reads from `app/lib/listenLinks.ts`. RSS clicks are deliberately not tracked: `platform` is a registered dimension with three values.
- [x] **Caption-track census** — run 1 of 2 complete (Actions run
  `30058384055`, 2026-07-24). Results below.
- [ ] **GSC Coverage export** — submitted vs discovered vs indexed. No bulk
  Index Coverage API exists (`bot/gsc_client.py` only wraps Search
  Analytics); this needs a manual Search Console UI export
  (Indexing → Pages) — the only gate left with no automated path.
- [ ] **GA4 AI-referrer sessions** (chatgpt.com, perplexity.ai, claude.ai) —
  `GA4Client.ai_referrer_sessions()` shipped and dispatched live
  2026-07-24 (Actions run `30095198022`): **Total: 0**. Not a trustworthy
  read yet, but for a benign reason, not a bug: the `NEXT_PUBLIC_GA_ID`
  gtag tag (`app/src/pages/_app.js`) only went live 2026-07-23 night —
  it's a build-time env var, so it only fires starting from the first
  deploy after it was set. The reported week (2026-07-15 to 2026-07-21)
  entirely predates it, and the "trailing 30 days" query is still inside
  GA4's standard-reporting processing lag (hours, sometimes ~1-2 days)
  on top of less than a day of real collection. Re-check in 24-48 hours
  once real data has had time to land — no property/tag fix needed.
  Separately found and **not yet fixed**: `EMAIL_PASSWORD` has been
  broken (SMTP auth failure) since 2026-07-17 — every run of
  `seo-report.yml` and `daily.yml` that reaches the email-send step has
  failed since then. Needs the Gmail App Password regenerated and
  re-saved to the secret (human action, not automatable).

#### Census result — the backfill is not source-limited, it is quota-limited

| Bucket | Count |
|---|---|
| Full-length uploads scanned | 262 |
| Already transcribed | 60 |
| **Matched + has captions — the pipeline can reach these today** | **149** |
| Matched but no caption track | 1 |
| No confident episode match | 6 |
| Not yet checked (quota budget) | 46 |

**Automated-path ceiling so far: 212 / 303 (70%)**, rising to ~258 (85%) if
the unchecked 46 carry captions at the same rate — which, at 149 of 150
checked, they almost certainly do.

This overturns the assumption the whole plan was built on. `SEO_ROADMAP.md`
said the Riverside source was exhausted and implied the backfill had run out
of runway; in fact **149 episodes are reachable by the existing automated
pipeline right now**, needing no new transcript source at all. The audio-only
re-upload theory was right: those uploads are invisible to `/videos` but
fully visible to `bot/youtube_client.py`, and YouTube captioned them.

The binding constraint is not transcript supply, it is YouTube quota:
`captions.list` costs 50 units per episode against 10,000/day, so the
pipeline can process at most ~190 episodes/day even ignoring the 6-hour
Actions job cap (~60-90 episodes/run at 4-6 min each).

Two cheap follow-ups worth taking:

- The **6 unmatched** uploads are worth 3 episodes, not 6. Checking each
  against the episodes published nearest it:
  - **3 are second videos for episodes that already have a transcript** —
    the Jushi/Virginia upload is the Trent Woloveck episode (he is Jushi's
    Chief Strategy Director), the White House CBD upload is the Bill
    Morachnick Charlotte's Web episode, and "Richard Proud" is the "Richie
    Proud" episode. Forcing these to match would have overwritten good
    transcripts, so the matcher declining was the right call. Note for W2:
    **one episode can have several videos**, so the video↔episode map has to
    be many-to-one, not a pair.
  - **3 are genuine gaps**: Jesse Redmond (2024-10-24), Erik Knutson /
    Keef Brands (2024-10-10), and Rena Sherbill.
- **The matcher's 60-day window is the reason for the Sherbill miss**, and
  it is a structural risk for back-catalog uploads generally: that episode
  published 2021-04-23 but was uploaded to YouTube 2021-07-08, 76 days
  later. The guest fast-path in `Matcher.find_best_match` normally rescues
  such cases before the window is ever consulted — which is how the Feb 2024
  bulk re-upload of 2019-2023 episodes matched at all — but it needs a
  *strict* name match, and "Rena Sherbill" against the RSS feed's "Rena
  Sherbill Senior Editor" scores 0.65 against a 0.85 threshold. Falling
  through to the scored path then puts it outside the window and it is
  dropped. Widening the window is the wrong fix (it invites bad matches);
  letting the fast path accept a full-name-contained-in-credit match is the
  narrow one.
- Only **1** upload genuinely lacks captions (the 2022 VetCBD episode), so
  "needs a different transcript source" is a ~1-episode problem among videos
  that exist. The real residual gap is the ~39 episodes with no full-length
  upload at all.

### Day 9 — 2026-07-31

Everything here is fully under our control. No traffic metric belongs in
this column; at 8 days post-resubmit those are noise, and reading them only
invites course-correcting on variance.

Targets raised after the census: the original ≥130 was set before we knew
149 episodes were already reachable, which made it a target we'd clear
without trying.

| Metric | Baseline | Target |
|---|---|---|
| Transcripts | 63 | ≥212, **and** every caption-having video exhausted |
| FAQ pairs | 536 | ≥1,800 |
| Transcript words | 386k | ≥1.3M |
| Episodes with `FAQPage` schema | 63 | = transcript count |
| `video-episode-map.json` | doesn't exist | ≥250 of ~287 videos mapped |
| `videoId` on newly written transcripts | 0 | 100% |
| Cross-links present in **server** HTML | 0 | 100% of mapped pairs, both directions |
| Episode pages with a followable Newton link | 48 (show notes only) | 303 |
| GSC submitted / discovered | 563 / TBD | 850 / ≥60% of 850 |
| `npm run build && npm run checkseo` | green | green |

**2026-07-24 progress**: `video-episode-map.json` generator shipped
(`bot/video_episode_map.py`) — reuses the existing `Matcher` from
`bot/simplecast_feed.py`, groups matches many-to-one, verified against
stubbed YouTube/RSS fixtures. Frontend plumbing shipped too:
`app/lib/videoEpisodeMap.ts` (typed forward/reverse lookups) and `videoId`
added to `TranscriptData` (`app/lib/transcripts.ts`); `npm run build &&
checkseo` green. **Not done yet**: the script hasn't been run against
live YouTube data (needs the same OAuth secrets as the census, only
available in Actions — no workflow dispatches it yet, unlike
`coverage-census.yml`), so `app/content/video-episode-map.json` doesn't
exist on disk, and the cross-link UI on episode/video page templates
hasn't been built. Both are next.

**2026-07-24 backfill dispatch** (Actions run `30094672346`,
`limit=262 max_new=35`): transcripts **66 → 81** (+15, confirmed via
`coverage_report.py`), each new record carrying a real `videoId` — first
production proof the PR #29 fix works. Fell well short of the 35 target:
aborted on the 5-consecutive-failure circuit breaker
(`bot/transcript_pipeline.py`) after hitting YouTube 403 quota errors at
~52 minutes in. The assumption that quota resets at midnight Pacific
(and so a 12:52 UTC dispatch would be on a fresh pool, clear of an
earlier same-day failed run at 02:13 UTC) **did not hold up**: this run's
own usage (15 successes + 6 failed attempts, all *new* API calls —
verified `bot/transcript_pipeline.py`'s "already exists" skip path is a
pure filesystem check, zero quota cost) totals nowhere near 10,000 units
on its own, so residual exhaustion from earlier in the day was still in
effect despite the theoretical reset window having passed. Ruled out a
concurrent scheduled run as the cause (`gh run list` shows no `schedule`-
triggered run fired in this window). **Lesson: don't plan same-day
redispatch timing around the assumed reset schedule — verify quota
headroom empirically before dispatching again.** Next dispatch should
wait for a day with a verified-clean quota start.

**2026-07-24 progress (2)**: both of the "next" items above are now built.
- **Map workflow** — `.github/workflows/video-episode-map.yml` dispatches
  `bot/video_episode_map.py` with the same YouTube OAuth secrets as the
  census, commits `app/content/video-episode-map.json` back using the
  transcript pipeline's rebase-and-retry push loop, and also runs weekly
  (Mon 14:00 UTC, an hour after the daily pipeline so the two don't contend
  for quota). `SCAN_LIMIT` is now read from the environment so the workflow's
  `scan_limit` input actually reaches the script — it was previously a
  hardcoded constant the input could not affect.
- **Cross-link UI** — episode pages render "Watch this episode" beneath the
  audio player (many-to-one: every mapped upload is listed, not just the
  first); video pages render "Full episode, transcript & show notes →"
  beneath the embed. Both resolve in `getStaticProps`, so the links are in
  **server** HTML. Both degrade to rendering nothing when the map file or
  `YOUTUBE_API_KEY` is absent — verified by a clean `npm run build &&
  checkseo` (556 pages) with the map file missing.
- **Matcher fix** — `_name_contained` lets the guest fast path accept a full
  name embedded in a longer RSS credit ("Rena Sherbill" in "Rena Sherbill
  Senior Editor", which scores 0.65 against the 0.85 threshold). The 60-day
  date window is deliberately unchanged. Guarded against false positives: a
  bare first name (<2 tokens) can never match, and "Richard Proud" still does
  not match "Richie Proud", so the three correctly-declined second-video
  uploads stay declined.

**Cross-verified against live YouTube data (2026-07-24)**, by generating the map
locally with a real `YOUTUBE_API_KEY` and building the site:
- 892 uploads on the channel → 341 full-length → **310 matched → 283 episodes**,
  comfortably past the Day-9 target of ≥250. 23 episodes have more than one
  video, confirming the many-to-one map shape was necessary.
- Build produced **843 pages** (up from 556 without the key — the 287 video
  pages). Both cross-link directions verified in **server** HTML via `curl`
  (no JS): the Chris Guthrie episode links to its video and the video links
  back. An unmapped episode renders no "Watch this episode" block.
- **Bug found and fixed by this exercise.** `bot/youtube_client.py` (which feeds
  the map) does not apply the 2024-02-28 audio-only-re-upload exclusion that
  `app/lib/youtube.ts:142` applies, so the map contained **30 video IDs with no
  `/videos/[slug]` page**. No broken links resulted — the UI resolves IDs
  through `getAllVideos()` and drops misses — but coverage was overstated: 283
  episodes appeared mapped while only 276 could render a link, and **7 episodes
  advertised nothing but pageless videos**. `build_map` now skips
  `AUDIO_ONLY_REUPLOAD_DATE`, keeping it in sync with `youtube.ts`.
- Note the two sides still use different duration floors (`youtube_client.py`
  1800s vs `youtube.ts` 180s). Left alone deliberately: that constant also
  governs the transcript pipeline, so changing it is out of scope here. Effect
  is under-inclusion (a missing link), not a broken one.

**Independent corroboration of the quota finding**: the live cross-verification
above exhausted the daily quota after only ~50 units of its own
(`playlistItems` + `videos.list` paging, twice), returning
`403 quotaExceeded`. That is nowhere near 10,000 units, so it confirms the
backfill dispatch's conclusion from a second direction: the pool was already
drained by earlier activity and did not reset on the assumed schedule. Treat
quota headroom as something to measure, never to assume.

**Still outstanding**: the map workflow has not been run yet, so the JSON does
not exist on disk and the cross-links render nothing in production until it is
dispatched once. That is the next action — and per the finding above, it should
wait for a day with verified-clean quota rather than an assumed reset.

**2026-07-27 — Newton link routing**: the sponsor slot, sponsor schema, and
`eighthrevolution.com` 301 all shipped (see Shipped). Episode pages carrying a
followable Newton link went 48 → 303. The slot was retargeted from
`/request-demo` to Newton's homepage before merge, and `?ref=dime` swapped for
UTM params so GA4 can attribute the traffic — both decisions are documented in
the Shipped entry and in `app/lib/sponsor.ts`. Two things this exercise
surfaced that are **not** fixed here:

- **`/videos/[slug]` cannot be built locally right now.** A full `npm run
  build` with the real `YOUTUBE_API_KEY` fails on `playlistItems API error:
  403` — the same quota exhaustion documented above, and now the third
  independent sighting of it. Verification was done with the key blanked
  (`YOUTUBE_API_KEY= npm run build`), which is the documented clean-degrade
  path: 556 pages, no video pages. Confirmed the 403 is pre-existing by
  reproducing it on an unmodified tree. Nothing in this change touches
  `/videos`.
- **Episode-page payload bloat.** `getStaticProps` in
  `app/src/pages/episodes/[slug].js` passes the full `relatedEpisodes`
  objects, each carrying its complete `showNotes` HTML, into `__NEXT_DATA__`
  — so every episode page ships up to 5 other episodes' show notes it never
  renders. This is the same bug already fixed for `/episodes` (see Shipped,
  "the `/episodes` list props were slimmed"), just not for the detail page.
  Found while counting Newton links in the built HTML: a naive grep reported
  194 pages carrying the show-notes sponsor link instead of 48, because the
  other 146 had it inside a *related* episode's serialized props.

### Day 30 — 2026-08-22

| Metric | Baseline | Target |
|---|---|---|
| Transcripts | 63 | ≥258 (85%); ~264 with the 6 unmatched hand-mapped. 303 needs a source for the ~39 episodes with no video at all |
| FAQ pairs | 536 | ≥2,190 |
| Transcript words | 386k | ≥1.58M |
| Company entity pages | 0 | ≥82, every one gated at ≥2 real episodes (build fails otherwise) |
| Topic hubs with aggregated FAQ blocks | 0 | 20 |
| `/questions` index | none | live, 1 URL |
| Episodes with a real `og:image` | 0 | = mapped count (`i.ytimg.com`, not `og-default.jpg`) |
| Video pages with chapters / `Clip` schema | 0 | ≥36 (the ones with stored `raw_captions_srt`) |
| Sitemap `video:video` + real video `lastmod` | 0 | ~287 |
| YouTube descriptions linking to episode pages | ~0 | ≥100 |
| GSC discovered | TBD | ≥90% of published URLs |
| GSC indexed | TBD | ≥60% **of the Day-1 URL set only** |
| GSC impressions | TBD | +30–60% |
| GSC clicks | TBD | +0–20% (lagging — don't over-read) |
| AI-referrer sessions | ~0 | first non-zero |

Indexation is deliberately scored only against URLs that existed on Day 1.
Anything published in week 2–3 will still be in Google's discovery queue on
Day 30, and judging it as "not indexed" would make a working plan look
broken.

### Corrections to earlier assumptions

- **The 28-topics-vs-20-hubs gap does not exist.** Measured over published
  episodes there are exactly 20 distinct topics, and all 20 have hubs. No
  work to do here.
- **The audio-only re-uploads are invisible to the site but visible to the
  pipeline.** The Feb 2024 bulk upload of 54 back-catalog episodes is
  filtered out of `/videos` by `app/lib/youtube.ts`, but `bot/youtube_client.py`
  filters only on duration — so those uploads are still candidates for the
  transcript pipeline, and YouTube auto-captions audio uploads. If they have
  caption tracks, that is ~54 episodes of coverage from a source the Riverside
  note above declared exhausted. The Day-1 census settles it.
- **One transcript was a superseded duplicate, now deleted.**
  `chris-guthrie-why-cannabis-companies-shouldnt-vibe-code-their-erp.json`
  (the lone `manual_transcript`) had no matching episode in the RSS feed, so
  it rendered nowhere. The same episode is published under
  `understand-this-before-you-use-ai-to-build-software-ft-chris-guthrie`,
  which already has a `youtube_captions` transcript generated 12 days later
  and strictly richer — it has `summary`, `entities`, and `raw_captions_srt`,
  none of which the manual one had. Deleted rather than renamed: renaming
  would have clobbered the better file. Real coverage was always 63, not 64.

## MVP — now

- [ ] **Fix `extractGuest()` in `app/lib/rss.ts`** (own branch). Measured over all 303 live feed items: 29 of 222 guest slugs carry role/company/title junk (`rena-sherbill-senior-editor-at-seeking-alpha-and-host-of-the-cannabis-investing-podcast`), 5 are not people at all (`las-vegas-newest-attraction`, `connecting-professional-cannabis-leaders`, `helping-cannabis-start-ups-light-up`, plus two title fragments), Kim Rivers is fragmented across `kim-rivers-part-1`/`part-2` with no canonical `kim-rivers`, and 74 episodes yield no guest entity at all. These are indexed URLs emitting `Person` JSON-LD with a non-person `name` — a structured-data correctness problem, not cosmetics. Bounded fix: tighten the extraction and add a hand-curated override map alongside the existing `GUEST_COMPANY_MAP`. Unblocks two newsletter guest cross-links for free (Ashwin Raj, Jonathan Black), which already carry the correct names in frontmatter.
- [ ] **Answer-first blocks on the newsletter editions** — the highest-value remaining GEO item, and the one thing that would make the on-site copies substantively different documents from the LinkedIn originals rather than better-wrapped duplicates. 30 of 31 bodies currently have no headings at all: an unbroken run of `<p>` with no passage boundaries for an extraction model to anchor on (which also leaves the `.prose-body h2/h3` CSS as dead code). In priority order: (a) a 2-3 sentence answer-first standfirst above the body, from a new `summary` frontmatter field distinct from the meta `description`; (b) 2-4 `##` section headings per edition; (c) 2-3 hand-written Q&A pairs per edition emitted as `FAQPage` JSON-LD through the existing `createFAQSchema()`. (c) is the single highest-leverage addition and reuses code that already ships — `FAQPage` is the type most often lifted into AI Overviews, and it's the one thing episode pages have that these don't. Needs Bryan's voice, so it's authoring work, not a code change.
- [ ] **Per-edition `og:image`** — every edition serves the generic `og-default.jpg`. For an audio episode page that's tolerable; for a text article the card image *is* the click driver on the channels this content travels on. These 31 are also the easiest case of the site-wide `og:image` gap: no rights problem, no external source, just a templated title card.
- [ ] Schema additions for `createArticleSchema()`: `dateModified`, `author.url` → `/about` (the site already emits `Person` schema for Bryan there, so the two should resolve to one entity instead of an unresolvable bare `author`), `inLanguage`, `mentions` for companies named in the body, and `name` + a matching `@id` on the `about` node so it resolves to the episode page's own `PodcastEpisode` node — the same `@id` trick the sponsor schema already uses. `BlogPosting` over `Article` isn't worth the churn; `speakable` is news-publisher-only, skip it.
- [ ] Link in-body person and company mentions to existing `/guests/[slug]` pages — the largest untapped internal-linking surface in the set (e.g. the Dr. Greenhouse edition names David Fetner, Hirsh Jain and Richie Proud in plain text, all three of whom have guest pages).
- [ ] `app/scripts/import-linkedin-editions.mjs` is dead code — it targets the personal LinkedIn data export, which by construction never contains company-page newsletters. Either delete it with its `turndown`/`node-html-parser` devDependencies, or rewrite its header so the next person doesn't reach for it.

- [ ] Split composite guest credits ("Kristin & Eric Rogers", "Emily Fisher & Dr June Chin") into separate `Person` entities instead of one combined entity page — needs real name-parsing, deliberately deferred when guest entity pages shipped (see Shipped) rather than guessed at with a quick regex
- [ ] Backfill AI transcripts for the remaining ~236 episodes that don't have one yet — this is the actual content-and-authority lever; the technical SEO/entity-page work only helps pages that have real content behind them. Two sources feed this, run separately:
  - `bot/transcript_pipeline.py` — YouTube captions, for any episode with a matched video (scheduled, ongoing, runs itself as new episodes/videos publish)
  - `bot/backfill_transcript.py` — manual one-off path for episodes with no YouTube captions, using a raw transcript pulled from Riverside.fm's internal transcript API (see PR #23, "Riverside pull 1"). **This source is now exhausted** — all 78 Riverside recordings on file (Feb 2025–present) are either already transcribed or matched and backfilled; every remaining episode predates Riverside adoption entirely. The next round needs a different transcript source (e.g. pulling audio straight from Simplecast through a transcription service) — there's no more low-hanging fruit from Riverside.

## Hub layer — next (as the library grows)

- [ ] `sameAs` links (LinkedIn/Twitter) on guest `Person` schema, once guest entity pages exist to source them from
- [ ] `og:image` is currently the same generic `og-default.jpg` on every episode page — no per-episode/guest thumbnail for social/LLM preview cards
- [x] ~~Sitemap `lastmod` for video pages still uses the build timestamp~~ — done as part of the Part 6 video-sitemap work (see Shipped). Neither option this item proposed was needed: `content/videos.json` is already committed and carries `publishedAt`, so `next-sitemap.config.js` reads it straight off disk for both the `lastmod` and the `<video:video>` entry. No API call, no build-time cache file.
