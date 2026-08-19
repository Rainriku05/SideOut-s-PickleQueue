import { describe, expect, it } from "vitest";
import { defaultQueueConfig } from "../config/queueAlgorithmConfig";
import { calculateCombinationPenalty } from "../matchmaking/calculateCombinationPenalty";
import { generateTeamCombinations } from "../matchmaking/generateTeamCombinations";
import { selectBestTeams } from "../matchmaking/selectBestTeams";
import { completedMatch } from "./testFactories";

describe("matchmaking", () => {
  it("avoids repeated partners when another team combination is practical", () => {
    const matches = [
      completedMatch("m1", ["a", "b"], ["c", "d"], "TEAM_A")
    ];

    const selected = selectBestTeams(["a", "b", "c", "d"], {
      matches,
      mode: "SOCIAL_MIX",
      config: defaultQueueConfig
    });

    expect(selected.teamA.includes("a") && selected.teamA.includes("b")).toBe(false);
    expect(selected.teamB.includes("a") && selected.teamB.includes("b")).toBe(false);
  });

  it("uses skill balance only inside team selection", () => {
    const balancedPenalty = calculateCombinationPenalty(
      { teamA: ["a", "d"], teamB: ["b", "c"] },
      {
        matches: [],
        mode: "BALANCED_TEAMS",
        config: defaultQueueConfig,
        effectiveSkillByPlayerId: { a: 5, b: 4, c: 2, d: 1 }
      }
    );
    const unevenPenalty = calculateCombinationPenalty(
      { teamA: ["a", "b"], teamB: ["c", "d"] },
      {
        matches: [],
        mode: "BALANCED_TEAMS",
        config: defaultQueueConfig,
        effectiveSkillByPlayerId: { a: 5, b: 4, c: 2, d: 1 }
      }
    );

    expect(balancedPenalty).toBeLessThan(unevenPenalty);
  });

  it("keeps Shuffle Teams limited to the selected four players", () => {
    const selectedFour: [string, string, string, string] = ["a", "b", "c", "d"];
    const selectedKey = [...selectedFour].sort().join("|");

    expect(
      generateTeamCombinations(selectedFour).every((combination) => {
        const teamPlayers = [...combination.teamA, ...combination.teamB]
          .sort()
          .join("|");
        return teamPlayers === selectedKey;
      })
    ).toBe(true);
  });
});
