import type { EditingPackage } from "../../lib/subscriptions";
import { formatPackagePrice } from "../../lib/subscriptions";

type PriceVariant = "card" | "compact" | "summary" | "portfolio";

export function PackagePriceDisplay({
  pack,
  unit,
  variant = "card",
}: {
  pack: EditingPackage;
  unit: string;
  variant?: PriceVariant;
}) {
  const hasSale = pack.regularPrice !== undefined
    && pack.saleDiscountPercent !== undefined
    && pack.regularPrice > pack.basePrice;

  return (
    <div className={`package-price-display package-price-display--${variant}${pack.packageType === "monthly" ? " package-price-display--monthly" : ""}${hasSale ? " package-price-display--sale" : ""}`}>
      {hasSale ? <span className="sr-only">Sale price </span> : null}
      <strong className="package-price-display__current">{formatPackagePrice(pack.basePrice)}</strong>
      {hasSale ? (
        <span className="package-price-display__details">
          <del className="package-price-display__regular"><span className="sr-only">Regular price </span>{formatPackagePrice(pack.regularPrice!)}</del>
          <span className="package-price-display__unit">{unit}</span>
        </span>
      ) : (
        <span className="package-price-display__unit">{unit}</span>
      )}
      {hasSale ? <span className="package-price-display__badge">{pack.saleDiscountPercent}% off</span> : null}
    </div>
  );
}
