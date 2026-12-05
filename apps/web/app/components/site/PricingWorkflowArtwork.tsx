import { useId, type CSSProperties, type ReactNode } from "react";

export type WorkflowFrame = "poster" | "package" | "brief" | "edit" | "proof" | "approve" | "export";
type WorkflowIcon = "film" | "calendar" | "folder" | "person" | "scissors" | "chat" | "check" | "download" | "play";

const icons: Record<WorkflowIcon, ReactNode> = {
  film: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
  person: <><circle cx="12" cy="8" r="3.25" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
  scissors: <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="m8 8 12 12M8 16 20 4m-8 8h.01" /></>,
  chat: <path d="M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-1-2V7a2 2 0 0 1 2-2Zm2 5h10m-10 4h6" />,
  check: <path d="m5 12 4 4L19 6" />,
  download: <path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4" />,
  play: <path d="m9 5 11 7-11 7Z" fill="currentColor" strokeLinejoin="round" />,
};

function Icon({ icon, x, y, size = 28 }: { icon: WorkflowIcon; x: number; y: number; size?: number }) {
  return <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[icon]}</svg>;
}

type MotionKind = "lift" | "slide" | "pop" | "grow" | "sweep" | "pulse" | "typing" | "push" | "burst";

function Motion({ kind = "lift", at, duration = .72, children }: { kind?: MotionKind; at: number; duration?: number; children: ReactNode }) {
  return <g className="workflow-motion" data-motion={kind} style={{ "--motion-at": `${at}s`, "--motion-duration": `${duration}s` } as CSSProperties}>
    {children}
  </g>;
}

function Panel({ x = 0, y = 0, width, height, children }: { x?: number; y?: number; width: number; height: number; children: ReactNode }) {
  return <g transform={`translate(${x} ${y})`}>
    <rect className="workflow-art__panel" width={width} height={height} rx="22" />
    {children}
  </g>;
}

function Label({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return <text className="workflow-art__label" x={x} y={y}>{children}</text>;
}

function Chip({ x, y, width, icon, children, accent = false }: { x: number; y: number; width: number; icon: WorkflowIcon; children: ReactNode; accent?: boolean }) {
  return <g transform={`translate(${x} ${y})`} className={accent ? "workflow-art__accent-chip" : "workflow-art__chip"}>
    <rect width={width} height="45" rx="14" />
    <Icon icon={icon} x={13} y={12} size={21} />
    <text x="43" y="29">{children}</text>
  </g>;
}

function Window({ title, children }: { title: string; children: ReactNode }) {
  return <Panel x={77} y={43} width={506} height={321}>
    <path className="workflow-art__line" d="M0 54h506" />
    {[21, 34, 47].map((x) => <circle key={x} className="workflow-art__dot" cx={x} cy="27" r="3.7" />)}
    <Label x={65} y={34}>{title}</Label>
    {children}
  </Panel>;
}

function FilmStill({ id, x, y, width = 276, height = 144, showPlay = true, animated = false }: { id: string; x: number; y: number; width?: number; height?: number; showPlay?: boolean; animated?: boolean }) {
  const scenery = <>
    <rect width="276" height="144" fill="#e1a7a3" />
    <circle cx="203" cy="40" r="25" fill="#ffe0b5" />
    <path d="M0 115 80 52l52 52 40-29 104 59v14H0Z" fill="#888ba7" />
    <path d="m0 144 90-41 48 18 52-24 86 35v12Z" fill="#2e4562" />
  </>;
  return <svg x={x} y={y} width={width} height={height} viewBox="0 0 276 144" preserveAspectRatio="none">
    <defs><clipPath id={id}><rect width="276" height="144" rx="15" /></clipPath></defs>
    <g clipPath={`url(#${id})`}>
      {animated ? <Motion kind="push" at={.75} duration={5.9}>{scenery}</Motion> : scenery}
      {showPlay ? <path d="m124 60 26 13-26 13Z" fill="white" /> : null}
    </g>
  </svg>;
}

export function PricingWorkflowArtwork({ frame }: { frame: WorkflowFrame }) {
  const id = useId();
  return <svg className="workflow-art" viewBox="0 0 660 370" aria-hidden="true" focusable="false">
    <g>
      {frame === "poster" && <>
        <Window title="EdiCut project workspace">
          <FilmStill id={`${id}-poster`} x={22} y={75} width={300} height={158} showPlay={false} />
          <Label x={344} y={96}>Project chat</Label>
          <rect className="workflow-art__well" x="344" y="116" width="136" height="16" rx="8" />
          <rect className="workflow-art__well" x="344" y="144" width="104" height="16" rx="8" />
          <rect x="344" y="172" width="122" height="16" rx="8" fill="#e1eaf3" fillOpacity="0.65" />
          <rect className="workflow-art__well" x="22" y="256" width="458" height="16" rx="8" />
          <rect x="22" y="256" width="174" height="16" rx="8" fill="#a2b9d1" />
          <path className="workflow-art__playhead" d="M196 247v34" />
        </Window>
        <Chip x={380} y={282} width={232} icon="check" accent>Ready for review</Chip>
      </>}

      {frame === "package" && <Window title="Choose your editing package">
        <Motion at={.38}>
          <Panel x={20} y={75} width={224} height={162}>
            <circle className="workflow-art__well" cx="49" cy="49" r="25" />
            <Icon icon="film" x={35} y={35} />
            <Label x={22} y={104}>Single video</Label>
            <text className="workflow-art__muted" x="22" y="133">One defined edit</text>
            <Motion kind="pulse" at={3.1} duration={1.1}><rect className="workflow-art__highlight" x="1" y="1" width="222" height="160" rx="21" /></Motion>
          </Panel>
        </Motion>
        <Motion at={.66}>
          <Panel x={262} y={75} width={224} height={162}>
            <circle className="workflow-art__well" cx="49" cy="49" r="25" />
            <Icon icon="calendar" x={35} y={35} />
            <Label x={22} y={104}>Monthly editing</Label>
            <text className="workflow-art__muted" x="22" y="133">Reserved hours</text>
            <Motion kind="pulse" at={4.57} duration={1.15}><rect className="workflow-art__highlight" x="1" y="1" width="222" height="160" rx="21" /></Motion>
          </Panel>
        </Motion>
        <Motion kind="pop" at={6.38}><Chip x={154} y={254} width={198} icon="check" accent>Scope confirmed</Chip></Motion>
      </Window>}

      {frame === "brief" && <>
        <Window title="Project brief">
          {["Brief & references", "Footage links", "Brand assets"].map((label, index) => {
            const y = 76 + index * 65;
            const reveal = .85 + index * 1.15;
            return <Motion key={label} kind="slide" at={reveal}>
              <Chip x={23} y={y} width={260} icon="folder">{label}</Chip>
              <Motion kind="pop" at={reveal + .65}><Icon icon="check" x={246} y={y + 12} size={21} /></Motion>
            </Motion>;
          })}
          <Motion kind="lift" at={5.53}>
            <rect className="workflow-art__well" x="307" y="74" width="174" height="217" rx="17" />
            <circle cx="394" cy="137" r="35" fill="#bdcede" />
            <Icon icon="person" x={374} y={117} size={40} />
            <Motion kind="pulse" at={6.1} duration={1.3}><circle className="workflow-art__highlight" cx="394" cy="137" r="42" /></Motion>
            <text className="workflow-art__label" x="394" y="207" textAnchor="middle">Your project</text>
            <text className="workflow-art__label" x="394" y="232" textAnchor="middle">manager</text>
            <Motion kind="pop" at={6.65}>
              <rect x="340" y="246" width="108" height="28" rx="14" fill="#f7fbff" />
              <text className="workflow-art__muted" x="394" y="266" textAnchor="middle">Assigned</text>
            </Motion>
          </Motion>
        </Window>
        <Motion kind="pop" at={4.58}><Chip x={31} y={305} width={213} icon="check" accent>Brief received</Chip></Motion>
      </>}

      {frame === "edit" && <>
        <Window title="Editing in progress">
          <Label x={23} y={94}>Your editor</Label>
          <Motion kind="pop" at={.37}><Icon icon="scissors" x={143} y={74} size={25} /></Motion>
          <FilmStill id={`${id}-edit`} x={23} y={109} width={274} height={132} animated />
          <rect className="workflow-art__well" x="23" y="256" width="274" height="34" rx="10" />
          <Motion kind="slide" at={1.05}>
            <rect x="30" y="262" width="67" height="11" rx="4" fill="#9eb8d0" />
            <rect x="101" y="262" width="88" height="11" rx="4" fill="#bdcce3" />
          </Motion>
          <Motion kind="slide" at={2.33}><rect x="193" y="262" width="95" height="11" rx="4" fill="#e7afb5" /></Motion>
          <Motion kind="grow" at={.96} duration={3.25}><path className="workflow-art__waveform" d="M30 282h12l5-4 6 7 7-10 7 7h11l5-4 7 6 6-8 7 6h10l9-3 7 5 6-6 7 4h11l6-4 6 6 7-8 7 6h12l6-4 5 6 8-8 7 6h10l5-4 7 6 7-9 7 7h12l6-4 5 6 7-8 8 6h18" /></Motion>
          <Motion kind="sweep" at={1.18} duration={5.45}><path className="workflow-art__playhead" d="M236 252v43" /></Motion>
          <Motion kind="lift" at={4.12}>
            <Label x={319} y={95}>Project chat</Label>
            <rect className="workflow-art__well" x="319" y="111" width="165" height="50" rx="13" />
            <text className="workflow-art__muted" x="330" y="142">First cut underway</text>
          </Motion>
          <Motion kind="typing" at={4.95} duration={1.45}>
            <rect className="workflow-art__well" x="385" y="182" width="95" height="38" rx="13" />
            {[415, 432, 449].map((x) => <circle key={x} className="workflow-art__dot" cx={x} cy="201" r="4.5" />)}
          </Motion>
          <Motion kind="pop" at={6.35}><Chip x={332} y={181} width={151} icon="chat" accent>Thanks!</Chip></Motion>
        </Window>
      </>}

      {frame === "proof" && <>
        <Window title="Video proofing · First cut">
          <FilmStill id={`${id}-proof`} x={23} y={75} width={305} height={160} animated />
          <rect className="workflow-art__well" x="348" y="76" width="133" height="160" rx="16" />
          <Icon icon="chat" x={362} y={92} size={24} />
          <text className="workflow-art__muted" x="362" y="140">Review notes</text>
          <rect className="workflow-art__well" x="23" y="258" width="458" height="18" rx="9" />
          <Motion kind="grow" at={.65} duration={2.95}><rect x="23" y="258" width="185" height="18" rx="9" fill="#a2b9d1" /></Motion>
          <Motion kind="sweep" at={.65} duration={2.95}><path className="workflow-art__playhead" d="M207 247v40" /></Motion>
          <Motion kind="pop" at={3.6}><circle cx="207" cy="258" r="7" fill="#c21934" /></Motion>
          <Motion kind="pulse" at={3.67} duration={1.12}><circle className="workflow-art__highlight" cx="207" cy="258" r="17" /></Motion>
        </Window>
        <Motion kind="slide" at={3.8} duration={.4}>
          <path className="workflow-art__note-link" d="M284 301h26c27 0 34-49 66-62l16-3" />
        </Motion>
        <Motion kind="pop" at={4.01}>
          <Panel x={389} y={203} width={237} height={112}>
            <Chip x={13} y={12} width={116} icon="chat" accent>00:18</Chip>
            <Label x={17} y={88}>Hold this shot.</Label>
          </Panel>
        </Motion>
      </>}

      {frame === "approve" && <Window title="Review versions">
        <Motion kind="slide" at={.42}>
          <Panel x={24} y={76} width={457} height={71}>
            <Icon icon="film" x={15} y={22} />
            <Label x={60} y={43}>V1 · First cut</Label>
            <rect className="workflow-art__well" x="284" y="20" width="153" height="31" rx="15" />
            <text className="workflow-art__muted" x="296" y="41">Notes received</text>
          </Panel>
        </Motion>
        <Motion kind="lift" at={4.35}>
          <Panel x={24} y={160} width={457} height={71}>
            <Icon icon="film" x={15} y={22} />
            <Label x={60} y={43}>V2 · Updated cut</Label>
            <Motion kind="pop" at={5.72}>
              <rect x="292" y="20" width="145" height="31" rx="15" fill="#e1efe9" />
              <Icon icon="check" x={306} y={26} size={19} />
              <text className="workflow-art__muted" x="336" y="41">Reviewed</text>
            </Motion>
            <Motion kind="pulse" at={6.13} duration={1.4}><rect className="workflow-art__highlight" x="1" y="1" width="455" height="69" rx="21" /></Motion>
          </Panel>
        </Motion>
        <Motion kind="pop" at={6.67} duration={.82}><Chip x={274} y={248} width={205} icon="check" accent>Cut approved</Chip></Motion>
      </Window>}

      {frame === "export" && <>
        <Window title="Final delivery">
          <FilmStill id={`${id}-export`} x={102} y={73} width={302} height={156} animated />
          <Motion kind="pop" at={.6}><Chip x={133} y={247} width={240} icon="download" accent>Download video</Chip></Motion>
          <Motion kind="lift" at={1.42}><rect className="workflow-art__well" x="148" y="301" width="210" height="6" rx="3" /></Motion>
          <Motion kind="grow" at={1.57} duration={1.4}><rect x="148" y="301" width="210" height="6" rx="3" fill="#b81732" /></Motion>
        </Window>
        <Motion kind="pop" at={3.08}><Chip x={443} y={235} width={175} icon="check" accent>File ready</Chip></Motion>
        <Motion kind="burst" at={3.1} duration={1.32}>
          <path className="workflow-art__spark" d="M115 99v22m-11-11h22m423-42v32m-16-16h32m43 158v30m-15-15h30M68 275v24m-12-12h24" />
          <circle cx="76" cy="128" r="5" fill="#a3bbd3" /><circle cx="580" cy="135" r="6" fill="#e1a7a3" />
          <path d="m108 320 8 13-15-1Zm472-4 12 15-18 3Z" fill="#a3bbd3" />
        </Motion>
      </>}
    </g>
  </svg>;
}
