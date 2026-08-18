import { describe, expect, it } from "vitest";
import { defaultQueueConfig } from "../config/queueAlgorithmConfig";
import { allocateAvailableCourts } from "../queue/allocateAvailableCourts";
import { selectNextPlayerIds } from "../queue/selectNextPlayers";
import { court, sessionPlayer } from "./testFactories";

const now = "2026-08-19T08:20:00.000Z";

describe("queue selection", () => {
  it("selects the first four players when eight are waiting", () => {
    const players = Array.from({ length: 8 }, (_, index) =>
      sessionPlayer(`p${index + 1}`, {
        queueOrder: index + 1,
        queueJoinedAt: `2026-08-19T08:0${index}:00.000Z`
      })
    );

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4"
    ]);
  });

  it("does not immediately select a just-finished player when enough rested players are waiting", () => {
    const players = [
      sessionPlayer("p1", { consecutiveGames: 1, queueOrder: 1 }),
      sessionPlayer("p2", { queueOrder: 2 }),
      sessionPlayer("p3", { queueOrder: 3 }),
      sessionPlayer("p4", { queueOrder: 4 }),
      sessionPlayer("p5", { queueOrder: 5 })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p2",
      "p3",
      "p4",
      "p5"
    ]);
  });

  it("allows consecutive games when only four players exist", () => {
    const players = [
      sessionPlayer("p1", { consecutiveGames: 1 }),
      sessionPlayer("p2", { consecutiveGames: 1 }),
      sessionPlayer("p3", { consecutiveGames: 1 }),
      sessionPlayer("p4", { consecutiveGames: 1 })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4"
    ]);
  });

  it("does not let a late zero-game player jump ahead of players who waited much longer", () => {
    const players = [
      sessionPlayer("p1", { gamesPlayed: 5, queueOrder: 1, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 5, queueOrder: 2, queueJoinedAt: "2026-08-19T08:01:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 5, queueOrder: 3, queueJoinedAt: "2026-08-19T08:02:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 5, queueOrder: 4, queueJoinedAt: "2026-08-19T08:03:00.000Z" }),
      sessionPlayer("late", { gamesPlayed: 0, queueOrder: 5, queueJoinedAt: "2026-08-19T08:19:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4"
    ]);
  });

  it("nudges a player with fewer games ahead when wait times are similar", () => {
    const players = [
      sessionPlayer("busy", { gamesPlayed: 8, queueOrder: 1, queueJoinedAt: "2026-08-19T08:10:00.000Z" }),
      sessionPlayer("fresh", { gamesPlayed: 4, queueOrder: 2, queueJoinedAt: "2026-08-19T08:11:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 8, queueOrder: 3, queueJoinedAt: "2026-08-19T08:12:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 8, queueOrder: 4, queueJoinedAt: "2026-08-19T08:13:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)[0]).toBe("fresh");
  });

  it("allocates eight players fairly when two courts are free", () => {
    const players = Array.from({ length: 12 }, (_, index) =>
      sessionPlayer(`p${index + 1}`, {
        queueOrder: index + 1,
        queueJoinedAt: `2026-08-19T08:${String(index).padStart(2, "0")}:00.000Z`
      })
    );

    const allocations = allocateAvailableCourts(
      [court("court_1", 1), court("court_2", 2)],
      players,
      now,
      "FAIR_ROTATION",
      defaultQueueConfig
    );

    expect(allocations.flatMap((allocation) => allocation.selectedPlayers.map((item) => item.sessionPlayer.playerId))).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
      "p6",
      "p7",
      "p8"
    ]);
  });

  it("never selects paused or left-session players", () => {
    const players = [
      sessionPlayer("p1", { status: "PAUSED" }),
      sessionPlayer("p2", { status: "LEFT_SESSION" }),
      sessionPlayer("p3", { queueOrder: 3 }),
      sessionPlayer("p4", { queueOrder: 4 }),
      sessionPlayer("p5", { queueOrder: 5 }),
      sessionPlayer("p6", { queueOrder: 6 })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p3",
      "p4",
      "p5",
      "p6"
    ]);
  });
});
