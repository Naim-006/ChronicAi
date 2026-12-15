import { createAdminClient } from "@/lib/supabase/admin";
import snapshotDoctors from "@/data/bd-doctors.json";

export interface ScrapedChamber {
  name: string;
  address: string | null;
  city: string | null;
  phone: string | null;
  fee: string | null;
  mapUrl: string | null;
}

export interface ScrapedDoctor {
  source_url: string;
  name: string;
  alternate_name: string | null;
  specialty: string;
  categories: string[];
  city: string | null;
  hospitals: string[];
  primary_hospital: string | null;
  address: string | null;
  phone: string | null;
  fee: string | null;
  bmdc_number: string | null;
  image_url: string | null;
  chambers: ScrapedChamber[];
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDoctorUrlsFromSitemap(): Promise<string[]> {
  const res = await fetchWithTimeout("https://bddoctorsdirectory.com/sitemap-doctors.xml", 10000);
  if (!res.ok) {
    throw new Error(`Failed to fetch sitemap: ${res.status}`);
  }
  const xml = await res.text();
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim());
}

function extractDoctorFromHtmlFallback(html: string, url: string): ScrapedDoctor | null {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() || "";
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, "").trim() || "";
  const rawName = h1Match || titleMatch.split("|")[0]?.split("-")[0]?.trim() || "";
  if (!rawName || !/(dr\.|prof|doctor)/i.test(rawName)) {
    return null;
  }

  const cleanText = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

  const phoneMatch = cleanText.match(/(?:\+?88)?01[3-9]\d{8}/)?.[0] || null;
  const specMatch =
    cleanText.match(
      /\b(Cardiology|Cardiologist|Medicine|Neurology|Orthopedics|Gynecology|Pediatrics|Dermatology|ENT|Gastroenterology|Urology|Oncology|Psychiatry|Ophthalmology|Dental|Surgery|Nephrology|Endocrinology)\b/i
    )?.[1] || "General Physician";
  const cityMatch =
    cleanText.match(
      /\b(Dhaka|Chittagong|Chattogram|Sylhet|Khulna|Rajshahi|Rangpur|Mymensingh|Barishal|Comilla)\b/i
    )?.[1] || null;
  const imgMatch = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] || null;

  return {
    source_url: url,
    name: rawName.slice(0, 120),
    alternate_name: null,
    specialty: specMatch,
    categories: [specMatch],
    city: cityMatch,
    hospitals: [],
    primary_hospital: null,
    address: null,
    phone: phoneMatch,
    fee: null,
    bmdc_number: null,
    image_url: imgMatch,
    chambers: [],
  };
}

export async function scrapeDoctorPage(url: string): Promise<ScrapedDoctor | null> {
  try {
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) return null;
    const html = await res.text();

    const ldScripts = [
      ...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
    ].map((m) => m[1]);

    let physician: any = null;
    let breadcrumbCity: string | null = null;
    let breadcrumbCategory: string | null = null;

    for (const raw of ldScripts) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.["@type"] === "Physician") {
          physician = parsed;
        } else if (parsed?.["@type"] === "BreadcrumbList" && Array.isArray(parsed.itemListElement)) {
          const cityItem = parsed.itemListElement[2];
          if (cityItem?.item && String(cityItem.item).includes("/doctors/")) {
            breadcrumbCity = cityItem.name || null;
          }
          const catItem = parsed.itemListElement[3];
          if (catItem?.item && String(catItem.item).includes("/doctors/")) {
            breadcrumbCategory = catItem.name || null;
          }
        }
      } catch {
        // ignore malformed JSON-LD block
      }
    }

    if (!physician || !physician.name) {
      return extractDoctorFromHtmlFallback(html, url);
    }

    const specialty = String(
      physician.medicalSpecialty || breadcrumbCategory || "General Physician"
    ).trim();

    const categories: string[] = Array.isArray(physician.availableService)
      ? physician.availableService.map((s: any) => String(s).trim()).filter(Boolean)
      : [specialty];

    const rawLocations = Array.isArray(physician.location) ? physician.location : [];
    const chambers: ScrapedChamber[] = rawLocations.map((loc: any) => ({
      name: String(loc?.name || "").trim(),
      address: loc?.address?.streetAddress ? String(loc.address.streetAddress).trim() : null,
      city: loc?.address?.addressLocality ? String(loc.address.addressLocality).trim() : null,
      phone: loc?.telephone ? String(loc.telephone).trim() : null,
      fee: loc?.priceRange ? String(loc.priceRange).trim() : null,
      mapUrl: loc?.hasMap ? String(loc.hasMap).trim() : null,
    }));

    const worksForNames: string[] = Array.isArray(physician.worksFor)
      ? physician.worksFor.map((w: any) => String(w?.name || "").trim()).filter(Boolean)
      : [];
    const chamberNames = chambers.map((c) => c.name).filter(Boolean);
    const hospitals = [...new Set([...worksForNames, ...chamberNames])];

    const city =
      physician.address?.addressLocality ||
      chambers.find((c) => c.city)?.city ||
      breadcrumbCity ||
      null;

    return {
      source_url: physician.url || url,
      name: String(physician.name).trim(),
      alternate_name: physician.alternateName ? String(physician.alternateName).trim() : null,
      specialty,
      categories: [...new Set(categories)],
      city: city ? String(city).trim() : null,
      hospitals,
      primary_hospital: hospitals[0] || null,
      address: chambers[0]?.address || null,
      phone: physician.telephone ? String(physician.telephone).trim() : chambers[0]?.phone || null,
      fee: physician.priceRange ? String(physician.priceRange).trim() : chambers[0]?.fee || null,
      bmdc_number: physician.identifier?.value ? String(physician.identifier.value).trim() : null,
      image_url: physician.image ? String(physician.image).trim() : null,
      chambers,
    };
  } catch {
    return null;
  }
}

function stableNormalize(doc: ScrapedDoctor) {
  return JSON.stringify({
    name: doc.name,
    alternate_name: doc.alternate_name,
    specialty: doc.specialty,
    categories: [...(doc.categories || [])].sort(),
    city: doc.city,
    hospitals: [...(doc.hospitals || [])].sort(),
    primary_hospital: doc.primary_hospital,
    address: doc.address,
    phone: doc.phone,
    fee: doc.fee,
    bmdc_number: doc.bmdc_number,
    image_url: doc.image_url,
    chambers: doc.chambers || [],
  });
}

async function diffAndUpsertDoctors(results: ScrapedDoctor[]): Promise<{
  inserted: number;
  updated: number;
  unchanged: number;
  dbError?: string;
}> {
  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let dbError: string | undefined;

  if (results.length === 0) {
    return { inserted, updated, unchanged };
  }

  try {
    const admin = createAdminClient();
    const sourceUrls = results.map((r) => r.source_url);

    const { data: existingRows, error: fetchErr } = await admin
      .from("directory_doctors")
      .select(
        "source_url, name, alternate_name, specialty, categories, city, hospitals, primary_hospital, address, phone, fee, bmdc_number, image_url, chambers"
      )
      .in("source_url", sourceUrls);

    if (fetchErr) {
      return { inserted: 0, updated: 0, unchanged: 0, dbError: fetchErr.message };
    }

    const existingMap = new Map<string, string>();
    for (const row of existingRows || []) {
      existingMap.set(row.source_url, stableNormalize(row as ScrapedDoctor));
    }

    const toWrite: Array<ScrapedDoctor & { updated_at: string }> = [];
    const now = new Date().toISOString();

    for (const doc of results) {
      const existingSig = existingMap.get(doc.source_url);
      if (!existingSig) {
        inserted++;
        toWrite.push({ ...doc, updated_at: now });
      } else if (existingSig !== stableNormalize(doc)) {
        updated++;
        toWrite.push({ ...doc, updated_at: now });
      } else {
        unchanged++;
      }
    }

    if (toWrite.length > 0) {
      const { error: upsertErr } = await admin
        .from("directory_doctors")
        .upsert(toWrite, { onConflict: "source_url" });
      if (upsertErr) {
        dbError = upsertErr.message;
        inserted = 0;
        updated = 0;
      }
    }
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database error";
  }

  return { inserted, updated, unchanged, dbError };
}

export async function scrapeCustomWebUrl(targetUrl: string): Promise<{
  scraped: number;
  inserted: number;
  updated: number;
  unchanged: number;
  dbError?: string;
}> {
  const res = await fetchWithTimeout(targetUrl, 10000);
  if (!res.ok) {
    throw new Error(`Could not fetch URL (${res.status})`);
  }
  const html = await res.text();
  const origin = new URL(targetUrl).origin;

  // 1. Try parsing the page directly as a doctor profile
  const direct = await scrapeDoctorPage(targetUrl);
  const collected: ScrapedDoctor[] = [];
  if (direct) {
    collected.push(direct);
  }

  // 2. Also discover any doctor links on the page (for directory/hospital listing pages)
  const hrefs = [...html.matchAll(/href=["']([^"']*(?:\/doctor\/|\/doctors\/|dr-)[^"']*)["']/gi)]
    .map((m) => {
      try {
        return new URL(m[1], origin).toString();
      } catch {
        return null;
      }
    })
    .filter((u): u is string => Boolean(u && u !== targetUrl));

  const uniqueLinks = [...new Set(hrefs)].slice(0, 25);
  for (let i = 0; i < uniqueLinks.length; i += 5) {
    const batch = uniqueLinks.slice(i, i + 5);
    const settled = await Promise.all(batch.map((u) => scrapeDoctorPage(u)));
    for (const d of settled) {
      if (d) collected.push(d);
    }
  }

  const deduped = Array.from(new Map(collected.map((d) => [d.source_url, d])).values());
  const dbRes = await diffAndUpsertDoctors(deduped);

  return {
    scraped: deduped.length,
    inserted: dbRes.inserted,
    updated: dbRes.updated,
    unchanged: dbRes.unchanged,
    dbError: dbRes.dbError,
  };
}

export async function scrapeAndSaveDoctors(options?: {
  offset?: number;
  limit?: number;
  concurrency?: number;
  onlyNew?: boolean;
}): Promise<{
  scraped: number;
  inserted: number;
  updated: number;
  unchanged: number;
  saved: number;
  totalAvailable: number;
  remainingNew?: number;
  dbError?: string;
  crawlWarning?: string;
}> {
  const offset = options?.offset ?? 0;
  const limit = options?.limit ?? 25;
  const concurrency = options?.concurrency ?? 5;
  const onlyNew = options?.onlyNew ?? false;

  let totalInserted = 0;
  let totalUpdated = 0;
  let totalUnchanged = 0;
  let dbError: string | undefined;
  let crawlWarning: string | undefined;

  // On the first batch (offset === 0), ensure our pre-scraped snapshot is synced to DB first
  if (offset === 0 && Array.isArray(snapshotDoctors) && snapshotDoctors.length > 0) {
    const cleanedSnapshot: ScrapedDoctor[] = (snapshotDoctors as any[]).map((d) => ({
      source_url: d.source_url,
      name: d.name,
      alternate_name: d.alternate_name ?? null,
      specialty: d.specialty,
      categories: d.categories ?? [],
      city: d.city ?? null,
      hospitals: d.hospitals ?? [],
      primary_hospital: d.primary_hospital ?? null,
      address: d.address ?? null,
      phone: d.phone ?? null,
      fee: d.fee ?? null,
      bmdc_number: d.bmdc_number ?? null,
      image_url: d.image_url ?? null,
      chambers: d.chambers ?? [],
    }));
    const snapRes = await diffAndUpsertDoctors(cleanedSnapshot);
    totalInserted += snapRes.inserted;
    totalUpdated += snapRes.updated;
    totalUnchanged += snapRes.unchanged;
    if (snapRes.dbError) {
      dbError = snapRes.dbError;
      return {
        scraped: cleanedSnapshot.length,
        inserted: 0,
        updated: 0,
        unchanged: 0,
        saved: 0,
        totalAvailable: cleanedSnapshot.length,
        dbError,
      };
    }
  }

  // Attempt live crawl from bddoctorsdirectory.com
  let allUrls: string[] = [];
  try {
    allUrls = await fetchDoctorUrlsFromSitemap();
  } catch (err) {
    crawlWarning =
      err instanceof Error
        ? `Live site unreachable (${err.message}); synced from verified snapshot.`
        : "Live site unreachable; synced from verified snapshot.";
    return {
      scraped: 0,
      inserted: totalInserted,
      updated: totalUpdated,
      unchanged: totalUnchanged,
      saved: totalInserted + totalUpdated,
      totalAvailable: Array.isArray(snapshotDoctors) ? snapshotDoctors.length : 0,
      dbError,
      crawlWarning,
    };
  }

  let targetUrls = allUrls;
  if (onlyNew) {
    try {
      const admin = createAdminClient();
      const { data: existing } = await admin.from("directory_doctors").select("source_url");
      const existingSet = new Set((existing || []).map((r: { source_url: string }) => r.source_url));
      targetUrls = allUrls.filter((u) => !existingSet.has(u));
    } catch {
      // fall back to full list if query fails
    }
  }

  const slice = onlyNew ? targetUrls.slice(0, limit) : targetUrls.slice(offset, offset + limit);
  const results: ScrapedDoctor[] = [];
  for (let i = 0; i < slice.length; i += concurrency) {
    const batch = slice.slice(i, i + concurrency);
    const settled = await Promise.all(batch.map((u) => scrapeDoctorPage(u)));
    for (const doc of settled) {
      if (doc) results.push(doc);
    }
  }

  const liveRes = await diffAndUpsertDoctors(results);
  totalInserted += liveRes.inserted;
  totalUpdated += liveRes.updated;
  totalUnchanged += liveRes.unchanged;
  if (liveRes.dbError) dbError = liveRes.dbError;

  return {
    scraped: results.length,
    inserted: totalInserted,
    updated: totalUpdated,
    unchanged: totalUnchanged,
    saved: totalInserted + totalUpdated,
    totalAvailable: allUrls.length,
    remainingNew: onlyNew ? Math.max(0, targetUrls.length - slice.length) : undefined,
    dbError,
    crawlWarning,
  };
}
