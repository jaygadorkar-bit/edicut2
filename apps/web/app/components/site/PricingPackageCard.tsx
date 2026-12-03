import { Clock3, FileVideo, Film, Image, RotateCcw, Scissors, Upload, UserRoundCheck } from "lucide-react";
import { formatVideoRange, getIncludedEditorCount, type EditingPackage } from "../../lib/subscriptions";
import { PackageChoiceLink } from "./PackageChoiceLink";
import { PackagePriceDisplay, type PriceDiscountStage } from "./PackagePriceDisplay";

export function PricingPackageCard({ pack, index, discountStage, heading: Heading = "h3" }: {
  pack: EditingPackage;
  index: number;
  discountStage?: PriceDiscountStage;
  heading?: "h3" | "h4";
}) {
  const popular = pack.badge.toLowerCase().includes("popular");
  const titleId = `pack-${pack.slug}-name`;

  return <article id={`pack-${pack.slug}`} className={`pack-card neo-card ${popular ? "pack-card--recommended" : ""}`} aria-labelledby={titleId}>
    <div className="pack-card-heading">
      <Heading id={titleId}>{pack.name}</Heading>
      <span className="pack-card-badge">{pack.badge}</span>
    </div>
    <PackagePriceDisplay pack={pack} unit={pack.packageType === "monthly" ? "USD / month" : "USD / video"} variant="card" discountStage={discountStage} animateDelayMs={index * 160} />
    <PackageScope pack={pack} />
    <PackageChoiceLink to={`/pricing/${pack.slug}`} label={`Choose ${pack.name}`} className="pack-button" delay={index * 180} />
  </article>;
}

function PackageScope({ pack }: { pack: EditingPackage }) {
  if (pack.packageType === "monthly") {
    return <div className="pack-output neo-inset" aria-label="Monthly editing capacity">
      <p className="pack-monthly-capacity"><Clock3 size={19} aria-hidden="true" /><strong>{pack.editingHoursPerMonth} editing hours/month</strong></p>
      <p className="pack-monthly-estimate"><Film size={19} aria-hidden="true" /><span>Estimated: {formatVideoRange(pack.estimatedVideosPerMonth)} videos/month</span></p>
      <p><FileVideo size={19} aria-hidden="true" />{pack.editingHoursPerWorkday} editing hours / workday across {pack.workingDaysPerMonth} days</p>
      <FreeThumbnailNote />
      <PackageMetrics pack={pack} />
    </div>;
  }

  return <div className="pack-output neo-inset" aria-label="Single video scope">
    <p><FileVideo size={19} aria-hidden="true" /><strong>{pack.videoFormat}</strong></p>
    <p><Film size={19} aria-hidden="true" />Finished edit: {pack.finishedLength.toLowerCase()}</p>
    <p className="pack-output-raw-footage"><Upload size={19} aria-hidden="true" />Raw footage: {pack.rawFootageLimit.toLowerCase().replace(/ minutes?$/, " min")}</p>
    <FreeThumbnailNote />
    <PackageMetrics pack={pack} />
  </div>;
}

function FreeThumbnailNote() {
  return <p className="pack-thumbnail-benefit"><Image size={19} aria-hidden="true" /><span>Free thumbnail included</span><span className="pack-free-badge" aria-hidden="true">FREE</span></p>;
}

function PackageMetrics({ pack }: { pack: EditingPackage }) {
  const editorCount = getIncludedEditorCount(pack);
  const metrics = [
    ...(pack.packageType === "monthly" ? [] : [{ Icon: RotateCcw, value: pack.revisionRounds, label: pack.revisionRounds === 1 ? "Revision" : "Revisions" }]),
    { Icon: Scissors, value: editorCount, label: editorCount === 1 ? "Editor" : "Editors" },
    { Icon: UserRoundCheck, value: 1, label: "Manager" },
  ];

  return <dl className={`pack-metrics ${pack.packageType === "monthly" ? "pack-metrics--monthly" : ""}`}>
    {metrics.map(({ Icon, value, label }) => <div key={label}>
      <dt>{label}</dt>
      <dd><Icon size={15} aria-hidden="true" /><span>{value}</span></dd>
    </div>)}
  </dl>;
}
