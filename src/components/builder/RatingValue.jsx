import { ratingColor } from "@/lib/hardware/analysis/rating-policy";

export default function RatingValue({ rating, label, bar = false, value = false }) {
    if (!Number.isFinite(rating?.score)) return <span className="text-muted">Unavailable</span>;

    return (
        <div className="space-y-1">
            <p className={`font-medium ${ratingColor[rating.category] ?? "text-foreground"}`}>
                {rating.score}/100 <span className="text-xs">{rating.category}{value ? " Value" : ""}</span>
            </p>
            {bar && (
                <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
                    aria-valuenow={rating.score} className="h-1.5 overflow-hidden rounded-full bg-border">
                    <div className="h-full rounded-full bg-current" style={{ width: `${rating.score}%` }} />
                </div>
            )}
        </div>
    );
}
