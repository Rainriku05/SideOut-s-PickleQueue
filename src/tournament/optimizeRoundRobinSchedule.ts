import type { TournamentMatch } from "../models";

function sharedTeams(a: TournamentMatch, b: TournamentMatch): number {
  const aTeams = new Set([a.team1Id, a.team2Id].filter(Boolean));
  return [b.team1Id, b.team2Id].filter((teamId) => teamId && aTeams.has(teamId)).length;
}

export function scheduleConsecutivePenalty(matches: TournamentMatch[]): number {
  let penalty = 0;
  for (let index = 1; index < matches.length; index += 1) {
    penalty += sharedTeams(matches[index - 1], matches[index]);
  }
  return penalty;
}

function withScheduleOrder(matches: TournamentMatch[]): TournamentMatch[] {
  return matches.map((match, index) => ({
    ...match,
    scheduledOrder: index + 1
  }));
}

function greedySchedule(
  matches: TournamentMatch[],
  random: () => number
): TournamentMatch[] {
  const remaining = [...matches];
  const scheduled: TournamentMatch[] = [];

  while (remaining.length > 0) {
    const last = scheduled[scheduled.length - 1];
    const ranked = remaining
      .map((match, index) => ({
        match,
        index,
        penalty: last ? sharedTeams(last, match) : 0,
        tie: random()
      }))
      .sort((a, b) => {
        if (a.penalty !== b.penalty) return a.penalty - b.penalty;
        return a.tie - b.tie;
      });
    const [next] = ranked;
    scheduled.push(next.match);
    remaining.splice(next.index, 1);
  }

  return withScheduleOrder(scheduled);
}

export function optimizeRoundRobinSchedule(
  matches: TournamentMatch[],
  random: () => number = Math.random
): TournamentMatch[] {
  if (matches.length <= 1) return withScheduleOrder(matches);
  if (matches.length > 8) return greedySchedule(matches, random);

  const bestSchedules: TournamentMatch[][] = [];
  const remaining = [...matches];
  let bestPenalty = Number.POSITIVE_INFINITY;

  function visit(schedule: TournamentMatch[]): void {
    if (schedule.length === matches.length) {
      const penalty = scheduleConsecutivePenalty(schedule);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestSchedules.length = 0;
      }
      if (penalty === bestPenalty) bestSchedules.push([...schedule]);
      return;
    }

    for (let index = 0; index < remaining.length; index += 1) {
      const [match] = remaining.splice(index, 1);
      schedule.push(match);
      visit(schedule);
      schedule.pop();
      remaining.splice(index, 0, match);
    }
  }

  visit([]);
  const selectedIndex = Math.min(
    bestSchedules.length - 1,
    Math.floor(random() * bestSchedules.length)
  );
  return withScheduleOrder(bestSchedules[selectedIndex] ?? matches);
}
