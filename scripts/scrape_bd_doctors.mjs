/**
 * Scraper bot for https://bddoctorsdirectory.com/doctors
 * Usage: node scripts/scrape_bd_doctors.mjs [--limit=120]
 */
import fs from "node:fs";
import path from "node:path";

const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? parseInt(limitArg.split("=")[1], 10) : 120;
const CONCURRENCY = 12;

async function fetchDoctorUrls() {
  const res = await fetch("https://bddoctorsdirectory.com/sitemap-doctors.xml");
  if (!res.ok) throw new Error(`Sitemap error: ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim());
}

async function scrapePage(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const html = await res.text();
    const ldScripts = [
      ...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
    ].map((m) => m[1]);

    let physician = null;
    let breadcrumbCity = null;
    let breadcrumbCategory = null;

    for (const raw of ldScripts) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.["@type"] === "Physician") physician = parsed;
        else if (parsed?.["@type"] === "BreadcrumbList" && Array.isArray(parsed.itemListElement)) {
          const cityItem = parsed.itemListElement[2];
          if (cityItem?.item && String(cityItem.item).includes("/doctors/")) {
            breadcrumbCity = cityItem.name || null;
          }
          const catItem = parsed.itemListElement[3];
          if (catItem?.item && String(catItem.item).includes("/doctors/")) {
            breadcrumbCategory = catItem.name || null;
          }
        }
      } catch {}
    }
    if (!physician?.name) return null;

    const specialty = String(physician.medicalSpecialty || breadcrumbCategory || "General Physician").trim();
    const categories = Array.isArray(physician.availableService)
      ? physician.availableService.map((s) => String(s).trim()).filter(Boolean)
      : [specialty];

    const chambers = (Array.isArray(physician.location) ? physician.location : []).map((loc) => ({
      name: String(loc?.name || "").trim(),
      address: loc?.address?.streetAddress ? String(loc.address.streetAddress).trim() : null,
      city: loc?.address?.addressLocality ? String(loc.address.addressLocality).trim() : null,
      phone: loc?.telephone ? String(loc.telephone).trim() : null,
      fee: loc?.priceRange ? String(loc.priceRange).trim() : null,
      mapUrl: loc?.hasMap ? String(loc.hasMap).trim() : null,
    }));

    const worksFor = (Array.isArray(physician.worksFor) ? physician.worksFor : [])
      .map((w) => String(w?.name || "").trim())
      .filter(Boolean);
    const hospitals = [...new Set([...worksFor, ...chambers.map((c) => c.name).filter(Boolean)])];
    const city = physician.address?.addressLocality || chambers.find((c) => c.city)?.city || breadcrumbCity || null;

    return {
      id: url.split("/").pop(),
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

async function main() {
  const urls = (await fetchDoctorUrls()).slice(0, LIMIT);
  console.log(`Scraping ${urls.length} doctors from bddoctorsdirectory.com...`);
  const docs = [];
  for (let i = 0; i < urls.length; i += CONCURRENCY) {
    const batch = urls.slice(i, i + CONCURRENCY);
    const res = await Promise.all(batch.map(scrapePage));
    for (const d of res) if (d) docs.push(d);
    console.log(`Progress: ${Math.min(i + CONCURRENCY, urls.length)}/${urls.length} (${docs.length} parsed)`);
  }

  const outPath = path.join(process.cwd(), "src", "data", "bd-doctors.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(docs, null, 2));
  console.log(`Saved ${docs.length} doctors to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
