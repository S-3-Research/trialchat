import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { CONSENT_VERSION, EMAIL_RE, isValidPhone, type ContactSite } from "@/lib/contactRequests";

export const runtime = "nodejs";

const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : undefined;
};

function cleanSite(v: unknown): ContactSite | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  const site: ContactSite = {
    facility_name: str(s.facility_name, 300),
    city: str(s.city, 120),
    state: str(s.state, 120),
    zipcode: str(s.zipcode, 20),
    country: str(s.country, 120),
  };
  return Object.values(site).some(Boolean) ? site : null;
}

/**
 * A user's opt-in to be contacted by a trial's study team. Stored for the
 * ops team to follow up; nothing is forwarded to the site from here.
 */
export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const trialId = str(body.trial_id, 64);
  const name = str(body.name, 120);
  const email = str(body.email, 254);
  const phone = str(body.phone, 40);
  const consentText = str(body.consent_text, 2000);
  const consentVersion = str(body.consent_version, 40);
  const preferred = body.preferred === "phone" ? "phone" : "email";
  const relationship = body.relationship === "self" || body.relationship === "caregiver" ? body.relationship : null;
  const age = typeof body.age === "number" && Number.isInteger(body.age) && body.age > 0 && body.age < 130 ? body.age : null;

  const errors: string[] = [];
  if (!trialId) errors.push("trial_id");
  if (!name) errors.push("name");
  if (!email && !phone) errors.push("email_or_phone");
  if (email && !EMAIL_RE.test(email)) errors.push("email");
  if (phone && !isValidPhone(phone)) errors.push("phone");
  if ((preferred === "phone" && !phone) || (preferred === "email" && !email)) errors.push("preferred");
  // The client must have shown the current consent wording.
  if (!consentText || consentVersion !== CONSENT_VERSION) errors.push("consent");
  if (errors.length) return NextResponse.json({ error: "Invalid request", fields: errors }, { status: 400 });

  const { error } = await supabase.from("trialchat_contact_requests").insert({
    trial_id: trialId,
    trial_title: str(body.trial_title, 500) ?? null,
    site: cleanSite(body.site),
    name,
    email: email ?? null,
    phone: phone ?? null,
    preferred_contact: preferred,
    relationship,
    age,
    zipcode: str(body.zipcode, 10) ?? null,
    consent_version: consentVersion,
    consent_text: consentText,
    guest_user_id: str(body.guest_user_id, 100) ?? null,
    is_test: body.is_test === true,
    source_thread_id: str(body.source_thread_id, 100) ?? null,
    source_search_id: str(body.source_search_id, 100) ?? null,
  });

  if (error) {
    console.error("[contact-requests] Supabase insert error:", error.message);
    return NextResponse.json({ error: "Could not save request" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
