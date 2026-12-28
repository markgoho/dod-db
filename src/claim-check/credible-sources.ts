/**
 * Which sources a published Claim Check may cite. An allowlist, not a
 * denylist: scholarly publishers and journals, universities, reference works,
 * museums and antiquities authorities, mainstream news and science press, a
 * few working scholars' own sites, and our Scholarship Pages. Advocacy on
 * either side (apologetics ministries, counter-apologetics blogs), sermons,
 * transcripts and video sites are left out, so a card never rests on a
 * partisan or second-hand source.
 *
 * Links the model gave from memory (origin "model") count only once they are
 * shown to load: vetSources drops any credible link that is a 404 or won't
 * resolve, which catches invented URLs.
 */

import { mapLimit } from "./gemini.js";
import type { Claim, Source } from "./schemas.js";

const HOSTS = new Set([
  // Our own Scholarship Pages.
  "metadataoverdogma.fyi",
  // Publishers, journals and repositories.
  "doi.org",
  "cambridge.org",
  "academic.oup.com",
  "brill.com",
  "degruyterbrill.com",
  "degruyter.com",
  "journals.sagepub.com",
  "tandfonline.com",
  "jstor.org",
  "springer.com",
  "link.springer.com",
  "mdpi.com",
  "ncbi.nlm.nih.gov",
  "pmc.ncbi.nlm.nih.gov",
  "nature.com",
  "science.org",
  "philpapers.org",
  "assets.press.princeton.edu",
  "press.princeton.edu",
  "yalebooks.yale.edu",
  "library.imaging.org",
  "opg.optica.org",
  "ejournals.library.vanderbilt.edu",
  "jgrchj.net",
  "levantineceramics.org",
  "bibleinterp.arizona.edu",
  // Reference works.
  "en.wikipedia.org",
  "britannica.com",
  "worldhistory.org",
  "encyclopedia.com",
  "jewishencyclopedia.com",
  "bibleodyssey.org",
  "myjewishlearning.com",
  "biblicalarchaeology.org",
  "library.biblicalarchaeology.org",
  "biblegateway.com",
  "biblehub.com",
  "openstax.org",
  "plato.stanford.edu",
  "iep.utm.edu",
  // Museums and antiquities authorities.
  "antiquities.org.il",
  "dss.collections.imj.org.il",
  "deadseascrolls.org.il",
  "britishmuseum.org",
  // News and science press.
  "theguardian.com",
  "haaretz.com",
  "livescience.com",
  "popularmechanics.com",
  "nytimes.com",
  "bbc.com",
  "bbc.co.uk",
  "apnews.com",
  "reuters.com",
  "smithsonianmag.com",
  "nationalgeographic.com",
  "scientificamerican.com",
  "newscientist.com",
  // Scholars' own sites.
  "ehrmanblog.org",
]);

/** University and research domains, anywhere. */
const ACADEMIC =
  /\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$|^(repozytorium\.uw\.edu\.pl|pthu\.nl|rune\.une\.edu\.au)$/;

export function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

export function isCredible(source: Source): boolean {
  if (source.origin === "scholarship") return Boolean(source.url);
  if (!source.url) return false;
  const host = hostOf(source.url);
  if (!host) return false;
  return HOSTS.has(host) || ACADEMIC.test(host);
}

export function credibleSources(sources: Source[]): Source[] {
  const seen = new Set<string>();
  return sources.filter(s => {
    if (!isCredible(s) || seen.has(s.url!)) return false;
    seen.add(s.url!);
    return true;
  });
}

/** False only when the link is clearly dead (404/410, or the host won't resolve). */
async function linkLoads(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      },
    });
    await response.body?.cancel();
    return response.status !== 404 && response.status !== 410;
  } catch (error) {
    // A slow site isn't a dead one.
    return error instanceof Error && error.name === "TimeoutError";
  }
}

/**
 * Set `check.published` on every flagged claim: its credible sources whose
 * links load. A claim left with none is held back from the published video.
 */
export async function vetSources(claims: Claim[]): Promise<Claim[]> {
  const urls = new Set<string>();
  for (const c of claims) {
    if (c.flagged && c.check) {
      for (const s of credibleSources(c.check.sources)) urls.add(s.url!);
    }
  }
  const alive = new Map<string, boolean>();
  await mapLimit([...urls], 8, async url => {
    alive.set(url, await linkLoads(url));
  });
  const dead = [...alive].filter(([, ok]) => !ok).map(([url]) => url);
  console.log(
    `  ${urls.size} credible link(s) checked, ${dead.length} dead${dead.length ? `:\n    ${dead.join("\n    ")}` : ""}`,
  );
  return claims.map(c =>
    c.flagged && c.check
      ? {
          ...c,
          check: {
            ...c.check,
            published: credibleSources(c.check.sources).filter(
              s => alive.get(s.url!) !== false,
            ),
          },
        }
      : c,
  );
}
