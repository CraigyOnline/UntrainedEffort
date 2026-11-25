import { getDb, type Workout } from "@/lib/db";
import { computeWorkoutStats } from "@/lib/workoutStats";

/**
 * The Workout Complete screen's opening acknowledgment — a single line of
 * text, meant to be shown alone before any statistics or breakdown appear.
 * This replaces "report the workout" with "recognise the effort": it has
 * to say something genuine on every single completed workout, not just
 * the rare one that happens to include a new PR.
 *
 * Selection is priority-ordered, roughly by rarity/significance, and stops
 * at the first contextual signal that applies — one line, not a checklist.
 * If nothing contextual applies, it falls back to the universal pool,
 * which is the actual floor every workout gets, not a lesser option.
 * Nothing here ever produces a negative or apologetic message; a short,
 * light, or deload session gets the exact same warm baseline as a
 * personal-best day. There is deliberately no signal anywhere in this file
 * that produces a message based on a workout being "not enough" — the
 * only directions a session can move the choice are toward a contextual
 * highlight or toward the (already warm) universal pool.
 *
 * Two signals are deliberately distinct even though they sound similar:
 * "tenure" recognises someone who has trained consistently over months or
 * years (even with occasional missed weeks) and fires only as a milestone,
 * while "streak" recognises an unbroken run of recent weeks. A real gap since the last workout always
 * overrides tenure — someone returning after a break gets the warm
 * welcome-back message, not a line that glosses over the gap they just
 * came back from.
 *
 * Every contextual message pairs its factual observation with an actual
 * word or two of recognition — "3 weeks of consistency" on its own is a
 * statistic, not encouragement. Keep that pairing when adding messages.
 *
 * Every signal — including the contextual ones, not just the universal
 * fallback — rotates through a small pool of phrasings, randomized on
 * each call rather than keyed by workout id. The previous id-keyed
 * approach was deterministic but could still land on the same phrasing
 * far more often than felt like genuine variety when a signal kept
 * firing the same way (e.g. a streak sitting at "3 weeks" across
 * several workouts in the same week) — a signal repeating is correct
 * (the streak genuinely is 3 that whole week), but the wording repeating
 * alongside it reads as a canned notification rather than genuine
 * recognition. pickVaried also guards against the exact same sentence
 * showing twice in a row.
 */

export type CompletionMessageKind =
  | "pr"
  | "tenure"
  | "streak"
  | "weekly-frequency"
  | "workout-count"
  | "routine-count"
  | "monthly-count"
  | "welcome-back"
  | "longest-session"
  | "more-volume"
  | "universal";

export interface CompletionMessage {
  headline: string;
  /** Which signal produced this. Not shown to the user — a later phase's
   *  visual treatment may want to key off it (e.g. a PR reads differently
   *  from a streak), so it's carried alongside the text rather than
   *  thrown away after selection. */
  kind: CompletionMessageKind;
}

const UNIVERSAL_MESSAGES = [
  "Nice work.",
  "Workout complete.",
  "Another session in the bank.",
  "Well done.",
  "Every workout counts.",
  "One step stronger.",
  "Progress is built one workout at a time.",
  "Keep showing up.",
  "Consistency wins.",
  "You're investing in yourself today.",
  "You showed up today, and that matters.",
  "You're building something worthwhile.",
  "Your future self will thank you.",
  "Keep building.",
  "Well earned.",
  "Good work today.",
  "That's time well spent.",
  "You put in the work.",
  "Solid session.",
  "You did what you came to do.",
  "Small steps, real progress.",
  "You kept your word to yourself today.",
  "That's discipline in action.",
  "You're doing the work that pays off later.",
  "Today counted.",
  "You followed through.",
  "You gave it the time it deserved.",
  "Effort like that doesn't go unnoticed.",
  "You're stacking good days.",
  "That's a session to be proud of.",
  "You chose to show up. That's the hard part.",
  "This is how progress actually happens.",
  "You made it count.",
  "Quiet consistency. That's how it's done.",
  "You put in real effort today.",
  "That's another step in the right direction.",
  "You didn't skip today.",
  "Good session.",
  "That's a habit taking shape.",
  "Today mattered.",
  "You finished what you started.",
  "That's how strength gets built — one session at a time.",
  "You gave today your effort.",
  "You're proving something to yourself.",
  "That's real work, well done.",
  "You showed up for yourself today.",
  "Another vote for the person you're becoming.",
  "You kept moving forward.",
  "That's a session in the books.",
  "You put the work in.",
  "You're closer than you were yesterday.",
  "Steady effort. That's what counts.",
  "You're taking care of yourself.",
  "You did the work. That's what matters.",
  "Good on you for today.",
  "That's a day you can be proud of.",
  "You turned up, and that's what counts.",
  "One more session toward who you're becoming.",
  "Another one done.",
  "That's the work that moves the needle.",
  "You did the hard part: you began.",
  "Strong finish.",
  "Nothing flashy, just real progress.",
  "That's how habits get built.",
  "You earned your rest.",
  "Plenty to be proud of in that one.",
  "Good effort, start to finish.",
  "That's one more for the log.",
  "You kept the promise you made.",
  "Another deposit in the strength bank.",
  "That's how the long game is won.",
  "You've found your rhythm.",
  "Work done, and done properly.",
  "That's momentum, plain and simple.",
  "A good day's work.",
  "You came, you trained, you finished.",
  "Quality time spent on yourself.",
  "Every rep is part of the story.",
  "You handled that well.",
  "That's what showing up looks like.",
  "You made today count.",
  "Real work, real progress.",
];

const WELCOME_BACK_MESSAGES = [
  "It's great to see you again.",
  "Good to have you back.",
  "Welcome back — let's pick up where you left off.",
  "Glad you're back.",
  "Good to see you back in it.",
  "Welcome back. Let's get going again.",
  "You're back — that's what counts.",
  "Good to have you in here again.",
  "Missed seeing you show up. Welcome back.",
  "Back at it. Good to see.",
  "Glad you found your way back.",
  "Welcome back — no need to explain, just begin again.",
  "Good to see you back. Ease in if you need to.",
  "Welcome back — the work you did before still counts.",
  "Back in the gym — that's the hardest step, and you took it.",
  "Glad you're here again. Let's make it a good one.",
  "You're back. That's what matters most.",
  "Right where you left off — welcome back.",
  "The first session back is the hardest, and you did it.",
  "Good to see you. Let's build from here.",
];

const STREAK_MESSAGES: Array<(weeks: number) => string> = [
  (n) => `${n} weeks of consistency — well earned.`,
  (n) => `${n} weeks running. That's real discipline.`,
  (n) => `${n} weeks in a row — you're building something.`,
  (n) => `${n} straight weeks. That's not luck, that's commitment.`,
  (n) => `${n} weeks of showing up. That's a real habit now.`,
  (n) => `${n} weeks without missing a beat.`,
  (n) => `${n} weeks in. Consistency like that pays off.`,
  (n) => `${n} weeks of training, steady as ever.`,
  (n) => `${n} weeks strong. Keep this going.`,
  (n) => `${n} weeks of doing the work. That's discipline.`,
  (n) => `${n} weeks of consistency. That's who you are now.`,
  (n) => `${n} weeks of showing up without fail.`,
  (n) => `${n} weeks straight. Your routine is working.`,
  (n) => `${n} weeks of momentum. Keep it rolling.`,
  (n) => `${n} weeks in a row — that's a rhythm.`,
  (n) => `${n} consecutive weeks. That's dedication.`,
  (n) => `${n} weeks of keeping your word to yourself.`,
  (n) => `${n} weeks and counting.`,
  (n) => `${n}-week streak — nicely done.`,
];

const WEEKLY_FREQUENCY_MESSAGES: Array<(sessions: number) => string> = [
  () => "You're building real momentum this week.",
  (n) => `${n} sessions this week — that's serious commitment.`,
  () => "This week's been a strong one for you.",
  () => "You've shown up for yourself all week.",
  () => "That's a strong week of training.",
  () => "You're on a roll this week.",
  () => "Multiple sessions this week — that adds up fast.",
  () => "This week is proof of your commitment.",
  () => "You're putting in real work this week.",
  () => "That's a week to be proud of.",
  () => "You've made this a habit this week, not an exception.",
  () => "Good week. Keep this rhythm going.",
  () => "That's another strong week taking shape.",
  () => "Training this often adds up quickly.",
  () => "Great rhythm this week.",
  () => "You're stacking sessions this week.",
  () => "A busy training week — and you're handling it.",
  () => "You've been at it all week. It shows.",
  () => "This is what a good week looks like.",
  (n) => `${n} sessions in a week. That's a solid run.`,
];

const LONGEST_SESSION_MESSAGES = [
  "Your biggest session this month — strong work.",
  "That's your toughest session this month. Well earned.",
  "Biggest effort this month, right there.",
  "That's the most you've put in this month.",
  "Your longest session this month. That took real effort.",
  "Nothing this month has taken more out of you than that.",
  "That's a new high for effort this month.",
  "You went further than any other session this month.",
  "That was a big one — your biggest this month.",
  "That one stretched you — your longest session this month.",
  "Longest session of the month. You stayed with it.",
  "You gave that one extra time this month.",
  "No session this month has had more from you.",
  "Your most committed session this month.",
  "You went the distance today — longest this month.",
];

const MORE_VOLUME_MESSAGES = [
  "More work than last time — nice progress.",
  "You pushed harder than last time.",
  "That's more than last time. Progress noted.",
  "You did more today than your last session.",
  "That's an improvement on last time.",
  "You raised the bar from last time.",
  "More total work than your last session. That's progress.",
  "You outdid your last session today.",
  "A step up from last time — well done.",
  "You moved more total weight than last time.",
  "More volume than last session — progress you can measure.",
  "You built on last time. That's how it works.",
  "More work done than your last go. Nice.",
  "A heavier session than the last one — well done.",
  "You topped your previous session.",
];

/** Tenure lines for every month and year milestone. Each one opens with the
 *  span itself ("Four months", "A year", "2 years"), so a single pool reads
 *  naturally at every milestone instead of needing one pool per bucket. */
const TENURE_MESSAGES: Array<(span: string) => string> = [
  (span) => `${span} of showing up. That adds up.`,
  (span) => `${span} in. That's real dedication.`,
  (span) => `${span} of training — that's a real commitment.`,
  (span) => `${span} of consistency. That's who you are now.`,
  (span) => `${span} of showing up for yourself.`,
  (span) => `${span} in, and still going.`,
  (span) => `${span} of real, sustained effort.`,
  (span) => `${span} of training behind you. That's not nothing.`,
  (span) => `${span} of commitment. That's rare.`,
  (span) => `${span} of showing up, week after week.`,
  (span) => `${span} in. That's a real part of your life now.`,
  (span) => `${span} in — a real habit now.`,
  (span) => `${span} of consistency. That's sticking with it.`,
  (span) => `${span} of training behind you now.`,
  (span) => `${span} in, and you're still showing up.`,
  (span) => `${span} of consistent effort. Well earned.`,
  (span) => `${span} down. That's a genuine habit.`,
];

/** Extra lines for the six-month milestone only — "half a year" is a natural
 *  way to say it that doesn't exist for any other month. */
const TENURE_HALF_YEAR_MESSAGES = [
  "Six months of consistency. That adds up.",
  "Half a year of showing up. That's real commitment.",
  "Six months in — this is part of your life now.",
  "Six months of training behind you. That's dedication.",
  "Half a year of consistent effort. Well earned.",
  "Six months of showing up, week after week.",
  "Six months down. That's not a phase, that's a habit.",
  "Six months of real commitment to yourself.",
];

const MONTH_WORDS = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
];

/** Average month length, used to place the monthly tenure milestones. */
const MONTH_DAYS = 30.4375;
/** Tenure is a long-term signal, so the first month milestone is the third. */
const TENURE_FIRST_MONTH = 3;

type TenureMilestone = { unit: "months" | "years"; count: number };

/**
 * The latest tenure milestone crossed between the previous workout and the
 * one just finished, or null when neither crossed one. Milestones are every
 * month from the third through the eleventh, then every full year — so a
 * long-time user sees a tenure line a handful of times a year, on the first
 * session after the milestone, instead of on every single workout.
 */
function tenureMilestoneCrossed(previousDays: number, currentDays: number): TenureMilestone | null {
  let crossed: TenureMilestone | null = null;
  for (let month = TENURE_FIRST_MONTH; month < 12; month += 1) {
    const milestoneDay = Math.round(month * MONTH_DAYS);
    if (previousDays < milestoneDay && currentDays >= milestoneDay) {
      crossed = { unit: "months", count: month };
    }
  }
  const maxYears = Math.floor(currentDays / 365);
  for (let year = 1; year <= maxYears; year += 1) {
    if (previousDays < year * 365 && currentDays >= year * 365) {
      crossed = { unit: "years", count: year };
    }
  }
  return crossed;
}

function tenureHeadline(milestone: TenureMilestone): string {
  if (milestone.unit === "months" && milestone.count === 6) {
    return pickVaried(TENURE_HALF_YEAR_MESSAGES);
  }
  const span =
    milestone.unit === "months"
      ? `${MONTH_WORDS[milestone.count]} months`
      : milestone.count === 1
        ? "A year"
        : `${milestone.count} years`;
  return pickVaried(TENURE_MESSAGES.map((fn) => fn(span)));
}

/** Milestone lines for the total number of workouts ever logged. */
const WORKOUT_COUNT_MESSAGES: Array<(count: number, ord: string) => string> = [
  (_n, ord) => `That's your ${ord} workout. Well earned.`,
  (n) => `Workout number ${n} — that's real commitment.`,
  (n) => `${n} workouts logged. That's a lot of showing up.`,
  (n) => `${n} sessions in the books. Well done.`,
  (_n, ord) => `Your ${ord} workout — that's a milestone.`,
  (n) => `${n} workouts. That's not luck, that's consistency.`,
  (n) => `${n} workouts in, and still building.`,
  (n) => `That's ${n} workouts you showed up for.`,
];

/** Milestone lines for how many times a particular routine has been done. */
const ROUTINE_COUNT_MESSAGES: Array<(count: number, ord: string, name: string) => string> = [
  (_n, ord, name) => `That's your ${ord} time through ${name}. Well earned.`,
  (_n, ord, name) => `${ord} ${name} session — that's consistency.`,
  (n, _ord, name) => `${n} sessions of ${name} so far. That adds up.`,
  (n, _ord, name) => `You've done ${name} ${n} times now. That's a habit.`,
  (_n, ord, name) => `${name}, ${ord} time. You keep turning up.`,
  (n, _ord, name) => `Another ${name} done — that's ${n} now.`,
  (n, _ord, name) => `That's ${n} rounds of ${name}. Nicely done.`,
  (_n, ord, name) => `${ord} time through ${name}. Same plan, stronger you.`,
];

/** Milestone lines for how many workouts have been done this calendar month. */
const MONTHLY_COUNT_MESSAGES: Array<(count: number, ord: string) => string> = [
  (_n, ord) => `That's your ${ord} workout this month. Strong month.`,
  (n) => `${n} sessions this month already. That's a strong month.`,
  (n) => `Session number ${n} this month — you're on it.`,
  (n) => `${n} workouts this month and counting.`,
  (n) => `A big month: ${n} sessions so far.`,
  (_n, ord) => `${ord} session this month. Well earned.`,
];

// Time-aware lines — mixed into the universal pool so an otherwise generic
// acknowledgment can sometimes notice *when* the session happened. Kept
// warm and non-judgmental: no time of day is ever "wrong".
const MORNING_MESSAGES = [
  "Morning sessions set the tone for the whole day.",
  "Starting the day with a workout — that's a strong move.",
  "You got it done before the day could get in the way.",
  "That's a head start most days don't give you.",
  "Morning done. The rest of the day is a bonus.",
  "Training first thing takes real commitment.",
];

const AFTERNOON_MESSAGES = [
  "A midday session — well timed.",
  "You made time in the middle of the day. That counts.",
  "Afternoon effort, well spent.",
  "You carved out time and used it well.",
  "Good use of the afternoon.",
  "Taking time out of the day to train — good call.",
];

const EVENING_MESSAGES = [
  "An evening session after a full day — that takes something.",
  "You showed up even after a long day. That's the hard part.",
  "Evening done. Now you can properly switch off.",
  "You finished the day on your own terms.",
  "Training after the day's demands — well done.",
  "That's a good way to close out the day.",
];

const LATE_MESSAGES = [
  "A late session — dedication, plain and simple.",
  "Training this late takes commitment. Well done.",
  "You got it done when it would have been easy to skip.",
  "Even at this hour, you showed up.",
  "Late and still got it done. Respect.",
];

const MONDAY_MESSAGES = [
  "Monday handled — the week's off to a good start.",
  "Starting the week with a workout sets the tone.",
  "Monday done. The rest of the week has something to build on.",
  "You didn't let Monday slide.",
  "A strong start to the week.",
];

const FRIDAY_MESSAGES = [
  "Friday finished the right way.",
  "Closing out the week with a workout — nice.",
  "You ended the week on your own terms.",
  "Friday done. Enjoy the weekend.",
  "A good way to wrap up the week.",
];

const WEEKEND_MESSAGES = [
  "A weekend session — you didn't let it slide.",
  "Training on a weekend takes real commitment.",
  "Weekend sessions count just as much.",
  "You made time for this on a weekend. That says something.",
  "Weekend done right.",
];

/** Every fixed-text pool, exposed so tests can check them for duplicates
 *  and empties. Function-based pools (streak, tenure, counts) aren't here. */
export const completionMessagePools = {
  universal: UNIVERSAL_MESSAGES,
  welcomeBack: WELCOME_BACK_MESSAGES,
  longestSession: LONGEST_SESSION_MESSAGES,
  moreVolume: MORE_VOLUME_MESSAGES,
  tenureHalfYear: TENURE_HALF_YEAR_MESSAGES,
  morning: MORNING_MESSAGES,
  afternoon: AFTERNOON_MESSAGES,
  evening: EVENING_MESSAGES,
  late: LATE_MESSAGES,
  monday: MONDAY_MESSAGES,
  friday: FRIDAY_MESSAGES,
  weekend: WEEKEND_MESSAGES,
};

/**
 * Extra universal lines that fit when the session happened: one pool for the
 * time of day and, on Mondays, Fridays and weekends, one for the day. Uses
 * the device's local time, since "evening" only means something locally.
 */
export function timeAwareMessages(startedAt: number): string[] {
  const d = new Date(startedAt);
  const hour = d.getHours();
  const day = d.getDay();
  const timeOfDay =
    hour < 5 || hour >= 22
      ? LATE_MESSAGES
      : hour < 12
        ? MORNING_MESSAGES
        : hour < 17
          ? AFTERNOON_MESSAGES
          : EVENING_MESSAGES;
  const dayOfWeek =
    day === 0 || day === 6
      ? WEEKEND_MESSAGES
      : day === 1
        ? MONDAY_MESSAGES
        : day === 5
          ? FRIDAY_MESSAGES
          : [];
  return [...timeOfDay, ...dayOfWeek];
}

function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** 25th, 50th, 100th, then every 50 after that. */
function isWorkoutCountMilestone(n: number): boolean {
  return n === 25 || n === 50 || (n >= 100 && n % 50 === 0);
}

/** 10th, 25th, 50th, then every 25 after that. */
function isRoutineCountMilestone(n: number): boolean {
  return n === 10 || n === 25 || (n >= 50 && n % 25 === 0);
}

function isMonthlyCountMilestone(n: number): boolean {
  return n === 10 || n === 15 || n === 20 || n === 25;
}

/** Routine names are usually "Monday - Upper body pull"; the weekday prefix
 *  reads oddly mid-sentence ("your 10th time through Monday - Upper body
 *  pull"), so it's dropped when present. */
function routineDisplayName(name: string): string {
  const stripped = name
    .replace(/^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\s*[-–—:]\s*/i, "")
    .trim();
  return stripped || name;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Rolling week index since the Unix epoch, in UTC — used only to bucket
 *  workouts into "which week" for the streak/frequency signals below.
 *  Rolling 7-day buckets rather than true ISO calendar weeks: simpler,
 *  avoids timezone/locale edge cases, and close enough for an encouraging
 *  message rather than anything needing calendar precision. */
function weekIndex(ms: number): number {
  return Math.floor(ms / WEEK_MS);
}

const RECENT_MESSAGES_KEY = "ue:recentCompletionMessages";
const LAST_KIND_KEY = "ue:lastCompletionKind";
/** How many recent headlines are remembered, and how many of those a new
 *  pick tries to avoid (capped further for small pools, see pickVaried). */
const RECENT_MESSAGES_KEPT = 20;
const RECENT_AVOID_WINDOW = 15;

function readRecentMessages(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_MESSAGES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((m): m is string => typeof m === "string") : [];
  } catch {
    return [];
  }
}

function writeRecentMessages(messages: string[]): void {
  try {
    localStorage.setItem(
      RECENT_MESSAGES_KEY,
      JSON.stringify(messages.slice(-RECENT_MESSAGES_KEPT)),
    );
  } catch {
    // localStorage unavailable — the message still works, it just can't
    // guard against repeats this one time.
  }
}

function readLastKind(): string | null {
  try {
    return localStorage.getItem(LAST_KIND_KEY);
  } catch {
    return null;
  }
}

function writeLastKind(kind: string): void {
  try {
    localStorage.setItem(LAST_KIND_KEY, kind);
  } catch {
    // Same as above — only costs the "don't repeat a kind" guard this once.
  }
}

/** Random pick that avoids the last several lines shown (checked across
 *  every signal, not per-pool — the point is "don't repeat what you said
 *  recently," regardless of which signal produced it). The avoid window is
 *  up to RECENT_AVOID_WINDOW lines but never more than half the pool, so a
 *  small pool can't run out of fresh candidates. Replaces the earlier
 *  "not the same line twice in a row" guard, which with pools this size
 *  still repeated within a week for someone training most days. */
function pickVaried(pool: string[]): string {
  if (pool.length <= 1) return pool[0];
  const recent = readRecentMessages();
  const window = Math.min(RECENT_AVOID_WINDOW, Math.floor(pool.length / 2));
  const avoid = new Set(recent.slice(-window));
  const fresh = pool.filter((m) => !avoid.has(m));
  const candidates = fresh.length > 0 ? fresh : pool;
  const choice = candidates[Math.floor(Math.random() * candidates.length)];
  writeRecentMessages([...recent, choice]);
  return choice;
}

/**
 * Picks the single opening acknowledgment for a just-finished workout.
 * `justFinished` must already be saved (have an id) — it's included in its
 * own history window so every signal below can filter it out explicitly
 * and compare only against what came *before* it.
 *
 * Order: a PR always wins. Then the rare milestones (workout count, tenure),
 * then a welcome-back after a real gap, then the lesser milestones
 * (routine count, monthly count). Everything left — streak, weekly
 * frequency, longest session, more volume — rotates: one is picked at
 * random from whichever apply, never the same kind as the last message, so
 * a signal that is true every single session (a long streak) doesn't crowd
 * out the others. If nothing is left, the universal pool is the floor.
 */
export async function selectCompletionMessage(
  justFinished: Workout,
  hasPR: boolean,
): Promise<CompletionMessage> {
  if (hasPR) {
    return { headline: "New Personal Best!", kind: "pr" };
  }

  const finish = (kind: CompletionMessageKind, headline: string): CompletionMessage => {
    writeLastKind(kind);
    return { headline, kind };
  };

  const db = getDb();
  // Most signals only need a bounded recent window — 90 days comfortably
  // covers streaks, weekly counts, this month, and the last session,
  // without loading someone's entire multi-year history for a single
  // encouraging line of text.
  const since = justFinished.startedAt - 90 * DAY_MS;
  const recent = await db.workouts
    .where("startedAt")
    .between(since, justFinished.startedAt, true, true)
    .sortBy("startedAt");
  const history = recent.filter((w) => w.id !== justFinished.id);
  const previous = history.at(-1);

  const gapSincePrevious = previous ? justFinished.startedAt - previous.endedAt : Infinity;
  const totalWorkouts = await db.workouts.count();

  // ── Total workout count milestone ────────────────────────────────────────
  if (isWorkoutCountMilestone(totalWorkouts)) {
    const ord = ordinal(totalWorkouts);
    return finish(
      "workout-count",
      pickVaried(WORKOUT_COUNT_MESSAGES.map((fn) => fn(totalWorkouts, ord))),
    );
  }

  // ── Long-term training tenure ────────────────────────────────────────────
  // A milestone, not a standing status: it fires only on the first workout
  // after a month or year mark (see tenureMilestoneCrossed), so someone who
  // has trained for months still hears about every other signal below on
  // the sessions in between. Distinct from the unbroken weekly streak: it
  // recognises someone who has trained consistently over months or years,
  // even with the occasional missed week. Uses the very first workout ever
  // recorded, not the bounded 90-day window above, since tenure is exactly
  // the thing that window is too short to see. Requires a reasonable average
  // pace (roughly a workout every ~10 days or better across the whole
  // tenure) so a single workout a year ago followed by today's doesn't count
  // — that's welcome-back's job below. Also requires no current gap: someone
  // with six months of history who just came back from a three-month break
  // should get the warm welcome-back message, not a tenure line that glosses
  // over the gap they just returned from — an actual gap always wins over
  // historical tenure.
  const firstEver = await db.workouts.orderBy("startedAt").first();
  if (firstEver && firstEver.id !== justFinished.id && previous && gapSincePrevious < WEEK_MS) {
    const tenureDays = (justFinished.startedAt - firstEver.startedAt) / DAY_MS;
    const previousTenureDays = (previous.startedAt - firstEver.startedAt) / DAY_MS;
    if (tenureDays >= 90 && totalWorkouts >= tenureDays / 10) {
      const milestone = tenureMilestoneCrossed(previousTenureDays, tenureDays);
      if (milestone) {
        return finish("tenure", tenureHeadline(milestone));
      }
    }
  }

  // ── Weekly streak count ──────────────────────────────────────────────────
  // Counted here because it gates welcome-back: someone training exactly
  // once a week has a gap of a week or more before every session but an
  // unbroken streak, and shouldn't be "welcomed back" each time.
  const weeksWithWorkout = new Set(history.map((w) => weekIndex(w.startedAt)));
  weeksWithWorkout.add(weekIndex(justFinished.startedAt));
  let streak = 0;
  let cursor = weekIndex(justFinished.startedAt);
  while (weeksWithWorkout.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }

  // ── Welcome back ────────────────────────────────────────────────────────
  // A real gap since the last workout outranks the signals below: someone
  // returning after a break gets the warm welcome, not a volume or
  // longest-session line that glosses over it. An unbroken weekly streak
  // means the gap isn't a break, so it doesn't count.
  if (previous && gapSincePrevious >= WEEK_MS && streak < 3) {
    return finish("welcome-back", pickVaried(WELCOME_BACK_MESSAGES));
  }

  // ── Nth time through this routine ────────────────────────────────────────
  if (justFinished.routineId !== undefined) {
    const routineTotal = await db.workouts
      .where("routineId")
      .equals(justFinished.routineId)
      .count();
    if (isRoutineCountMilestone(routineTotal)) {
      const ord = ordinal(routineTotal);
      const name = routineDisplayName(justFinished.name);
      return finish(
        "routine-count",
        pickVaried(ROUTINE_COUNT_MESSAGES.map((fn) => fn(routineTotal, ord, name))),
      );
    }
  }

  // ── Nth workout this calendar month ──────────────────────────────────────
  const monthStart = (() => {
    const d = new Date(justFinished.startedAt);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  })();
  const thisMonth = history.filter((w) => w.startedAt >= monthStart);
  const workoutsThisMonth = thisMonth.length + 1;
  if (isMonthlyCountMilestone(workoutsThisMonth)) {
    const ord = ordinal(workoutsThisMonth);
    return finish(
      "monthly-count",
      pickVaried(MONTHLY_COUNT_MESSAGES.map((fn) => fn(workoutsThisMonth, ord))),
    );
  }

  // ── Rotating signals ─────────────────────────────────────────────────────
  // Everything below is collected first and chosen between afterwards, so a
  // signal that holds for weeks on end rotates with the others instead of
  // winning every time.
  const candidates: Array<{ kind: CompletionMessageKind; headline: () => string }> = [];

  // Weekly consistency streak (counted above, since it also gates welcome-back)
  if (streak >= 3) {
    candidates.push({
      kind: "streak",
      headline: () => pickVaried(STREAK_MESSAGES.map((fn) => fn(streak))),
    });
  }

  // Workouts in the trailing 7 days, including this one
  const workoutsThisWeek =
    history.filter((w) => justFinished.startedAt - w.startedAt < WEEK_MS).length + 1;
  if (workoutsThisWeek >= 3) {
    candidates.push({
      kind: "weekly-frequency",
      headline: () => pickVaried(WEEKLY_FREQUENCY_MESSAGES.map((fn) => fn(workoutsThisWeek))),
    });
  }

  // Longest session this calendar month
  if (
    thisMonth.length > 0 &&
    justFinished.durationSec > Math.max(...thisMonth.map((w) => w.durationSec))
  ) {
    candidates.push({
      kind: "longest-session",
      headline: () => pickVaried(LONGEST_SESSION_MESSAGES),
    });
  }

  // More volume than the last comparable session. Prefers the last workout
  // on the same routine (a fairer like-for-like comparison) and falls back
  // to the last workout overall when this one isn't tied to a routine or
  // has no prior instance of it yet.
  const lastComparable =
    (justFinished.routineId !== undefined
      ? history.filter((w) => w.routineId === justFinished.routineId).at(-1)
      : undefined) ?? previous;
  if (lastComparable) {
    const thisVolume = computeWorkoutStats(justFinished.exercises).totalVolume;
    const lastVolume = computeWorkoutStats(lastComparable.exercises).totalVolume;
    if (lastVolume > 0 && thisVolume > lastVolume) {
      candidates.push({ kind: "more-volume", headline: () => pickVaried(MORE_VOLUME_MESSAGES) });
    }
  }

  const lastKind = readLastKind();
  const fresh = candidates.filter((c) => c.kind !== lastKind);
  if (fresh.length > 0) {
    const chosen = fresh[Math.floor(Math.random() * fresh.length)];
    return finish(chosen.kind, chosen.headline());
  }

  // ── Fallback: universal pool, with time-aware lines mixed in ────────────
  return finish(
    "universal",
    pickVaried([...UNIVERSAL_MESSAGES, ...timeAwareMessages(justFinished.startedAt)]),
  );
}
