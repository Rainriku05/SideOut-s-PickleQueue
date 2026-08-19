import type { Tournament, TournamentBracket } from "../models";
import { calculateBracketStandings } from "./calculateStandings";
import { refreshPlayoffMatches } from "./refreshPlayoffs";
import { fisherYatesShuffle } from "./shuffleTeams";

export function resolveTournamentTieDraw(
  tournament: Tournament,
  bracket: TournamentBracket,
  drawGroupKey: string,
  random: () => number = Math.random
): Tournament {
  const standings = calculateBracketStandings(tournament, bracket);
  const group = standings.unresolvedTieGroups.find(
    (item) => item.key === drawGroupKey
  );
  if (!group) return tournament;

  const drawOrder = fisherYatesShuffle(group.teamIds, random);
  return refreshPlayoffMatches({
    ...tournament,
    tieBreakDraws: {
      ...(tournament.tieBreakDraws ?? {}),
      [drawGroupKey]: drawOrder
    }
  });
}
