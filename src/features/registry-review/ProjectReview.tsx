import { useState } from "react";
import {
  GROUP_ROLES,
  formatDate,
  groupConcessions,
  hectares,
  type ClientReview,
  type ReviewConcession,
  type ReviewGroup,
  type ReviewProject,
} from "@/lib/registryReview/content";
import { COPY, expiryNote, ha, kind, type Lang } from "./copy";
import { GroundTimeline } from "./GroundTimeline";
import { markFor } from "./mapStyle";
import { ReviewMap } from "./ReviewMap";
import "./review.css";

/** Un proyecto: hallazgo, plano con su lista de titulares, texto y fechas. */
export function ProjectReview({
  project,
  source,
  lang,
}: {
  project: ReviewProject;
  source: ClientReview["source"];
  lang: Lang;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const t = COPY[lang];
  return (
    <section id={project.key} aria-labelledby={`${project.key}-title`} className="scroll-mt-20">
      <p className="text-[15px] text-content-muted">{project.place}</p>
      <h2 id={`${project.key}-title`} className="mt-1 font-serif text-4xl text-content md:text-5xl">
        {project.name}
      </h2>
      <p className="mt-4 max-w-[34ch] font-serif text-2xl leading-snug text-content md:max-w-[48ch]">
        {project.finding}
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)]">
        <div className="min-w-0">
          <ReviewMap project={project} selected={selected} onPick={setSelected} lang={lang} />
          <p className="mt-2 text-[13px] leading-relaxed text-content-muted">
            {t.source(
              source.name,
              formatDate(source.updatedOn, lang),
              formatDate(source.readOn, lang),
            )}
            {source.relief ? ` ${source.relief}` : ""}
          </p>
          <Record project={project} names={selected} lang={lang} />
        </div>
        <Holders project={project} selected={selected} onSelect={setSelected} lang={lang} />
      </div>

      <div className="mt-10 grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <div className="space-y-4">
          {project.body.map((p) => (
            <p key={p} className="max-w-[68ch] text-base leading-relaxed text-content">
              {p}
            </p>
          ))}
        </div>
        {project.toVerify.length > 0 && (
          <div>
            <h3 className="font-serif text-2xl text-content">{t.verify}</h3>
            <dl className="mt-3 divide-y divide-hairline-strong border-y border-hairline-strong">
              {project.toVerify.map((v) => (
                <div key={v.title} className="py-3">
                  <dt className="font-semibold text-content">{v.title}</dt>
                  <dd className="mt-0.5 max-w-[68ch] text-[15px] leading-relaxed text-content-muted">
                    {v.text}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
      {project.timeline && (
        <div className="mt-12">
          <GroundTimeline data={project.timeline} />
        </div>
      )}
    </section>
  );
}

function Swatch({ group }: { group: ReviewGroup }) {
  const m = markFor(group);
  return (
    <svg width="34" height="24" viewBox="0 0 34 24" aria-hidden="true" className="mt-0.5 shrink-0">
      <rect width="34" height="24" rx="2" fill="#DDB95A" />
      <rect
        x="4"
        y="4"
        width="26"
        height="16"
        fill={m.fill}
        fillOpacity={m.fillOpacity}
        stroke={m.line}
        strokeWidth={m.width + 0.3}
        strokeDasharray={m.dash?.join(" ")}
      />
    </svg>
  );
}

function Holders({
  project,
  selected,
  onSelect,
  lang,
}: {
  project: ReviewProject;
  selected: string[];
  onSelect: (names: string[]) => void;
  lang: Lang;
}) {
  const t = COPY[lang];
  return (
    <div className="min-w-0">
      <h3 className="font-serif text-2xl text-content">{t.holders}</h3>
      <ul className="mt-3 divide-y divide-hairline-strong border-y border-hairline-strong">
        {project.groups.map((g) => {
          const list = groupConcessions(project, g.key);
          if (!list.length) return null;
          return (
            <li key={g.key} className="py-4">
              <div className="flex gap-3">
                <Swatch group={g} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-content">{g.holder}</p>
                    <p className="shrink-0 tabular-nums text-content">{ha(hectares(list), lang)}</p>
                  </div>
                  <p className="text-[15px] text-content-muted">
                    {kind(g, lang)}
                    {g.filed ? `. ${t.filed} ${formatDate(g.filed, lang)}` : ""}
                  </p>
                  {g.note && (
                    <p className="mt-1 text-[15px] leading-relaxed text-content-muted">{g.note}</p>
                  )}
                  <ul
                    className="-ml-1.5 mt-1 flex flex-wrap"
                    aria-label={t.concessions(list.length)}
                  >
                    {list.map((c) => {
                      const on = selected.includes(c.name);
                      return (
                        <li key={c.name}>
                          <button
                            type="button"
                            aria-pressed={on}
                            onClick={() => onSelect(on ? [] : [c.name])}
                            className={`min-h-11 rounded-brand-sm px-1.5 text-left text-sm underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand sm:min-h-8 ${
                              on
                                ? "bg-content text-surface"
                                : "text-content underline decoration-hairline-strong hover:decoration-content"
                            }`}
                          >
                            {c.name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Record({ project, names, lang }: { project: ReviewProject; names: string[]; lang: Lang }) {
  const t = COPY[lang];
  const rows = names
    .map((n) => project.concessions.find((c) => c.name === n))
    .filter((c): c is ReviewConcession => !!c)
    .map((c) => ({ c, g: project.groups.find((g) => g.key === c.group)! }))
    .sort((a, b) => GROUP_ROLES.indexOf(a.g.role) - GROUP_ROLES.indexOf(b.g.role));
  return (
    <div aria-live="polite" className="mt-4 min-h-28">
      {rows.length === 0 ? (
        <p className="text-[15px] text-content-muted">{t.hint}</p>
      ) : (
        <>
          {rows.length > 1 && (
            <p className="mb-2 text-[15px] font-semibold text-content">
              {t.here}: {t.concessions(rows.length)}
            </p>
          )}
          <ul className="divide-y divide-hairline-strong border-y border-hairline-strong">
            {rows.map(({ c, g }) => (
              <li
                key={c.name}
                className="grid gap-x-6 gap-y-1 py-3 text-[15px] sm:grid-cols-[1fr_1.4fr]"
              >
                <div>
                  <p className="font-semibold text-content">{c.name}</p>
                  <p className="text-content-muted">
                    {kind(g, lang)}, {ha(c.hectares, lang)}
                  </p>
                  {!c.geometry && <p className="text-content-muted">{t.notDrawn}</p>}
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 text-content">
                  <dt className="text-content-muted">{t.holder}</dt>
                  <dd>{g.holder}</dd>
                  {c.id && (
                    <>
                      <dt className="text-content-muted">{t.id}</dt>
                      <dd className="font-mono text-sm">{c.id}</dd>
                    </>
                  )}
                  <dt className="text-content-muted">{t.expires}</dt>
                  <dd>{c.expires ? formatDate(c.expires, lang) : expiryNote(g, c, lang)}</dd>
                </dl>
                {c.note && <p className="text-content-muted sm:col-span-2">{c.note}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
