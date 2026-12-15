import { business } from "@/lib/config/business";
import { policyLinks, publicLinks } from "@/lib/config/public-links";

export default function sitemap() {
  if (!business.website) return [];
  return [...publicLinks, ...policyLinks]
    .filter(([, path]) => !path.includes("#"))
    .map(([, path]) => ({ url: new URL(path, business.website).href }));
}
