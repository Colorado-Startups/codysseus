// What the Claude Code Projects collector reads from GitHub: the merged pull requests of the threads'
// branches, whether each opened as a draft, and the week each merged in (code-project.mjs).

const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: MERGED, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number headRefName createdAt mergedAt
        timelineItems(first: 5, itemTypes: [READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT]) {
          nodes { __typename ... on ReadyForReviewEvent { createdAt } ... on ConvertToDraftEvent { createdAt } }
        } }
    }
  }
}`;

const DAY = 864e5;
const DRAFT_EVENTS = {
  ready_for_review: 'ReadyForReviewEvent',
  convert_to_draft: 'ConvertToDraftEvent',
};

// The latest 100 merged PRs of a repo, as GitHub returns them. gh: a github-core client (graphql).
export async function readMerged(gh, repo) {
  const [owner, name] = repo.split('/');
  const data = await gh.graphql(QUERY, { owner, name });
  return data?.repository?.pullRequests?.nodes ?? [];
}

// Same shape over REST so cloud threads (whose proxy blocks GraphQL) still measure draft_first_share.
export const DEFAULT_EXCLUDE_PREFIXES = ['dependabot/'];

// True when a PR branch belongs to an AI or feature thread rather than automated dependency bots.
export function matchesThreadBranch(ref, prefix = '', exclude = DEFAULT_EXCLUDE_PREFIXES) {
  const name = String(ref ?? '');
  if (!name) return false;
  if (exclude.some((ex) => ex && name.startsWith(ex))) return false;
  return !prefix || name.startsWith(prefix);
}

// Human-readable branch scope label for source and skip messages.
export function branchScope(prefix) {
  return prefix || 'non-bot';
}

export async function readMergedRest(gh, repo, { prefix = '', exclude = DEFAULT_EXCLUDE_PREFIXES, since = 0, pulls, maxDraftPrs = 20, count } = {}) {
  let raw = pulls;
  if (!raw) {
    count?.();
    raw = await gh.rest(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`);
  }
  const merged = (raw ?? [])
    .filter((p) => p.merged_at)
    .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at));
  const out = [];
  let checked = 0;
  for (const p of merged) {
    const ref = String(p.head?.ref ?? '');
    const inWindow = Date.parse(p.merged_at) >= since && matchesThreadBranch(ref, prefix, exclude);
    let timelineItems = null;
    if (inWindow && checked < maxDraftPrs) {
      checked += 1;
      count?.();
      const events = (await gh.rest(`repos/${repo}/issues/${p.number}/events?per_page=100`)) ?? [];
      const nodes = events
        .filter((e) => Object.hasOwn(DRAFT_EVENTS, e.event))
        .map((e) => ({ __typename: DRAFT_EVENTS[e.event], createdAt: e.created_at }));
      timelineItems = { nodes };
    }
    out.push({
      number: p.number,
      headRefName: ref,
      createdAt: p.created_at,
      mergedAt: p.merged_at,
      timelineItems,
    });
  }
  return out;
}

// A merged PR cannot be a draft, so it opened as one only when its first draft event is "ready for review";
// one whose first is "convert to draft", or with none, opened ready.
export function openedAsDraft(pr) {
  const events = [...(pr.timelineItems?.nodes ?? [])].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return events[0]?.__typename === 'ReadyForReviewEvent';
}

// The merged PRs from matching non-bot branches, newest first, merged within the last `days` days when given.
export function threadPulls(pulls, { prefix = '', exclude = DEFAULT_EXCLUDE_PREFIXES, now, days = Infinity }) {
  return pulls
    .filter((p) => matchesThreadBranch(p.headRefName, prefix, exclude) && Date.parse(p.mergedAt) <= now && now - Date.parse(p.mergedAt) <= days * DAY)
    .sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
}

// The share of those PRs that opened as drafts, and the counts; null when there are none.
export function draftFirst(pulls) {
  if (!pulls.length) return null;
  const drafts = pulls.filter(openedAsDraft).length;
  return { share: Math.round((1000 * drafts) / pulls.length) / 10, drafts, total: pulls.length };
}

// The PRs merged in each of `weeks` 7-day buckets ending at now: index 0 is the oldest, weeks - 1 the latest.
export function mergedByWeek(pulls, { now, weeks }) {
  const counts = Array(weeks).fill(0);
  for (const p of pulls) {
    const age = Math.floor((now - Date.parse(p.mergedAt)) / (7 * DAY));
    if (age >= 0 && age < weeks) counts[weeks - 1 - age] += 1;
  }
  return counts;
}
