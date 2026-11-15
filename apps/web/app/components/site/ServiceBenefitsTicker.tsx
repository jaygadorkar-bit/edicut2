import { Check } from "lucide-react";

const serviceBenefits = [
  "48-hour first-cut target",
  "Custom dashboard for all your videos",
  "Free thumbnail with every video",
  "Full refund within 14 days if you’re not satisfied",
  "In-house video proofing tool",
  "Dedicated manager for every client",
  "Professional video editors",
] as const;

export function ServiceBenefitsTicker() {
  return (
    <div className="pack-value-strip home-hero-value-strip" role="region" aria-label="Video editing benefits">
      <div className="home-hero-value-strip__viewport" role="group" aria-label="Scrolling video editing benefits" tabIndex={0}>
        <div className="home-hero-value-strip__track">
          <ul className="home-hero-value-strip__group" aria-label="EdiCut service benefits">
            {serviceBenefits.map((benefit) => (
              <li key={benefit}><Check size={15} aria-hidden="true" />{benefit}</li>
            ))}
          </ul>
          <div className="home-hero-value-strip__group" aria-hidden="true">
            {serviceBenefits.map((benefit) => (
              <span key={benefit}><Check size={15} aria-hidden="true" />{benefit}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
