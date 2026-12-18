type Props = {
  id: string;
  intro: string;
  accent: string;
  ending?: string;
  reveal?: boolean;
};

export function SectionHeading({ id, intro, accent, ending, reveal }: Props) {
  return (
    <h2
      id={id}
      data-reveal={reveal || undefined}
      className="min-w-0 max-w-full font-display text-[clamp(1.8rem,8vw,3.3rem)] font-medium leading-[1.08] tracking-[-0.02em] text-[var(--cream)] [overflow-wrap:anywhere]"
    >
      <span className="italic">{intro}</span>{" "}
      <span className="font-brand text-[clamp(1.95rem,9.5vw,4.3rem)] leading-none text-[var(--secondary-light)]">
        {accent}
      </span>
      {ending && <span className="italic"> {ending}</span>}
    </h2>
  );
}
