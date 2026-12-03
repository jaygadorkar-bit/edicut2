import type { EditingPackage } from "../../lib/subscriptions";
import { HomePricingSection } from "./PricingPacks";
import "../../styles/package-prices.css";
import "../../styles/pricing.css";

export function ServicePackages({
  packages,
  suppressFirstOrderOffer = false,
}: {
  packages: EditingPackage[];
  suppressFirstOrderOffer?: boolean;
}) {
  return (
    <HomePricingSection
      packages={packages}
      suppressFirstOrderOffer={suppressFirstOrderOffer}
      id="service-packages"
      className="service-packages pack-pricing"
    />
  );
}
