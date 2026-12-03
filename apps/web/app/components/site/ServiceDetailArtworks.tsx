import "../../styles/service-detail-artworks.css";

type ServiceArchetype = "vertical" | "podcast" | "thumbnail" | "widescreen";

function getServiceArchetype(slug: string): ServiceArchetype {
  if (
    slug === "instagram-reels-editing" ||
    slug === "tiktok-video-editing" ||
    slug === "short-form-video-editing"
  ) {
    return "vertical";
  }
  if (slug === "podcast-video-editing") return "podcast";
  if (slug === "youtube-thumbnail-design") return "thumbnail";
  return "widescreen";
}

export function ServiceOverviewArtwork({ slug }: { slug: string }) {
  const archetype = getServiceArchetype(slug);

  if (archetype === "vertical") {
    return (
      <svg
        className="sd-art sd-art--overview sd-art--vertical"
        viewBox="0 0 560 270"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <ellipse cx="280" cy="142" rx="210" ry="102" className="sd-art__halo" />

        {/* Left floating 9:16 format chip */}
        <g className="sd-art__raised sd-art__float-slow">
          <rect x="48" y="64" width="128" height="82" rx="18" className="sd-art__surface" />
          <rect x="64" y="80" width="38" height="50" rx="8" className="sd-art__inset" />
          <rect x="70" y="88" width="26" height="34" rx="4" className="sd-art__crop-guide" />
          <rect x="112" y="86" width="46" height="9" rx="4.5" className="sd-art__slate" />
          <rect x="112" y="102" width="34" height="7" rx="3.5" className="sd-art__slate-light" />
          <rect x="112" y="116" width="42" height="10" rx="5" className="sd-art__rose" />
        </g>

        {/* Left lower audio meter pill */}
        <g className="sd-art__raised sd-art__float-alt">
          <rect x="68" y="168" width="114" height="54" rx="16" className="sd-art__surface" />
          {[14, 24, 18, 30, 22, 28, 16, 20].map((h, i) => (
            <rect
              key={i}
              x={84 + i * 11}
              y={195 - h / 2}
              width="6"
              height={h}
              rx="3"
              className={`sd-art__wave-bar ${i === 3 || i === 5 ? "sd-art__accent" : "sd-art__slate"}`}
              style={{ animationDelay: `${i * 0.14}s` }}
            />
          ))}
        </g>

        {/* Center 9:16 Vertical Studio Phone */}
        <g className="sd-art__raised">
          <rect x="210" y="18" width="140" height="234" rx="26" className="sd-art__surface" />
          <rect x="221" y="30" width="118" height="210" rx="18" className="sd-art__inset" />
          <rect x="259" y="37" width="42" height="5" rx="2.5" className="sd-art__slate-light" />

          {/* Stylized creator frame */}
          <circle cx="280" cy="96" r="21" className="sd-art__slate-light" />
          <path d="M245 148c4-20 18-30 35-30s31 10 35 30v12h-70v-12Z" className="sd-art__slate" />

          {/* Animated 4:5 grid safe zone overlay */}
          <rect x="232" y="58" width="96" height="114" rx="10" className="sd-art__crop-guide" />
          <path d="M236 72v-10h10M324 72v-10h-10M236 158v10h10M324 158v10h-10" className="sd-art__accent-stroke sd-art__pulse" />

          {/* Animated kinetic caption bars */}
          <rect x="242" y="178" width="76" height="13" rx="6.5" className="sd-art__surface" />
          <rect x="248" y="182" width="24" height="5" rx="2.5" className="sd-art__accent sd-art__caption-1" />
          <rect x="276" y="182" width="36" height="5" rx="2.5" className="sd-art__slate sd-art__caption-2" />

          <rect x="252" y="196" width="56" height="11" rx="5.5" className="sd-art__surface" />
          <rect x="260" y="199.5" width="40" height="4" rx="2" className="sd-art__slate sd-art__caption-3" />

          {/* Bottom scrubber */}
          <rect x="234" y="218" width="92" height="10" rx="5" className="sd-art__surface" />
          <rect x="237" y="220.5" width="34" height="5" rx="2.5" className="sd-art__rose" />
          <path d="M242 214v18" className="sd-art__accent-stroke sd-art__playhead-short" />
        </g>

        {/* Right floating B-roll + typography card */}
        <g className="sd-art__raised sd-art__float-alt">
          <rect x="382" y="48" width="132" height="90" rx="18" className="sd-art__surface" />
          <rect x="396" y="62" width="104" height="46" rx="10" className="sd-art__inset" />
          <path d="m406 102 22-27 20 27h-42Zm30 0 22-34 32 34h-54Z" className="sd-art__slate-light" />
          <circle cx="481" cy="75" r="6" className="sd-art__rose" />
          <rect x="396" y="116" width="62" height="8" rx="4" className="sd-art__slate" />
          <circle cx="490" cy="120" r="8" className="sd-art__accent sd-art__pulse" />
        </g>

        {/* Right lower floating play/export badge */}
        <g className="sd-art__raised sd-art__float-slow">
          <rect x="392" y="160" width="116" height="60" rx="18" className="sd-art__surface" />
          <circle cx="424" cy="190" r="18" className="sd-art__accent" />
          <path d="m419 182 13 8-13 8v-16Z" fill="white" />
          <rect x="450" y="181" width="44" height="7" rx="3.5" className="sd-art__slate" />
          <rect x="450" y="194" width="32" height="6" rx="3" className="sd-art__slate-light" />
        </g>
      </svg>
    );
  }

  if (archetype === "podcast") {
    return (
      <svg
        className="sd-art sd-art--overview sd-art--podcast"
        viewBox="0 0 560 270"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <ellipse cx="280" cy="140" rx="220" ry="102" className="sd-art__halo" />

        {/* Main Dual-Cam Podcast Console */}
        <g className="sd-art__raised">
          <rect x="88" y="28" width="384" height="214" rx="22" className="sd-art__surface" />
          <circle cx="110" cy="48" r="4" className="sd-art__slate-light" />
          <circle cx="124" cy="48" r="4" className="sd-art__slate-light" />
          <circle cx="138" cy="48" r="4" className="sd-art__slate-light" />
          <rect x="396" y="40" width="56" height="16" rx="8" className="sd-art__inset" />
          <circle cx="408" cy="48" r="4" className="sd-art__accent sd-art__pulse" />
          <rect x="418" y="45" width="24" height="6" rx="3" className="sd-art__slate" />

          {/* Camera A */}
          <rect x="108" y="66" width="164" height="102" rx="13" className="sd-art__inset" />
          <circle cx="190" cy="103" r="18" className="sd-art__slate-light" />
          <path d="M158 152c4-18 15-26 32-26s28 8 32 26v6h-64v-6Z" className="sd-art__slate" />
          <rect x="114" y="72" width="152" height="90" rx="10" className="sd-art__cam-ring sd-art__cam-ring--a" />

          {/* Camera B */}
          <rect x="288" y="66" width="164" height="102" rx="13" className="sd-art__inset" />
          <circle cx="370" cy="103" r="18" className="sd-art__slate-light" />
          <path d="M338 152c4-18 15-26 32-26s28 8 32 26v6h-64v-6Z" className="sd-art__slate" />
          <rect x="294" y="72" width="152" height="90" rx="10" className="sd-art__cam-ring sd-art__cam-ring--b" />

          {/* Dual Audio Tracks + Playhead */}
          <rect x="108" y="180" width="344" height="46" rx="11" className="sd-art__inset" />
          {Array.from({ length: 24 }).map((_, i) => {
            const h = 8 + ((i * 11 + 5) % 18);
            return (
              <rect
                key={i}
                x={122 + i * 13.5}
                y={203 - h / 2}
                width="6"
                height={h}
                rx="3"
                className={`sd-art__wave-bar ${i % 5 === 0 ? "sd-art__accent" : "sd-art__slate"}`}
                style={{ animationDelay: `${(i % 8) * 0.12}s` }}
              />
            );
          })}
          <path d="M156 175v56" className="sd-art__accent-stroke sd-art__playhead-wide" />
        </g>

        {/* Floating studio mic chip */}
        <g className="sd-art__raised sd-art__float-slow">
          <circle cx="478" cy="78" r="28" className="sd-art__accent" />
          <rect x="472" y="64" width="12" height="20" rx="6" fill="white" />
          <path d="M466 80c0 7 5.4 12 12 12s12-5 12-12m-12 12v6" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  if (archetype === "thumbnail") {
    return (
      <svg
        className="sd-art sd-art--overview sd-art--thumbnail"
        viewBox="0 0 560 270"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <ellipse cx="280" cy="140" rx="220" ry="102" className="sd-art__halo" />

        {/* Main 16:9 Thumbnail Canvas */}
        <g className="sd-art__raised">
          <rect x="96" y="34" width="368" height="206" rx="22" className="sd-art__surface" />
          <rect x="114" y="52" width="332" height="170" rx="14" className="sd-art__inset" />

          {/* Rule-of-thirds grid */}
          <path d="M224 52v170M336 52v170M114 109h332M114 165h332" className="sd-art__grid-line" />

          {/* Focal subject */}
          <circle cx="352" cy="120" r="34" className="sd-art__slate-light" />
          <path d="M300 206c7-30 25-44 52-44s45 14 52 44v16H300v-16Z" className="sd-art__slate" />
          <circle cx="352" cy="120" r="46" className="sd-art__crop-guide" />

          {/* Bold title punch blocks */}
          <rect x="134" y="88" width="136" height="26" rx="8" className="sd-art__surface sd-art__caption-1" />
          <rect x="144" y="96" width="102" height="10" rx="5" className="sd-art__slate" />
          <rect x="134" y="124" width="112" height="28" rx="8" className="sd-art__accent sd-art__caption-2" />
          <rect x="146" y="133" width="84" height="10" rx="5" fill="white" />
          <rect x="134" y="164" width="86" height="14" rx="7" className="sd-art__rose sd-art__caption-3" />
        </g>

        {/* Left floating palette card */}
        <g className="sd-art__raised sd-art__float-slow">
          <rect x="44" y="78" width="76" height="114" rx="18" className="sd-art__surface" />
          <circle cx="82" cy="106" r="13" className="sd-art__accent" />
          <circle cx="82" cy="138" r="13" className="sd-art__slate" />
          <circle cx="82" cy="170" r="13" className="sd-art__rose" />
        </g>

        {/* Right floating check/CTR badge */}
        <g className="sd-art__raised sd-art__float-alt">
          <circle cx="478" cy="74" r="28" className="sd-art__surface" />
          <path d="m466 74 8 8 16-18" className="sd-art__accent-stroke" />
        </g>
      </svg>
    );
  }

  // Widescreen 16:9 NLE Studio
  return (
    <svg
      className="sd-art sd-art--overview sd-art--widescreen"
      viewBox="0 0 560 270"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="280" cy="140" rx="225" ry="104" className="sd-art__halo" />

      {/* Main NLE Studio Frame */}
      <g className="sd-art__raised">
        <rect x="92" y="24" width="376" height="222" rx="22" className="sd-art__surface" />
        <circle cx="114" cy="44" r="4" className="sd-art__slate-light" />
        <circle cx="128" cy="44" r="4" className="sd-art__slate-light" />
        <circle cx="142" cy="44" r="4" className="sd-art__slate-light" />
        <rect x="386" y="36" width="62" height="16" rx="8" className="sd-art__inset" />
        <circle cx="398" cy="44" r="4" className="sd-art__accent sd-art__pulse" />
        <rect x="408" y="41" width="30" height="6" rx="3" className="sd-art__slate" />

        {/* Widescreen Viewer */}
        <rect x="112" y="62" width="336" height="106" rx="14" className="sd-art__inset" />
        <path d="m128 154 54-62 50 62H128Zm88 0 64-78 96 78H216Z" className="sd-art__slate-light" />
        <circle cx="406" cy="88" r="12" className="sd-art__rose" />

        {/* Play Button Centerpiece */}
        <rect x="252" y="92" width="56" height="44" rx="14" className="sd-art__accent sd-art__pulse" />
        <path d="m273 104 16 10-16 10v-20Z" fill="white" />

        {/* Animated Lower-Third Title Callout */}
        <g className="sd-art__caption-1">
          <rect x="128" y="132" width="112" height="24" rx="7" className="sd-art__surface" />
          <rect x="136" y="139" width="12" height="10" rx="3" className="sd-art__accent" />
          <rect x="154" y="140" width="74" height="8" rx="4" className="sd-art__slate" />
        </g>

        {/* Multi-Track Timeline */}
        <rect x="112" y="180" width="336" height="50" rx="12" className="sd-art__inset" />
        {/* Track 1: Video */}
        <rect x="124" y="189" width="76" height="13" rx="4" className="sd-art__slate-light" />
        <rect x="206" y="189" width="118" height="13" rx="4" className="sd-art__slate" />
        <rect x="330" y="189" width="106" height="13" rx="4" className="sd-art__rose" />
        {/* Track 2: Audio */}
        <rect x="124" y="208" width="142" height="13" rx="4" className="sd-art__slate" />
        <rect x="272" y="208" width="96" height="13" rx="4" className="sd-art__slate-light" />
        <rect x="374" y="208" width="62" height="13" rx="4" className="sd-art__slate" />

        {/* Gliding Playhead */}
        <path d="M164 174v62" className="sd-art__accent-stroke sd-art__playhead-wide" />
      </g>

      {/* Left Floating Equalizer Chip */}
      <g className="sd-art__raised sd-art__float-slow">
        <rect x="42" y="114" width="72" height="72" rx="18" className="sd-art__surface" />
        {[14, 28, 20, 34, 22].map((h, i) => (
          <rect
            key={i}
            x={55 + i * 10}
            y={150 - h / 2}
            width="6"
            height={h}
            rx="3"
            className={`sd-art__wave-bar ${i === 3 ? "sd-art__accent" : "sd-art__slate"}`}
            style={{ animationDelay: `${i * 0.16}s` }}
          />
        ))}
      </g>

      {/* Right Floating Precision Cut Badge */}
      <g className="sd-art__raised sd-art__float-alt">
        <rect x="448" y="54" width="68" height="68" rx="18" className="sd-art__surface" />
        <g className="sd-art__scissor-a">
          <circle cx="471" cy="98" r="6" className="sd-art__ink-stroke" />
          <path d="m475 93 22-22" className="sd-art__ink-stroke" />
        </g>
        <g className="sd-art__scissor-b">
          <circle cx="493" cy="98" r="6" className="sd-art__ink-stroke" />
          <path d="m489 93-22-22" className="sd-art__ink-stroke" />
        </g>
      </g>
    </svg>
  );
}

export function ServiceDeliverableArtwork({ slug, index }: { slug: string; index: number }) {
  const archetype = getServiceArchetype(slug);

  // Deliverable 1: Framing / Hook / Story Structure
  if (index === 0) {
    if (archetype === "vertical") {
      return (
        <svg className="sd-art sd-art--mini" viewBox="0 0 280 156" fill="none" aria-hidden="true" focusable="false">
          <ellipse cx="140" cy="80" rx="108" ry="62" className="sd-art__halo" />
          <g className="sd-art__raised">
            <rect x="97" y="14" width="86" height="128" rx="18" className="sd-art__surface" />
            <rect x="106" y="24" width="68" height="108" rx="11" className="sd-art__inset" />
            <circle cx="140" cy="64" r="13" className="sd-art__slate-light" />
            <path d="M119 98c3-13 11-19 21-19s18 6 21 19v8h-42v-8Z" className="sd-art__slate" />
            <rect x="113" y="39" width="54" height="68" rx="7" className="sd-art__crop-guide" />
            <path d="M116 49v-7h7M164 49v-7h-7M116 97v7h7M164 97v7h-7" className="sd-art__accent-stroke sd-art__pulse" />
          </g>
          <g className="sd-art__raised sd-art__float-slow">
            <rect x="196" y="34" width="52" height="32" rx="10" className="sd-art__surface" />
            <circle cx="211" cy="50" r="5" className="sd-art__accent sd-art__pulse" />
            <rect x="221" y="47" width="18" height="6" rx="3" className="sd-art__slate" />
          </g>
          <g className="sd-art__raised sd-art__float-alt">
            <rect x="34" y="88" width="50" height="32" rx="10" className="sd-art__surface" />
            <rect x="44" y="99" width="30" height="10" rx="5" className="sd-art__rose" />
          </g>
        </svg>
      );
    }

    return (
      <svg className="sd-art sd-art--mini" viewBox="0 0 280 156" fill="none" aria-hidden="true" focusable="false">
        <ellipse cx="140" cy="80" rx="112" ry="60" className="sd-art__halo" />
        <g className="sd-art__raised">
          <rect x="46" y="24" width="188" height="108" rx="16" className="sd-art__surface" />
          <rect x="58" y="36" width="164" height="64" rx="10" className="sd-art__inset" />
          <path d="M68 88 96 56l26 32H68Zm44 0 32-40 44 40h-76Z" className="sd-art__slate-light" />
          <rect x="74" y="45" width="132" height="46" rx="7" className="sd-art__crop-guide" />
          <path d="M78 55v-7h7M202 55v-7h-7M78 81v7h7M202 81v7h-7" className="sd-art__accent-stroke sd-art__pulse" />
          {/* Mini timeline with cut */}
          <rect x="58" y="108" width="52" height="13" rx="4" className="sd-art__slate-light" />
          <rect x="116" y="108" width="60" height="13" rx="4" className="sd-art__slate" />
          <rect x="182" y="108" width="40" height="13" rx="4" className="sd-art__rose" />
          <path d="M113 104v21" className="sd-art__accent-stroke sd-art__playhead-short" />
        </g>
      </svg>
    );
  }

  // Deliverable 2: Captions, Graphics & B-roll Layering
  if (index === 1) {
    return (
      <svg className="sd-art sd-art--mini" viewBox="0 0 280 156" fill="none" aria-hidden="true" focusable="false">
        <ellipse cx="140" cy="80" rx="112" ry="60" className="sd-art__halo" />
        {/* Back B-roll layer */}
        <g className="sd-art__raised sd-art__float-slow">
          <rect x="40" y="26" width="114" height="74" rx="14" className="sd-art__surface" />
          <rect x="50" y="36" width="94" height="40" rx="8" className="sd-art__inset" />
          <path d="m58 70 20-24 18 24H58Zm28 0 18-28 28 28H86Z" className="sd-art__slate-light" />
          <rect x="50" y="83" width="54" height="7" rx="3.5" className="sd-art__slate" />
        </g>

        {/* Front Typography & Caption Stage */}
        <g className="sd-art__raised">
          <rect x="82" y="54" width="156" height="84" rx="16" className="sd-art__surface" />
          <rect x="96" y="68" width="128" height="24" rx="8" className="sd-art__inset" />
          <rect x="104" y="75" width="32" height="10" rx="5" className="sd-art__accent sd-art__caption-1" />
          <rect x="142" y="75" width="44" height="10" rx="5" className="sd-art__slate sd-art__caption-2" />
          <rect x="192" y="75" width="24" height="10" rx="5" className="sd-art__rose sd-art__caption-3" />

          <rect x="108" y="102" width="104" height="22" rx="8" className="sd-art__inset" />
          <rect x="118" y="109" width="46" height="8" rx="4" className="sd-art__slate sd-art__caption-2" />
          <rect x="170" y="109" width="32" height="8" rx="4" className="sd-art__accent sd-art__caption-3" />
        </g>

        {/* Floating "Aa" Style Chip */}
        <g className="sd-art__raised sd-art__float-alt">
          <circle cx="226" cy="40" r="20" className="sd-art__accent" />
          <path d="m218 46 6-14 6 14m-10-4h8" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    );
  }

  // Deliverable 3: Audio Polish, Color & Transitions
  return (
    <svg className="sd-art sd-art--mini" viewBox="0 0 280 156" fill="none" aria-hidden="true" focusable="false">
      <ellipse cx="140" cy="80" rx="112" ry="60" className="sd-art__halo" />
      <g className="sd-art__raised">
        <rect x="44" y="24" width="192" height="108" rx="16" className="sd-art__surface" />
        {/* Audio Equalizer */}
        <rect x="58" y="38" width="164" height="48" rx="10" className="sd-art__inset" />
        {[14, 24, 34, 20, 38, 28, 36, 22, 30, 18, 24].map((h, i) => (
          <rect
            key={i}
            x={72 + i * 13}
            y={62 - h / 2}
            width="7"
            height={h}
            rx="3.5"
            className={`sd-art__wave-bar ${i === 4 || i === 6 ? "sd-art__accent" : "sd-art__slate"}`}
            style={{ animationDelay: `${i * 0.11}s` }}
          />
        ))}
        {/* Color & Transition Sliders */}
        <rect x="58" y="98" width="164" height="8" rx="4" className="sd-art__inset" />
        <circle cx="108" cy="102" r="7" className="sd-art__accent sd-art__slider-a" />
        <rect x="58" y="114" width="164" height="8" rx="4" className="sd-art__inset" />
        <circle cx="172" cy="118" r="7" className="sd-art__slate sd-art__slider-b" />
      </g>

      {/* Export Ready Badge */}
      <g className="sd-art__raised sd-art__float-slow">
        <circle cx="234" cy="36" r="19" className="sd-art__accent" />
        <path d="m226 36 5.5 5.5 11-12" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function ServiceBriefArtwork() {
  return (
    <svg className="sd-art sd-art--brief" viewBox="0 0 460 148" fill="none" aria-hidden="true" focusable="false">
      <ellipse cx="230" cy="76" rx="196" ry="56" className="sd-art__halo" />

      {/* Connecting signal lines */}
      <path d="M138 74h48M274 74h48" className="sd-art__flow-line" />

      {/* Left: Source Footage Card */}
      <g className="sd-art__raised sd-art__float-slow">
        <rect x="34" y="34" width="108" height="80" rx="16" className="sd-art__surface" />
        <rect x="46" y="46" width="84" height="40" rx="9" className="sd-art__inset" />
        <path d="M88 76V56m-9 9 9-9 9 9" className="sd-art__accent-stroke" />
        <rect x="54" y="94" width="68" height="8" rx="4" className="sd-art__slate-light" />
      </g>

      {/* Center: Brief Checklist Hub */}
      <g className="sd-art__raised">
        <rect x="174" y="18" width="112" height="112" rx="20" className="sd-art__surface" />
        <rect x="208" y="12" width="44" height="14" rx="7" className="sd-art__slate" />
        {[44, 70, 96].map((y, idx) => (
          <g key={y}>
            <circle
              cx="198"
              cy={y}
              r="8"
              className={idx === 0 ? "sd-art__accent sd-art__pulse" : "sd-art__inset"}
            />
            {idx === 0 ? (
              <path d="m194.5 44 2.5 2.5 5-5.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d={`m194.5 ${y} 2.5 2.5 5-5.5`} className="sd-art__ink-stroke" style={{ strokeWidth: 2 }} />
            )}
            <rect
              x="214"
              y={y - 4}
              width={idx === 1 ? 52 : 58}
              height="8"
              rx="4"
              className={idx === 0 ? "sd-art__slate" : "sd-art__slate-light"}
            />
          </g>
        ))}
      </g>

      {/* Right: Brand Kit & References */}
      <g className="sd-art__raised sd-art__float-alt">
        <rect x="318" y="34" width="108" height="80" rx="16" className="sd-art__surface" />
        <circle cx="344" cy="60" r="10" className="sd-art__accent" />
        <circle cx="372" cy="60" r="10" className="sd-art__slate" />
        <circle cx="400" cy="60" r="10" className="sd-art__rose" />
        <rect x="334" y="82" width="76" height="18" rx="6" className="sd-art__inset" />
        <rect x="344" y="88" width="46" height="6" rx="3" className="sd-art__slate" />
      </g>
    </svg>
  );
}
