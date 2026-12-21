import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { PageHeader, SectionHeader } from '../components/PageHeader';
import { TodayCard } from '../components/TodayCard';
import { PreviewNotice } from '../components/PreviewNotice';
import { useAccess } from '../state/useAccess';
import { ConsistencyCalendar } from '../components/ConsistencyCalendar';
import './support.css';
import { consistencyWeeks } from '../lib/consistency';
import { countdownLabel, daysUntil, localISODate } from '../lib/today';
import { formatRaceDateReadout } from '../lib/format';
import { FUELING_ENABLED } from '../data/constants';
import { WeeklyMileageChart } from '../components/WeeklyMileageChart';
import { useApp } from '../state/AppContext';
import { homeStats, weeklyMileageSeries } from '../state/selectors';
import './dashboard.css';

const STAT_ICONS: Record<string, JSX.Element> = {
  'This week': <path d="M4 17l5-6 4 4 7-9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  'Runs logged': (
    <>
      <circle cx="12" cy="12" r="9" strokeWidth="2" fill="none" />
      <path d="M9 12l2 2 4-4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
  'Current streak': (
    <path
      d="M12 2c1 3-3 4-3 8a3 3 0 006 0c0-2-1-3-1-5 2 1 3 3 3 6a5 5 0 01-10 0c0-4 3-6 5-9z"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  'Avg. pace': (
    <>
      <circle cx="12" cy="13" r="8" strokeWidth="2" fill="none" />
      <path d="M12 9v4l3 2M9 2h6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
};

const NAV_CARDS = [
  {
    key: 'trainingPlan',
    title: 'Your Training Plan',
    subtitle: 'See this week and beyond',
    to: '/training-plan',
    enabled: true,
    icon: <path d="M9 20l-5-2V4l5 2 6-2 5 2v14l-5-2-6 2z M9 6v14M15 4v14" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  },
  {
    key: 'logRun',
    title: 'Log a Run',
    subtitle: 'Add a run you tracked elsewhere',
    to: '/log-run',
    enabled: true,
    icon: (
      <>
        <circle cx="12" cy="12" r="9" strokeWidth="2" fill="none" />
        <path d="M12 8v8M8 12h8" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  {
    key: 'routeLibrary',
    title: 'Route Library',
    subtitle: 'Local Trails, Global Guru.',
    to: '/route-library',
    enabled: true,
    icon: (
      <>
        <circle cx="5" cy="19" r="2" strokeWidth="2" fill="none" />
        <circle cx="19" cy="5" r="2" strokeWidth="2" fill="none" />
        <path d="M7 18c3-2 2-6 5-8s3-5 6-6" strokeWidth="2" strokeLinecap="round" fill="none" />
      </>
    ),
  },
  {
    key: 'gears',
    title: 'Recommended Gears',
    subtitle: 'Coming soon',
    to: '/gears',
    enabled: false,
    icon: <path d="M17 11a5 5 0 10-10 0c0 3 2 4 2 7h6c0-3 2-4 2-7z M9 21h6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  },
  {
    key: 'nutrition',
    title: 'Fueling',
    subtitle: FUELING_ENABLED ? 'Carbs, fluid and sodium for a run' : 'Coming soon',
    to: '/fueling',
    enabled: FUELING_ENABLED,
    icon: <path d="M13 3L5 13h5l-1 8 8-11h-5l1-7z" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  },
  {
    key: 'strength',
    title: 'Strength Workout',
    subtitle: 'Coming soon',
    to: '/strength',
    enabled: false,
    icon: (
      <path
        d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    ),
  },
];

export function Dashboard() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { status: previewState } = useAccess();
  const stats = homeStats(state);
  const consistency = consistencyWeeks(state.loggedRuns);
  const week = weeklyMileageSeries(state);
  const hasPlan = !!state.trainingPlan;
  const hasAnyRuns = state.loggedRuns.length > 0;
  const isUltra = state.trainingPlan?.distanceGoal === 'ultra';

  const nextRace = state.ownPlans
    .filter((p) => p.id !== state.trainingPlan?.id)
    .map((p) => ({ plan: p, days: daysUntil(p.raceDate) }))
    .filter((x): x is { plan: (typeof state.ownPlans)[number]; days: number } => x.days != null && x.days >= 0)
    .sort((a, b) => a.days - b.days)[0];

  const raceCount = state.ownPlans.length;
  const myRacesCard = {
    key: 'races',
    title: 'My Races',
    subtitle: raceCount > 1 ? `${raceCount} races` : 'Add another race',
    to: '/races',
    enabled: true,
    icon: (
      <>
        <path d="M6 21V3" strokeWidth="2" strokeLinecap="round" fill="none" />
        <path d="M6 4h11l-3 4 3 4H6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
  };

  // Someone can have their own plan AND crew for someone else's — surface
  // that separately, since it's not otherwise reachable once they land on
  // their own Dashboard (the auto-redirect to /shared-plans only fires
  // for a plan-less crew-only user). Spliced in right after Crew Plan
  // below so the race-logistics cards stay grouped together.
  const sharedPlansCard =
    state.sharedPlans.length > 0
      ? {
          key: 'sharedPlans',
          title: 'Races I’m Crewing',
          subtitle: `${state.sharedPlans.length} shared plan${state.sharedPlans.length === 1 ? '' : 's'}`,
          to: '/shared-plans',
          enabled: true,
          icon: (
            <path
              d="M17 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 20v-1a3.5 3.5 0 0 0-2.5-3.36M15.5 3.13a3.5 3.5 0 0 1 0 6.75"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ),
        }
      : null;

  // Home cards come in two groups. Training: the plan, logging runs, races, routes and the coming Strength
  // Workout. Fuel and crew: Fueling (also useful in training), Crew Plan, Races I’m Crewing and the coming
  // Recommended Gears. Training comes first for everyone.
  const fuelingCard = NAV_CARDS.find((c) => c.key === 'nutrition')!;
  const gearsCard = NAV_CARDS.find((c) => c.key === 'gears')!;
  const otherCards = NAV_CARDS.slice(2).filter((c) => c.key !== 'nutrition' && c.key !== 'gears');

  const trainingCards = [NAV_CARDS[0], NAV_CARDS[1], myRacesCard, ...otherCards];
  const fuelCrewCards = [
    fuelingCard,
    ...(isUltra
      ? [
          {
            key: 'crewPlan',
            title: 'Crew Plan',
            subtitle: 'Aid stations, pacing & crew notes',
            to: '/crew-plan',
            enabled: true,
            icon: <path d="M6 21V4M6 4h11l-3 4 3 4H6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
          },
        ]
      : []),
    ...(sharedPlansCard ? [sharedPlansCard] : []),
    gearsCard,
  ];
  const navGroups = [
    { title: 'Training', cards: trainingCards },
    { title: 'Fuel and crew', cards: fuelCrewCards },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Home"
        title={`Welcome back${state.auth.firstName ? `, ${state.auth.firstName}` : ''}.`}
        insight={`${stats.find((s) => s.label === 'This week')?.value ?? '0 mi'} this week`}
        subtitle="Here's where things stand."
        action={
          <Button variant="secondary" onClick={() => navigate('/profile?tab=settings')}>
            Runner profile
          </Button>
        }
      />

      {state.trainingPlan && (
        <TodayCard
          plan={state.trainingPlan}
          loggedToday={state.loggedRuns.some((r) => r.date === localISODate())}
          nextRace={
            nextRace
              ? {
                  name: nextRace.plan.raceName,
                  dateLabel: formatRaceDateReadout(nextRace.plan.raceDate),
                  countdown: countdownLabel(nextRace.days),
                }
              : null
          }
          onViewPlan={() => navigate('/training-plan')}
          onAddRace={() => navigate('/races/add')}
          onOpenRaces={() => navigate('/races')}
        />
      )}

      {hasPlan &&
        navGroups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <SectionHeader title={group.title} />
            {group.title === 'Fuel and crew' && <PreviewNotice status={previewState} />}
            <div className="rg-dash-nav-grid">
              {group.cards.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`rg-dash-nav-card${c.enabled ? '' : ' is-disabled'}`}
                  disabled={!c.enabled}
                  onClick={() => c.enabled && navigate(c.to)}
                >
                  {!c.enabled && <span className="rg-dash-badge">Soon</span>}
                  {c.enabled && previewState.kind === 'ended' && (c.key === 'nutrition' || c.key === 'crewPlan') && (
                    <span className="rg-dash-badge">{c.key === 'nutrition' ? 'Closed' : 'Read-only'}</span>
                  )}
                  <div className="rg-dash-nav-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor">
                      {c.icon}
                    </svg>
                  </div>
                  <div className="rg-dash-nav-title">{c.title}</div>
                  <div className="rg-dash-nav-subtitle">{c.subtitle}</div>
                </button>
              ))}
            </div>
          </section>
        ))}

      <SectionHeader title="Miles this week" status={hasAnyRuns ? 'Last 7 days' : undefined} />
      <div className="rg-dash-chart-card">
        {hasAnyRuns ? (
          <WeeklyMileageChart data={week} />
        ) : (
          <div className="rg-dash-chart-empty">
            <p className="text-muted" style={{ marginBottom: 'var(--space-3)' }}>
              No runs logged yet — your weekly mileage will show up here.
            </p>
            <Button variant="secondary" onClick={() => navigate('/log-run')}>
              Log your first run
            </Button>
          </div>
        )}
      </div>

      <SectionHeader
        title="Your consistency"
        status={`Last 4 weeks · ${consistency.totalRuns} run${consistency.totalRuns === 1 ? '' : 's'}`}
      />
      <ConsistencyCalendar
        weeks={consistency.weeks}
        onPickDay={(iso) => {
          dispatch({ type: 'LOG_FORM_SET_MANY', fields: { date: iso } });
          navigate('/log-run');
        }}
      />

      <SectionHeader title="Your numbers" />
      <div className="rg-dash-stat-grid">
        {stats.map((stat) => (
          <div key={stat.label} className="rg-dash-stat-card">
            <div className="rg-dash-stat-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor">
                {STAT_ICONS[stat.label]}
              </svg>
            </div>
            <div className="rg-dash-stat-value">{stat.value}</div>
            <div className="rg-dash-stat-label">{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="rg-su-home">
        <div className="rg-su-home-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1l1.7 1.7L12 21.5l7.1-7.1 1.7-1.7a5 5 0 0 0 0-7.1Z" />
          </svg>
        </div>
        <div className="rg-su-home-body">
          <div className="rg-su-home-title">Enjoying The Runners Guru?</div>
          <div className="rg-su-home-text">It's free while we're in beta. If it's helped you, you can back it.</div>
        </div>
        <Button variant="primary" onClick={() => navigate('/support')}>
          Support the Guru
        </Button>
      </div>
    </>
  );
}
