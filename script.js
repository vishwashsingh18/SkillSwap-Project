/* ==========================================================================
   SkillSwap — Peer Skill Exchange Platform
   Vanilla JavaScript ES Module | LocalStorage Persistence | Zero Frameworks
   ========================================================================== */

const STORAGE_KEY = 'skillswap_platform_state_v1';
const ROLL_STORAGE_KEY = 'skillswap_student_roll_number';
const DEFAULT_ROLL_DISPLAY = '[ENTER ROLL NUMBER]';
const MAX_ACTIVE_BOOKINGS = 3;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const CATEGORIES = [
  'Engineering',
  'Design',
  'Data & AI',
  'Productivity',
  'Communication',
];

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

const VIEW_LABELS = {
  overview: 'Overview',
  marketplace: 'Skill Marketplace',
  booking: 'Session Booking',
  sessions: 'My Sessions',
  wallet: 'Credit Wallet',
  mentor: 'Mentor Desk',
};

const MEMBER_DEFINITIONS = [
  {
    id: 'alex',
    name: 'Alex Morgan',
    role: 'Computer Science · Systems & Algorithms',
    bio: 'Focuses on asynchronous JavaScript, algorithmic problem solving, and developer workflows.',
    avatar: '/src/assets/images/avatar_alex_morgan_1797237617765.jpg',
    initials: 'AM',
  },
  {
    id: 'sarah',
    name: 'Sarah Wilson',
    role: 'Product Design · UI Systems & Research',
    bio: 'Specializes in design tokens, interactive Figma prototypes, and usability testing.',
    avatar: '/src/assets/images/avatar_sarah_wilson_1797237618331.jpg',
    initials: 'SW',
  },
  {
    id: 'daniel',
    name: 'Daniel Carter',
    role: 'Data Engineering · Python, SQL & ML',
    bio: 'Helps peers master relational query tuning, pandas pipelines, and applied ML.',
    avatar: '/src/assets/images/avatar_daniel_carter_1797237617179.jpg',
    initials: 'DC',
  },
  {
    id: 'emily',
    name: 'Emily Johnson',
    role: 'Visual Design · Illustration & Storytelling',
    bio: 'Teaches digital illustration, color systems, and persuasive technical presentations.',
    avatar: '/src/assets/images/avatar_emily_johnson_1797237618782.jpg',
    initials: 'EJ',
  },
];

/* ==========================================================================
   Runtime UI State (Non-persisted view & filter state)
   ========================================================================== */

const uiState = {
  currentView: 'overview',
  marketplace: {
    search: '',
    category: 'all',
    level: 'all',
    sort: 'rating-desc',
  },
  booking: {
    selectedOfferId: null,
  },
  sessions: {
    statusFilter: 'all',
  },
  wallet: {
    typeFilter: 'all',
  },
  mentor: {
    draftSlots: [],
    formErrors: {},
    draftForm: {
      title: '',
      category: CATEGORIES[0],
      level: LEVELS[0],
      duration: '60',
      credits: '2',
      description: '',
    },
  },
};

let appState = null;

/* ==========================================================================
   Utility & Formatting Helpers
   ========================================================================== */

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function addMinutes(baseDate, minutes) {
  return new Date(baseDate.getTime() + minutes * 60 * 1000);
}

function buildOffsetDate(daysOffset, hours, minutes) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

function formatDateTime(isoString) {
  const d = new Date(isoString);
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDateOnly(isoString) {
  const d = new Date(isoString);
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatTimeRange(isoString, durationMinutes) {
  const start = new Date(isoString);
  const end = addMinutes(start, durationMinutes);
  const fmt = { hour: 'numeric', minute: '2-digit' };
  return `${start.toLocaleTimeString(undefined, fmt)} – ${end.toLocaleTimeString(undefined, fmt)}`;
}

function formatDurationUntil(isoString) {
  const diffMs = new Date(isoString).getTime() - Date.now();
  if (diffMs <= 0) return 'Started';
  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function toLocalDateTimeInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function renderAvatar(member, sizeClass = 'avatar-sm') {
  if (!member) return '';
  return `
    <img
      class="avatar ${sizeClass}"
      src="${escapeHtml(member.avatar)}"
      alt="${escapeHtml(member.name)}"
      onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';"
    />
    <span class="avatar-fallback ${sizeClass}" style="display:none;" aria-hidden="true">${escapeHtml(member.initials)}</span>
  `;
}

/* ==========================================================================
   Seed Data Factory & LocalStorage Synchronization
   ========================================================================== */

function createSeedState() {
  const now = new Date();
  let slotSeq = 1000;
  let bookingSeq = 1000;
  let txSeq = 1000;
  let offerSeq = 100;

  const nextSlotId = () => `SL-${++slotSeq}`;
  const nextBookingId = () => `BK-${++bookingSeq}`;
  const nextTxId = () => `TX-${++txSeq}`;
  const nextOfferId = () => `OF-${++offerSeq}`;

  // Ensure future slot helper guarantees strictly future timestamps even late at night
  const futureSlot = (daysOffset, preferredHour, preferredMinute = 0) => {
    const candidate = buildOffsetDate(daysOffset, preferredHour, preferredMinute);
    if (candidate.getTime() <= now.getTime() + 15 * 60 * 1000) {
      return addMinutes(now, daysOffset === 0 ? 75 : daysOffset * 24 * 60);
    }
    return candidate;
  };

  const offers = [
    {
      id: nextOfferId(),
      mentorId: 'alex',
      title: 'Modern JavaScript & Async Patterns',
      category: 'Engineering',
      level: 'Intermediate',
      duration: 60,
      credits: 2,
      description: 'Master Promises, async/await error boundaries, event loop scheduling, and clean modular architecture.',
      historicalRating: { sum: 24, count: 5 },
      slots: [
        // Seeded active in-progress slot (started 30 mins ago) for immediate Mentor Desk completion testing
        { id: nextSlotId(), startTime: addMinutes(now, -30).toISOString(), bookedBy: 'sarah', bookingId: null },
        { id: nextSlotId(), startTime: addMinutes(now, 75).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(1, 15, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(3, 11, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(5, 16, 30).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'alex',
      title: 'Data Structures & Coding Interviews',
      category: 'Engineering',
      level: 'Advanced',
      duration: 60,
      credits: 3,
      description: 'Timed whiteboard practice on graphs, sliding windows, and dynamic programming with clear trade-off reviews.',
      historicalRating: { sum: 29, count: 6 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 18, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(2, 14, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(4, 17, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(6, 10, 30).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'alex',
      title: 'Git Workflows & Clean PR Reviews',
      category: 'Engineering',
      level: 'Beginner',
      duration: 45,
      credits: 2,
      description: 'Interactive rebasing, bisect debugging, commit hygiene, and collaborative code review checklists.',
      historicalRating: { sum: 19, count: 4 },
      slots: [
        { id: nextSlotId(), startTime: addMinutes(now, 180).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(2, 10, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(4, 13, 30).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'alex',
      title: 'Linux CLI & Shell Automation',
      category: 'Productivity',
      level: 'Intermediate',
      duration: 45,
      credits: 2,
      description: 'Write dependable bash pipelines using grep, awk, jq, ssh tunneling, and local cron automation.',
      historicalRating: { sum: 14, count: 3 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 10, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(3, 15, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(6, 14, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'sarah',
      title: 'Design Systems & Token Architecture',
      category: 'Design',
      level: 'Intermediate',
      duration: 60,
      credits: 3,
      description: 'Structure semantic color tokens, typographic scales, and accessible component APIs across dark and light UI.',
      historicalRating: { sum: 25, count: 5 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 11, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(2, 16, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(4, 11, 30).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(5, 14, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'sarah',
      title: 'Figma Prototyping & Motion Flows',
      category: 'Design',
      level: 'Beginner',
      duration: 45,
      credits: 2,
      description: 'Build interactive component variants, smart-animate transitions, and developer handoff specs.',
      historicalRating: { sum: 23, count: 5 },
      slots: [
        { id: nextSlotId(), startTime: addMinutes(now, 95).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(2, 12, 30).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(5, 10, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'sarah',
      title: 'UX Research & Usability Testing',
      category: 'Design',
      level: 'Advanced',
      duration: 60,
      credits: 3,
      description: 'Design unbiased test scripts, run think-aloud sessions, and synthesize findings into prioritized product fixes.',
      historicalRating: { sum: 19, count: 4 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 16, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(3, 13, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(6, 15, 30).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'sarah',
      title: 'Portfolio Critique & Case Studies',
      category: 'Communication',
      level: 'Beginner',
      duration: 45,
      credits: 2,
      description: 'Tighten narrative clarity, problem framing, and measurable impact metrics across your flagship case studies.',
      historicalRating: { sum: 28, count: 6 },
      // Single slot booked by Emily so this offer renders as "Fully Booked" in Marketplace
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 19, 0).toISOString(), bookedBy: 'emily', bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'daniel',
      title: 'SQL Query Tuning & Indexing',
      category: 'Data & AI',
      level: 'Intermediate',
      duration: 60,
      credits: 2,
      description: 'Read EXPLAIN ANALYZE plans, design composite indexes, and rewrite slow correlated subqueries.',
      historicalRating: { sum: 24, count: 5 },
      slots: [
        { id: nextSlotId(), startTime: addMinutes(now, 85).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(2, 11, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(4, 15, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(6, 12, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'daniel',
      title: 'Python Pandas & Data Storytelling',
      category: 'Data & AI',
      level: 'Beginner',
      duration: 45,
      credits: 2,
      description: 'Clean messy datasets, build reproducible groupby aggregations, and present crisp analytical takeaways.',
      historicalRating: { sum: 18, count: 4 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 13, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(3, 17, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(5, 11, 30).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'daniel',
      title: 'Applied Machine Learning Pipelines',
      category: 'Data & AI',
      level: 'Advanced',
      duration: 90,
      credits: 4,
      description: 'Feature engineering, cross-validation hygiene, leakage prevention, and calibrating evaluation metrics.',
      historicalRating: { sum: 29, count: 6 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(2, 17, 30).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(4, 18, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(6, 16, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'emily',
      title: 'Digital Illustration & Color Theory',
      category: 'Design',
      level: 'Beginner',
      duration: 60,
      credits: 2,
      description: 'Control value hierarchy, atmospheric lighting, and cohesive color harmonies for editorial graphics.',
      historicalRating: { sum: 24, count: 5 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 14, 30).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(3, 10, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(5, 15, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'emily',
      title: 'Technical Presentations & Pitching',
      category: 'Communication',
      level: 'Intermediate',
      duration: 45,
      credits: 2,
      description: 'Structure complex engineering demos into persuasive 10-minute narratives with high-clarity slides.',
      historicalRating: { sum: 19, count: 4 },
      slots: [
        { id: nextSlotId(), startTime: addMinutes(now, 150).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(2, 15, 30).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(4, 10, 30).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
    {
      id: nextOfferId(),
      mentorId: 'emily',
      title: 'Knowledge Systems & Study Workflows',
      category: 'Productivity',
      level: 'Beginner',
      duration: 30,
      credits: 1,
      description: 'Set up low-friction spaced repetition, weekly sprint planning, and connected course notes.',
      historicalRating: { sum: 14, count: 3 },
      slots: [
        { id: nextSlotId(), startTime: futureSlot(1, 9, 30).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(3, 19, 0).toISOString(), bookedBy: null, bookingId: null },
        { id: nextSlotId(), startTime: futureSlot(6, 13, 0).toISOString(), bookedBy: null, bookingId: null },
      ],
    },
  ];

  // Seed historical Completed sessions + 2 active Booked sessions + 1 Cancelled session
  const bkComp1 = nextBookingId(); // Alex learned from Emily (Completed, unrated so Alex can rate!)
  const bkComp2 = nextBookingId(); // Sarah learned from Alex (Completed, rated)
  const bkComp3 = nextBookingId(); // Daniel learned from Sarah (Completed, unrated)
  const bkComp4 = nextBookingId(); // Emily learned from Daniel (Completed, unrated)
  const bkCancel = nextBookingId(); // Daniel booked & cancelled (full refund)
  const bkActive1 = nextBookingId(); // Sarah booked Alex's in-progress slot (started 30m ago)
  const bkActive2 = nextBookingId(); // Emily booked Sarah's Portfolio Critique (makes it Fully Booked)

  offers[0].slots[0].bookingId = bkActive1;
  offers[7].slots[0].bookingId = bkActive2;

  const twoDaysAgo = addMinutes(now, -48 * 60).toISOString();
  const oneDayAgo = addMinutes(now, -24 * 60).toISOString();
  const sevenDaysAgo = addMinutes(now, -7 * 24 * 60).toISOString();
  const sixHoursAgo = addMinutes(now, -6 * 60).toISOString();

  const bookings = [
    {
      id: bkComp1,
      offerId: offers[12].id,
      skillTitle: offers[12].title,
      mentorId: 'emily',
      learnerId: 'alex',
      slotId: 'SL-HIST-1',
      startTime: twoDaysAgo,
      duration: 45,
      credits: 2,
      status: 'Completed',
      createdAt: addMinutes(now, -72 * 60).toISOString(),
      completedAt: twoDaysAgo,
      cancelledAt: null,
      rating: null,
      ratingNote: '',
    },
    {
      id: bkComp2,
      offerId: offers[2].id,
      skillTitle: offers[2].title,
      mentorId: 'alex',
      learnerId: 'sarah',
      slotId: 'SL-HIST-2',
      startTime: twoDaysAgo,
      duration: 45,
      credits: 2,
      status: 'Completed',
      createdAt: addMinutes(now, -70 * 60).toISOString(),
      completedAt: twoDaysAgo,
      cancelledAt: null,
      rating: 5,
      ratingNote: 'Super clear walkthrough of interactive rebase.',
    },
    {
      id: bkComp3,
      offerId: offers[5].id,
      skillTitle: offers[5].title,
      mentorId: 'sarah',
      learnerId: 'daniel',
      slotId: 'SL-HIST-3',
      startTime: oneDayAgo,
      duration: 45,
      credits: 2,
      status: 'Completed',
      createdAt: addMinutes(now, -50 * 60).toISOString(),
      completedAt: oneDayAgo,
      cancelledAt: null,
      rating: null,
      ratingNote: '',
    },
    {
      id: bkComp4,
      offerId: offers[8].id,
      skillTitle: offers[8].title,
      mentorId: 'daniel',
      learnerId: 'emily',
      slotId: 'SL-HIST-4',
      startTime: oneDayAgo,
      duration: 60,
      credits: 2,
      status: 'Completed',
      createdAt: addMinutes(now, -46 * 60).toISOString(),
      completedAt: oneDayAgo,
      cancelledAt: null,
      rating: null,
      ratingNote: '',
    },
    {
      id: bkCancel,
      offerId: offers[1].id,
      skillTitle: offers[1].title,
      mentorId: 'alex',
      learnerId: 'daniel',
      slotId: 'SL-HIST-5',
      startTime: futureSlot(3, 18, 0).toISOString(),
      duration: 60,
      credits: 3,
      status: 'Cancelled',
      createdAt: oneDayAgo,
      completedAt: null,
      cancelledAt: sixHoursAgo,
      rating: null,
      ratingNote: '',
    },
    {
      id: bkActive1,
      offerId: offers[0].id,
      skillTitle: offers[0].title,
      mentorId: 'alex',
      learnerId: 'sarah',
      slotId: offers[0].slots[0].id,
      startTime: offers[0].slots[0].startTime,
      duration: offers[0].duration,
      credits: offers[0].credits,
      status: 'Booked',
      createdAt: sixHoursAgo,
      completedAt: null,
      cancelledAt: null,
      rating: null,
      ratingNote: '',
    },
    {
      id: bkActive2,
      offerId: offers[7].id,
      skillTitle: offers[7].title,
      mentorId: 'sarah',
      learnerId: 'emily',
      slotId: offers[7].slots[0].id,
      startTime: offers[7].slots[0].startTime,
      duration: offers[7].duration,
      credits: offers[7].credits,
      status: 'Booked',
      createdAt: sixHoursAgo,
      completedAt: null,
      cancelledAt: null,
      rating: null,
      ratingNote: '',
    },
  ];

  // Every member starts with +10 Opening Credit Grant, plus exact matching ledger entries
  const transactions = [
    // Opening grants (10 cr each)
    {
      id: nextTxId(),
      uniqueKey: 'grant:alex',
      memberId: 'alex',
      type: 'opening_grant',
      amount: 10,
      date: sevenDaysAgo,
      bookingId: null,
      relatedSession: 'Starting Member Credit Grant',
      description: 'Initial 10-credit demo allocation',
    },
    {
      id: nextTxId(),
      uniqueKey: 'grant:sarah',
      memberId: 'sarah',
      type: 'opening_grant',
      amount: 10,
      date: sevenDaysAgo,
      bookingId: null,
      relatedSession: 'Starting Member Credit Grant',
      description: 'Initial 10-credit demo allocation',
    },
    {
      id: nextTxId(),
      uniqueKey: 'grant:daniel',
      memberId: 'daniel',
      type: 'opening_grant',
      amount: 10,
      date: sevenDaysAgo,
      bookingId: null,
      relatedSession: 'Starting Member Credit Grant',
      description: 'Initial 10-credit demo allocation',
    },
    {
      id: nextTxId(),
      uniqueKey: 'grant:emily',
      memberId: 'emily',
      type: 'opening_grant',
      amount: 10,
      date: sevenDaysAgo,
      bookingId: null,
      relatedSession: 'Starting Member Credit Grant',
      description: 'Initial 10-credit demo allocation',
    },

    // Completed session #1: Alex (-2), Emily (+2)
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp1}:deduction`,
      memberId: 'alex',
      type: 'booking_deduction',
      amount: -2,
      date: addMinutes(now, -72 * 60).toISOString(),
      bookingId: bkComp1,
      relatedSession: `${offers[12].title} (${bkComp1})`,
      description: 'Session booking deduction',
    },
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp1}:earning`,
      memberId: 'emily',
      type: 'mentor_earning',
      amount: 2,
      date: twoDaysAgo,
      bookingId: bkComp1,
      relatedSession: `${offers[12].title} (${bkComp1})`,
      description: 'Mentor session completed payout',
    },

    // Completed session #2: Sarah (-2), Alex (+2)
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp2}:deduction`,
      memberId: 'sarah',
      type: 'booking_deduction',
      amount: -2,
      date: addMinutes(now, -70 * 60).toISOString(),
      bookingId: bkComp2,
      relatedSession: `${offers[2].title} (${bkComp2})`,
      description: 'Session booking deduction',
    },
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp2}:earning`,
      memberId: 'alex',
      type: 'mentor_earning',
      amount: 2,
      date: twoDaysAgo,
      bookingId: bkComp2,
      relatedSession: `${offers[2].title} (${bkComp2})`,
      description: 'Mentor session completed payout',
    },

    // Completed session #3: Daniel (-2), Sarah (+2)
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp3}:deduction`,
      memberId: 'daniel',
      type: 'booking_deduction',
      amount: -2,
      date: addMinutes(now, -50 * 60).toISOString(),
      bookingId: bkComp3,
      relatedSession: `${offers[5].title} (${bkComp3})`,
      description: 'Session booking deduction',
    },
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp3}:earning`,
      memberId: 'sarah',
      type: 'mentor_earning',
      amount: 2,
      date: oneDayAgo,
      bookingId: bkComp3,
      relatedSession: `${offers[5].title} (${bkComp3})`,
      description: 'Mentor session completed payout',
    },

    // Completed session #4: Emily (-2), Daniel (+2)
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp4}:deduction`,
      memberId: 'emily',
      type: 'booking_deduction',
      amount: -2,
      date: addMinutes(now, -46 * 60).toISOString(),
      bookingId: bkComp4,
      relatedSession: `${offers[8].title} (${bkComp4})`,
      description: 'Session booking deduction',
    },
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkComp4}:earning`,
      memberId: 'daniel',
      type: 'mentor_earning',
      amount: 2,
      date: oneDayAgo,
      bookingId: bkComp4,
      relatedSession: `${offers[8].title} (${bkComp4})`,
      description: 'Mentor session completed payout',
    },

    // Cancelled session: Daniel (-3) and full refund (+3)
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkCancel}:deduction`,
      memberId: 'daniel',
      type: 'booking_deduction',
      amount: -3,
      date: oneDayAgo,
      bookingId: bkCancel,
      relatedSession: `${offers[1].title} (${bkCancel})`,
      description: 'Session booking deduction',
    },
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkCancel}:refund`,
      memberId: 'daniel',
      type: 'refund',
      amount: 3,
      date: sixHoursAgo,
      bookingId: bkCancel,
      relatedSession: `${offers[1].title} (${bkCancel})`,
      description: 'Full refund (cancelled >= 2h before start)',
    },

    // Active Booked sessions (deducted immediately, mentor earns only on completion)
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkActive1}:deduction`,
      memberId: 'sarah',
      type: 'booking_deduction',
      amount: -2,
      date: sixHoursAgo,
      bookingId: bkActive1,
      relatedSession: `${offers[0].title} (${bkActive1})`,
      description: 'Session booking deduction',
    },
    {
      id: nextTxId(),
      uniqueKey: `booking:${bkActive2}:deduction`,
      memberId: 'emily',
      type: 'booking_deduction',
      amount: -2,
      date: sixHoursAgo,
      bookingId: bkActive2,
      relatedSession: `${offers[7].title} (${bkActive2})`,
      description: 'Session booking deduction',
    },
  ];

  const members = MEMBER_DEFINITIONS.map((m) => ({
    ...m,
    balance: 0,
  }));

  const seeded = {
    currentMemberId: 'alex',
    members,
    offers,
    bookings,
    transactions,
    counters: {
      offer: offerSeq,
      slot: slotSeq,
      booking: bookingSeq,
      tx: txSeq,
    },
  };

  reconcileAllWallets(seeded);
  return seeded;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createSeedState();
      saveState(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.offers)) {
      throw new Error('Invalid state shape');
    }
    reconcileAllWallets(parsed);
    return parsed;
  } catch {
    const seeded = createSeedState();
    saveState(seeded);
    return seeded;
  }
}

function saveState(stateToSave = appState) {
  reconcileAllWallets(stateToSave);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
}

function getSavedRollNumber() {
  try {
    return (localStorage.getItem(ROLL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

function getDisplayRollNumber() {
  return getSavedRollNumber() || DEFAULT_ROLL_DISPLAY;
}

function saveRollNumber(value) {
  const cleaned = String(value || '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Please enter a valid roll number before saving.' };
  }
  localStorage.setItem(ROLL_STORAGE_KEY, cleaned);
  return { ok: true, value: cleaned };
}

function resetDemoData() {
  localStorage.removeItem(STORAGE_KEY);
  appState = createSeedState();
  saveState(appState);
  uiState.booking.selectedOfferId = appState.offers[4]?.id || appState.offers[0]?.id || null;
  uiState.mentor.draftSlots = [];
  uiState.mentor.formErrors = {};
  uiState.mentor.draftForm = {
    title: '',
    category: CATEGORIES[0],
    level: LEVELS[0],
    duration: '60',
    credits: '2',
    description: '',
  };
  showToast('Demo data restored', 'All wallets, offers, bookings, and ledgers were reset.', 'success');
  renderApp();
}

/* ==========================================================================
   Core Domain Engine (Reusable Business Functions)
   ========================================================================== */

function getMember(memberId) {
  return appState.members.find((m) => m.id === memberId) || appState.members[0];
}

function getCurrentMember() {
  return getMember(appState.currentMemberId);
}

function reconcileMemberBalance(state, memberId) {
  const sum = state.transactions
    .filter((tx) => tx.memberId === memberId)
    .reduce((acc, tx) => acc + Number(tx.amount || 0), 0);
  const member = state.members.find((m) => m.id === memberId);
  if (member) {
    member.balance = sum;
  }
  return sum;
}

function reconcileAllWallets(state = appState) {
  state.members.forEach((m) => reconcileMemberBalance(state, m.id));
}

function recordTransaction({ memberId, type, amount, bookingId, relatedSession, description, uniqueKey }) {
  if (uniqueKey) {
    const exists = appState.transactions.some((tx) => tx.uniqueKey === uniqueKey);
    if (exists) {
      return { recorded: false, reason: 'Duplicate transaction prevented.' };
    }
  }

  const txId = `TX-${++appState.counters.tx}`;
  const entry = {
    id: txId,
    uniqueKey: uniqueKey || txId,
    memberId,
    type,
    amount,
    date: new Date().toISOString(),
    bookingId: bookingId || null,
    relatedSession,
    description,
  };

  appState.transactions.push(entry);
  reconcileMemberBalance(appState, memberId);
  return { recorded: true, transaction: entry };
}

function getOfferStats(offer) {
  const nowMs = Date.now();
  const availableSlots = offer.slots.filter(
    (s) => !s.bookedBy && !s.bookingId && new Date(s.startTime).getTime() > nowMs
  );

  const completedRatings = appState.bookings.filter(
    (b) => b.offerId === offer.id && b.status === 'Completed' && typeof b.rating === 'number'
  );

  const baseSum = offer.historicalRating ? offer.historicalRating.sum : 0;
  const baseCount = offer.historicalRating ? offer.historicalRating.count : 0;
  const addedSum = completedRatings.reduce((acc, b) => acc + b.rating, 0);
  const totalCount = baseCount + completedRatings.length;
  const avgRating = totalCount > 0 ? Number(((baseSum + addedSum) / totalCount).toFixed(1)) : 0;

  return {
    availableCount: availableSlots.length,
    availableSlots,
    isFullyBooked: availableSlots.length === 0,
    avgRating,
    ratingCount: totalCount,
  };
}

function getActiveBookingsForMember(memberId) {
  return appState.bookings.filter((b) => b.learnerId === memberId && b.status === 'Booked');
}

function intervalsOverlap(startA, durationAMin, startB, durationBMin) {
  const a1 = new Date(startA).getTime();
  const a2 = a1 + durationAMin * 60 * 1000;
  const b1 = new Date(startB).getTime();
  const b2 = b1 + durationBMin * 60 * 1000;
  return a1 < b2 && b1 < a2;
}

/**
 * Validates all 6 booking constraints using real current time.
 */
function validateBooking(learnerId, offerId, slotId) {
  const learner = getMember(learnerId);
  const offer = appState.offers.find((o) => o.id === offerId);
  if (!learner || !offer) {
    return { valid: false, code: 'NOT_FOUND', reason: 'Selected skill offer could not be found.' };
  }

  const slot = offer.slots.find((s) => s.id === slotId);
  if (!slot) {
    return { valid: false, code: 'SLOT_NOT_FOUND', reason: 'Selected time slot could not be found.' };
  }

  // 1. Self-booking
  if (offer.mentorId === learnerId) {
    return { valid: false, code: 'SELF_BOOKING', reason: 'Self-booking is not allowed on your own offer.' };
  }

  // 2. Past time slots
  if (new Date(slot.startTime).getTime() <= Date.now()) {
    return { valid: false, code: 'PAST_SLOT', reason: 'This time slot is in the past and cannot be booked.' };
  }

  // 3. Already occupied slot
  const activeSlotBooking = appState.bookings.some(
    (b) => b.slotId === slot.id && b.status === 'Booked'
  );
  if (slot.bookedBy || slot.bookingId || activeSlotBooking) {
    return { valid: false, code: 'OCCUPIED_SLOT', reason: 'This time slot is already booked by another learner.' };
  }

  // 4. Maximum three active bookings
  const activeBookings = getActiveBookingsForMember(learnerId);
  if (activeBookings.length >= MAX_ACTIVE_BOOKINGS) {
    return {
      valid: false,
      code: 'MAX_BOOKINGS',
      reason: `You already have ${MAX_ACTIVE_BOOKINGS} active bookings. Complete or cancel one first.`,
    };
  }

  // 5. Insufficient credits
  const currentBalance = reconcileMemberBalance(appState, learnerId);
  if (currentBalance < offer.credits) {
    return {
      valid: false,
      code: 'INSUFFICIENT_CREDITS',
      reason: `Insufficient credits. Need ${offer.credits} cr, current balance is ${currentBalance} cr.`,
    };
  }

  // 6. Overlapping sessions (check learner's active bookings AND mentor duties)
  const memberSchedule = appState.bookings.filter(
    (b) => b.status === 'Booked' && (b.learnerId === learnerId || b.mentorId === learnerId)
  );
  const conflict = memberSchedule.find((b) =>
    intervalsOverlap(slot.startTime, offer.duration, b.startTime, b.duration)
  );
  if (conflict) {
    return {
      valid: false,
      code: 'OVERLAPPING_SESSION',
      reason: `Overlaps with "${conflict.skillTitle}" (${formatDateTime(conflict.startTime)}).`,
    };
  }

  return { valid: true };
}

function deductCreditsForBooking(learnerId, offer, booking) {
  return recordTransaction({
    memberId: learnerId,
    type: 'booking_deduction',
    amount: -offer.credits,
    bookingId: booking.id,
    relatedSession: `${offer.title} (${booking.id})`,
    description: `Booked ${offer.duration}m session with ${getMember(offer.mentorId).name}`,
    uniqueKey: `booking:${booking.id}:deduction`,
  });
}

function createBooking(learnerId, offerId, slotId) {
  const check = validateBooking(learnerId, offerId, slotId);
  if (!check.valid) {
    return { ok: false, error: check.reason };
  }

  const offer = appState.offers.find((o) => o.id === offerId);
  const slot = offer.slots.find((s) => s.id === slotId);
  const bookingId = `BK-${++appState.counters.booking}`;

  const booking = {
    id: bookingId,
    offerId: offer.id,
    skillTitle: offer.title,
    mentorId: offer.mentorId,
    learnerId,
    slotId: slot.id,
    startTime: slot.startTime,
    duration: offer.duration,
    credits: offer.credits,
    status: 'Booked',
    createdAt: new Date().toISOString(),
    completedAt: null,
    cancelledAt: null,
    rating: null,
    ratingNote: '',
  };

  slot.bookedBy = learnerId;
  slot.bookingId = bookingId;
  appState.bookings.push(booking);

  deductCreditsForBooking(learnerId, offer, booking);
  saveState();

  return { ok: true, booking };
}

function calculateRefundAmount(booking) {
  const msUntilStart = new Date(booking.startTime).getTime() - Date.now();
  const isFullRefund = msUntilStart >= TWO_HOURS_MS;
  const refundAmount = isFullRefund ? booking.credits : Math.floor(booking.credits * 0.5);
  return { isFullRefund, refundAmount, msUntilStart };
}

function cancelBooking(bookingId, actorId) {
  const booking = appState.bookings.find((b) => b.id === bookingId);
  if (!booking) return { ok: false, error: 'Booking not found.' };
  if (booking.learnerId !== actorId) return { ok: false, error: 'Only the learner can cancel this booking.' };
  if (booking.status !== 'Booked') {
    return { ok: false, error: 'Only Booked sessions can be cancelled.' };
  }

  const { isFullRefund, refundAmount } = calculateRefundAmount(booking);

  booking.status = 'Cancelled';
  booking.cancelledAt = new Date().toISOString();

  // Release slot back to marketplace
  const offer = appState.offers.find((o) => o.id === booking.offerId);
  if (offer) {
    const slot = offer.slots.find((s) => s.id === booking.slotId || s.bookingId === booking.id);
    if (slot) {
      slot.bookedBy = null;
      slot.bookingId = null;
    }
  }

  recordTransaction({
    memberId: booking.learnerId,
    type: 'refund',
    amount: refundAmount,
    bookingId: booking.id,
    relatedSession: `${booking.skillTitle} (${booking.id})`,
    description: isFullRefund
      ? 'Full refund (cancelled >= 2 hours before start)'
      : '50% rounded-down refund (cancelled < 2 hours before start)',
    uniqueKey: `booking:${booking.id}:refund`,
  });

  saveState();
  return { ok: true, refundAmount, isFullRefund };
}

function awardMentorCredits(mentorId, booking) {
  return recordTransaction({
    memberId: mentorId,
    type: 'mentor_earning',
    amount: booking.credits,
    bookingId: booking.id,
    relatedSession: `${booking.skillTitle} (${booking.id})`,
    description: `Mentor session completed with ${getMember(booking.learnerId).name}`,
    uniqueKey: `booking:${booking.id}:earning`,
  });
}

function completeMentorSession(bookingId, mentorId) {
  const booking = appState.bookings.find((b) => b.id === bookingId);
  if (!booking) return { ok: false, error: 'Booking not found.' };
  if (booking.mentorId !== mentorId) return { ok: false, error: 'Unauthorized mentor action.' };
  if (booking.status === 'Cancelled') {
    return { ok: false, error: 'Cancelled sessions cannot be marked completed.' };
  }
  if (booking.status === 'Completed') {
    return { ok: false, error: 'This session is already completed.' };
  }
  if (Date.now() < new Date(booking.startTime).getTime()) {
    return {
      ok: false,
      error: 'Session has not started yet. Completion is allowed only after session start.',
    };
  }

  booking.status = 'Completed';
  booking.completedAt = new Date().toISOString();

  awardMentorCredits(mentorId, booking);
  saveState();
  return { ok: true, booking };
}

function submitSessionRating(bookingId, learnerId, ratingScore, note) {
  const booking = appState.bookings.find((b) => b.id === bookingId);
  if (!booking) return { ok: false, error: 'Booking not found.' };
  if (booking.learnerId !== learnerId) return { ok: false, error: 'Only the learner can rate this session.' };
  if (booking.status !== 'Completed') {
    return { ok: false, error: 'Ratings can only be submitted after session completion.' };
  }
  if (booking.rating !== null) {
    return { ok: false, error: 'You have already submitted a rating for this session.' };
  }
  const numericScore = Number(ratingScore);
  if (!Number.isInteger(numericScore) || numericScore < 1 || numericScore > 5) {
    return { ok: false, error: 'Rating must be a whole number between 1 and 5.' };
  }

  booking.rating = numericScore;
  booking.ratingNote = String(note || '').trim().slice(0, 240);
  saveState();
  return { ok: true, booking };
}

function createSkillOffer(mentorId, payload) {
  const errors = {};
  const title = String(payload.title || '').trim();
  const category = String(payload.category || '').trim();
  const level = String(payload.level || '').trim();
  const duration = Number(payload.duration);
  const credits = Number(payload.credits);
  const description = String(payload.description || '').trim();
  const slotStrings = Array.isArray(payload.slots) ? payload.slots : [];

  if (title.length < 3) errors.title = 'Enter a skill title (at least 3 characters).';
  if (!CATEGORIES.includes(category)) errors.category = 'Select a valid category.';
  if (!LEVELS.includes(level)) errors.level = 'Select a valid skill level.';
  if (![30, 45, 60, 90].includes(duration)) errors.duration = 'Select a valid duration.';
  if (!Number.isInteger(credits) || credits < 1 || credits > 10) {
    errors.credits = 'Credits must be a whole number between 1 and 10.';
  }
  if (description.length < 10) errors.description = 'Describe what learners will gain (at least 10 characters).';

  const nowMs = Date.now();
  const validFutureSlots = [];
  const seenTimes = new Set();

  for (const iso of slotStrings) {
    const ms = new Date(iso).getTime();
    if (!Number.isNaN(ms) && ms > nowMs && !seenTimes.has(ms)) {
      seenTimes.add(ms);
      validFutureSlots.push(new Date(ms).toISOString());
    }
  }

  if (validFutureSlots.length === 0) {
    errors.slots = 'Add at least one valid future time slot.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  validFutureSlots.sort((a, b) => new Date(a) - new Date(b));

  const newOffer = {
    id: `OF-${++appState.counters.offer}`,
    mentorId,
    title,
    category,
    level,
    duration,
    credits,
    description,
    historicalRating: { sum: 0, count: 0 },
    slots: validFutureSlots.map((startTime) => ({
      id: `SL-${++appState.counters.slot}`,
      startTime,
      bookedBy: null,
      bookingId: null,
    })),
  };

  appState.offers.unshift(newOffer);
  saveState();
  return { ok: true, offer: newOffer };
}

/* ==========================================================================
   Modal Dialog & Toast Notifications
   ========================================================================== */

let modalConfirmHandler = null;

function openModal({ title, bodyHtml, confirmLabel = 'Confirm', confirmVariant = 'btn-primary', onConfirm = null, showCancel = true }) {
  const modalRoot = document.getElementById('modal-root');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  const footerEl = document.getElementById('modal-footer');

  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;

  modalConfirmHandler = onConfirm;

  footerEl.innerHTML = `
    ${showCancel ? '<button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>' : ''}
    ${onConfirm ? `<button type="button" id="modal-confirm-btn" class="btn ${confirmVariant}">${escapeHtml(confirmLabel)}</button>` : ''}
  `;

  modalRoot.classList.add('is-open');
  modalRoot.setAttribute('aria-hidden', 'false');

  const confirmBtn = document.getElementById('modal-confirm-btn');
  if (confirmBtn) {
    confirmBtn.focus();
  }
}

function closeModal() {
  const modalRoot = document.getElementById('modal-root');
  modalRoot.classList.remove('is-open');
  modalRoot.setAttribute('aria-hidden', 'true');
  modalConfirmHandler = null;
}

function showToast(title, message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'is-error' : 'is-success'}`;
  toast.innerHTML = `
    <div>
      <div class="toast-title">${escapeHtml(title)}</div>
      ${message ? `<div class="toast-msg">${escapeHtml(message)}</div>` : ''}
    </div>
    <button type="button" class="icon-btn" aria-label="Dismiss notification" style="width:28px;height:28px;">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
      </svg>
    </button>
  `;

  const dismissBtn = toast.querySelector('button');
  dismissBtn.addEventListener('click', () => toast.remove());

  container.appendChild(toast);
  setTimeout(() => {
    if (toast.isConnected) toast.remove();
  }, 4500);
}

/* ==========================================================================
   View Renderers (Overview + 5 Modules)
   ========================================================================== */

function renderOverviewView() {
  const member = getCurrentMember();
  const activeBookings = getActiveBookingsForMember(member.id).sort(
    (a, b) => new Date(a.startTime) - new Date(b.startTime)
  );
  const memberOffers = appState.offers.filter((o) => o.mentorId === member.id);
  const completedCount = appState.bookings.filter(
    (b) => (b.learnerId === member.id || b.mentorId === member.id) && b.status === 'Completed'
  ).length;

  const marketplacePreview = appState.offers
    .filter((o) => o.mentorId !== member.id)
    .map((o) => ({ offer: o, stats: getOfferStats(o) }))
    .filter((item) => !item.stats.isFullyBooked)
    .sort((a, b) => b.stats.avgRating - a.stats.avgRating)
    .slice(0, 4);

  const upcomingRowsHtml = activeBookings.length
    ? activeBookings
        .slice(0, 4)
        .map((b) => {
          const mentor = getMember(b.mentorId);
          return `
            <div class="list-row">
              <div class="list-row-main">
                <div class="list-row-title">${escapeHtml(b.skillTitle)}</div>
                <div class="meta-line">
                  <span>${escapeHtml(mentor.name)}</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span class="tabular-nums">${escapeHtml(formatDateTime(b.startTime))}</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span class="tabular-nums">${b.credits} cr</span>
                </div>
              </div>
              <span class="status-text is-booked">Booked</span>
            </div>
          `;
        })
        .join('')
    : `
      <div class="empty-state" style="padding:24px 16px;">
        <div class="empty-state-title">No upcoming sessions booked</div>
        <p class="empty-state-desc">Browse the marketplace to reserve a 1-on-1 peer session using your credits.</p>
        <button type="button" class="btn btn-primary btn-sm" data-nav="marketplace">Explore Marketplace</button>
      </div>
    `;

  const highlightsHtml = marketplacePreview
    .map(({ offer, stats }) => {
      const mentor = getMember(offer.mentorId);
      return `
        <div class="list-row">
          <div class="list-row-main">
            <div class="list-row-title">${escapeHtml(offer.title)}</div>
            <div class="meta-line">
              <span>${escapeHtml(mentor.name)}</span>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span>${escapeHtml(offer.level)}</span>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="tabular-nums">${offer.credits} cr</span>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="tabular-nums">${stats.availableCount} slots</span>
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-open-booking="${escapeHtml(offer.id)}">
            Book Slot
          </button>
        </div>
      `;
    })
    .join('');

  return `
    <section class="hero-panel" aria-label="Member Welcome and Overview">
      <div class="hero-copy">
        <div>
          <div class="hero-kicker">Peer Time-Credit Exchange · Student ID: <span class="tabular-nums">${escapeHtml(getDisplayRollNumber())}</span></div>
          <h1 class="hero-headline" style="margin-top:8px;">Teach Skills. Learn Together. Grow Without Limits.</h1>
          <p class="hero-desc" style="margin-top:10px;">
            Exchange focused 1-on-1 mentorship sessions with fellow students. Earn time credits by teaching what you know, and spend them to learn new skills.
          </p>
        </div>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" data-nav="marketplace">Browse Marketplace</button>
          <button type="button" class="btn btn-secondary" data-nav="booking">Book a Session</button>
          <button type="button" class="btn btn-secondary" data-nav="mentor">Offer a Skill</button>
          <button type="button" class="btn btn-ghost" data-nav="wallet">View Wallet</button>
        </div>
      </div>

      <div class="hero-profile-panel">
        <div class="profile-identity">
          ${renderAvatar(member, 'avatar-lg')}
          <div class="profile-details">
            <div class="profile-name">${escapeHtml(member.name)}</div>
            <div class="profile-meta">${escapeHtml(member.role)}</div>
          </div>
        </div>
        <p style="font-size:13px; color:var(--text-secondary);">${escapeHtml(member.bio)}</p>
        <div class="profile-stats-divider">
          <div>
            <div class="mini-stat-label">Wallet Balance</div>
            <div class="mini-stat-value tabular-nums" style="color:#c4b5fd;">${member.balance} credits</div>
          </div>
          <div>
            <div class="mini-stat-label">Roll Number</div>
            <div class="mini-stat-value tabular-nums" style="font-size:13.5px;">${escapeHtml(getDisplayRollNumber())}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="kpi-grid" aria-label="Account Metrics">
      <div class="kpi-card">
        <span class="kpi-label">Wallet Balance</span>
        <strong class="kpi-value tabular-nums">${member.balance} cr</strong>
        <span class="kpi-foot">Reconciled with ledger</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Active Bookings</span>
        <strong class="kpi-value tabular-nums">${activeBookings.length} / ${MAX_ACTIVE_BOOKINGS}</strong>
        <span class="kpi-foot">Learner slots reserved</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Mentor Offers</span>
        <strong class="kpi-value tabular-nums">${memberOffers.length}</strong>
        <span class="kpi-foot">Published skill listings</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Completed Sessions</span>
        <strong class="kpi-value tabular-nums">${completedCount}</strong>
        <span class="kpi-foot">Learned &amp; mentored</span>
      </div>
    </section>

    <section class="overview-grid">
      <div class="surface-card">
        <div class="section-header" style="margin-bottom:16px;">
          <div>
            <h2 class="section-title" style="font-size:17px;">Upcoming Sessions</h2>
            <p class="section-subtitle" style="font-size:13px;">Your active scheduled learning sessions</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="sessions">Manage All</button>
        </div>
        <div class="list-stack">${upcomingRowsHtml}</div>
      </div>

      <div class="surface-card">
        <div class="section-header" style="margin-bottom:16px;">
          <div>
            <h2 class="section-title" style="font-size:17px;">Marketplace Highlights</h2>
            <p class="section-subtitle" style="font-size:13px;">Top-rated sessions with open slots</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="marketplace">View All (${appState.offers.length})</button>
        </div>
        <div class="list-stack">${highlightsHtml}</div>
      </div>
    </section>
  `;
}

function renderMarketplaceView() {
  const member = getCurrentMember();
  const { search, category, level, sort } = uiState.marketplace;
  const query = search.trim().toLowerCase();

  let items = appState.offers.map((offer) => ({
    offer,
    mentor: getMember(offer.mentorId),
    stats: getOfferStats(offer),
  }));

  if (query) {
    items = items.filter(
      ({ offer, mentor }) =>
        offer.title.toLowerCase().includes(query) ||
        mentor.name.toLowerCase().includes(query) ||
        offer.category.toLowerCase().includes(query)
    );
  }

  if (category !== 'all') {
    items = items.filter(({ offer }) => offer.category === category);
  }

  if (level !== 'all') {
    items = items.filter(({ offer }) => offer.level === level);
  }

  items.sort((a, b) => {
    if (sort === 'credits-asc') return a.offer.credits - b.offer.credits;
    if (sort === 'credits-desc') return b.offer.credits - a.offer.credits;
    if (sort === 'rating-asc') return a.stats.avgRating - b.stats.avgRating;
    if (sort === 'slots-desc') return b.stats.availableCount - a.stats.availableCount;
    return b.stats.avgRating - a.stats.avgRating;
  });

  const cardsHtml = items.length
    ? items
        .map(({ offer, mentor, stats }) => {
          const isOwn = offer.mentorId === member.id;
          const ratingLabel =
            stats.ratingCount > 0
              ? `★ ${stats.avgRating.toFixed(1)} <span class="offer-rating-count">(${stats.ratingCount})</span>`
              : `<span class="offer-rating-count">No ratings yet</span>`;

          let actionButton = '';
          if (isOwn) {
            actionButton = `<button type="button" class="btn btn-secondary btn-sm" disabled>Your Offer</button>`;
          } else if (stats.isFullyBooked) {
            actionButton = `<button type="button" class="btn btn-secondary btn-sm" disabled>Fully Booked</button>`;
          } else {
            actionButton = `<button type="button" class="btn btn-primary btn-sm" data-open-booking="${escapeHtml(offer.id)}">Book Session</button>`;
          }

          return `
            <article class="offer-card">
              <div class="offer-card-top">
                <div class="offer-kicker">
                  <span>${escapeHtml(offer.category)} · ${escapeHtml(offer.level)} · ${offer.duration} min</span>
                  <span class="offer-rating tabular-nums">${ratingLabel}</span>
                </div>
                <h3 class="offer-title">${escapeHtml(offer.title)}</h3>
                <p class="offer-desc">${escapeHtml(offer.description)}</p>
              </div>

              <div>
                <div class="offer-mentor-row">
                  <div class="offer-mentor">
                    ${renderAvatar(mentor, 'avatar-sm')}
                    <span class="offer-mentor-name">${escapeHtml(mentor.name)}${isOwn ? ' (You)' : ''}</span>
                  </div>
                  <span class="offer-slots-note tabular-nums ${stats.isFullyBooked ? 'is-full' : ''}">
                    ${stats.isFullyBooked ? 'Fully Booked' : `${stats.availableCount} slots open`}
                  </span>
                </div>

                <div class="offer-footer" style="margin-top:12px;">
                  <div class="offer-price">
                    <span class="offer-credits tabular-nums">${offer.credits} credits</span>
                  </div>
                  ${actionButton}
                </div>
              </div>
            </article>
          `;
        })
        .join('')
    : `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <div class="empty-state-title">No matching skill offers</div>
        <p class="empty-state-desc">Try adjusting your search keywords, category, or skill level filters.</p>
        <button type="button" id="clear-marketplace-filters" class="btn btn-secondary btn-sm">Clear All Filters</button>
      </div>
    `;

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Skill Marketplace</h1>
        <p class="section-subtitle">Explore ${appState.offers.length} peer-led sessions across the next 7 days.</p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-nav="mentor">Publish Your Own Skill</button>
    </div>

    <div class="filter-bar" role="search" aria-label="Filter skill offers">
      <div class="form-group">
        <label class="form-label" for="mkt-search">Search skill or mentor</label>
        <input
          id="mkt-search"
          type="search"
          class="text-input"
          placeholder="e.g. Figma, Python, Alex Morgan..."
          value="${escapeHtml(search)}"
        />
      </div>

      <div class="form-group">
        <label class="form-label" for="mkt-category">Category</label>
        <select id="mkt-category" class="select-input">
          <option value="all" ${category === 'all' ? 'selected' : ''}>All Categories</option>
          ${CATEGORIES.map(
            (cat) => `<option value="${escapeHtml(cat)}" ${category === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`
          ).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label" for="mkt-level">Level</label>
        <select id="mkt-level" class="select-input">
          <option value="all" ${level === 'all' ? 'selected' : ''}>All Levels</option>
          ${LEVELS.map(
            (lvl) => `<option value="${escapeHtml(lvl)}" ${level === lvl ? 'selected' : ''}>${escapeHtml(lvl)}</option>`
          ).join('')}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label" for="mkt-sort">Sort By</label>
        <select id="mkt-sort" class="select-input">
          <option value="rating-desc" ${sort === 'rating-desc' ? 'selected' : ''}>Highest Rated</option>
          <option value="rating-asc" ${sort === 'rating-asc' ? 'selected' : ''}>Lowest Rated</option>
          <option value="credits-asc" ${sort === 'credits-asc' ? 'selected' : ''}>Credits: Low to High</option>
          <option value="credits-desc" ${sort === 'credits-desc' ? 'selected' : ''}>Credits: High to Low</option>
          <option value="slots-desc" ${sort === 'slots-desc' ? 'selected' : ''}>Most Available Slots</option>
        </select>
      </div>

      <button type="button" id="reset-marketplace-filters" class="btn btn-ghost">Reset</button>
    </div>

    <div class="marketplace-grid">${cardsHtml}</div>
  `;
}

function renderBookingView() {
  const member = getCurrentMember();
  const activeCount = getActiveBookingsForMember(member.id).length;

  // Ensure a valid selected offer
  let selectedOffer = appState.offers.find((o) => o.id === uiState.booking.selectedOfferId);
  if (!selectedOffer) {
    selectedOffer = appState.offers.find((o) => o.mentorId !== member.id) || appState.offers[0];
    uiState.booking.selectedOfferId = selectedOffer?.id || null;
  }

  const pickerHtml = appState.offers
    .map((offer) => {
      const mentor = getMember(offer.mentorId);
      const stats = getOfferStats(offer);
      const isSelected = selectedOffer && offer.id === selectedOffer.id;
      const isOwn = offer.mentorId === member.id;
      return `
        <button
          type="button"
          class="offer-picker-item ${isSelected ? 'is-selected' : ''}"
          data-select-offer="${escapeHtml(offer.id)}"
        >
          <div style="display:flex; justify-content:space-between; gap:8px; width:100%;">
            <strong style="font-size:14px;">${escapeHtml(offer.title)}</strong>
            <span class="tabular-nums" style="color:#c4b5fd; font-weight:600; font-size:13px;">${offer.credits} cr</span>
          </div>
          <div class="meta-line">
            <span>${escapeHtml(mentor.name)}${isOwn ? ' (You)' : ''}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(offer.category)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="tabular-nums">${stats.isFullyBooked ? 'Fully Booked' : `${stats.availableCount} open`}</span>
          </div>
        </button>
      `;
    })
    .join('');

  let detailHtml = '';
  if (selectedOffer) {
    const mentor = getMember(selectedOffer.mentorId);
    const stats = getOfferStats(selectedOffer);
    const sortedSlots = [...selectedOffer.slots].sort(
      (a, b) => new Date(a.startTime) - new Date(b.startTime)
    );

    const guardWarnings = [];
    if (selectedOffer.mentorId === member.id) {
      guardWarnings.push('Self-booking restriction: you cannot book your own skill offer.');
    }
    if (activeCount >= MAX_ACTIVE_BOOKINGS) {
      guardWarnings.push(`Active booking limit reached (${activeCount}/${MAX_ACTIVE_BOOKINGS}). Cancel or complete an existing session first.`);
    }
    if (member.balance < selectedOffer.credits) {
      guardWarnings.push(`Insufficient balance: this session requires ${selectedOffer.credits} credits, and you currently have ${member.balance} credits.`);
    }

    const slotsHtml = sortedSlots.length
      ? sortedSlots
          .map((slot) => {
            const check = validateBooking(member.id, selectedOffer.id, slot.id);
            const isPast = new Date(slot.startTime).getTime() <= Date.now();
            const isOccupied = Boolean(slot.bookedBy || slot.bookingId);
            const slotStatusText = isOccupied
              ? `Occupied (${getMember(slot.bookedBy)?.name || 'Learner'})`
              : isPast
                ? 'Past time slot'
                : check.valid
                  ? 'Available'
                  : check.reason;

            return `
              <div class="slot-card ${check.valid ? 'is-available' : 'is-disabled'}">
                <div>
                  <div class="slot-date">${escapeHtml(formatDateOnly(slot.startTime))}</div>
                  <div class="slot-time tabular-nums">${escapeHtml(formatTimeRange(slot.startTime, selectedOffer.duration))}</div>
                </div>
                <div class="slot-status">${escapeHtml(slotStatusText)}</div>
                <button
                  type="button"
                  class="btn ${check.valid ? 'btn-primary' : 'btn-secondary'} btn-sm"
                  data-book-slot="${escapeHtml(slot.id)}"
                  data-offer-id="${escapeHtml(selectedOffer.id)}"
                  ${check.valid ? '' : 'disabled'}
                >
                  ${check.valid ? `Confirm (${selectedOffer.credits} cr)` : 'Unavailable'}
                </button>
              </div>
            `;
          })
          .join('')
      : `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-title">No time slots published</div>
          <p class="empty-state-desc">This offer has no scheduled slots right now.</p>
        </div>
      `;

    detailHtml = `
      <div class="surface-card" style="display:flex; flex-direction:column; gap:18px;">
        <div style="display:flex; justify-content:space-between; gap:16px; flex-wrap:wrap; align-items:flex-start;">
          <div>
            <div class="meta-line" style="margin-bottom:6px;">
              <span>${escapeHtml(selectedOffer.category)}</span>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span>${escapeHtml(selectedOffer.level)}</span>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="tabular-nums">${selectedOffer.duration} minutes</span>
            </div>
            <h2 class="section-title">${escapeHtml(selectedOffer.title)}</h2>
          </div>
          <div style="text-align:right;">
            <div class="tabular-nums" style="font-size:20px; font-weight:700; color:#c4b5fd;">${selectedOffer.credits} credits</div>
            <div class="meta-line" style="justify-content:flex-end;">
              <span class="tabular-nums">${stats.ratingCount > 0 ? `★ ${stats.avgRating.toFixed(1)} (${stats.ratingCount})` : 'Unrated'}</span>
            </div>
          </div>
        </div>

        <p style="font-size:14px; color:var(--text-secondary);">${escapeHtml(selectedOffer.description)}</p>

        <div style="display:flex; align-items:center; gap:10px; padding:12px; background:var(--bg-canvas); border:1px solid var(--border-subtle); border-radius:var(--radius-md);">
          ${renderAvatar(mentor, 'avatar-md')}
          <div>
            <div style="font-weight:600; font-size:14px;">Mentor: ${escapeHtml(mentor.name)}</div>
            <div style="font-size:12.5px; color:var(--text-muted);">${escapeHtml(mentor.role)}</div>
          </div>
        </div>

        ${
          guardWarnings.length
            ? `<div class="validation-banner is-warning">${guardWarnings.map(escapeHtml).join('<br />')}</div>`
            : `<div class="validation-banner">Your balance: <strong class="tabular-nums">${member.balance} cr</strong> · Active bookings: <strong class="tabular-nums">${activeCount}/${MAX_ACTIVE_BOOKINGS}</strong>. Select an open slot below to reserve immediately.</div>`
        }

        <div>
          <h3 style="font-size:15px; font-weight:600; margin-bottom:10px;">Available Time Slots (Next 7 Days)</h3>
          <div class="slot-grid">${slotsHtml}</div>
        </div>
      </div>
    `;
  }

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Session Booking</h1>
        <p class="section-subtitle">One learner per slot. Credits are deducted upon booking and all scheduling rules are enforced live.</p>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-nav="marketplace">Back to Marketplace</button>
    </div>

    <div class="booking-layout">
      <div class="surface-card" style="padding:14px;">
        <div style="font-size:13px; font-weight:600; color:var(--text-secondary); margin-bottom:10px;">Select a Skill Offer</div>
        <div class="offer-picker-list">${pickerHtml}</div>
      </div>
      <div>${detailHtml}</div>
    </div>
  `;
}

function renderWalletView() {
  const member = getCurrentMember();
  const filter = uiState.wallet.typeFilter;

  const memberTxs = appState.transactions
    .filter((tx) => tx.memberId === member.id)
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  const filteredTxs = filter === 'all' ? memberTxs : memberTxs.filter((tx) => tx.type === filter);

  const earned = memberTxs
    .filter((tx) => tx.type === 'mentor_earning')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const spent = memberTxs
    .filter((tx) => tx.type === 'booking_deduction')
    .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
  const refunded = memberTxs
    .filter((tx) => tx.type === 'refund')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const reconciledSum = memberTxs.reduce((sum, tx) => sum + tx.amount, 0);

  const typeLabel = {
    opening_grant: 'Opening Grant',
    booking_deduction: 'Booking Deduction',
    refund: 'Cancellation Refund',
    mentor_earning: 'Mentor Earning',
  };

  const rowsHtml = filteredTxs.length
    ? filteredTxs
        .map((tx) => {
          const amountClass =
            tx.amount > 0 ? 'amount-credit' : tx.amount < 0 ? 'amount-debit' : 'amount-neutral';
          const formattedAmount = tx.amount > 0 ? `+${tx.amount} cr` : `${tx.amount} cr`;
          return `
            <tr>
              <td class="tabular-nums" style="color:var(--text-secondary); white-space:nowrap;">${escapeHtml(formatDateTime(tx.date))}</td>
              <td>${escapeHtml(typeLabel[tx.type] || tx.type)}</td>
              <td>
                <div style="font-weight:500;">${escapeHtml(tx.relatedSession)}</div>
                <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(tx.description)}</div>
              </td>
              <td class="text-right tabular-nums ${amountClass}" style="white-space:nowrap;">${formattedAmount}</td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="4" style="text-align:center; padding:32px; color:var(--text-muted);">
          No ledger transactions match this filter.
        </td>
      </tr>
    `;

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Credit Wallet</h1>
        <p class="section-subtitle">Complete reconciled transaction ledger for ${escapeHtml(member.name)}.</p>
      </div>
      <div class="segmented-tabs" role="tablist" aria-label="Filter transactions">
        <button type="button" class="segmented-tab ${filter === 'all' ? 'is-active' : ''}" data-wallet-filter="all">All</button>
        <button type="button" class="segmented-tab ${filter === 'booking_deduction' ? 'is-active' : ''}" data-wallet-filter="booking_deduction">Deductions</button>
        <button type="button" class="segmented-tab ${filter === 'refund' ? 'is-active' : ''}" data-wallet-filter="refund">Refunds</button>
        <button type="button" class="segmented-tab ${filter === 'mentor_earning' ? 'is-active' : ''}" data-wallet-filter="mentor_earning">Earnings</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Live Wallet Balance</span>
        <strong class="kpi-value tabular-nums" style="color:#c4b5fd;">${reconciledSum} cr</strong>
        <span class="kpi-foot">Ledger sum verified</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Mentor Earnings</span>
        <strong class="kpi-value tabular-nums" style="color:#4ade80;">+${earned} cr</strong>
        <span class="kpi-foot">Paid on completion</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Booking Deductions</span>
        <strong class="kpi-value tabular-nums" style="color:#fca5a5;">-${spent} cr</strong>
        <span class="kpi-foot">Total session spends</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Refunds Received</span>
        <strong class="kpi-value tabular-nums">+${refunded} cr</strong>
        <span class="kpi-foot">100% (&ge;2h) / 50% (&lt;2h)</span>
      </div>
    </section>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th>Related Session &amp; Details</th>
            <th class="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderSessionsView() {
  const member = getCurrentMember();
  const statusFilter = uiState.sessions.statusFilter;

  const myBookings = appState.bookings
    .filter((b) => b.learnerId === member.id)
    .sort((a, b) => new Date(b.startTime) - new Date(a.startTime));

  const filtered =
    statusFilter === 'all' ? myBookings : myBookings.filter((b) => b.status === statusFilter);

  const rowsHtml = filtered.length
    ? filtered
        .map((b) => {
          const mentor = getMember(b.mentorId);
          const statusClass =
            b.status === 'Booked'
              ? 'is-booked'
              : b.status === 'Completed'
                ? 'is-completed'
                : 'is-cancelled';

          let actionsHtml = '';
          if (b.status === 'Booked') {
            const { isFullRefund, refundAmount } = calculateRefundAmount(b);
            actionsHtml = `
              <button
                type="button"
                class="btn btn-danger btn-sm"
                data-cancel-booking="${escapeHtml(b.id)}"
                title="${isFullRefund ? '100% refund' : '50% rounded-down refund'}"
              >
                Cancel (${refundAmount} cr refund)
              </button>
            `;
          } else if (b.status === 'Completed') {
            if (b.rating !== null) {
              actionsHtml = `<span class="tabular-nums" style="color:#fbbf24; font-weight:600; font-size:13px;">Rated: ${b.rating} / 5 ★</span>`;
            } else {
              actionsHtml = `
                <button type="button" class="btn btn-primary btn-sm" data-rate-booking="${escapeHtml(b.id)}">
                  Rate Session (1–5)
                </button>
              `;
            }
          } else {
            actionsHtml = `<span style="color:var(--text-muted); font-size:12.5px;">Slot released</span>`;
          }

          return `
            <tr>
              <td class="tabular-nums" style="color:var(--text-secondary); white-space:nowrap;">${escapeHtml(b.id)}</td>
              <td>
                <div style="font-weight:600;">${escapeHtml(b.skillTitle)}</div>
                <div style="font-size:12px; color:var(--text-muted);">${b.duration} min session</div>
              </td>
              <td>${escapeHtml(mentor.name)}</td>
              <td class="tabular-nums" style="white-space:nowrap;">${escapeHtml(formatDateTime(b.startTime))}</td>
              <td class="text-right tabular-nums" style="white-space:nowrap;">${b.credits} cr</td>
              <td><span class="status-text ${statusClass}">${escapeHtml(b.status)}</span></td>
              <td class="text-right">
                <div class="session-actions">${actionsHtml}</div>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="7" style="text-align:center; padding:36px 20px;">
          <div class="empty-state-title">No sessions in this view</div>
          <p class="empty-state-desc" style="margin:6px auto 14px;">Book a peer mentoring session from the Skill Marketplace to get started.</p>
          <button type="button" class="btn btn-primary btn-sm" data-nav="marketplace">Browse Marketplace</button>
        </td>
      </tr>
    `;

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">My Sessions</h1>
        <p class="section-subtitle">Manage bookings, cancel with time-based refunds, and rate completed sessions.</p>
      </div>
      <div class="segmented-tabs" role="tablist" aria-label="Filter sessions by status">
        <button type="button" class="segmented-tab ${statusFilter === 'all' ? 'is-active' : ''}" data-session-filter="all">All (${myBookings.length})</button>
        <button type="button" class="segmented-tab ${statusFilter === 'Booked' ? 'is-active' : ''}" data-session-filter="Booked">Booked</button>
        <button type="button" class="segmented-tab ${statusFilter === 'Completed' ? 'is-active' : ''}" data-session-filter="Completed">Completed</button>
        <button type="button" class="segmented-tab ${statusFilter === 'Cancelled' ? 'is-active' : ''}" data-session-filter="Cancelled">Cancelled</button>
      </div>
    </div>

    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Booking ID</th>
            <th>Skill</th>
            <th>Mentor</th>
            <th>Session Time</th>
            <th class="text-right">Credits</th>
            <th>Status</th>
            <th class="text-right">Action</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderMentorDeskView() {
  const member = getCurrentMember();
  const errors = uiState.mentor.formErrors || {};
  const draftSlots = uiState.mentor.draftSlots || [];
  const draftForm = uiState.mentor.draftForm;

  const myOffers = appState.offers.filter((o) => o.mentorId === member.id);
  const receivedBookings = appState.bookings
    .filter((b) => b.mentorId === member.id)
    .sort((a, b) => new Date(a.startTime) - new Date(b.startTime));

  const defaultSlotSuggestion = toLocalDateTimeInputValue(addMinutes(new Date(), 180));

  const draftSlotsHtml = draftSlots.length
    ? draftSlots
        .map(
          (iso, idx) => `
            <div class="slot-draft-item">
              <span class="tabular-nums">${escapeHtml(formatDateTime(iso))}</span>
              <button type="button" class="btn btn-ghost btn-sm" data-remove-draft-slot="${idx}">Remove</button>
            </div>
          `
        )
        .join('')
    : `<div class="form-hint">No slots added yet. Add at least one future time slot.</div>`;

  const receivedRowsHtml = receivedBookings.length
    ? receivedBookings
        .map((b) => {
          const learner = getMember(b.learnerId);
          const hasStarted = Date.now() >= new Date(b.startTime).getTime();
          const statusClass =
            b.status === 'Booked'
              ? 'is-booked'
              : b.status === 'Completed'
                ? 'is-completed'
                : 'is-cancelled';

          let actionHtml = '';
          if (b.status === 'Booked') {
            if (hasStarted) {
              actionHtml = `
                <button type="button" class="btn btn-primary btn-sm" data-complete-booking="${escapeHtml(b.id)}">
                  Mark Completed (+${b.credits} cr)
                </button>
              `;
            } else {
              actionHtml = `
                <button type="button" class="btn btn-secondary btn-sm" disabled title="Completion unlocks after session start time">
                  Starts in ${escapeHtml(formatDurationUntil(b.startTime))}
                </button>
              `;
            }
          } else if (b.status === 'Completed') {
            actionHtml = `<span style="color:#4ade80; font-size:12.5px; font-weight:600;">+${b.credits} cr credited</span>`;
          } else {
            actionHtml = `<span style="color:var(--text-muted); font-size:12.5px;">Cancelled</span>`;
          }

          return `
            <tr>
              <td class="tabular-nums" style="color:var(--text-secondary); white-space:nowrap;">${escapeHtml(b.id)}</td>
              <td>
                <div style="font-weight:600;">${escapeHtml(b.skillTitle)}</div>
                <div style="font-size:12px; color:var(--text-muted);">Learner: ${escapeHtml(learner.name)}</div>
              </td>
              <td class="tabular-nums" style="white-space:nowrap;">${escapeHtml(formatDateTime(b.startTime))}</td>
              <td class="text-right tabular-nums">${b.credits} cr</td>
              <td><span class="status-text ${statusClass}">${escapeHtml(b.status)}</span></td>
              <td class="text-right">${actionHtml}</td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="6" style="text-align:center; padding:32px; color:var(--text-muted);">
          No learner bookings received on your offers yet.
        </td>
      </tr>
    `;

  const myOffersHtml = myOffers.length
    ? myOffers
        .map((offer) => {
          const stats = getOfferStats(offer);
          return `
            <div class="list-row">
              <div class="list-row-main">
                <div class="list-row-title">${escapeHtml(offer.title)}</div>
                <div class="meta-line">
                  <span>${escapeHtml(offer.category)}</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span>${escapeHtml(offer.level)}</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span class="tabular-nums">${offer.duration}m</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span class="tabular-nums">${offer.credits} cr</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span class="tabular-nums">${stats.availableCount} open slots</span>
                </div>
              </div>
              <span class="tabular-nums" style="font-size:13px; color:#fbbf24;">
                ${stats.ratingCount > 0 ? `★ ${stats.avgRating.toFixed(1)} (${stats.ratingCount})` : 'New'}
              </span>
            </div>
          `;
        })
        .join('')
    : `<div class="form-hint">You haven't created any skill offers yet.</div>`;

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Mentor Desk</h1>
        <p class="section-subtitle">Publish new skill offers with future slots and complete sessions to earn credits.</p>
      </div>
    </div>

    <div class="mentor-grid">
      <section class="surface-card">
        <h2 style="font-size:17px; margin-bottom:14px;">Create New Skill Offer</h2>
        <form id="create-offer-form" novalidate style="display:flex; flex-direction:column; gap:14px;">
          <div class="form-group">
            <label class="form-label" for="offer-title">Skill Title *</label>
            <input id="offer-title" name="title" type="text" class="text-input" placeholder="e.g. Type-Safe API Architecture" value="${escapeHtml(draftForm.title)}" required />
            ${errors.title ? `<span class="form-error">${escapeHtml(errors.title)}</span>` : ''}
          </div>

          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="offer-category">Category *</label>
              <select id="offer-category" name="category" class="select-input" required>
                ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${draftForm.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
              </select>
              ${errors.category ? `<span class="form-error">${escapeHtml(errors.category)}</span>` : ''}
            </div>

            <div class="form-group">
              <label class="form-label" for="offer-level">Level *</label>
              <select id="offer-level" name="level" class="select-input" required>
                ${LEVELS.map((l) => `<option value="${escapeHtml(l)}" ${draftForm.level === l ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}
              </select>
              ${errors.level ? `<span class="form-error">${escapeHtml(errors.level)}</span>` : ''}
            </div>
          </div>

          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label" for="offer-duration">Duration *</label>
              <select id="offer-duration" name="duration" class="select-input" required>
                <option value="30" ${draftForm.duration === '30' ? 'selected' : ''}>30 minutes</option>
                <option value="45" ${draftForm.duration === '45' ? 'selected' : ''}>45 minutes</option>
                <option value="60" ${draftForm.duration === '60' ? 'selected' : ''}>60 minutes</option>
                <option value="90" ${draftForm.duration === '90' ? 'selected' : ''}>90 minutes</option>
              </select>
              ${errors.duration ? `<span class="form-error">${escapeHtml(errors.duration)}</span>` : ''}
            </div>

            <div class="form-group">
              <label class="form-label" for="offer-credits">Credits (1–10) *</label>
              <input id="offer-credits" name="credits" type="number" min="1" max="10" value="${escapeHtml(draftForm.credits)}" class="text-input tabular-nums" required />
              ${errors.credits ? `<span class="form-error">${escapeHtml(errors.credits)}</span>` : ''}
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="offer-description">Session Description *</label>
            <textarea id="offer-description" name="description" class="textarea-input" placeholder="Describe topics covered, prerequisites, and practical takeaways..." required>${escapeHtml(draftForm.description)}</textarea>
            ${errors.description ? `<span class="form-error">${escapeHtml(errors.description)}</span>` : ''}
          </div>

          <div class="form-group">
            <label class="form-label" for="offer-slot-input">Available Future Time Slots *</label>
            <div class="slot-builder-row">
              <input id="offer-slot-input" type="datetime-local" class="text-input tabular-nums" value="${escapeHtml(defaultSlotSuggestion)}" />
              <button type="button" id="add-draft-slot-btn" class="btn btn-secondary">Add Slot</button>
            </div>
            <div class="slot-draft-list">${draftSlotsHtml}</div>
            ${errors.slots ? `<span class="form-error">${escapeHtml(errors.slots)}</span>` : ''}
          </div>

          <button type="submit" class="btn btn-primary btn-full">Publish Skill Offer</button>
        </form>
      </section>

      <div style="display:flex; flex-direction:column; gap:20px;">
        <section class="surface-card" style="padding:0; overflow:hidden;">
          <div style="padding:18px 20px; border-bottom:1px solid var(--border-subtle);">
            <h2 style="font-size:17px;">Bookings Received (Sorted by Start Time)</h2>
            <p style="font-size:13px; color:var(--text-secondary); margin-top:2px;">Credits transfer to your wallet only after you mark a started session as completed.</p>
          </div>
          <div class="table-wrapper" style="border:none; border-radius:0;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Session &amp; Learner</th>
                  <th>Start Time</th>
                  <th class="text-right">Credits</th>
                  <th>Status</th>
                  <th class="text-right">Action</th>
                </tr>
              </thead>
              <tbody>${receivedRowsHtml}</tbody>
            </table>
          </div>
        </section>

        <section class="surface-card">
          <h2 style="font-size:17px; margin-bottom:14px;">Your Published Offers (${myOffers.length})</h2>
          <div class="list-stack">${myOffersHtml}</div>
        </section>
      </div>
    </div>
  `;
}

/* ==========================================================================
   Chrome Synchronization & View Routing
   ========================================================================== */

function syncChrome() {
  const member = getCurrentMember();
  const savedRoll = getSavedRollNumber();
  const displayRoll = getDisplayRollNumber();

  const rollInput = document.getElementById('roll-number-input');
  if (rollInput && document.activeElement !== rollInput) {
    rollInput.value = savedRoll;
  }
  const topbarRollEl = document.getElementById('topbar-roll-value');
  if (topbarRollEl) {
    topbarRollEl.textContent = displayRoll;
  }

  document.getElementById('sidebar-member-name').textContent = member.name;
  document.getElementById('sidebar-member-role').textContent = member.role;
  document.getElementById('sidebar-member-credits').textContent = String(member.balance);
  document.getElementById('topbar-wallet-balance').textContent = `${member.balance} cr`;

  const avatarEl = document.getElementById('sidebar-member-avatar');
  avatarEl.src = member.avatar;
  avatarEl.alt = member.name;

  const switcherSelect = document.getElementById('member-switcher-select');
  switcherSelect.value = member.id;

  const activeLearnerCount = getActiveBookingsForMember(member.id).length;
  const pendingMentorCount = appState.bookings.filter(
    (b) => b.mentorId === member.id && b.status === 'Booked'
  ).length;

  document.getElementById('nav-sessions-count').textContent = String(activeLearnerCount);
  document.getElementById('nav-mentor-count').textContent = String(pendingMentorCount);

  document.getElementById('topbar-view-title').textContent =
    VIEW_LABELS[uiState.currentView] || 'Overview';

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.nav === uiState.currentView);
  });
}

function renderApp() {
  reconcileAllWallets(appState);
  syncChrome();

  const mainEl = document.getElementById('main-content');
  const focusId = document.activeElement?.id;
  const selectionStart = document.activeElement?.selectionStart;

  switch (uiState.currentView) {
    case 'marketplace':
      mainEl.innerHTML = renderMarketplaceView();
      break;
    case 'booking':
      mainEl.innerHTML = renderBookingView();
      break;
    case 'wallet':
      mainEl.innerHTML = renderWalletView();
      break;
    case 'sessions':
      mainEl.innerHTML = renderSessionsView();
      break;
    case 'mentor':
      mainEl.innerHTML = renderMentorDeskView();
      break;
    case 'overview':
    default:
      mainEl.innerHTML = renderOverviewView();
      break;
  }

  // Preserve search input focus when typing live in Marketplace
  if (focusId && document.getElementById(focusId)) {
    const restored = document.getElementById(focusId);
    restored.focus();
    if (typeof selectionStart === 'number' && restored.setSelectionRange) {
      restored.setSelectionRange(selectionStart, selectionStart);
    }
  }
}

function navigateTo(view) {
  if (!VIEW_LABELS[view]) return;
  uiState.currentView = view;
  closeMobileSidebar();
  renderApp();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openMobileSidebar() {
  document.getElementById('sidebar').classList.add('is-open');
  document.getElementById('sidebar-backdrop').classList.add('is-open');
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('is-open');
  document.getElementById('sidebar-backdrop').classList.remove('is-open');
}

/* ==========================================================================
   Interactive Flows (Booking, Cancellation, Completion, Rating, Offer Form)
   ========================================================================== */

function promptBookingConfirmation(offerId, slotId) {
  const member = getCurrentMember();
  const check = validateBooking(member.id, offerId, slotId);
  if (!check.valid) {
    showToast('Booking blocked', check.reason, 'error');
    return;
  }

  const offer = appState.offers.find((o) => o.id === offerId);
  const slot = offer.slots.find((s) => s.id === slotId);
  const mentor = getMember(offer.mentorId);

  openModal({
    title: 'Confirm Session Booking',
    confirmLabel: `Book for ${offer.credits} Credits`,
    bodyHtml: `
      <p>You are reserving a 1-on-1 session with <strong>${escapeHtml(mentor.name)}</strong>.</p>
      <div style="background:var(--bg-canvas); border:1px solid var(--border-subtle); border-radius:var(--radius-md); padding:12px; display:flex; flex-direction:column; gap:6px;">
        <div><strong>Skill:</strong> ${escapeHtml(offer.title)}</div>
        <div><strong>When:</strong> <span class="tabular-nums">${escapeHtml(formatDateTime(slot.startTime))}</span> (${offer.duration} min)</div>
        <div><strong>Cost:</strong> <span class="tabular-nums">${offer.credits} credits</span> (New balance: <span class="tabular-nums">${member.balance - offer.credits} cr</span>)</div>
      </div>
      <p style="font-size:12.5px; color:var(--text-muted);">
        Cancellation policy: 100% refund &ge;2 hours before start, 50% rounded-down refund under 2 hours.
      </p>
    `,
    onConfirm: () => {
      const result = createBooking(member.id, offerId, slotId);
      closeModal();
      if (!result.ok) {
        showToast('Booking failed', result.error, 'error');
        return;
      }
      showToast(
        'Session booked',
        `Booking ${result.booking.id} confirmed. ${offer.credits} credits deducted.`,
        'success'
      );
      renderApp();
    },
  });
}

function promptCancelBooking(bookingId) {
  const member = getCurrentMember();
  const booking = appState.bookings.find((b) => b.id === bookingId);
  if (!booking) return;

  const { isFullRefund, refundAmount } = calculateRefundAmount(booking);

  openModal({
    title: 'Cancel Booked Session',
    confirmLabel: 'Confirm Cancellation',
    confirmVariant: 'btn-danger',
    bodyHtml: `
      <p>Are you sure you want to cancel <strong>${escapeHtml(booking.skillTitle)}</strong> (${escapeHtml(booking.id)})?</p>
      <div class="validation-banner ${isFullRefund ? '' : 'is-warning'}">
        ${
          isFullRefund
            ? `Full Refund: You are cancelling at least 2 hours before start and will receive <strong>${refundAmount} credits</strong> back.`
            : `Partial Refund (&lt; 2 hours before start): You will receive a 50% rounded-down refund of <strong>${refundAmount} credit${refundAmount === 1 ? '' : 's'}</strong>.`
        }
      </div>
      <p style="font-size:12.5px; color:var(--text-muted);">The time slot will be released immediately for other peers.</p>
    `,
    onConfirm: () => {
      const result = cancelBooking(bookingId, member.id);
      closeModal();
      if (!result.ok) {
        showToast('Cancellation failed', result.error, 'error');
        return;
      }
      showToast(
        'Session cancelled',
        `Refunded ${result.refundAmount} credit${result.refundAmount === 1 ? '' : 's'} to your wallet.`,
        'success'
      );
      renderApp();
    },
  });
}

function promptCompleteMentorSession(bookingId) {
  const member = getCurrentMember();
  const booking = appState.bookings.find((b) => b.id === bookingId);
  if (!booking) return;
  const learner = getMember(booking.learnerId);

  openModal({
    title: 'Complete Session & Claim Credits',
    confirmLabel: `Mark Completed (+${booking.credits} cr)`,
    bodyHtml: `
      <p>Confirm that you have conducted <strong>${escapeHtml(booking.skillTitle)}</strong> with <strong>${escapeHtml(learner.name)}</strong>.</p>
      <div style="background:var(--bg-canvas); border:1px solid var(--border-subtle); border-radius:var(--radius-md); padding:12px;">
        <strong>+${booking.credits} credits</strong> will be transferred to your Mentor Wallet upon confirmation.
      </div>
    `,
    onConfirm: () => {
      const result = completeMentorSession(bookingId, member.id);
      closeModal();
      if (!result.ok) {
        showToast('Cannot complete session', result.error, 'error');
        return;
      }
      showToast(
        'Session completed',
        `Earned +${booking.credits} credits for mentoring ${learner.name}.`,
        'success'
      );
      renderApp();
    },
  });
}

function promptRateSession(bookingId) {
  const member = getCurrentMember();
  const booking = appState.bookings.find((b) => b.id === bookingId);
  if (!booking) return;
  const mentor = getMember(booking.mentorId);
  let selectedScore = 5;

  openModal({
    title: 'Rate Completed Session',
    confirmLabel: 'Submit Rating',
    bodyHtml: `
      <p>Rate your session <strong>${escapeHtml(booking.skillTitle)}</strong> with ${escapeHtml(mentor.name)}.</p>
      <div class="form-group">
        <span class="form-label">Select Rating (1 to 5)</span>
        <div id="modal-star-picker" class="star-rating" role="radiogroup" aria-label="Session rating">
          ${[1, 2, 3, 4, 5]
            .map(
              (score) => `
                <button
                  type="button"
                  class="star-btn is-active"
                  data-star-score="${score}"
                  aria-label="Rate ${score} out of 5"
                >
                  ★
                </button>
              `
            )
            .join('')}
          <span id="modal-star-value" class="tabular-nums" style="margin-left:8px; font-weight:600; color:#fbbf24;">5 / 5</span>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="modal-rating-note">Short Feedback (Optional)</label>
        <textarea id="modal-rating-note" class="textarea-input" style="min-height:70px;" placeholder="What helped you most during this session?"></textarea>
      </div>
    `,
    onConfirm: () => {
      const note = document.getElementById('modal-rating-note')?.value || '';
      const result = submitSessionRating(bookingId, member.id, selectedScore, note);
      closeModal();
      if (!result.ok) {
        showToast('Rating failed', result.error, 'error');
        return;
      }
      showToast('Rating saved', `You rated ${booking.skillTitle} ${selectedScore}/5.`, 'success');
      renderApp();
    },
  });

  // Wire star picker buttons inside modal
  const picker = document.getElementById('modal-star-picker');
  const label = document.getElementById('modal-star-value');
  picker?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-star-score]');
    if (!btn) return;
    selectedScore = Number(btn.dataset.starScore);
    label.textContent = `${selectedScore} / 5`;
    picker.querySelectorAll('[data-star-score]').forEach((star) => {
      star.classList.toggle('is-active', Number(star.dataset.starScore) <= selectedScore);
    });
  });
}

function promptResetDemoData() {
  openModal({
    title: 'Reset All Demo Data',
    confirmLabel: 'Reset Demo Data',
    confirmVariant: 'btn-danger',
    bodyHtml: `
      <p>This will erase all custom offers, bookings, ratings, and ledger changes saved in your browser and restore the initial 4 demo members and 14 skill offers.</p>
    `,
    onConfirm: () => {
      closeModal();
      resetDemoData();
    },
  });
}

/* ==========================================================================
   Event Wiring (Delegated Event Listeners)
   ========================================================================== */

function bindEvents() {
  // Student Roll Number Save
  document.getElementById('roll-number-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const rollInput = document.getElementById('roll-number-input');
    const result = saveRollNumber(rollInput?.value || '');
    if (!result.ok) {
      showToast('Invalid roll number', result.error, 'error');
      rollInput?.focus();
      return;
    }
    if (rollInput) {
      rollInput.value = result.value;
      rollInput.blur();
    }
    showToast('Roll number saved', `Student Roll Number set to ${result.value}.`, 'success');
    renderApp();
  });

  // Member Switcher
  document.getElementById('member-switcher-select').addEventListener('change', (e) => {
    appState.currentMemberId = e.target.value;
    uiState.mentor.draftSlots = [];
    uiState.mentor.formErrors = {};
    saveState();
    showToast('Switched member', `Now viewing workspace as ${getCurrentMember().name}.`, 'success');
    renderApp();
  });

  // Mobile Menu
  document.getElementById('mobile-menu-btn').addEventListener('click', openMobileSidebar);
  document.getElementById('sidebar-close-btn').addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

  // Topbar Buttons
  document.getElementById('topbar-wallet-btn').addEventListener('click', () => navigateTo('wallet'));
  document.getElementById('topbar-primary-cta').addEventListener('click', () => navigateTo('mentor'));
  document.getElementById('reset-demo-btn').addEventListener('click', promptResetDemoData);

  // Modal Close & Confirm
  document.getElementById('modal-root').addEventListener('click', (e) => {
    if (e.target.closest('[data-modal-close]')) {
      closeModal();
      return;
    }
    if (e.target.closest('#modal-confirm-btn') && typeof modalConfirmHandler === 'function') {
      modalConfirmHandler();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeMobileSidebar();
    }
  });

  // Sidebar & Main Content Delegated Clicks
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      e.preventDefault();
      navigateTo(navBtn.dataset.nav);
      return;
    }

    const openBookingBtn = e.target.closest('[data-open-booking]');
    if (openBookingBtn) {
      uiState.booking.selectedOfferId = openBookingBtn.dataset.openBooking;
      navigateTo('booking');
      return;
    }

    const selectOfferBtn = e.target.closest('[data-select-offer]');
    if (selectOfferBtn) {
      uiState.booking.selectedOfferId = selectOfferBtn.dataset.selectOffer;
      renderApp();
      return;
    }

    const bookSlotBtn = e.target.closest('[data-book-slot]');
    if (bookSlotBtn) {
      promptBookingConfirmation(bookSlotBtn.dataset.offerId, bookSlotBtn.dataset.bookSlot);
      return;
    }

    const cancelBtn = e.target.closest('[data-cancel-booking]');
    if (cancelBtn) {
      promptCancelBooking(cancelBtn.dataset.cancelBooking);
      return;
    }

    const completeBtn = e.target.closest('[data-complete-booking]');
    if (completeBtn) {
      promptCompleteMentorSession(completeBtn.dataset.completeBooking);
      return;
    }

    const rateBtn = e.target.closest('[data-rate-booking]');
    if (rateBtn) {
      promptRateSession(rateBtn.dataset.rateBooking);
      return;
    }

    const sessionFilterBtn = e.target.closest('[data-session-filter]');
    if (sessionFilterBtn) {
      uiState.sessions.statusFilter = sessionFilterBtn.dataset.sessionFilter;
      renderApp();
      return;
    }

    const walletFilterBtn = e.target.closest('[data-wallet-filter]');
    if (walletFilterBtn) {
      uiState.wallet.typeFilter = walletFilterBtn.dataset.walletFilter;
      renderApp();
      return;
    }

    if (
      e.target.id === 'reset-marketplace-filters' ||
      e.target.id === 'clear-marketplace-filters'
    ) {
      uiState.marketplace = { search: '', category: 'all', level: 'all', sort: 'rating-desc' };
      renderApp();
      return;
    }

    if (e.target.id === 'add-draft-slot-btn') {
      const slotInput = document.getElementById('offer-slot-input');
      const rawVal = slotInput?.value;
      if (!rawVal) {
        showToast('Invalid slot', 'Please choose a date and time first.', 'error');
        return;
      }
      const parsedDate = new Date(rawVal);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
        showToast('Invalid slot time', 'Time slot must be strictly in the future.', 'error');
        return;
      }
      const iso = parsedDate.toISOString();
      if (uiState.mentor.draftSlots.includes(iso)) {
        showToast('Duplicate slot', 'This time slot has already been added.', 'error');
        return;
      }
      uiState.mentor.draftSlots.push(iso);
      uiState.mentor.draftSlots.sort((a, b) => new Date(a) - new Date(b));
      delete uiState.mentor.formErrors.slots;
      renderApp();
      return;
    }

    const removeDraftBtn = e.target.closest('[data-remove-draft-slot]');
    if (removeDraftBtn) {
      const index = Number(removeDraftBtn.dataset.removeDraftSlot);
      uiState.mentor.draftSlots.splice(index, 1);
      renderApp();
    }
  });

  // Live Marketplace Search, Select Filters & Mentor Draft Sync
  document.addEventListener('input', (e) => {
    if (e.target.id === 'mkt-search') {
      uiState.marketplace.search = e.target.value;
      renderApp();
    } else if (e.target.id === 'offer-title') {
      uiState.mentor.draftForm.title = e.target.value;
    } else if (e.target.id === 'offer-credits') {
      uiState.mentor.draftForm.credits = e.target.value;
    } else if (e.target.id === 'offer-description') {
      uiState.mentor.draftForm.description = e.target.value;
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'mkt-category') {
      uiState.marketplace.category = e.target.value;
      renderApp();
    } else if (e.target.id === 'mkt-level') {
      uiState.marketplace.level = e.target.value;
      renderApp();
    } else if (e.target.id === 'mkt-sort') {
      uiState.marketplace.sort = e.target.value;
      renderApp();
    } else if (e.target.id === 'offer-category') {
      uiState.mentor.draftForm.category = e.target.value;
    } else if (e.target.id === 'offer-level') {
      uiState.mentor.draftForm.level = e.target.value;
    } else if (e.target.id === 'offer-duration') {
      uiState.mentor.draftForm.duration = e.target.value;
    }
  });

  // Mentor Desk Create Offer Form Submission
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'create-offer-form') return;
    e.preventDefault();

    const form = e.target;
    const payload = {
      title: form.title.value,
      category: form.category.value,
      level: form.level.value,
      duration: form.duration.value,
      credits: form.credits.value,
      description: form.description.value,
      slots: uiState.mentor.draftSlots,
    };

    uiState.mentor.draftForm = {
      title: payload.title,
      category: payload.category,
      level: payload.level,
      duration: payload.duration,
      credits: payload.credits,
      description: payload.description,
    };

    const result = createSkillOffer(getCurrentMember().id, payload);
    if (!result.ok) {
      uiState.mentor.formErrors = result.errors;
      showToast('Check form fields', 'Please fix the highlighted fields before publishing.', 'error');
      renderApp();
      return;
    }

    uiState.mentor.draftSlots = [];
    uiState.mentor.formErrors = {};
    uiState.mentor.draftForm = {
      title: '',
      category: CATEGORIES[0],
      level: LEVELS[0],
      duration: '60',
      credits: '2',
      description: '',
    };
    showToast(
      'Skill offer published',
      `"${result.offer.title}" is now live in the Skill Marketplace.`,
      'success'
    );
    renderApp();
  });
}

/* ==========================================================================
   Bootstrap Application
   ========================================================================== */

function init() {
  appState = loadState();
  bindEvents();
  renderApp();
}

init();
