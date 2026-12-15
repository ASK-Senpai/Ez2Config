import { business } from "@/lib/config/business";

export default function GrievanceContact({ className = "" }) {
  const { grievanceName, grievanceEmail, grievancePhone } = business;
  const link = "break-words text-accent hover:underline";

  if (!grievanceName && !grievanceEmail && !grievancePhone) return null;

  return (
    <section id="grievances" className={`scroll-mt-24 space-y-2 border-t border-border pt-5 ${className}`}>
      <h2 className="text-xl font-medium">Grievance contact</h2>
      {grievanceName && <p className="text-secondary">{grievanceName}</p>}
      {grievanceEmail && <p><a href={`mailto:${grievanceEmail}`} className={link}>{grievanceEmail}</a></p>}
      {grievancePhone && <p><a href={`tel:${grievancePhone}`} className={link}>{grievancePhone}</a></p>}
    </section>
  );
}
