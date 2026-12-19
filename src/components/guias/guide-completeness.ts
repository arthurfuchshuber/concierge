// Calculates a guide completeness score 0-100 based on filled fields.
// Uses only fields available in listMyProperties.
export function guideCompleteness(p: {
  name?: string | null;
  tagline?: string | null;
  hero_image_url?: string | null;
  hasHero?: boolean;
  address?: string | null;
  city?: string | null;
  wifi_ssid?: string | null;
  checkin_time?: string | null;
  checkout_time?: string | null;
}): { score: number; label: string; color: string } {
  const checks = [
    !!p.name,
    !!p.tagline,
    !!(p.hasHero ?? p.hero_image_url),
    !!p.address,
    !!p.city,
    !!p.wifi_ssid,
    !!p.checkin_time,
    !!p.checkout_time,
  ];
  const score = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  if (score >= 90) return { score, label: "Completo", color: "bg-success" };
  if (score >= 60) return { score, label: "Bom", color: "bg-warning text-warning-foreground" };
  return { score, label: "Incompleto", color: "bg-destructive" };
}
