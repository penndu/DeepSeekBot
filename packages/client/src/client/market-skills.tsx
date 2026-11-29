import * as stylex from '@stylexjs/stylex';
import { useRef, useState, type ReactElement } from 'react';
import type {
  ExternalMarketplaceSkill,
  MarketplaceSkill,
} from '@botharness/host-protocol/marketplace-skill';

import type { BridgeActions } from './actions.js';
import { Button } from './ds/button.js';
import { Callout } from './ds/callout.js';
import { GroupHeading } from './ds/group-heading.js';
import { CatalogCard, CatalogGrid } from './ds/catalog-grid.js';
import { SearchField } from './ds/field.js';
import { BrandLogo } from './ds/brand-logo.js';
import { Note } from './ds/note.js';
import { ReadFailure } from './ds/read-failure.js';
import { Tag } from './ds/tag.js';
import { space } from './ds/tokens.stylex.js';
import { LoadingSkeleton } from './loading-skeleton.js';
import type { BotHarnessTranslate } from './locale.js';
import type { MarketplaceSkillSection } from './features/marketplace/skill-actions.js';
import { MarketSectionHead, SECTION_TITLES } from './market-rankings.js';
import { MarketSkillDialog } from './market-skill-dialog.js';
import {
  ConnectSkillApp,
  ExternalSkillCard,
  isSkillLink,
  type SkillConnectActions,
} from './market-skill-external.js';
import { marketplaceError } from './marketplace-feedback.js';
import { useMountedResource } from './mounted-resource.js';

const styles = stylex.create({
  stack: { display: 'flex', flexDirection: 'column', gap: space.x3, minWidth: 0 },
  bar: { display: 'flex', alignItems: 'flex-end', gap: space.x2, minWidth: 0 },
  grow: { flexGrow: 1, minWidth: 0 },
  group: { display: 'flex', flexDirection: 'column', gap: space.x3, minWidth: 0 },
  more: { alignSelf: 'center' },
  meta: { display: 'inline-flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  contents: { display: 'contents' },
  ranking: { display: 'flex', flexDirection: 'column', gap: space.x3, minWidth: 0 },
});

const RANKED = 4;

export type MarketSkillActions = Pick<
  BridgeActions,
  | 'marketplaceSkillList'
  | 'marketplaceSkillDetail'
  | 'marketplaceSkillAddCandidates'
  | 'marketplaceSkillReview'
  | 'marketplaceSkillAdd'
  | 'marketplaceSkillReport'
  | 'marketplaceChallenge'
>;

type Page = {
  query: string;
  skills: MarketplaceSkill[] | 'unavailable';
  next: string | null;
  external?: ExternalMarketplaceSkill[] | 'unavailable';
};

type Opened = { skill: MarketplaceSkill; link?: undefined } | { skill?: undefined; link: string };

const SEARCH_MIN = 2;

const SEARCH_DELAY_MS = 250;

export function SkillLogo(): ReactElement {
  return <BrandLogo src={undefined} size={40} fallbackIcon="book-open" />;
}

export function installsLabel(count: number, t: BotHarnessTranslate): string {
  return count === 1 ? t('market.skills.installsOne') : t('market.skills.installs', { count });
}

function SkillMeta({ skill, t }: { skill: MarketplaceSkill; t: BotHarnessTranslate }) {
  return (
    <span {...stylex.props(styles.meta)}>
      {skill.scripts.length > 0 ? <Tag tone="neutral">{t('market.skills.hasScripts')}</Tag> : null}
      {skill.scan === 'warning' ? <Tag tone="warning">{t('market.skills.warning')}</Tag> : null}
      <span>{installsLabel(skill.installs, t)}</span>
    </span>
  );
}

function SkillCard({
  skill,
  t,
  onOpen,
}: {
  skill: MarketplaceSkill;
  t: BotHarnessTranslate;
  onOpen: () => void;
}): ReactElement {
  return (
    <CatalogCard
      title={skill.name}
      subtitle={
        skill.upload === undefined
          ? skill.fullName
          : `${skill.upload.author.name} #${skill.upload.author.id}`
      }
      summary={skill.description}
      meta={<SkillMeta skill={skill} t={t} />}
      leading={<SkillLogo />}
      data={{ 'data-market-skill': skill.name }}
      onClick={onOpen}
    />
  );
}

export function MarketSkillRankings({
  sections,
  t,
  onOpen,
}: {
  sections: readonly MarketplaceSkillSection[];
  t: BotHarnessTranslate;
  onOpen: (skill: MarketplaceSkill) => void;
}): ReactElement | null {
  const shown = sections.filter((section) => section.entries.length > 0);
  if (shown.length === 0) return null;
  return (
    <>
      {shown.map((section) => {
        const title = t(SECTION_TITLES[section.section]);
        return (
          <section
            key={section.section}
            {...stylex.props(styles.ranking)}
            aria-label={title}
            data-market-skill-ranking={section.section}
          >
            <MarketSectionHead title={title} target={section.section} t={t} />
            <CatalogGrid label={title}>
              {section.entries.slice(0, RANKED).map(({ skill }) => (
                <SkillCard key={skill.id} skill={skill} t={t} onOpen={() => onOpen(skill)} />
              ))}
            </CatalogGrid>
          </section>
        );
      })}
      <MarketSectionHead title={t('market.skills.all')} target="all" t={t} />
    </>
  );
}

export function MarketSkills({
  actions,
  connect,
  t,
}: {
  actions: MarketSkillActions &
    Partial<Pick<BridgeActions, 'marketplaceSkillSections' | 'marketplaceSkillSearch'>>;
  connect?: SkillConnectActions | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState<unknown>();
  const [reload, setReload] = useState(0);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Opened>();
  const [connecting, setConnecting] = useState<string>();
  const [rankings, setRankings] = useState<readonly MarketplaceSkillSection[]>([]);
  const [installs, setInstalls] = useState<ReadonlyMap<string, number>>(new Map());
  const latest = useRef(0);

  const ranked = useMountedResource<HTMLDivElement>(() => {
    let live = true;
    void (actions.marketplaceSkillSections?.() ?? Promise.resolve([])).then((sections) => {
      if (live) setRankings(sections);
    });
    return () => {
      live = false;
    };
  }, [actions, reload]);

  const mount = useMountedResource<HTMLDivElement>(() => {
    const request = ++latest.current;
    const q = query.trim();
    if (isSkillLink(q)) {
      setError(undefined);
      setPage({ query, skills: [], next: null });
      return undefined;
    }
    const list = () =>
      actions.marketplaceSkillList({ q }).then(
        (result) => {
          if (latest.current !== request) return;
          setError(undefined);
          setPage({ query, skills: result.skills, next: result.nextCursor });
        },
        (failure: unknown) => {
          if (latest.current === request) setError(failure);
        },
      );
    const search = actions.marketplaceSkillSearch;
    const load =
      search === undefined || q.length < SEARCH_MIN
        ? list
        : () =>
            search(q).then((groups) => {
              if (latest.current !== request) return;
              const tobs = groups.find((group) => group.source === 'tobs');
              const external = groups.find((group) => group.source === 'skills.sh');
              setError(undefined);
              setPage({
                query,
                next: null,
                skills:
                  tobs === undefined || 'error' in tobs
                    ? 'unavailable'
                    : (tobs.skills as MarketplaceSkill[]),
                external:
                  external === undefined || 'error' in external
                    ? 'unavailable'
                    : (external.skills as ExternalMarketplaceSkill[]),
              });
            }, list);
    if (q === '') {
      void load();
      return undefined;
    }
    const timer = setTimeout(() => void load(), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [actions, query, reload]);

  const loadMore = () => {
    if (page?.next === null || page === undefined || more) return;
    const request = latest.current;
    setMore(true);
    actions
      .marketplaceSkillList({ q: page.query.trim(), cursor: page.next })
      .then(
        (result) => {
          if (latest.current !== request) return;
          setPage((current) =>
            current === undefined || current.skills === 'unavailable'
              ? current
              : {
                  ...current,
                  skills: [...current.skills, ...result.skills],
                  next: result.nextCursor,
                },
          );
        },
        (failure: unknown) => {
          if (latest.current === request) setError(failure);
        },
      )
      .finally(() => setMore(false));
  };

  const added = (skill: MarketplaceSkill) =>
    void actions.marketplaceSkillDetail(skill.id).then(
      (detail) => {
        setInstalls((current) => new Map(current).set(skill.id, detail.skill.installs));
        setPage((current) =>
          current === undefined || current.skills === 'unavailable'
            ? current
            : {
                ...current,
                skills: current.skills.map((item) =>
                  item.id === skill.id ? { ...item, installs: detail.skill.installs } : item,
                ),
              },
        );
      },
      () => undefined,
    );

  const shownRankings = rankings.map((section) => ({
    ...section,
    entries: section.entries.map((entry) => {
      const count = installs.get(entry.skill.id);
      return count === undefined ? entry : { ...entry, skill: { ...entry.skill, installs: count } };
    }),
  }));

  const tobsGrid = (skills: MarketplaceSkill[]) => (
    <CatalogGrid label={t('market.skills')} data={{ 'data-market-skill-grid': 'listed' }}>
      {skills.map((skill) => (
        <SkillCard key={skill.id} skill={skill} t={t} onOpen={() => setOpen({ skill })} />
      ))}
    </CatalogGrid>
  );
  const unavailable = (
    <Note inset tone="subtle">
      {t('market.skills.source.unavailable')}
    </Note>
  );
  const results = (shown: Page) => {
    const noMatch =
      shown.query.trim() === '' ? t('market.skills.empty') : t('market.skills.noMatch');
    if (shown.external === undefined)
      return shown.skills === 'unavailable' ? (
        unavailable
      ) : shown.skills.length === 0 ? (
        <Note inset>{noMatch}</Note>
      ) : (
        tobsGrid(shown.skills)
      );
    const external = shown.external;
    return (
      <>
        <section
          {...stylex.props(styles.group)}
          aria-label={t('market.skills.source.tobs')}
          data-market-skill-source="tobs"
        >
          <GroupHeading
            label={t('market.skills.source.tobs')}
            count={shown.skills === 'unavailable' ? undefined : shown.skills.length}
            quiet
            flush
          />
          {shown.skills === 'unavailable' ? (
            unavailable
          ) : shown.skills.length === 0 ? (
            <Note inset>{t('market.skills.noMatch')}</Note>
          ) : (
            tobsGrid(shown.skills)
          )}
        </section>
        <section
          {...stylex.props(styles.group)}
          aria-label={t('market.skills.source.skillsSh')}
          data-market-skill-source="skills.sh"
        >
          <GroupHeading
            label={t('market.skills.source.skillsSh')}
            count={external === 'unavailable' ? undefined : external.length}
            quiet
            flush
          />
          {external === 'unavailable' ? (
            unavailable
          ) : external.length === 0 ? (
            <Note inset>{t('market.skills.noMatch')}</Note>
          ) : (
            <CatalogGrid
              label={t('market.skills.source.skillsSh')}
              data={{ 'data-market-skill-grid': 'skills.sh' }}
            >
              {external.map((skill) => (
                <ExternalSkillCard
                  key={skill.id}
                  skill={skill}
                  t={t}
                  onOpen={() => setOpen({ link: skill.url })}
                />
              ))}
            </CatalogGrid>
          )}
        </section>
      </>
    );
  };
  const pasted = isSkillLink(query);

  return (
    <div ref={mount} {...stylex.props(styles.stack)} data-market-skills>
      <div {...stylex.props(styles.bar)}>
        <div {...stylex.props(styles.grow)}>
          <SearchField label={t('market.skills.search')} value={query} onChange={setQuery} />
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          data-market-skill-link-open=""
          onClick={() => setOpen({ link: '' })}
        >
          {t('market.skills.link.open')}
        </Button>
      </div>
      <div ref={ranked} {...stylex.props(styles.contents)}>
        {query.trim() === '' ? (
          <MarketSkillRankings
            sections={shownRankings}
            t={t}
            onOpen={(skill) => setOpen({ skill })}
          />
        ) : null}
      </div>
      {pasted ? (
        <Callout title={t('market.skills.link.found')} role="note">
          <Button
            size="sm"
            variant="primary"
            aria-haspopup="dialog"
            data-market-skill-link-review=""
            onClick={() => setOpen({ link: query.trim() })}
          >
            {t('market.skills.link.reviewOpen')}
          </Button>
        </Callout>
      ) : error !== undefined ? (
        <ReadFailure
          retryLabel={t('market.retry')}
          onRetry={() => {
            setError(undefined);
            setReload((value) => value + 1);
          }}
        >
          {t('market.error.load', { error: marketplaceError(error, t) })}
        </ReadFailure>
      ) : page === undefined ? (
        <LoadingSkeleton kind="sidebar" label={t('market.skills.search')} />
      ) : (
        results(page)
      )}
      {page?.next === null ||
      page === undefined ||
      pasted ||
      page.query !== query ||
      error !== undefined ? null : (
        <Button variant="outline" size="sm" disabled={more} onClick={loadMore} xstyle={styles.more}>
          {t('market.skills.more')}
        </Button>
      )}
      <Note inset tone="subtle">
        {t('market.skills.publishHint')}
      </Note>
      {open === undefined ? null : (
        <MarketSkillDialog
          {...open}
          actions={actions}
          t={t}
          onClose={() => setOpen(undefined)}
          onAdded={() => {
            if (open.skill !== undefined) added(open.skill);
          }}
          onConnect={
            connect === undefined
              ? undefined
              : (service) => {
                  setOpen(undefined);
                  setConnecting(service);
                }
          }
        />
      )}
      {connect === undefined || connecting === undefined ? null : (
        <ConnectSkillApp
          actions={connect}
          service={connecting}
          t={t}
          onClose={() => setConnecting(undefined)}
        />
      )}
    </div>
  );
}
