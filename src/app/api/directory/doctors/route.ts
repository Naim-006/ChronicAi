import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import fallbackDoctors from "@/data/bd-doctors.json";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") || "").trim().toLowerCase();
  const city = (sp.get("city") || "").trim();
  const specialty = (sp.get("specialty") || "").trim();
  const hospital = (sp.get("hospital") || "").trim();
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const limit = Math.min(60, Math.max(1, parseInt(sp.get("limit") || "24", 10) || 24));

  let allDoctors: any[] = [];
  let source: "supabase" | "snapshot" = "snapshot";

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("directory_doctors")
      .select("*")
      .order("name", { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      allDoctors = data;
      source = "supabase";
    }
  } catch {
    // Fall back to scraped snapshot if table isn't migrated yet
  }

  if (allDoctors.length === 0) {
    allDoctors = Array.isArray(fallbackDoctors) ? fallbackDoctors : [];
  }

  // Build filter facets from full dataset
  const citiesSet = new Set<string>();
  const specialtiesSet = new Set<string>();
  const hospitalsSet = new Set<string>();

  for (const d of allDoctors) {
    if (d.city && !/^(dr\.|prof)/i.test(String(d.city).trim())) {
      citiesSet.add(String(d.city).trim());
    }
    if (d.specialty) specialtiesSet.add(String(d.specialty).trim());
    if (Array.isArray(d.hospitals)) {
      for (const h of d.hospitals) {
        if (h) hospitalsSet.add(String(h).trim());
      }
    }
  }

  // Apply filters
  const filtered = allDoctors.filter((d) => {
    if (city && (d.city || "").toLowerCase() !== city.toLowerCase()) return false;
    if (specialty) {
      const specMatch = (d.specialty || "").toLowerCase() === specialty.toLowerCase();
      const catMatch = Array.isArray(d.categories)
        ? d.categories.some((c: string) => c.toLowerCase() === specialty.toLowerCase())
        : false;
      if (!specMatch && !catMatch) return false;
    }
    if (hospital) {
      const hospMatch = Array.isArray(d.hospitals)
        ? d.hospitals.some((h: string) => h.toLowerCase() === hospital.toLowerCase())
        : false;
      if (!hospMatch) return false;
    }
    if (q) {
      const haystack = [
        d.name,
        d.alternate_name,
        d.specialty,
        d.city,
        d.primary_hospital,
        d.address,
        ...(Array.isArray(d.hospitals) ? d.hospitals : []),
        ...(Array.isArray(d.categories) ? d.categories : []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return NextResponse.json({
    source,
    doctors: paged,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    filters: {
      cities: [...citiesSet].sort(),
      specialties: [...specialtiesSet].sort(),
      hospitals: [...hospitalsSet].sort(),
    },
  });
}
