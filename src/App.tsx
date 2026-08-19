import {
  ArrowDown,
  ArrowUp,
  Download,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Timer,
  Trophy,
  Upload,
  UserMinus,
  UserPlus,
  Users
} from "lucide-react";
import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { appConfig } from "./config/appConfig";
import {
  defaultQueueConfig,
  type QueueAlgorithmConfig
} from "./config/queueAlgorithmConfig";
import { Avatar } from "./components/Avatar";
import { BottomNav, type NavView } from "./components/BottomNav";
import { Modal } from "./components/Modal";
import { usePersistentAppData } from "./hooks/usePersistentAppData";
import { calculateCombinationPenalty } from "./matchmaking/calculateCombinationPenalty";
import { generateTeamCombinations } from "./matchmaking/generateTeamCombinations";
import {
  buildEffectiveSkillMap,
  selectBestTeams
} from "./matchmaking/selectBestTeams";
import type {
  AppData,
  Court,
  LeaderboardEntry,
  Match,
  Player,
  QueueMode,
  Session,
  SessionPlayer,
  Settings,
  Tournament,
  TournamentBracket,
  TournamentMatch,
  TournamentTeam,
  TournamentTeamStanding,
  Winner
} from "./models";
import { calculatePlayerPriority } from "./queue/calculatePlayerPriority";
import { allocateAvailableCourts } from "./queue/allocateAvailableCourts";
import {
  selectNextPlayerGroups,
  selectNextPlayers,
  type SelectedPlayer
} from "./queue/selectNextPlayers";
import {
  buildLeaderboard,
  calculatePlayerStats
} from "./ranking/calculatePlayerRanking";
import { sortLeaderboard } from "./ranking/sortLeaderboard";
import { createEmptyAppData, validateImportedData } from "./services/storage/db";
import { restoreUndo, withUndo } from "./services/undo";
import {
  completeTournamentMatch,
  startTournament as startTournamentService,
  startTournamentMatch
} from "./tournament/advanceWinner";
import {
  calculateTournamentProgress,
  recommendedNextTournamentMatch,
  teamRestWarning
} from "./tournament/calculateTournamentProgress";
import {
  calculateBracketStandings,
  calculateTournamentStandings,
  type BracketStandingsResult
} from "./tournament/calculateStandings";
import {
  createMiniTournament,
  moveTournamentTeam,
  resetTournamentProgress,
  teamLabel,
  tournamentTeamById,
  updateTournamentTeamParticipant
} from "./tournament/createTournament";
import {
  hasStartedDownstreamResult,
  resetTournamentMatchResult
} from "./tournament/resetDownstreamMatches";
import { playoffParticipantIds } from "./tournament/refreshPlayoffs";
import { resolveTournamentTieDraw } from "./tournament/resolveTieDraw";
import { randomizeTournamentMatchups } from "./tournament/shuffleTeams";
import { tournamentRankingMatches } from "./tournament/tournamentRanking";
import { colorForIndex } from "./utils/colors";
import {
  formatDuration,
  formatPercent,
  millisecondsBetween,
  nowIso,
  uid
} from "./utils/time";

type RankingScope = "session" | "allTime";
type TournamentTab = "overview" | "A" | "B" | "finals";
type TeamPreviewShape = { teamA: [string, string]; teamB: [string, string] };
type TeamSelectionContext = {
  matches: Match[];
  mode: QueueMode;
  config: QueueAlgorithmConfig;
  effectiveSkillByPlayerId?: Record<string, number>;
};

interface UpNextOption {
  selectedPlayers: SelectedPlayer[];
  playerIds: [string, string, string, string];
  team: TeamPreviewShape;
  teamPenalty: number;
  queuePenalty: number;
  optionScore: number;
}

const maxUpNextShuffleOptions = 12;
const queuePositionShuffleWeight = 8;

const queueModeLabels: Record<QueueMode, string> = {
  FAIR_ROTATION: "Fair Rotation",
  PURE_FIFO: "Pure FIFO",
  SOCIAL_MIX: "Social Mix",
  BALANCED_TEAMS: "Balanced Teams"
};

const demoNames = [
  "Jumar",
  "Mark",
  "Mike",
  "Anna",
  "Sarah",
  "John",
  "Eric",
  "Faith",
  "Gary",
  "Helen",
  "Chris",
  "Lisa",
  "Ben",
  "Dave",
  "Carl",
  "Nina"
];

function queueConfigFor(settings: Settings): QueueAlgorithmConfig {
  return {
    ...defaultQueueConfig,
    minimumRestMinutes: settings.minimumRestMinutes,
    socialPartnerMultiplier:
      settings.partnerVarietyStrength === "strong" ? 2.2 : defaultQueueConfig.socialPartnerMultiplier,
    skillBalanceWeight: settings.skillBalancing ? defaultQueueConfig.skillBalanceWeight : 0
  };
}

function isFourPlayers(ids: string[]): ids is [string, string, string, string] {
  return ids.length === 4;
}

function displayName(player: Player | undefined): string {
  if (!player) return "Unknown player";
  return player.nickname || player.name;
}

function rankBadge(rank: number | undefined): string {
  if (!rank) return "Unranked";
  if (rank === 1) return "🥇 #1";
  if (rank === 2) return "🥈 #2";
  if (rank === 3) return "🥉 #3";
  return `#${rank}`;
}

function recordText(stats: { wins: number; losses: number }): string {
  return `${stats.wins}-${stats.losses}`;
}

function signedDiff(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function compactDuration(milliseconds: number): string {
  const totalMinutes = Math.max(0, Math.floor(milliseconds / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatMatchTimer(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds
      .toString()
      .padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatShortDate(iso: string | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    year: "numeric"
  }).format(new Date(iso));
}

function teamPreviewKey(preview: TeamPreviewShape): string {
  return `${preview.teamA.join("|")}::${preview.teamB.join("|")}`;
}

function playerGroupKey(ids: string[]): string {
  return [...ids].sort().join("|");
}

function upNextOptionKey(option: UpNextOption): string {
  return `${playerGroupKey(option.playerIds)}::${teamPreviewKey(option.team)}`;
}

function selectedPlayerIds(
  selectedPlayers: SelectedPlayer[]
): [string, string, string, string] | undefined {
  const ids = selectedPlayers.map((selected) => selected.sessionPlayer.playerId);
  return isFourPlayers(ids) ? ids : undefined;
}

function compareUpNextOptions(a: UpNextOption, b: UpNextOption): number {
  const scoreDifference = a.optionScore - b.optionScore;
  if (Math.abs(scoreDifference) > 0.001) return scoreDifference;

  const teamDifference = a.teamPenalty - b.teamPenalty;
  if (Math.abs(teamDifference) > 0.001) return teamDifference;

  if (a.queuePenalty !== b.queuePenalty) return a.queuePenalty - b.queuePenalty;
  return upNextOptionKey(a).localeCompare(upNextOptionKey(b));
}

function buildTeamOptionsForGroup(
  selectedPlayers: SelectedPlayer[],
  rankByPlayerId: Map<string, number>,
  context: TeamSelectionContext
): UpNextOption[] {
  const ids = selectedPlayerIds(selectedPlayers);
  if (!ids) return [];

  const queuePenalty = ids.reduce(
    (sum, playerId) => sum + (rankByPlayerId.get(playerId) ?? 999),
    0
  );

  return generateTeamCombinations(ids)
    .map((team) => {
      const teamPenalty = calculateCombinationPenalty(team, context);
      return {
        selectedPlayers,
        playerIds: ids,
        team,
        teamPenalty,
        queuePenalty,
        optionScore: teamPenalty + queuePenalty * queuePositionShuffleWeight
      };
    })
    .sort(compareUpNextOptions);
}

function samePlayers(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort().join("|");
  const sortedB = [...b].sort().join("|");
  return sortedA === sortedB;
}

function nextQueueOrder(sessionPlayers: SessionPlayer[], sessionId: string): number {
  return (
    Math.max(
      0,
      ...sessionPlayers
        .filter((sessionPlayer) => sessionPlayer.sessionId === sessionId)
        .map((sessionPlayer) => sessionPlayer.queueOrder)
    ) + 1
  );
}

function buildWaitMap(sessionPlayers: SessionPlayer[], sessionId?: string): Record<string, number> {
  return sessionPlayers.reduce<Record<string, number>>((map, sessionPlayer) => {
    if (sessionId && sessionPlayer.sessionId !== sessionId) return map;
    map[sessionPlayer.playerId] =
      (map[sessionPlayer.playerId] ?? 0) + sessionPlayer.totalWaitingMilliseconds;
    return map;
  }, {});
}

function downloadFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function sessionCsv(matches: Match[], playerById: Record<string, Player>): string {
  const header = [
    "court",
    "startedAt",
    "completedAt",
    "teamA",
    "teamB",
    "winner",
    "durationSeconds"
  ];
  const rows = matches.map((match) => [
    match.courtNumber,
    match.startedAt,
    match.completedAt ?? "",
    match.teamA.map((id) => displayName(playerById[id])).join(" + "),
    match.teamB.map((id) => displayName(playerById[id])).join(" + "),
    match.winner ?? "",
    Math.round((match.durationMilliseconds ?? 0) / 1000)
  ]);

  return [header, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
        .join(",")
    )
    .join("\n");
}

function App() {
  const { data, setData, ready, importData } = usePersistentAppData();
  const [view, setView] = useState<NavView>("courts");
  const [rankingScope, setRankingScope] = useState<RankingScope>("session");
  const [tournamentTab, setTournamentTab] = useState<TournamentTab>("overview");
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | undefined>();
  const [finishTournamentMatchId, setFinishTournamentMatchId] = useState<string | undefined>();
  const [tournamentRandomizing, setTournamentRandomizing] = useState(false);
  const [clock, setClock] = useState(nowIso());
  const [addPlayerOpen, setAddPlayerOpen] = useState(false);
  const [finishMatchId, setFinishMatchId] = useState<string | undefined>();
  const [profilePlayerId, setProfilePlayerId] = useState<string | undefined>();
  const [replaceMatchId, setReplaceMatchId] = useState<string | undefined>();
  const [replaceUpNextOpen, setReplaceUpNextOpen] = useState(false);
  const [toast, setToast] = useState<string | undefined>();
  const [manualUpNextPlayerIds, setManualUpNextPlayerIds] = useState<
    [string, string, string, string] | undefined
  >();
  const [upNextPlayerShuffleOffset, setUpNextPlayerShuffleOffset] = useState(0);
  const [upNextTeamShuffleOffset, setUpNextTeamShuffleOffset] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(nowIso()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = data.settings.theme;
  }, [data.settings.theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeSession = useMemo(
    () => data.sessions.find((session) => !session.endedAt),
    [data.sessions]
  );

  const playerById = useMemo(
    () =>
      data.players.reduce<Record<string, Player>>((map, player) => {
        map[player.id] = player;
        return map;
      }, {}),
    [data.players]
  );

  const currentSessionPlayers = useMemo(
    () =>
      activeSession
        ? data.sessionPlayers.filter(
            (sessionPlayer) => sessionPlayer.sessionId === activeSession.id
          )
        : [],
    [activeSession, data.sessionPlayers]
  );

  const currentCourts = useMemo(
    () =>
      activeSession
        ? data.courts
            .filter((court) => court.sessionId === activeSession.id)
            .sort((a, b) => a.courtNumber - b.courtNumber)
        : [],
    [activeSession, data.courts]
  );

  const currentMatches = useMemo(
    () =>
      activeSession
        ? data.matches.filter((match) => match.sessionId === activeSession.id)
        : [],
    [activeSession, data.matches]
  );

  const currentTournament = useMemo(
    () =>
      [...data.tournaments]
        .reverse()
        .find((tournament) => tournament.status !== "COMPLETED"),
    [data.tournaments]
  );

  const selectedTournament = useMemo(
    () =>
      selectedTournamentId
        ? data.tournaments.find((tournament) => tournament.id === selectedTournamentId)
        : undefined,
    [data.tournaments, selectedTournamentId]
  );

  const visibleTournament = selectedTournament ?? currentTournament;

  const completedTournaments = useMemo(
    () =>
      data.tournaments
        .filter((tournament) => tournament.status === "COMPLETED")
        .sort(
          (a, b) =>
            new Date(b.completedAt ?? b.createdAt).getTime() -
            new Date(a.completedAt ?? a.createdAt).getTime()
        ),
    [data.tournaments]
  );

  const tournamentMatchesForRankings = useMemo(
    () => tournamentRankingMatches(data.tournaments),
    [data.tournaments]
  );

  const allTimeRankingMatches = useMemo(
    () => [...data.matches, ...tournamentMatchesForRankings],
    [data.matches, tournamentMatchesForRankings]
  );

  const finishTournamentMatch =
    visibleTournament && finishTournamentMatchId
      ? visibleTournament.matches.find((match) => match.id === finishTournamentMatchId)
      : undefined;

  const completedCurrentMatches = useMemo(
    () => currentMatches.filter((match) => match.completedAt),
    [currentMatches]
  );

  const sessionPlayerIds = useMemo(
    () => new Set(currentSessionPlayers.map((sessionPlayer) => sessionPlayer.playerId)),
    [currentSessionPlayers]
  );

  const sessionWaitMap = useMemo(
    () => buildWaitMap(data.sessionPlayers, activeSession?.id),
    [activeSession?.id, data.sessionPlayers]
  );

  const allTimeWaitMap = useMemo(
    () => buildWaitMap(data.sessionPlayers),
    [data.sessionPlayers]
  );

  const sessionLeaderboard = useMemo(
    () =>
      sortLeaderboard(
        buildLeaderboard(data.players, data.matches, {
          minimumRankedGames: data.settings.minimumRankedGames,
          sessionId: activeSession?.id,
          waitByPlayerId: sessionWaitMap
        }).filter(
          (entry) =>
            sessionPlayerIds.has(entry.player.id) ||
            entry.stats.gamesPlayed > 0 ||
            entry.stats.rankedGames > 0
        )
      ),
    [
      activeSession?.id,
      data.matches,
      data.players,
      data.settings.minimumRankedGames,
      sessionPlayerIds,
      sessionWaitMap
    ]
  );

  const allTimeLeaderboard = useMemo(
    () =>
      sortLeaderboard(
        buildLeaderboard(data.players, allTimeRankingMatches, {
          minimumRankedGames: data.settings.minimumRankedGames,
          waitByPlayerId: allTimeWaitMap
        })
      ),
    [
      allTimeRankingMatches,
      allTimeWaitMap,
      data.players,
      data.settings.minimumRankedGames
    ]
  );

  const allTimeStatsByPlayerId = useMemo(
    () =>
      allTimeLeaderboard.reduce<Record<string, LeaderboardEntry["stats"]>>(
        (map, entry) => {
          map[entry.player.id] = entry.stats;
          return map;
        },
        {}
      ),
    [allTimeLeaderboard]
  );

  const sessionStatsByPlayerId = useMemo(
    () =>
      sessionLeaderboard.reduce<Record<string, LeaderboardEntry["stats"]>>(
        (map, entry) => {
          map[entry.player.id] = entry.stats;
          return map;
        },
        {}
      ),
    [sessionLeaderboard]
  );

  const waitingPlayersOrdered = useMemo(
    () =>
      currentSessionPlayers
        .filter((sessionPlayer) => sessionPlayer.status === "WAITING")
        .sort((a, b) => a.queueOrder - b.queueOrder),
    [currentSessionPlayers]
  );

  const waitingSelectedPlayerById = useMemo(() => {
    const config = queueConfigFor(data.settings);
    return new Map(
      waitingPlayersOrdered.map((sessionPlayer) => [
        sessionPlayer.playerId,
        {
          sessionPlayer,
          priority: calculatePlayerPriority(
            sessionPlayer,
            waitingPlayersOrdered,
            clock,
            config
          )
        } satisfies SelectedPlayer
      ])
    );
  }, [clock, data.settings, waitingPlayersOrdered]);

  const effectiveSkillByPlayerId = useMemo(
    () => buildEffectiveSkillMap(data.players, allTimeStatsByPlayerId),
    [allTimeStatsByPlayerId, data.players]
  );

  const teamSelectionContext = useMemo<TeamSelectionContext | undefined>(() => {
    if (!activeSession) return undefined;
    return {
      matches: data.matches,
      mode: activeSession.queueMode,
      config: queueConfigFor(data.settings),
      effectiveSkillByPlayerId
    };
  }, [activeSession, data.matches, data.settings, effectiveSkillByPlayerId]);

  const upNextPlayerGroups = useMemo(() => {
    if (!activeSession) return [];
    return selectNextPlayerGroups(
      currentSessionPlayers,
      clock,
      activeSession.queueMode,
      queueConfigFor(data.settings),
      4,
      maxUpNextShuffleOptions
    );
  }, [activeSession, clock, currentSessionPlayers, data.settings]);

  const defaultUpNextKey = useMemo(
    () =>
      upNextPlayerGroups[0]
        ?.map((selected) => selected.sessionPlayer.playerId)
        .join("|") ?? "",
    [upNextPlayerGroups]
  );

  useEffect(() => {
    setUpNextPlayerShuffleOffset(0);
    setManualUpNextPlayerIds(undefined);
  }, [defaultUpNextKey]);

  const manualUpNextSelected = useMemo(() => {
    if (!manualUpNextPlayerIds) return undefined;
    const selected = manualUpNextPlayerIds
      .map((playerId) => waitingSelectedPlayerById.get(playerId))
      .filter((player): player is SelectedPlayer => Boolean(player));
    return selected.length === 4 ? selected : undefined;
  }, [manualUpNextPlayerIds, waitingSelectedPlayerById]);

  const upNextSelected = manualUpNextSelected ?? (upNextPlayerGroups.length
    ? upNextPlayerGroups[upNextPlayerShuffleOffset % upNextPlayerGroups.length]
    : []);

  const upNextPlayerIds = useMemo(
    () => upNextSelected.map((selected) => selected.sessionPlayer.playerId),
    [upNextSelected]
  );

  const upNextPreferredPlayerIds = selectedPlayerIds(upNextSelected);
  const upNextKey = upNextPlayerIds.join("|");

  useEffect(() => {
    setUpNextTeamShuffleOffset(0);
  }, [upNextKey]);

  const upNextTeamOptions = useMemo<UpNextOption[]>(() => {
    if (!teamSelectionContext) return [];
    const rankByPlayerId = new Map(
      upNextSelected.map((selected, index) => [
        selected.sessionPlayer.playerId,
        index
      ])
    );
    return buildTeamOptionsForGroup(
      upNextSelected,
      rankByPlayerId,
      teamSelectionContext
    );
  }, [teamSelectionContext, upNextSelected]);

  const upNextTeamOption = upNextTeamOptions.length
    ? upNextTeamOptions[upNextTeamShuffleOffset % upNextTeamOptions.length]
    : undefined;
  const upNextTeam = upNextTeamOption?.team;

  const previewAllocations = useMemo(() => {
    if (!activeSession) return [];
    return allocateAvailableCourts(
      currentCourts,
      currentSessionPlayers,
      clock,
      activeSession.queueMode,
      queueConfigFor(data.settings),
      upNextPreferredPlayerIds
    );
  }, [
    activeSession,
    clock,
    currentCourts,
    currentSessionPlayers,
    data.settings,
    upNextPreferredPlayerIds
  ]);

  const previewTeamsByCourtId = useMemo(() => {
    if (!teamSelectionContext) return {};
    return previewAllocations.reduce<
      Record<string, ReturnType<typeof selectBestTeams>>
    >((map, allocation) => {
      const ids = allocation.selectedPlayers.map(
        (selected) => selected.sessionPlayer.playerId
      );
      if (isFourPlayers(ids)) {
        map[allocation.court.id] = selectBestTeams(ids, teamSelectionContext);
      }
      return map;
    }, {});
  }, [previewAllocations, teamSelectionContext]);

  const upNextPlayerIdSet = useMemo(
    () => new Set(upNextPlayerIds),
    [upNextPlayerIds]
  );

  const finishMatch = finishMatchId
    ? data.matches.find((match) => match.id === finishMatchId)
    : undefined;
  const profilePlayer = profilePlayerId ? playerById[profilePlayerId] : undefined;
  const replaceMatch = replaceMatchId
    ? data.matches.find((match) => match.id === replaceMatchId)
    : undefined;

  function createSession(
    name: string,
    courtCount: number,
    queueMode: QueueMode,
    playerNames: string[],
    existingPlayerIds: string[] = []
  ) {
    setData((current) => {
      const createdAt = nowIso();
      const sessionId = uid("session");
      let players = [...current.players];
      const selectedPlayerIds: string[] = [];

      for (const playerId of existingPlayerIds) {
        if (players.some((player) => player.id === playerId)) {
          selectedPlayerIds.push(playerId);
        }
      }

      for (const rawName of playerNames) {
        const trimmed = rawName.trim();
        if (!trimmed) continue;
        const existing = players.find(
          (player) => player.name.toLowerCase() === trimmed.toLowerCase()
        );
        if (existing) {
          selectedPlayerIds.push(existing.id);
        } else {
          const player: Player = {
            id: uid("player"),
            name: trimmed,
            color: colorForIndex(players.length),
            createdAt
          };
          players = [...players, player];
          selectedPlayerIds.push(player.id);
        }
      }

      const uniquePlayerIds = [...new Set(selectedPlayerIds)];
      const sessionPlayers: SessionPlayer[] = uniquePlayerIds.map((playerId, index) => ({
        playerId,
        sessionId,
        status: "WAITING",
        joinedAt: createdAt,
        queueJoinedAt: createdAt,
        queueOrder: index + 1,
        gamesPlayed: 0,
        rankedGames: 0,
        wins: 0,
        losses: 0,
        consecutiveGames: 0,
        gamesSatOut: 0,
        totalWaitingMilliseconds: 0,
        totalPlayMilliseconds: 0
      }));

      const session: Session = {
        id: sessionId,
        name: name.trim() || "Pickleball Session",
        courtCount,
        queueMode,
        startedAt: createdAt
      };

      const courts: Court[] = Array.from({ length: courtCount }, (_, index) => ({
        id: uid("court"),
        sessionId,
        courtNumber: index + 1,
        availableSince: createdAt
      }));

      return {
        ...current,
        players,
        sessions: [
          ...current.sessions.map((existingSession) =>
            existingSession.endedAt
              ? existingSession
              : { ...existingSession, endedAt: createdAt }
          ),
          session
        ],
        sessionPlayers: [...current.sessionPlayers, ...sessionPlayers],
        courts: [...current.courts, ...courts]
      };
    });
    setView("courts");
  }

  function addPlayerToSession(
    input: { name?: string; nickname?: string; skillRating?: number; existingPlayerId?: string },
    keepModalOpen = false
  ) {
    if (!activeSession) return;
    setData((current) => {
      const session = current.sessions.find((item) => item.id === activeSession.id);
      if (!session) return current;
      const createdAt = nowIso();
      let players = [...current.players];
      let playerId = input.existingPlayerId;

      if (!playerId) {
        const trimmedName = input.name?.trim();
        if (!trimmedName) return current;
        const existing = players.find(
          (player) => player.name.toLowerCase() === trimmedName.toLowerCase()
        );
        if (existing) {
          playerId = existing.id;
        } else {
          const player: Player = {
            id: uid("player"),
            name: trimmedName,
            nickname: input.nickname?.trim() || undefined,
            skillRating: input.skillRating,
            color: colorForIndex(players.length),
            createdAt
          };
          players = [...players, player];
          playerId = player.id;
        }
      }

      const existingSessionPlayer = current.sessionPlayers.find(
        (sessionPlayer) =>
          sessionPlayer.sessionId === session.id && sessionPlayer.playerId === playerId
      );

      const queueOrder = nextQueueOrder(current.sessionPlayers, session.id);
      let sessionPlayers = current.sessionPlayers;
      if (existingSessionPlayer) {
        if (existingSessionPlayer.status !== "LEFT_SESSION") return { ...current, players };
        sessionPlayers = current.sessionPlayers.map((sessionPlayer) =>
          sessionPlayer === existingSessionPlayer
            ? {
                ...sessionPlayer,
                status: "WAITING",
                queueJoinedAt: createdAt,
                queueOrder,
                leftAt: undefined
              }
            : sessionPlayer
        );
      } else {
        sessionPlayers = [
          ...current.sessionPlayers,
          {
            playerId,
            sessionId: session.id,
            status: "WAITING",
            joinedAt: createdAt,
            queueJoinedAt: createdAt,
            queueOrder,
            gamesPlayed: 0,
            rankedGames: 0,
            wins: 0,
            losses: 0,
            consecutiveGames: 0,
            gamesSatOut: 0,
            totalWaitingMilliseconds: 0,
            totalPlayMilliseconds: 0
          }
        ];
      }

      return { ...current, players, sessionPlayers };
    });
    if (!keepModalOpen) setAddPlayerOpen(false);
  }

  function startMatches(
    courtIds?: string[],
    teamOverride?: TeamPreviewShape,
    preferredFirstPlayerIds?: [string, string, string, string]
  ) {
    if (!activeSession) return;
    setData((current) => {
      const session = current.sessions.find((item) => item.id === activeSession.id);
      if (!session) return current;

      const availableCourts = current.courts.filter(
        (court) =>
          court.sessionId === session.id &&
          !court.activeMatchId &&
          (!courtIds || courtIds.includes(court.id))
      );
      const sessionPlayers = current.sessionPlayers.filter(
        (sessionPlayer) => sessionPlayer.sessionId === session.id
      );
      const startedAt = nowIso();
      const allocations = allocateAvailableCourts(
        availableCourts,
        sessionPlayers,
        startedAt,
        session.queueMode,
        queueConfigFor(current.settings),
        preferredFirstPlayerIds
      );
      if (allocations.length === 0) return current;

      const statsByPlayerId = buildLeaderboard(current.players, current.matches, {
        minimumRankedGames: current.settings.minimumRankedGames,
        waitByPlayerId: buildWaitMap(current.sessionPlayers)
      }).reduce<Record<string, LeaderboardEntry["stats"]>>((map, entry) => {
        map[entry.player.id] = entry.stats;
        return map;
      }, {});
      const effectiveSkillByPlayerId = buildEffectiveSkillMap(
        current.players,
        statsByPlayerId
      );

      const selectedIds = new Set<string>();
      const newMatches: Match[] = allocations.map((allocation) => {
        const playerIds = allocation.selectedPlayers.map(
          (selected) => selected.sessionPlayer.playerId
        );
        if (!isFourPlayers(playerIds)) {
          throw new Error("Court allocation must contain four players.");
        }
        playerIds.forEach((playerId) => selectedIds.add(playerId));
        const generatedTeams = selectBestTeams(playerIds, {
          matches: current.matches,
          mode: session.queueMode,
          config: queueConfigFor(current.settings),
          effectiveSkillByPlayerId
        });
        const teams =
          teamOverride &&
          samePlayers(playerIds, [...teamOverride.teamA, ...teamOverride.teamB])
            ? teamOverride
            : generatedTeams;
        return {
          id: uid("match"),
          sessionId: session.id,
          courtId: allocation.court.id,
          courtNumber: allocation.court.courtNumber,
          teamA: teams.teamA,
          teamB: teams.teamB,
          startedAt,
          resultRecorded: false,
          queueOrderAtSelection: playerIds
        };
      });

      const sessionPlayersNext: SessionPlayer[] = current.sessionPlayers.map((sessionPlayer): SessionPlayer => {
        if (sessionPlayer.sessionId !== session.id) return sessionPlayer;
        if (selectedIds.has(sessionPlayer.playerId)) {
          return {
            ...sessionPlayer,
            status: "PLAYING",
            totalWaitingMilliseconds:
              sessionPlayer.totalWaitingMilliseconds +
              millisecondsBetween(sessionPlayer.queueJoinedAt, startedAt),
            queueJoinedAt: undefined,
            gamesSatOut: 0,
            consecutiveGames: sessionPlayer.consecutiveGames + 1
          };
        }
        if (sessionPlayer.status === "WAITING") {
          return {
            ...sessionPlayer,
            gamesSatOut: sessionPlayer.gamesSatOut + allocations.length,
            consecutiveGames: 0
          };
        }
        return sessionPlayer;
      });

      const courtsNext = current.courts.map((court) => {
        const match = newMatches.find((item) => item.courtId === court.id);
        return match ? { ...court, activeMatchId: match.id } : court;
      });

      return withUndo(current, "Started match", {
        ...current,
        matches: [...current.matches, ...newMatches],
        sessionPlayers: sessionPlayersNext,
        courts: courtsNext
      });
    });
  }

  function completeMatch(matchId: string, winner?: Winner) {
    setData((current) => {
      const match = current.matches.find((item) => item.id === matchId);
      if (!match || match.completedAt) return current;
      const completedAt = nowIso();
      const selectedIds = [...match.teamA, ...match.teamB];
      const selectedSet = new Set(selectedIds);
      const winningSet = new Set(
        winner === "TEAM_A" ? match.teamA : winner === "TEAM_B" ? match.teamB : []
      );
      const losingSet = new Set(
        winner === "TEAM_A" ? match.teamB : winner === "TEAM_B" ? match.teamA : []
      );
      let order = nextQueueOrder(current.sessionPlayers, match.sessionId);

      const sessionPlayers: SessionPlayer[] = current.sessionPlayers.map((sessionPlayer): SessionPlayer => {
        if (
          sessionPlayer.sessionId !== match.sessionId ||
          !selectedSet.has(sessionPlayer.playerId)
        ) {
          return sessionPlayer;
        }

        return {
          ...sessionPlayer,
          status: "WAITING",
          queueJoinedAt: completedAt,
          queueOrder: order++,
          gamesPlayed: sessionPlayer.gamesPlayed + 1,
          rankedGames: winner ? sessionPlayer.rankedGames + 1 : sessionPlayer.rankedGames,
          wins: winningSet.has(sessionPlayer.playerId)
            ? sessionPlayer.wins + 1
            : sessionPlayer.wins,
          losses: losingSet.has(sessionPlayer.playerId)
            ? sessionPlayer.losses + 1
            : sessionPlayer.losses,
          totalPlayMilliseconds:
            sessionPlayer.totalPlayMilliseconds +
            millisecondsBetween(match.startedAt, completedAt),
          lastPlayedAt: completedAt,
          gamesSatOut: 0
        };
      });

      const matches = current.matches.map((item) =>
        item.id === match.id
          ? {
              ...item,
              completedAt,
              durationMilliseconds: millisecondsBetween(item.startedAt, completedAt),
              resultRecorded: Boolean(winner),
              winner
            }
          : item
      );

      const courts = current.courts.map((court) =>
        court.id === match.courtId
          ? { ...court, activeMatchId: undefined, availableSince: completedAt }
          : court
      );

      return withUndo(current, "Match finished", {
        ...current,
        matches,
        courts,
        sessionPlayers
      });
    });
    setFinishMatchId(undefined);
    setToast("Match finished");
  }

  function undoLast() {
    setData((current) => restoreUndo(current));
    setToast("Undo restored the previous state");
  }

  function setPlayerStatus(playerId: string, status: "PAUSED" | "WAITING" | "LEFT_SESSION") {
    if (!activeSession) return;
    setData((current) => {
      const session = current.sessions.find((item) => item.id === activeSession.id);
      if (!session) return current;
      const changedAt = nowIso();
      const order = nextQueueOrder(current.sessionPlayers, session.id);
      const sessionPlayers: SessionPlayer[] = current.sessionPlayers.map((sessionPlayer): SessionPlayer => {
        if (
          sessionPlayer.sessionId !== session.id ||
          sessionPlayer.playerId !== playerId ||
          sessionPlayer.status === "PLAYING"
        ) {
          return sessionPlayer;
        }

        if (status === "WAITING") {
          return {
            ...sessionPlayer,
            status,
            queueJoinedAt: changedAt,
            queueOrder: order,
            pausedAt: undefined
          };
        }

        if (status === "PAUSED") {
          return {
            ...sessionPlayer,
            status,
            queueJoinedAt: undefined,
            pausedAt: changedAt
          };
        }

        return {
          ...sessionPlayer,
          status,
          queueJoinedAt: undefined,
          leftAt: changedAt
        };
      });

      return withUndo(current, "Player status changed", {
        ...current,
        sessionPlayers
      });
    });
  }

  function reorderPlayer(playerId: string, direction: -1 | 1) {
    if (!activeSession) return;
    setData((current) => {
      const session = current.sessions.find((item) => item.id === activeSession.id);
      if (!session) return current;
      const waiting = current.sessionPlayers
        .filter(
          (sessionPlayer) =>
            sessionPlayer.sessionId === session.id && sessionPlayer.status === "WAITING"
        )
        .sort((a, b) => a.queueOrder - b.queueOrder);
      const index = waiting.findIndex((sessionPlayer) => sessionPlayer.playerId === playerId);
      const swapIndex = index + direction;
      if (index < 0 || swapIndex < 0 || swapIndex >= waiting.length) return current;
      const currentPlayer = waiting[index];
      const swapPlayer = waiting[swapIndex];
      const sessionPlayers: SessionPlayer[] = current.sessionPlayers.map((sessionPlayer): SessionPlayer => {
        if (
          sessionPlayer.sessionId !== session.id ||
          (sessionPlayer.playerId !== currentPlayer.playerId &&
            sessionPlayer.playerId !== swapPlayer.playerId)
        ) {
          return sessionPlayer;
        }
        return sessionPlayer.playerId === currentPlayer.playerId
          ? { ...sessionPlayer, queueOrder: swapPlayer.queueOrder }
          : { ...sessionPlayer, queueOrder: currentPlayer.queueOrder };
      });

      const sessions = current.sessions.map((item) =>
        item.id === session.id ? { ...item, manualQueueOverrideAt: nowIso() } : item
      );

      return withUndo(current, "Queue reordered", {
        ...current,
        sessions,
        sessionPlayers
      });
    });
  }

  function cycleTeams(matchId: string) {
    setData((current) => {
      const match = current.matches.find((item) => item.id === matchId);
      if (!match || match.completedAt) return current;
      const ids = [...match.queueOrderAtSelection];
      if (!isFourPlayers(ids)) return current;
      const combinations = generateTeamCombinations(ids);
      const currentIndex = combinations.findIndex(
        (combination) =>
          combination.teamA.join("|") === match.teamA.join("|") &&
          combination.teamB.join("|") === match.teamB.join("|")
      );
      const next = combinations[(currentIndex + 1 + combinations.length) % combinations.length];
      return withUndo(current, "Teams edited", {
        ...current,
        matches: current.matches.map((item) =>
          item.id === match.id
            ? {
                ...item,
                teamA: next.teamA,
                teamB: next.teamB,
                manuallyEdited: true
              }
            : item
        )
      });
    });
  }

  function cancelMatch(matchId: string) {
    setData((current) => {
      const match = current.matches.find((item) => item.id === matchId);
      if (!match || match.completedAt) return current;
      const canceledAt = nowIso();
      const playerIds = [...match.teamA, ...match.teamB];
      const selectedSet = new Set(playerIds);
      let order = nextQueueOrder(current.sessionPlayers, match.sessionId);
      const sessionPlayers: SessionPlayer[] = current.sessionPlayers.map((sessionPlayer): SessionPlayer => {
        if (
          sessionPlayer.sessionId !== match.sessionId ||
          !selectedSet.has(sessionPlayer.playerId)
        ) {
          return sessionPlayer;
        }
        return {
          ...sessionPlayer,
          status: "WAITING",
          queueJoinedAt: canceledAt,
          queueOrder: order++,
          consecutiveGames: Math.max(0, sessionPlayer.consecutiveGames - 1)
        };
      });
      return withUndo(current, "Match canceled", {
        ...current,
        matches: current.matches.filter((item) => item.id !== match.id),
        courts: current.courts.map((court) =>
          court.id === match.courtId
            ? { ...court, activeMatchId: undefined, availableSince: canceledAt }
            : court
        ),
        sessionPlayers
      });
    });
  }

  function moveMatch(matchId: string, targetCourtId: string) {
    setData((current) => {
      const match = current.matches.find((item) => item.id === matchId);
      const targetCourt = current.courts.find((court) => court.id === targetCourtId);
      if (!match || !targetCourt || targetCourt.activeMatchId) return current;

      const courts = current.courts.map((court) => {
        if (court.id === match.courtId) return { ...court, activeMatchId: undefined };
        if (court.id === targetCourt.id) return { ...court, activeMatchId: match.id };
        return court;
      });

      return withUndo(current, "Match moved", {
        ...current,
        courts,
        matches: current.matches.map((item) =>
          item.id === match.id
            ? {
                ...item,
                courtId: targetCourt.id,
                courtNumber: targetCourt.courtNumber,
                manuallyEdited: true
              }
            : item
        )
      });
    });
  }

  function replacePlayer(matchId: string, outgoingPlayerId: string, incomingPlayerId: string) {
    setData((current) => {
      const match = current.matches.find((item) => item.id === matchId);
      if (!match || match.completedAt || outgoingPlayerId === incomingPlayerId) return current;
      const incoming = current.sessionPlayers.find(
        (sessionPlayer) =>
          sessionPlayer.sessionId === match.sessionId &&
          sessionPlayer.playerId === incomingPlayerId &&
          sessionPlayer.status === "WAITING"
      );
      if (!incoming) return current;
      const changedAt = nowIso();
      let order = nextQueueOrder(current.sessionPlayers, match.sessionId);
      const replaceInTeam = (team: [string, string]): [string, string] =>
        team.map((playerId) =>
          playerId === outgoingPlayerId ? incomingPlayerId : playerId
        ) as [string, string];

      const sessionPlayers: SessionPlayer[] = current.sessionPlayers.map((sessionPlayer): SessionPlayer => {
        if (sessionPlayer.sessionId !== match.sessionId) return sessionPlayer;
        if (sessionPlayer.playerId === outgoingPlayerId) {
          return {
            ...sessionPlayer,
            status: "WAITING",
            queueJoinedAt: changedAt,
            queueOrder: order++,
            consecutiveGames: Math.max(0, sessionPlayer.consecutiveGames - 1)
          };
        }
        if (sessionPlayer.playerId === incomingPlayerId) {
          return {
            ...sessionPlayer,
            status: "PLAYING",
            totalWaitingMilliseconds:
              sessionPlayer.totalWaitingMilliseconds +
              millisecondsBetween(sessionPlayer.queueJoinedAt, changedAt),
            queueJoinedAt: undefined,
            gamesSatOut: 0,
            consecutiveGames: sessionPlayer.consecutiveGames + 1
          };
        }
        return sessionPlayer;
      });

      return withUndo(current, "Player replaced", {
        ...current,
        sessionPlayers,
        matches: current.matches.map((item) =>
          item.id === match.id
            ? {
                ...item,
                teamA: replaceInTeam(item.teamA),
                teamB: replaceInTeam(item.teamB),
                queueOrderAtSelection: item.queueOrderAtSelection.map((playerId) =>
                  playerId === outgoingPlayerId ? incomingPlayerId : playerId
                ),
                manuallyEdited: true
              }
            : item
        )
      });
    });
    setReplaceMatchId(undefined);
  }

  function replaceUpNextPlayer(outgoingPlayerId: string, incomingPlayerId: string) {
    const playerIds = selectedPlayerIds(upNextSelected);
    if (!playerIds || playerIds.includes(incomingPlayerId)) return;
    const nextPlayerIds = playerIds.map((playerId) =>
      playerId === outgoingPlayerId ? incomingPlayerId : playerId
    );
    if (!isFourPlayers(nextPlayerIds) || nextPlayerIds.includes(outgoingPlayerId)) return;

    setManualUpNextPlayerIds(nextPlayerIds);
    setUpNextTeamShuffleOffset(0);
    setReplaceUpNextOpen(false);
  }

  function updateSessionMode(queueMode: QueueMode) {
    if (!activeSession) return;
    setData((current) => ({
      ...current,
      sessions: current.sessions.map((session) =>
        session.id === activeSession.id ? { ...session, queueMode } : session
      )
    }));
  }

  function updateSettings(updates: Partial<Settings>) {
    setData((current) => ({
      ...current,
      settings: { ...current.settings, ...updates }
    }));
  }

  function endSession() {
    if (!activeSession) return;
    const activeMatches = currentMatches.filter((match) => !match.completedAt);
    const prompt =
      activeMatches.length > 0
        ? "End the current session and cancel active matches?"
        : "End the current session?";
    if (!window.confirm(prompt)) return;
    setData((current) => {
      const endedAt = nowIso();
      return withUndo(current, "Session ended", {
        ...current,
        sessions: current.sessions.map((session) =>
          session.id === activeSession.id ? { ...session, endedAt } : session
        ),
        courts: current.courts.map((court) =>
          court.sessionId === activeSession.id
            ? { ...court, activeMatchId: undefined, availableSince: endedAt }
            : court
        ),
        matches: current.matches.filter(
          (match) => match.sessionId !== activeSession.id || match.completedAt
        ),
        sessionPlayers: current.sessionPlayers.map((sessionPlayer) =>
          sessionPlayer.sessionId === activeSession.id &&
          sessionPlayer.status === "PLAYING"
            ? {
                ...sessionPlayer,
                status: "WAITING",
                queueJoinedAt: endedAt
              }
            : sessionPlayer
        )
      });
    });
  }

  function loadDemo(count: number, courtCount: number) {
    const names = demoNames.slice(0, count);
    createSession(`${courtCount} Court Demo`, courtCount, "FAIR_ROTATION", names);
  }

  function exportBackup() {
    downloadFile(
      `picklequeue-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      "application/json"
    );
  }

  function exportCurrentSession(format: "json" | "csv") {
    if (!activeSession) return;
    const matches = data.matches.filter((match) => match.sessionId === activeSession.id);
    if (format === "json") {
      const sessionData = {
        session: activeSession,
        courts: currentCourts,
        players: data.players.filter((player) => sessionPlayerIds.has(player.id)),
        sessionPlayers: currentSessionPlayers,
        matches
      };
      downloadFile(
        `picklequeue-session-${activeSession.name.toLowerCase().replace(/\W+/g, "-")}.json`,
        JSON.stringify(sessionData, null, 2),
        "application/json"
      );
      return;
    }
    downloadFile(
      `picklequeue-session-${activeSession.name.toLowerCase().replace(/\W+/g, "-")}.csv`,
      sessionCsv(matches.filter((match) => match.completedAt), playerById),
      "text/csv"
    );
  }

  function restoreBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!validateImportedData(parsed)) {
          window.alert("That file does not look like a SideOut's PickleQueue backup.");
          return;
        }
        if (!window.confirm("Replace all local SideOut's PickleQueue data with this backup?")) return;
        await importData(parsed);
        setToast("Backup restored");
      } catch {
        window.alert("Could not read that backup file.");
      } finally {
        event.target.value = "";
      }
    };
    reader.readAsText(file);
  }

  function resetData(kind: "current" | "completed" | "unusedPlayers" | "all") {
    const messages = {
      current: "Clear the current active session?",
      completed: "Delete completed sessions and their match history?",
      unusedPlayers: "Delete saved players who are not in any match or active session?",
      all: "Reset all SideOut's PickleQueue data?"
    };
    if (!window.confirm(messages[kind])) return;

    setData((current) => {
      if (kind === "all") return createEmptyAppData();

      if (kind === "current") {
        const session = current.sessions.find((item) => !item.endedAt);
        if (!session) return current;
        return withUndo(current, "Current session cleared", {
          ...current,
          sessions: current.sessions.filter((item) => item.id !== session.id),
          sessionPlayers: current.sessionPlayers.filter(
            (sessionPlayer) => sessionPlayer.sessionId !== session.id
          ),
          courts: current.courts.filter((court) => court.sessionId !== session.id),
          matches: current.matches.filter((match) => match.sessionId !== session.id)
        });
      }

      if (kind === "completed") {
        const completedSessionIds = new Set(
          current.sessions.filter((session) => session.endedAt).map((session) => session.id)
        );
        return withUndo(current, "Completed sessions deleted", {
          ...current,
          sessions: current.sessions.filter((session) => !completedSessionIds.has(session.id)),
          sessionPlayers: current.sessionPlayers.filter(
            (sessionPlayer) => !completedSessionIds.has(sessionPlayer.sessionId)
          ),
          courts: current.courts.filter((court) => !completedSessionIds.has(court.sessionId)),
          matches: current.matches.filter((match) => !completedSessionIds.has(match.sessionId))
        });
      }

      const protectedPlayerIds = new Set<string>();
      current.matches.forEach((match) =>
        [...match.teamA, ...match.teamB].forEach((playerId) =>
          protectedPlayerIds.add(playerId)
        )
      );
      current.sessionPlayers
        .filter((sessionPlayer) => {
          const session = current.sessions.find((item) => item.id === sessionPlayer.sessionId);
          return session && !session.endedAt && sessionPlayer.status !== "LEFT_SESSION";
        })
        .forEach((sessionPlayer) => protectedPlayerIds.add(sessionPlayer.playerId));
      return withUndo(current, "Unused players deleted", {
        ...current,
        players: current.players.filter((player) => protectedPlayerIds.has(player.id))
      });
    });
  }

  function upsertTournament(
    current: AppData,
    tournament: Tournament
  ): AppData {
    const exists = current.tournaments.some((item) => item.id === tournament.id);
    return {
      ...current,
      tournaments: exists
        ? current.tournaments.map((item) =>
            item.id === tournament.id ? tournament : item
          )
        : [...current.tournaments, tournament]
    };
  }

  function updateTournament(
    tournamentId: string,
    updater: (tournament: Tournament, players: Player[]) => Tournament,
    undoLabel?: string
  ) {
    setData((current) => {
      const tournament = current.tournaments.find((item) => item.id === tournamentId);
      if (!tournament) return current;
      const nextTournament = updater(tournament, current.players);
      const next = upsertTournament(current, nextTournament);
      return undoLabel ? withUndo(current, undoLabel, next) : next;
    });
  }

  function createTournamentFromPreset() {
    const createdAt = nowIso();
    const tournamentId = uid("tournament");
    setData((current) => ({
      ...current,
      tournaments: [
        ...current.tournaments,
        createMiniTournament(current.players, createdAt, () => tournamentId)
      ]
    }));
    setSelectedTournamentId(tournamentId);
    setTournamentTab("overview");
    setView("tournament");
  }

  function randomizeTournament(tournamentId: string) {
    setTournamentRandomizing(true);
    window.navigator.vibrate?.(12);
    updateTournament(tournamentId, (tournament) =>
      randomizeTournamentMatchups(tournament)
    );
    window.setTimeout(() => setTournamentRandomizing(false), 420);
  }

  function beginTournament(tournamentId: string) {
    if (
      !window.confirm(
        "Start Tournament?\n\nThe match schedule will be locked once the tournament starts."
      )
    ) {
      return;
    }
    updateTournament(
      tournamentId,
      (tournament) => startTournamentService(tournament, nowIso()),
      "Tournament started"
    );
  }

  function startTournamentMatchAction(tournamentId: string, matchId: string) {
    updateTournament(
      tournamentId,
      (tournament) => startTournamentMatch(tournament, matchId, nowIso()),
      "Tournament match started"
    );
  }

  function recordTournamentWinner(
    tournamentId: string,
    matchId: string,
    winnerTeamId: string,
    team1Score?: number,
    team2Score?: number
  ) {
    const tournament = data.tournaments.find((item) => item.id === tournamentId);
    const match = tournament?.matches.find((item) => item.id === matchId);
    if (!tournament || !match) return;
    const completedAt = nowIso();
    const simulatedTournament = completeTournamentMatch(
      tournament,
      matchId,
      winnerTeamId,
      completedAt,
      team1Score,
      team2Score
    );
    const playoffParticipantsWillChange =
      match.stage === "ROUND_ROBIN" &&
      playoffParticipantIds(tournament).join("|") !==
        playoffParticipantIds(simulatedTournament).join("|");

    if (
      match.winnerTeamId &&
      (hasStartedDownstreamResult(tournament, match.code) ||
        playoffParticipantsWillChange) &&
      !window.confirm(
        match.stage === "ROUND_ROBIN"
          ? "Changing this result may change the teams that qualified for the semifinals.\n\nAffected playoff matches may need to be reset.\n\nContinue?"
          : "Changing this result will reset later matches affected by this result.\n\nContinue?"
      )
    ) {
      return;
    }

    updateTournament(
      tournamentId,
      (currentTournament) =>
        completeTournamentMatch(
          currentTournament,
          matchId,
          winnerTeamId,
          completedAt,
          team1Score,
          team2Score
        ),
      "Tournament result saved"
    );
    setFinishTournamentMatchId(undefined);
    setToast("Tournament result saved");
  }

  function undoTournamentResult(tournamentId: string, matchId: string) {
    updateTournament(
      tournamentId,
      (tournament) => resetTournamentMatchResult(tournament, matchId),
      "Tournament result undone"
    );
    setToast("Tournament result undone");
  }

  function resetTournament(tournamentId: string) {
    const tournament = data.tournaments.find((item) => item.id === tournamentId);
    if (!tournament) return;
    const message =
      tournament.status === "SETUP"
        ? "Reset matchups to the current team order?"
        : "Reset Tournament?\n\nAll tournament results and bracket progress will be removed.";
    if (!window.confirm(message)) return;
    updateTournament(
      tournamentId,
      (currentTournament) => resetTournamentProgress(currentTournament),
      "Tournament reset"
    );
    setTournamentTab("overview");
  }

  function updateTournamentName(tournamentId: string, name: string) {
    updateTournament(tournamentId, (tournament) =>
      tournament.status === "SETUP"
        ? { ...tournament, name }
        : tournament
    );
  }

  function updateTournamentRankSetting(tournamentId: string, enabled: boolean) {
    updateTournament(tournamentId, (tournament) => ({
      ...tournament,
      countResultsInRankings: enabled
    }));
  }

  function updateTournamentTeamName(
    tournamentId: string,
    teamId: string,
    slot: "player1" | "player2",
    name: string
  ) {
    updateTournament(tournamentId, (tournament, players) =>
      updateTournamentTeamParticipant(tournament, teamId, slot, name, players)
    );
  }

  function moveTournamentSetupTeam(
    tournamentId: string,
    bracket: TournamentBracket,
    teamId: string,
    direction: -1 | 1
  ) {
    updateTournament(tournamentId, (tournament) =>
      moveTournamentTeam(tournament, bracket, teamId, direction)
    );
  }

  function resolveTieDrawAction(
    tournamentId: string,
    bracket: TournamentBracket,
    drawGroupKey: string
  ) {
    if (
      !window.confirm(
        "These teams remain tied after all tournament tiebreakers.\n\nA random draw will determine final placement."
      )
    ) {
      return;
    }

    updateTournament(
      tournamentId,
      (tournament) => resolveTournamentTieDraw(tournament, bracket, drawGroupKey),
      "Tournament tie resolved"
    );
    setToast("Tournament tie resolved");
  }

  function renderTournamentHistoryList() {
    if (completedTournaments.length === 0) {
      return <p className="muted">Completed tournaments will show here.</p>;
    }

    return (
      <div className="tournament-history-list">
        {completedTournaments.map((tournament) => {
          const champion = tournamentTeamById(tournament, tournament.championTeamId);
          const championship = tournament.matches.find(
            (match) => match.stage === "CHAMPIONSHIP"
          );
          const runnerUpId =
            championship?.winnerTeamId === championship?.team1Id
              ? championship?.team2Id
              : championship?.team1Id;
          const runnerUp = tournamentTeamById(tournament, runnerUpId);
          const standings = calculateTournamentStandings(tournament);
          const semifinalists = tournament.matches
            .filter((match) => match.stage === "SEMIFINAL")
            .flatMap((match) => [match.team1Id, match.team2Id])
            .filter((teamId): teamId is string => Boolean(teamId))
            .map((teamId) => tournamentTeamById(tournament, teamId))
            .filter((team): team is TournamentTeam => Boolean(team));
          return (
            <article className="history-card tournament-history-card" key={tournament.id}>
              <strong>{tournament.name}</strong>
              <span>{formatShortDate(tournament.completedAt ?? tournament.createdAt)}</span>
              <small>Champion: {teamLabel(champion)}</small>
              <small>Runner-Up: {teamLabel(runnerUp)}</small>
              <small>Bracket A Winner: {teamLabel(tournamentTeamById(tournament, standings.A.qualifiers?.[0]))}</small>
              <small>Bracket B Winner: {teamLabel(tournamentTeamById(tournament, standings.B.qualifiers?.[0]))}</small>
              <small>
                Semifinalists: {semifinalists.map(teamLabel).join(", ") || "TBD"}
              </small>
              <button
                type="button"
                className="secondary compact"
                onClick={() => {
                  setSelectedTournamentId(tournament.id);
                  setTournamentTab("overview");
                }}
              >
                View Bracket &gt;
              </button>
            </article>
          );
        })}
      </div>
    );
  }

  function renderTournamentHome() {
    return (
      <div
        className={
          tournamentRandomizing
            ? "stack tournament-stack randomizing"
            : "stack tournament-stack"
        }
      >
        <section className="tournament-hero">
          <div>
            <p className="eyebrow">Tournament</p>
            <h1>Mini Tournament</h1>
            <p>8 Teams · 2 Groups · 15 Matches</p>
          </div>
          <Trophy size={44} aria-hidden="true" />
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Preset</p>
            <h2>Upcoming Mini Pickleball Tournament</h2>
          </div>
          <button className="primary full" type="button" onClick={createTournamentFromPreset}>
            <Trophy size={18} aria-hidden="true" />
            Use Mini Tournament Preset
          </button>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Tournament History</p>
            <h2>Saved Results</h2>
          </div>
          {renderTournamentHistoryList()}
        </section>
      </div>
    );
  }

  function renderStandingsTable(
    tournament: Tournament,
    standings: BracketStandingsResult
  ) {
    return (
      <div className="standings-wrap">
        <table className="standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Team</th>
              <th>GP</th>
              <th>W</th>
              <th>L</th>
              <th>PF</th>
              <th>PA</th>
              <th>+/-</th>
            </tr>
          </thead>
          <tbody>
            {standings.standings.map((standing) => (
              <TournamentStandingRow
                key={standing.teamId}
                tournament={tournament}
                standing={standing}
              />
            ))}
          </tbody>
        </table>
        {standings.unresolvedTieGroups.length > 0 && (
          <div className="tie-draw-list">
            {standings.unresolvedTieGroups.map((group) => (
              <button
                key={group.key}
                type="button"
                className="secondary compact"
                onClick={() =>
                  resolveTieDrawAction(tournament.id, standings.bracket, group.key)
                }
              >
                <Shuffle size={18} aria-hidden="true" />
                Resolve Tie
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  function renderTournamentBracket(tournament: Tournament, bracket: TournamentBracket) {
    const standings = calculateBracketStandings(tournament, bracket);
    const teams = bracket === "A" ? tournament.bracketA : tournament.bracketB;
    const nextMatch =
      standings.roundRobinMatches.find((match) => match.status === "PLAYING") ??
      [...standings.roundRobinMatches]
        .filter((match) => match.status === "READY")
        .sort((a, b) => {
          const aWarning = teamRestWarning(tournament, a) ? 1 : 0;
          const bWarning = teamRestWarning(tournament, b) ? 1 : 0;
          if (aWarning !== bWarning) return aWarning - bWarning;
          return (a.scheduledOrder ?? a.order) - (b.scheduledOrder ?? b.order);
        })[0];

    return (
      <div className="tournament-round-stack">
        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Bracket {bracket}</p>
            <h2>Round Robin</h2>
          </div>
          <div className="tournament-team-list">
            {teams.map((team, index) => (
              <span key={team.id}>
                <strong>{index + 1}</strong>
                {teamLabel(team)}
              </span>
            ))}
          </div>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Bracket {bracket}</p>
            <h2>Standings</h2>
          </div>
          {renderStandingsTable(tournament, standings)}
        </section>

        {nextMatch && tournament.status !== "COMPLETED" && (
          <section className="section-panel">
            <div className="section-heading">
              <p className="eyebrow">Recommended Next Match</p>
              <h2>
                Match {nextMatch.scheduledOrder ?? nextMatch.order} of{" "}
                {standings.totalMatches}
              </h2>
            </div>
            <TournamentMatchCard
              tournament={tournament}
              match={nextMatch}
              clock={clock}
              prominent
              restWarning={teamRestWarning(tournament, nextMatch)}
              onStart={() => startTournamentMatchAction(tournament.id, nextMatch.id)}
              onFinish={() => setFinishTournamentMatchId(nextMatch.id)}
              onUndo={() => undoTournamentResult(tournament.id, nextMatch.id)}
              onChangeResult={() => setFinishTournamentMatchId(nextMatch.id)}
            />
          </section>
        )}

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Matches</p>
            <h2>
              {standings.completedMatches} / {standings.totalMatches} Complete
            </h2>
          </div>
          <div className="tournament-match-list">
            {standings.roundRobinMatches.map((match) => (
              <TournamentMatchCard
                key={match.id}
                tournament={tournament}
                match={match}
                clock={clock}
                restWarning={teamRestWarning(tournament, match)}
                onStart={() => startTournamentMatchAction(tournament.id, match.id)}
                onFinish={() => setFinishTournamentMatchId(match.id)}
                onUndo={() => undoTournamentResult(tournament.id, match.id)}
                onChangeResult={() => setFinishTournamentMatchId(match.id)}
              />
            ))}
          </div>
        </section>
      </div>
    );
  }

  function renderTournamentFinals(tournament: Tournament) {
    const semifinals = tournament.matches
      .filter((match) => match.stage === "SEMIFINAL")
      .sort((a, b) => a.order - b.order);
    const championship = tournament.matches.find(
      (match) => match.stage === "CHAMPIONSHIP"
    );

    return (
      <div className="tournament-round-stack">
        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Crossover Semifinals</p>
            <h2>A1 vs B2 · B1 vs A2</h2>
          </div>
          <div className="tournament-match-list">
            {semifinals.map((match) => (
              <TournamentMatchCard
                key={match.id}
                tournament={tournament}
                match={match}
                clock={clock}
                helperText={
                  match.code === "SF1"
                    ? "Bracket A #1 vs Bracket B #2"
                    : "Bracket B #1 vs Bracket A #2"
                }
                onStart={() => startTournamentMatchAction(tournament.id, match.id)}
                onFinish={() => setFinishTournamentMatchId(match.id)}
                onUndo={() => undoTournamentResult(tournament.id, match.id)}
                onChangeResult={() => setFinishTournamentMatchId(match.id)}
              />
            ))}
          </div>
        </section>

        <div className="bracket-arrow" aria-hidden="true">
          ↓
        </div>

        {championship && (
          <section className="section-panel championship-panel">
            <div className="section-heading">
              <p className="eyebrow">Championship</p>
              <h2>
                {tournament.status === "COMPLETED" ? "Champion Crowned" : "Final Match"}
              </h2>
            </div>
            <TournamentMatchCard
              tournament={tournament}
              match={championship}
              clock={clock}
              prominent
              helperText="Semifinal 1 winner vs Semifinal 2 winner"
              onStart={() => startTournamentMatchAction(tournament.id, championship.id)}
              onFinish={() => setFinishTournamentMatchId(championship.id)}
              onUndo={() => undoTournamentResult(tournament.id, championship.id)}
              onChangeResult={() => setFinishTournamentMatchId(championship.id)}
            />
          </section>
        )}
      </div>
    );
  }

  function renderTournament() {
    const tournament = visibleTournament;
    if (!tournament) return renderTournamentHome();

    const progress = calculateTournamentProgress(tournament);
    const champion = tournamentTeamById(tournament, tournament.championTeamId);
    const standings = calculateTournamentStandings(tournament);
    const nextMatch = recommendedNextTournamentMatch(tournament);

    return (
      <div
        className={
          tournamentRandomizing
            ? "stack tournament-stack randomizing"
            : "stack tournament-stack"
        }
      >
        <section
          className={
            tournament.status === "COMPLETED"
              ? "tournament-hero complete"
              : "tournament-hero"
          }
        >
          <div>
            <p className="eyebrow">Mini Tournament</p>
            <h1>
              {tournament.status === "COMPLETED"
                ? "Tournament Champions"
                : tournament.name}
            </h1>
            {champion ? (
              <h2>{teamLabel(champion)}</h2>
            ) : (
              <p>8 Teams · 12 Group Matches · 3 Playoff Matches</p>
            )}
          </div>
          <span className="tournament-status-pill">{tournament.status}</span>
        </section>

        <div className="segmented" role="tablist" aria-label="Tournament view">
          {(["overview", "A", "B", "finals"] as const).map((tab) => (
            <button
              type="button"
              className={tournamentTab === tab ? "selected" : ""}
              onClick={() => setTournamentTab(tab)}
              key={tab}
            >
              {tab === "overview" ? "Overview" : tab === "finals" ? "Finals" : tab}
            </button>
          ))}
        </div>

        {selectedTournament?.status === "COMPLETED" && currentTournament && (
          <button
            type="button"
            className="secondary compact"
            onClick={() => {
              setSelectedTournamentId(currentTournament.id);
              setTournamentTab("overview");
            }}
          >
            Back to Current Tournament
          </button>
        )}

        {tournamentTab === "A" ? (
          <>
            {tournament.status === "SETUP" && (
              <TournamentSetupEditor
                tournament={tournament}
                bracket="A"
                onNameChange={(name) => updateTournamentName(tournament.id, name)}
                onRankSettingChange={(enabled) =>
                  updateTournamentRankSetting(tournament.id, enabled)
                }
                onTeamNameChange={(teamId, slot, name) =>
                  updateTournamentTeamName(tournament.id, teamId, slot, name)
                }
                onMoveTeam={(teamId, direction) =>
                  moveTournamentSetupTeam(tournament.id, "A", teamId, direction)
                }
              />
            )}
            {renderTournamentBracket(tournament, "A")}
          </>
        ) : tournamentTab === "B" ? (
          <>
            {tournament.status === "SETUP" && (
              <TournamentSetupEditor
                tournament={tournament}
                bracket="B"
                onNameChange={(name) => updateTournamentName(tournament.id, name)}
                onRankSettingChange={(enabled) =>
                  updateTournamentRankSetting(tournament.id, enabled)
                }
                onTeamNameChange={(teamId, slot, name) =>
                  updateTournamentTeamName(tournament.id, teamId, slot, name)
                }
                onMoveTeam={(teamId, direction) =>
                  moveTournamentSetupTeam(tournament.id, "B", teamId, direction)
                }
              />
            )}
            {renderTournamentBracket(tournament, "B")}
          </>
        ) : tournamentTab === "finals" ? (
          renderTournamentFinals(tournament)
        ) : (
          <>
            {tournament.status === "SETUP" && (
              <section
                className={
                  tournamentRandomizing
                    ? "section-panel tournament-setup randomizing"
                    : "section-panel tournament-setup"
                }
              >
                <div className="section-heading">
                  <p className="eyebrow">Setup</p>
                  <h2>Matchups</h2>
                </div>
                <label>
                  Tournament Name
                  <input
                    value={tournament.name}
                    onChange={(event) =>
                      updateTournamentName(tournament.id, event.target.value)
                    }
                  />
                </label>
                <label className="switch-row">
                  <span>Count Tournament Results in Player Rankings</span>
                  <input
                    type="checkbox"
                    checked={tournament.countResultsInRankings}
                    onChange={(event) =>
                      updateTournamentRankSetting(tournament.id, event.target.checked)
                    }
                  />
                </label>
                <div className="tournament-controls">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => randomizeTournament(tournament.id)}
                  >
                    <Shuffle size={18} aria-hidden="true" />
                    Randomize Match Order
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => beginTournament(tournament.id)}
                  >
                    <Play size={18} aria-hidden="true" />
                    Start Tournament
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => resetTournament(tournament.id)}
                  >
                    <RotateCcw size={18} aria-hidden="true" />
                    Reset Matchups
                  </button>
                </div>
              </section>
            )}

            {tournament.status === "SETUP" && (
              <>
                <section className="section-panel">
                  <div className="section-heading">
                    <p className="eyebrow">Schedule</p>
                    <h2>Round Robin Groups</h2>
                  </div>
                  <dl className="summary-grid">
                    <div>
                      <dt>Bracket A</dt>
                      <dd>{standings.A.totalMatches} matches</dd>
                    </div>
                    <div>
                      <dt>Bracket B</dt>
                      <dd>{standings.B.totalMatches} matches</dd>
                    </div>
                    <div>
                      <dt>Playoffs</dt>
                      <dd>3 matches</dd>
                    </div>
                    <div>
                      <dt>Total</dt>
                      <dd>{progress.totalMatches} matches</dd>
                    </div>
                  </dl>
                </section>
              </>
            )}

            <section className="section-panel">
              <div className="section-heading">
                <p className="eyebrow">Progress</p>
                <h2>
                  {progress.completedMatches} / {progress.totalMatches} Matches
                </h2>
              </div>
              <div className="progress-track" aria-label="Tournament progress">
                <span style={{ width: `${progress.percent}%` }} />
              </div>
              <dl className="summary-grid">
                <div>
                  <dt>Bracket A</dt>
                  <dd>
                    {progress.bracketACompleted} / {progress.bracketATotal}
                  </dd>
                </div>
                <div>
                  <dt>Bracket B</dt>
                  <dd>
                    {progress.bracketBCompleted} / {progress.bracketBTotal}
                  </dd>
                </div>
                <div>
                  <dt>Playoffs</dt>
                  <dd>
                    {progress.playoffCompleted} / {progress.playoffTotal}
                  </dd>
                </div>
                <div>
                  <dt>Championship</dt>
                  <dd>{progress.championshipStatus.replace("_", " ")}</dd>
                </div>
                <div>
                  <dt>Rankings</dt>
                  <dd>{tournament.countResultsInRankings ? "On" : "Off"}</dd>
                </div>
              </dl>
            </section>

            {nextMatch && tournament.status !== "COMPLETED" && (
              <section className="section-panel">
                <div className="section-heading">
                  <p className="eyebrow">Recommended Next Match</p>
                  <h2>{nextMatch.label}</h2>
                </div>
                <TournamentMatchCard
                  tournament={tournament}
                  match={nextMatch}
                  clock={clock}
                  prominent
                  restWarning={teamRestWarning(tournament, nextMatch)}
                  onStart={() => startTournamentMatchAction(tournament.id, nextMatch.id)}
                  onFinish={() => setFinishTournamentMatchId(nextMatch.id)}
                  onUndo={() => undoTournamentResult(tournament.id, nextMatch.id)}
                  onChangeResult={() => setFinishTournamentMatchId(nextMatch.id)}
                />
              </section>
            )}

            <section className="section-panel">
              <div className="section-heading">
                <p className="eyebrow">Group Stage</p>
                <h2>Qualifiers</h2>
              </div>
              <div className="qualifier-grid">
                <div>
                  <span>Bracket A #1</span>
                  <strong>{teamLabel(tournamentTeamById(tournament, standings.A.qualifiers?.[0]))}</strong>
                </div>
                <div>
                  <span>Bracket A #2</span>
                  <strong>{teamLabel(tournamentTeamById(tournament, standings.A.qualifiers?.[1]))}</strong>
                </div>
                <div>
                  <span>Bracket B #1</span>
                  <strong>{teamLabel(tournamentTeamById(tournament, standings.B.qualifiers?.[0]))}</strong>
                </div>
                <div>
                  <span>Bracket B #2</span>
                  <strong>{teamLabel(tournamentTeamById(tournament, standings.B.qualifiers?.[1]))}</strong>
                </div>
              </div>
            </section>

            {renderTournamentFinals(tournament)}

            <section className="section-panel">
              <div className="section-heading">
                <p className="eyebrow">Rules</p>
                <h2>Tiebreakers</h2>
              </div>
              <ol className="rules-list">
                <li>Wins</li>
                <li>Head-to-head when exactly two teams are tied</li>
                <li>Point differential</li>
                <li>Total points scored</li>
                <li>Saved random draw if still tied</li>
              </ol>
            </section>

            <section className="section-panel">
              <div className="section-heading">
                <p className="eyebrow">Tournament History</p>
                <h2>Saved Results</h2>
              </div>
              {renderTournamentHistoryList()}
            </section>

            {tournament.status !== "SETUP" && (
              <section className="section-panel">
                <div className="section-heading">
                  <p className="eyebrow">Controls</p>
                  <h2>Tournament</h2>
                </div>
                <div className="button-grid">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setTournamentTab("A")}
                  >
                    Bracket A
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setTournamentTab("B")}
                  >
                    Bracket B
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setTournamentTab("finals")}
                  >
                    Finals
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => resetTournament(tournament.id)}
                  >
                    Reset Tournament
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    );
  }

  function renderCourts() {
    if (!activeSession) return null;
    const availableEmptyCourts = currentCourts.filter((court) => !court.activeMatchId);
    const waitingCount = currentSessionPlayers.filter(
      (sessionPlayer) => sessionPlayer.status === "WAITING"
    ).length;
    const activePlayerCount = currentSessionPlayers.filter(
      (sessionPlayer) => sessionPlayer.status !== "LEFT_SESSION"
    ).length;
    const playingCount = currentSessionPlayers.filter(
      (sessionPlayer) => sessionPlayer.status === "PLAYING"
    ).length;
    const restingCount = currentSessionPlayers.filter(
      (sessionPlayer) =>
        sessionPlayer.status === "PAUSED" || sessionPlayer.status === "RESTING"
    ).length;
    const waitingPreview = waitingPlayersOrdered
      .map((sessionPlayer, index) => ({ sessionPlayer, position: index + 1 }))
      .filter(({ sessionPlayer }) => !upNextPlayerIdSet.has(sessionPlayer.playerId))
      .slice(0, 5);
    const upNextLongestWait = upNextSelected.reduce(
      (longest, selected) =>
        Math.max(
          longest,
          millisecondsBetween(selected.sessionPlayer.queueJoinedAt, clock)
        ),
      0
    );

    return (
      <div className="courts-stack">
        <section className="session-strip">
          <div>
            <p className="eyebrow">Active session</p>
            <h1>{activeSession.name}</h1>
            <div className="session-metrics" aria-label="Session summary">
              <span>
                {activePlayerCount} Player{activePlayerCount === 1 ? "" : "s"}
              </span>
              <span>
                {currentCourts.length} Court{currentCourts.length === 1 ? "" : "s"}
              </span>
              <span>{queueModeLabels[activeSession.queueMode]}</span>
            </div>
            <div className="session-metrics secondary" aria-label="Player status summary">
              <span>{playingCount} Playing</span>
              <span>{waitingCount} Waiting</span>
              <span>{restingCount} Resting</span>
            </div>
            <p className="legacy-session-summary" aria-hidden="true">
              {currentCourts.length} court{currentCourts.length === 1 ? "" : "s"} ·{" "}
              {queueModeLabels[activeSession.queueMode]}
            </p>
          </div>
          {previewAllocations.length > 0 && (
            <button
              className="primary compact"
              type="button"
              onClick={() => startMatches(undefined, upNextTeam, upNextPreferredPlayerIds)}
            >
              <Play size={18} aria-hidden="true" />
              Start {previewAllocations.length}
            </button>
          )}
        </section>

        <section className="court-grid">
          {currentCourts.map((court) => {
            const match = court.activeMatchId
              ? data.matches.find((item) => item.id === court.activeMatchId)
              : undefined;
            const allocation = previewAllocations.find(
              (item) => item.court.id === court.id
            );
            const allocationPlayerIds =
              allocation?.selectedPlayers.map(
                (selected) => selected.sessionPlayer.playerId
              ) ?? [];
            const allocationPlayerTuple = isFourPlayers(allocationPlayerIds)
              ? allocationPlayerIds
              : undefined;
            const preview =
              upNextTeam &&
              allocationPlayerTuple &&
              samePlayers(allocationPlayerIds, upNextPlayerIds)
                ? upNextTeam
                : previewTeamsByCourtId[court.id];
            const elapsedMs = match ? millisecondsBetween(match.startedAt, clock) : 0;
            return (
              <article className="court-card" key={court.id}>
                <header className="court-header">
                  <div>
                    <p className="eyebrow">Court {court.courtNumber}</p>
                    <h2>{match ? "Playing" : preview ? "Ready" : "Open"}</h2>
                  </div>
                  {match ? (
                    <span className="match-timer" aria-label="Match time">
                      <Timer size={17} aria-hidden="true" />
                      {formatMatchTimer(elapsedMs)}
                    </span>
                  ) : preview ? (
                    <button
                      className="primary compact"
                      type="button"
                      onClick={() => startMatches([court.id], preview, allocationPlayerTuple)}
                    >
                      <Play size={18} aria-hidden="true" />
                      Start Match
                    </button>
                  ) : (
                    <span className="court-open-pill">Ready</span>
                  )}
                </header>

                {match ? (
                  <MatchCard
                    match={match}
                    playerById={playerById}
                    emptyCourts={availableEmptyCourts}
                    onFinish={() => setFinishMatchId(match.id)}
                    onCycleTeams={() => cycleTeams(match.id)}
                    onCancel={() => cancelMatch(match.id)}
                    onReplace={() => setReplaceMatchId(match.id)}
                    onMove={(courtId) => moveMatch(match.id, courtId)}
                  />
                ) : preview ? (
                  <TeamPreview preview={preview} playerById={playerById} variant="court" />
                ) : (
                  <div className="court-empty-state">
                    <p>
                      {waitingCount < 4
                        ? `Waiting for ${4 - waitingCount} more player${
                            4 - waitingCount === 1 ? "" : "s"
                          }`
                        : "Ready when the next court opens"}
                    </p>
                    <button type="button" className="secondary" onClick={() => setAddPlayerOpen(true)}>
                      <Plus size={18} aria-hidden="true" />
                      Player
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </section>

        <section className="up-next-panel">
          <div className="section-heading inline">
            <p className="eyebrow">Up Next</p>
          </div>
          {upNextTeam ? (
            <div className="up-next-card">
              <TeamPreview preview={upNextTeam} playerById={playerById} variant="up-next" />
              <div className="up-next-meta">
                <span>Longest wait: {compactDuration(upNextLongestWait)}</span>
                <span>
                  {upNextSelected
                    .map((selected) => {
                      const player = playerById[selected.sessionPlayer.playerId];
                      return `${displayName(player)} ${compactDuration(
                        millisecondsBetween(selected.sessionPlayer.queueJoinedAt, clock)
                      )} / ${selected.sessionPlayer.gamesPlayed} games`;
                    })
                    .join("  ")}
                </span>
              </div>
              <div className="up-next-actions">
                <button
                  className="secondary compact"
                  type="button"
                  onClick={() => {
                    setManualUpNextPlayerIds(undefined);
                    setUpNextPlayerShuffleOffset((current) => current + 1);
                  }}
                  disabled={upNextPlayerGroups.length < 2}
                >
                  <Users size={18} aria-hidden="true" />
                  Shuffle Players
                </button>
                <button
                  className="secondary compact"
                  type="button"
                  onClick={() => setReplaceUpNextOpen(true)}
                  disabled={!upNextPreferredPlayerIds || waitingPlayersOrdered.length <= 4}
                >
                  <UserPlus size={18} aria-hidden="true" />
                  Replace
                </button>
                <button
                  className="secondary compact"
                  type="button"
                  onClick={() => setUpNextTeamShuffleOffset((current) => current + 1)}
                  disabled={upNextTeamOptions.length < 2}
                >
                  <Shuffle size={18} aria-hidden="true" />
                  Shuffle Teams
                </button>
              </div>
            </div>
          ) : (
            <div className="up-next-card empty">
              <h2>
                Waiting for {Math.max(0, 4 - waitingCount)} more player
                {Math.max(0, 4 - waitingCount) === 1 ? "" : "s"}
              </h2>
              <p>
                {waitingCount} player{waitingCount === 1 ? "" : "s"} currently waiting
              </p>
              <button type="button" className="secondary compact" onClick={() => setAddPlayerOpen(true)}>
                <Plus size={18} aria-hidden="true" />
                Add Player
              </button>
            </div>
          )}
        </section>

        <section className="waiting-preview-panel">
          <div className="section-heading inline">
            <p className="eyebrow">Waiting</p>
            <button type="button" className="link-button" onClick={() => setView("queue")}>
              View All &gt;
            </button>
          </div>
          {waitingPreview.length > 0 ? (
            <div className="waiting-preview-list">
              {waitingPreview.map(({ sessionPlayer, position }) => {
                const player = playerById[sessionPlayer.playerId];
                return (
                  <button
                    type="button"
                    className="waiting-preview-row"
                    key={sessionPlayer.playerId}
                    onClick={() => setView("queue")}
                  >
                    <span className="waiting-position">{position}</span>
                    <strong>{displayName(player)}</strong>
                    <span>
                      {compactDuration(millisecondsBetween(sessionPlayer.queueJoinedAt, clock))}
                    </span>
                    <span>{sessionPlayer.gamesPlayed} games</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="muted">
              {waitingCount === 0
                ? "No one is waiting yet."
                : "Everyone waiting is currently in Up Next."}
            </p>
          )}
        </section>
      </div>
    );
  }

  function renderQueue() {
    if (!activeSession) return null;
    const waiting = currentSessionPlayers
      .filter((sessionPlayer) => sessionPlayer.status === "WAITING")
      .sort((a, b) => a.queueOrder - b.queueOrder);
    const selected = selectNextPlayers(
      currentSessionPlayers,
      clock,
      activeSession.queueMode,
      queueConfigFor(data.settings),
      Math.min(4, waiting.length)
    );
    const selectedIds = new Set(selected.map((item) => item.sessionPlayer.playerId));

    return (
      <div className="stack">
        <section className="section-panel">
          <div className="section-heading inline">
            <div>
              <p className="eyebrow">Waiting Queue</p>
              <h1>{waiting.length} waiting</h1>
            </div>
            <button className="primary compact" type="button" onClick={() => setAddPlayerOpen(true)}>
              <Plus size={18} aria-hidden="true" />
              Player
            </button>
          </div>
          {activeSession.manualQueueOverrideAt && (
            <p className="notice">Manual order active. Fair scoring continues from this order.</p>
          )}
          {waiting.length === 0 ? (
            <div className="empty-state">
              <h2>No one is waiting</h2>
              <p>Add players to start the next game.</p>
            </div>
          ) : (
            <ol className="queue-list">
              {waiting.map((sessionPlayer, index) => {
                const player = playerById[sessionPlayer.playerId];
                const priority = selected.find(
                  (item) => item.sessionPlayer.playerId === sessionPlayer.playerId
                )?.priority;
                return (
                  <li
                    className={selectedIds.has(sessionPlayer.playerId) ? "queue-card next" : "queue-card"}
                    key={sessionPlayer.playerId}
                  >
                    <span className="queue-position">{index + 1}</span>
                    <Avatar player={player} />
                    <div className="queue-main">
                      <button
                        type="button"
                        className="name-button"
                        onClick={() => setProfilePlayerId(sessionPlayer.playerId)}
                      >
                        {displayName(player)}
                      </button>
                      <p>
                        Waiting{" "}
                        {formatDuration(millisecondsBetween(sessionPlayer.queueJoinedAt, clock))} ·
                        Games {sessionPlayer.gamesPlayed}
                      </p>
                      <p>
                        Sat out {sessionPlayer.gamesSatOut} ·{" "}
                        {priority ? priority.explanation.join(" · ") : "Queued by manual order"}
                      </p>
                    </div>
                    <div className="row-actions">
                      <button
                        className="icon-button"
                        type="button"
                        onClick={() => reorderPlayer(sessionPlayer.playerId, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${displayName(player)} up`}
                        title="Move up"
                      >
                        <ArrowUp size={18} aria-hidden="true" />
                      </button>
                      <button
                        className="icon-button"
                        type="button"
                        onClick={() => reorderPlayer(sessionPlayer.playerId, 1)}
                        disabled={index === waiting.length - 1}
                        aria-label={`Move ${displayName(player)} down`}
                        title="Move down"
                      >
                        <ArrowDown size={18} aria-hidden="true" />
                      </button>
                      <button
                        className="icon-button"
                        type="button"
                        onClick={() => setPlayerStatus(sessionPlayer.playerId, "PAUSED")}
                        aria-label={`Pause ${displayName(player)}`}
                        title="Pause"
                      >
                        <Pause size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    );
  }

  function renderPlayers() {
    if (!activeSession) return null;
    const sortedPlayers = [...data.players].sort((a, b) => a.name.localeCompare(b.name));

    return (
      <div className="stack">
        <section className="section-panel">
          <div className="section-heading inline">
            <div>
              <p className="eyebrow">Players</p>
              <h1>{data.players.length} saved</h1>
            </div>
            <button className="primary compact" type="button" onClick={() => setAddPlayerOpen(true)}>
              <Plus size={18} aria-hidden="true" />
              Player
            </button>
          </div>
          {sortedPlayers.length === 0 ? (
            <div className="empty-state">
              <h2>No saved players yet</h2>
              <p>Add the first player and they will be saved for future sessions.</p>
            </div>
          ) : (
            <div className="player-grid">
              {sortedPlayers.map((player) => {
                const sessionPlayer = currentSessionPlayers.find(
                  (item) => item.playerId === player.id
                );
                const allTimeStats = allTimeStatsByPlayerId[player.id] ?? calculatePlayerStats(player.id, [], data.settings.minimumRankedGames);
                const todayStats = sessionStatsByPlayerId[player.id] ?? calculatePlayerStats(player.id, [], data.settings.minimumRankedGames);
                return (
                  <article className="player-card" key={player.id}>
                    <button
                      type="button"
                      className="player-card-main"
                      onClick={() => setProfilePlayerId(player.id)}
                    >
                      <Avatar player={player} size="lg" />
                      <div>
                        <h2>{displayName(player)}</h2>
                        <p>{sessionPlayer?.status.replace("_", " ") ?? "Saved"}</p>
                      </div>
                    </button>
                    <dl className="stat-grid">
                      <div>
                        <dt>Games</dt>
                        <dd>{allTimeStats.gamesPlayed}</dd>
                      </div>
                      <div>
                        <dt>Record</dt>
                        <dd>{recordText(allTimeStats)}</dd>
                      </div>
                      <div>
                        <dt>W-L</dt>
                        <dd>{signedDiff(allTimeStats.winLossDifference)}</dd>
                      </div>
                      <div>
                        <dt>Win Rate</dt>
                        <dd>{formatPercent(allTimeStats.winPercentage)}</dd>
                      </div>
                    </dl>
                    <div className="today-row">
                      <span>Today</span>
                      <strong>
                        {todayStats.gamesPlayed} games · {recordText(todayStats)}
                      </strong>
                    </div>
                    <div className="card-actions">
                      {!sessionPlayer || sessionPlayer.status === "LEFT_SESSION" ? (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => addPlayerToSession({ existingPlayerId: player.id })}
                        >
                          <UserPlus size={18} aria-hidden="true" />
                          Add
                        </button>
                      ) : sessionPlayer.status === "PAUSED" ? (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setPlayerStatus(player.id, "WAITING")}
                        >
                          <Play size={18} aria-hidden="true" />
                          Return
                        </button>
                      ) : sessionPlayer.status !== "PLAYING" ? (
                        <>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => setPlayerStatus(player.id, "PAUSED")}
                          >
                            <Pause size={18} aria-hidden="true" />
                            Pause
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => setPlayerStatus(player.id, "LEFT_SESSION")}
                          >
                            <UserMinus size={18} aria-hidden="true" />
                            Leave
                          </button>
                        </>
                      ) : (
                        <span className="pill">On court</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  function renderRankings() {
    const entries = rankingScope === "session" ? sessionLeaderboard : allTimeLeaderboard;
    const visibleEntries = entries.filter(
      (entry) =>
        rankingScope === "allTime" ||
        sessionPlayerIds.has(entry.player.id) ||
        entry.stats.gamesPlayed > 0
    );

    return (
      <div className="stack">
        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Rankings</p>
            <h1>Leaderboard</h1>
          </div>
          <div className="segmented" role="tablist" aria-label="Ranking scope">
            <button
              type="button"
              className={rankingScope === "session" ? "selected" : ""}
              onClick={() => setRankingScope("session")}
            >
              Session
            </button>
            <button
              type="button"
              className={rankingScope === "allTime" ? "selected" : ""}
              onClick={() => setRankingScope("allTime")}
            >
              All Time
            </button>
          </div>
          <p className="notice">
            Minimum ranked games: {data.settings.minimumRankedGames}. Rankings never affect queue priority.
          </p>
          {visibleEntries.length === 0 ? (
            <div className="empty-state">
              <h2>No ranking data yet</h2>
              <p>Record winners after matches to fill the leaderboard.</p>
            </div>
          ) : (
            <div className="ranking-list">
              {visibleEntries.map((entry) => (
                <button
                  type="button"
                  className={entry.stats.isRanked ? "ranking-card" : "ranking-card unranked"}
                  key={entry.player.id}
                  onClick={() => setProfilePlayerId(entry.player.id)}
                >
                  <span className="rank-mark">{rankBadge(entry.stats.rank)}</span>
                  <Avatar player={entry.player} />
                  <span className="ranking-main">
                    <strong>{displayName(entry.player)}</strong>
                    <span>
                      {recordText(entry.stats)} · {entry.stats.gamesPlayed} games
                    </span>
                    {!entry.stats.isRanked && (
                      <span>
                        Unranked - {entry.stats.gamesNeededForRank} more ranked game
                        {entry.stats.gamesNeededForRank === 1 ? "" : "s"}
                      </span>
                    )}
                  </span>
                  <span className="ranking-rate">
                    <strong>{formatPercent(entry.stats.winPercentage)}</strong>
                    <span>{signedDiff(entry.stats.winLossDifference)} W-L</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  function renderMore() {
    if (!activeSession) return null;
    const sessionDuration = millisecondsBetween(activeSession.startedAt, clock);
    const averageWait =
      currentSessionPlayers.length > 0
        ? currentSessionPlayers.reduce(
            (sum, sessionPlayer) => sum + sessionPlayer.totalWaitingMilliseconds,
            0
          ) / Math.max(1, currentSessionPlayers.reduce((sum, item) => sum + item.gamesPlayed, 0))
        : 0;
    const averageMatch =
      completedCurrentMatches.reduce(
        (sum, match) => sum + (match.durationMilliseconds ?? 0),
        0
      ) / Math.max(1, completedCurrentMatches.length);
    const mostGames = [...currentSessionPlayers].sort(
      (a, b) => b.gamesPlayed - a.gamesPlayed
    )[0];

    return (
      <div className="stack">
        <section className="section-panel">
          <div className="section-heading inline">
            <div>
              <p className="eyebrow">Session Summary</p>
              <h1>{activeSession.name}</h1>
            </div>
            <div className="summary-actions">
              {data.lastUndoSnapshot && (
                <button type="button" className="secondary compact" onClick={undoLast}>
                  <RotateCcw size={18} aria-hidden="true" />
                  Undo Last
                </button>
              )}
              <button type="button" className="danger compact" onClick={endSession}>
                End
              </button>
            </div>
          </div>
          <dl className="summary-grid">
            <div>
              <dt>Duration</dt>
              <dd>{formatDuration(sessionDuration)}</dd>
            </div>
            <div>
              <dt>Matches</dt>
              <dd>{completedCurrentMatches.length}</dd>
            </div>
            <div>
              <dt>Players</dt>
              <dd>{currentSessionPlayers.filter((item) => item.status !== "LEFT_SESSION").length}</dd>
            </div>
            <div>
              <dt>Avg Wait</dt>
              <dd>{formatDuration(averageWait)}</dd>
            </div>
            <div>
              <dt>Avg Match</dt>
              <dd>{formatDuration(averageMatch)}</dd>
            </div>
            <div>
              <dt>Most Games</dt>
              <dd>{mostGames ? `${displayName(playerById[mostGames.playerId])} (${mostGames.gamesPlayed})` : "-"}</dd>
            </div>
          </dl>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Directory</p>
            <h2>Players</h2>
          </div>
          <button type="button" className="secondary full" onClick={() => setView("players")}>
            <Users size={18} aria-hidden="true" />
            Player Directory
          </button>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Settings</p>
            <h2>Rotation and Stats</h2>
          </div>
          <div className="settings-list">
            <label>
              Queue Mode
              <select
                value={activeSession.queueMode}
                onChange={(event) => updateSessionMode(event.target.value as QueueMode)}
              >
                {Object.entries(queueModeLabels).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Minimum Ranked Games
              <input
                type="number"
                min={1}
                max={50}
                value={data.settings.minimumRankedGames}
                onChange={(event) =>
                  updateSettings({
                    minimumRankedGames: Math.max(1, Number(event.target.value))
                  })
                }
              />
            </label>
            <label>
              Minimum Rest Minutes
              <input
                type="number"
                min={0}
                max={30}
                value={data.settings.minimumRestMinutes}
                onChange={(event) =>
                  updateSettings({
                    minimumRestMinutes: Math.max(0, Number(event.target.value))
                  })
                }
              />
            </label>
            <label>
              Theme
              <select
                value={data.settings.theme}
                onChange={(event) =>
                  updateSettings({ theme: event.target.value as Settings["theme"] })
                }
              >
                <option value="system">Follow System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <label className="switch-row">
              <span>Record winners by default</span>
              <input
                type="checkbox"
                checked={data.settings.recordWinners}
                onChange={(event) => updateSettings({ recordWinners: event.target.checked })}
              />
            </label>
            <label className="switch-row">
              <span>Skill balancing</span>
              <input
                type="checkbox"
                checked={data.settings.skillBalancing}
                onChange={(event) => updateSettings({ skillBalancing: event.target.checked })}
              />
            </label>
          </div>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Match History</p>
            <h2>Recent Matches</h2>
          </div>
          {completedCurrentMatches.length === 0 ? (
            <p className="muted">Finished matches will show here.</p>
          ) : (
            <div className="history-list">
              {[...completedCurrentMatches].reverse().slice(0, 20).map((match) => (
                <article className="history-card" key={match.id}>
                  <strong>Court {match.courtNumber}</strong>
                  <span>
                    {displayName(playerById[match.teamA[0]])} +{" "}
                    {displayName(playerById[match.teamA[1]])} vs{" "}
                    {displayName(playerById[match.teamB[0]])} +{" "}
                    {displayName(playerById[match.teamB[1]])}
                  </span>
                  <small>
                    {formatDuration(match.durationMilliseconds ?? 0)} · Winner:{" "}
                    {match.winner
                      ? match.winner === "TEAM_A"
                        ? `${displayName(playerById[match.teamA[0]])} + ${displayName(playerById[match.teamA[1]])}`
                        : `${displayName(playerById[match.teamB[0]])} + ${displayName(playerById[match.teamB[1]])}`
                      : "Not tracked"}
                  </small>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Backup</p>
            <h2>Local Data</h2>
          </div>
          <div className="button-grid">
            <button type="button" className="secondary" onClick={exportBackup}>
              <Download size={18} aria-hidden="true" />
              Backup
            </button>
            <label className="file-button">
              <Upload size={18} aria-hidden="true" />
              Restore
              <input type="file" accept="application/json" onChange={restoreBackup} />
            </label>
            <button type="button" className="secondary" onClick={() => exportCurrentSession("json")}>
              <Download size={18} aria-hidden="true" />
              Session JSON
            </button>
            <button type="button" className="secondary" onClick={() => exportCurrentSession("csv")}>
              <Download size={18} aria-hidden="true" />
              Session CSV
            </button>
          </div>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Demo</p>
            <h2>Development Seeds</h2>
          </div>
          <div className="button-grid">
            <button type="button" className="secondary" onClick={() => loadDemo(8, 1)}>
              8 Players
            </button>
            <button type="button" className="secondary" onClick={() => loadDemo(12, 2)}>
              12 Players
            </button>
            <button type="button" className="secondary" onClick={() => loadDemo(16, 2)}>
              16 Players
            </button>
          </div>
        </section>

        <section className="section-panel">
          <div className="section-heading">
            <p className="eyebrow">Data Management</p>
            <h2>Reset Options</h2>
          </div>
          <div className="button-grid">
            <button type="button" className="danger" onClick={() => resetData("current")}>
              Clear Current
            </button>
            <button type="button" className="danger" onClick={() => resetData("completed")}>
              Delete Completed
            </button>
            <button type="button" className="danger" onClick={() => resetData("unusedPlayers")}>
              Delete Saved
            </button>
            <button type="button" className="danger" onClick={() => resetData("all")}>
              Reset All
            </button>
          </div>
        </section>

        <section className="about-panel">
          <strong>{appConfig.appName}</strong>
          <span>{appConfig.subtitle}</span>
          <span>All data stays on this device unless you export it.</span>
        </section>
      </div>
    );
  }

  if (!ready) {
    return (
      <main className="loading-screen">
        <div className="brand-ball" aria-hidden="true" />
        <h1>{appConfig.appName}</h1>
        <p>Loading your queue...</p>
      </main>
    );
  }

  if (!activeSession && view !== "tournament") {
    return (
      <SetupScreen
        savedPlayers={data.players}
        onCreate={createSession}
        onLoadDemo={loadDemo}
        onOpenTournament={() => setView("tournament")}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">{appConfig.appName}</p>
          <h1>{view === "courts" ? "Courts" : view[0].toUpperCase() + view.slice(1)}</h1>
        </div>
        <div className="top-actions">
          {activeSession && (
            <button className="primary compact" type="button" onClick={() => setAddPlayerOpen(true)}>
              <Plus size={18} aria-hidden="true" />
              Player
            </button>
          )}
        </div>
      </header>

      <main className="content">
        {view === "courts" && renderCourts()}
        {view === "queue" && renderQueue()}
        {view === "tournament" && renderTournament()}
        {view === "players" && renderPlayers()}
        {view === "rankings" && renderRankings()}
        {view === "more" && renderMore()}
      </main>

      <BottomNav active={view} onChange={setView} />

      {addPlayerOpen && (
        <AddPlayerModal
          savedPlayers={data.players.filter((player) => !sessionPlayerIds.has(player.id))}
          onClose={() => setAddPlayerOpen(false)}
          onAdd={(input, keepOpen) => addPlayerToSession(input, keepOpen)}
        />
      )}

      {finishMatch && (
        <FinishMatchModal
          match={finishMatch}
          playerById={playerById}
          onClose={() => setFinishMatchId(undefined)}
          onFinish={completeMatch}
        />
      )}

      {profilePlayer && (
        <PlayerProfileModal
          player={profilePlayer}
          allTimeStats={
            allTimeStatsByPlayerId[profilePlayer.id] ??
            calculatePlayerStats(profilePlayer.id, [], data.settings.minimumRankedGames)
          }
          sessionStats={
            sessionStatsByPlayerId[profilePlayer.id] ??
            calculatePlayerStats(profilePlayer.id, [], data.settings.minimumRankedGames)
          }
          playerById={playerById}
          onClose={() => setProfilePlayerId(undefined)}
        />
      )}

      {replaceMatch && (
        <ReplacePlayerModal
          match={replaceMatch}
          playerById={playerById}
          waitingPlayers={currentSessionPlayers.filter(
            (sessionPlayer) => sessionPlayer.status === "WAITING"
          )}
          onClose={() => setReplaceMatchId(undefined)}
          onReplace={replacePlayer}
        />
      )}

      {replaceUpNextOpen && upNextPreferredPlayerIds && (
        <ReplaceUpNextPlayerModal
          selectedPlayers={upNextSelected}
          playerById={playerById}
          waitingPlayers={waitingPlayersOrdered}
          onClose={() => setReplaceUpNextOpen(false)}
          onReplace={replaceUpNextPlayer}
        />
      )}

      {finishTournamentMatch && visibleTournament && (
        <TournamentWinnerModal
          tournament={visibleTournament}
          match={finishTournamentMatch}
          onClose={() => setFinishTournamentMatchId(undefined)}
          onWinner={(winnerTeamId) =>
            recordTournamentWinner(
              visibleTournament.id,
              finishTournamentMatch.id,
              winnerTeamId
            )
          }
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          {data.lastUndoSnapshot && (
            <button type="button" onClick={undoLast}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface SetupScreenProps {
  savedPlayers: Player[];
  onCreate: (
    name: string,
    courtCount: number,
    queueMode: QueueMode,
    playerNames: string[],
    existingPlayerIds?: string[]
  ) => void;
  onLoadDemo: (count: number, courtCount: number) => void;
  onOpenTournament: () => void;
}

function SetupScreen({
  savedPlayers,
  onCreate,
  onLoadDemo,
  onOpenTournament
}: SetupScreenProps) {
  const [started, setStarted] = useState(false);
  const [name, setName] = useState("Pickleball Session");
  const [courtCount, setCourtCount] = useState(1);
  const [queueMode, setQueueMode] = useState<QueueMode>("FAIR_ROTATION");
  const [playersText, setPlayersText] = useState("");
  const [selectedSaved, setSelectedSaved] = useState<string[]>([]);
  const savedPlayerIds = savedPlayers.map((player) => player.id);
  const allSavedSelected =
    savedPlayerIds.length > 0 &&
    savedPlayerIds.every((playerId) => selectedSaved.includes(playerId));

  function toggleSavedPlayer(playerId: string, checked: boolean): void {
    setSelectedSaved((current) =>
      checked
        ? [...new Set([...current, playerId])]
        : current.filter((id) => id !== playerId)
    );
  }

  function toggleAllSavedPlayers(checked: boolean): void {
    setSelectedSaved(checked ? savedPlayerIds : []);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onCreate(
      name,
      courtCount,
      queueMode,
      playersText.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
      selectedSaved
    );
  }

  return (
    <main className="setup-screen">
      <section className="welcome-band">
        <div className="brand-lockup">
          <div className="brand-ball" aria-hidden="true" />
          <p className="eyebrow">Offline PWA</p>
          <h1>{appConfig.appName}</h1>
          <p>{appConfig.subtitle}</p>
        </div>
        {!started ? (
          <div className="welcome-actions">
            <button className="primary hero-action" type="button" onClick={() => setStarted(true)}>
              Start Playing
            </button>
            <button className="secondary" type="button" onClick={() => onLoadDemo(12, 2)}>
              Load 12 Player Demo
            </button>
            <button className="secondary" type="button" onClick={onOpenTournament}>
              <Trophy size={18} aria-hidden="true" />
              Tournament
            </button>
          </div>
        ) : (
          <form className="setup-form" onSubmit={submit}>
            <label>
              Session Name
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label>
              Number of Courts
              <div className="court-pills">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => (
                  <button
                    type="button"
                    className={courtCount === count ? "selected" : ""}
                    key={count}
                    onClick={() => setCourtCount(count)}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </label>
            <label>
              Queue Mode
              <select value={queueMode} onChange={(event) => setQueueMode(event.target.value as QueueMode)}>
                {Object.entries(queueModeLabels).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {savedPlayers.length > 0 && (
              <fieldset>
                <legend>Select Players</legend>
                <label className="check-card select-all-card">
                  <input
                    type="checkbox"
                    checked={allSavedSelected}
                    onChange={(event) => toggleAllSavedPlayers(event.target.checked)}
                  />
                  <Users size={18} aria-hidden="true" />
                  Select All
                </label>
                <div className="saved-player-grid">
                  {savedPlayers.map((player) => (
                    <label className="check-card" key={player.id}>
                      <input
                        type="checkbox"
                        checked={selectedSaved.includes(player.id)}
                        onChange={(event) =>
                          toggleSavedPlayer(player.id, event.target.checked)
                        }
                      />
                      <Avatar player={player} size="sm" />
                      {displayName(player)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label>
              Add Players
              <textarea
                placeholder="Jumar, Mark, Mike, Anna"
                value={playersText}
                onChange={(event) => setPlayersText(event.target.value)}
              />
            </label>
            <button className="primary hero-action" type="submit">
              Start Session
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

interface AddPlayerModalProps {
  savedPlayers: Player[];
  onClose: () => void;
  onAdd: (
    input: { name?: string; nickname?: string; skillRating?: number; existingPlayerId?: string },
    keepOpen?: boolean
  ) => void;
}

function AddPlayerModal({ savedPlayers, onClose, onAdd }: AddPlayerModalProps) {
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [skillRating, setSkillRating] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsedSkill = skillRating ? Number(skillRating) : undefined;
    onAdd(
      {
        name,
        nickname,
        skillRating:
          parsedSkill !== undefined && Number.isFinite(parsedSkill)
            ? Math.min(5, Math.max(1, parsedSkill))
            : undefined
      },
      true
    );
    setName("");
    setNickname("");
    setSkillRating("");
  }

  return (
    <Modal title="+ Player" onClose={onClose}>
      <form className="sheet-form" onSubmit={submit}>
        <label>
          Player Name
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>
        <div className="two-fields">
          <label>
            Nickname
            <input value={nickname} onChange={(event) => setNickname(event.target.value)} />
          </label>
          <label>
            Skill
            <input
              type="number"
              min={1}
              max={5}
              step={0.5}
              value={skillRating}
              onChange={(event) => setSkillRating(event.target.value)}
            />
          </label>
        </div>
        <button className="primary" type="submit">
          <UserPlus size={18} aria-hidden="true" />
          Add to Queue
        </button>
      </form>

      {savedPlayers.length > 0 && (
        <div className="saved-picker">
          <h3>Saved Players</h3>
          <div className="saved-player-grid">
            {savedPlayers.map((player) => (
              <button
                type="button"
                className="saved-player-button"
                key={player.id}
                onClick={() => onAdd({ existingPlayerId: player.id }, true)}
              >
                <Avatar player={player} size="sm" />
                <span>{displayName(player)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

interface MatchCardProps {
  match: Match;
  playerById: Record<string, Player>;
  emptyCourts: Court[];
  onFinish: () => void;
  onCycleTeams: () => void;
  onCancel: () => void;
  onReplace: () => void;
  onMove: (courtId: string) => void;
}

function MatchCard({
  match,
  playerById,
  emptyCourts,
  onFinish,
  onCycleTeams,
  onCancel,
  onReplace,
  onMove
}: MatchCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="match-card">
      <div className="teams">
        <TeamLine playerIds={match.teamA} playerById={playerById} label="Team A" />
        <span className="versus">VS</span>
        <TeamLine playerIds={match.teamB} playerById={playerById} label="Team B" />
      </div>
      <button className="primary full" type="button" onClick={onFinish}>
        <Trophy size={18} aria-hidden="true" />
        Finish Match
      </button>
      <div className="court-actions">
        <button type="button" className="secondary compact" onClick={onCycleTeams}>
          <Shuffle size={18} aria-hidden="true" />
          Edit Teams
        </button>
        <div className="overflow-wrap">
          <button
            type="button"
            className="icon-button"
            onClick={() => setMenuOpen((current) => !current)}
            aria-expanded={menuOpen}
            aria-label="More court actions"
            title="More"
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
          {menuOpen && (
            <div className="overflow-menu">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onReplace();
                }}
              >
                <UserPlus size={17} aria-hidden="true" />
                Replace Player
              </button>
              {emptyCourts.length > 0 && (
                <label className="overflow-move">
                  Move to
                  <select
                    defaultValue=""
                    onChange={(event) => {
                      if (event.target.value) {
                        setMenuOpen(false);
                        onMove(event.target.value);
                      }
                    }}
                  >
                    <option value="" disabled>
                      Court...
                    </option>
                    {emptyCourts.map((court) => (
                      <option value={court.id} key={court.id}>
                        Court {court.courtNumber}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="danger-item"
                onClick={() => {
                  setMenuOpen(false);
                  onCancel();
                }}
              >
                Cancel Match
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TeamPreview({
  preview,
  playerById,
  variant = "court"
}: {
  preview: TeamPreviewShape;
  playerById: Record<string, Player>;
  variant?: "court" | "up-next";
}) {
  return (
    <div className={`team-preview ${variant === "up-next" ? "team-preview-up-next" : ""}`}>
      <TeamLine playerIds={preview.teamA} playerById={playerById} label="Team A" />
      <span className="versus">VS</span>
      <TeamLine playerIds={preview.teamB} playerById={playerById} label="Team B" />
    </div>
  );
}

function TeamLine({
  playerIds,
  playerById,
  label
}: {
  playerIds: [string, string];
  playerById: Record<string, Player>;
  label: string;
}) {
  return (
    <div className="team-line">
      <span>{label}</span>
      <strong>
        {displayName(playerById[playerIds[0]])} + {displayName(playerById[playerIds[1]])}
      </strong>
    </div>
  );
}

function TournamentStandingRow({
  tournament,
  standing
}: {
  tournament: Tournament;
  standing: TournamentTeamStanding;
}) {
  const team = tournamentTeamById(tournament, standing.teamId);
  return (
    <tr className={standing.qualified ? "qualified" : ""}>
      <td>{standing.rank}</td>
      <td>
        <strong>{teamLabel(team)}</strong>
        {standing.qualified && <span>Qualified</span>}
        {standing.tieBreakNote && <small>{standing.tieBreakNote}</small>}
      </td>
      <td>{standing.gamesPlayed}</td>
      <td>{standing.wins}</td>
      <td>{standing.losses}</td>
      <td>{standing.pointsFor}</td>
      <td>{standing.pointsAgainst}</td>
      <td>{signedDiff(standing.pointDifferential)}</td>
    </tr>
  );
}

interface TournamentSetupEditorProps {
  tournament: Tournament;
  bracket: TournamentBracket;
  onNameChange: (name: string) => void;
  onRankSettingChange: (enabled: boolean) => void;
  onTeamNameChange: (
    teamId: string,
    slot: "player1" | "player2",
    name: string
  ) => void;
  onMoveTeam: (teamId: string, direction: -1 | 1) => void;
}

function TournamentSetupEditor({
  tournament,
  bracket,
  onNameChange,
  onRankSettingChange,
  onTeamNameChange,
  onMoveTeam
}: TournamentSetupEditorProps) {
  const teams = bracket === "A" ? tournament.bracketA : tournament.bracketB;

  return (
    <section className="section-panel tournament-editor">
      <div className="section-heading">
        <p className="eyebrow">Setup</p>
        <h2>Bracket {bracket} Teams</h2>
      </div>
      <label>
        Tournament Name
        <input
          value={tournament.name}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </label>
      <label className="switch-row">
        <span>Count Tournament Results in Player Rankings</span>
        <input
          type="checkbox"
          checked={tournament.countResultsInRankings}
          onChange={(event) => onRankSettingChange(event.target.checked)}
        />
      </label>
      <div className="setup-team-list">
        {teams.map((team, index) => (
          <article className="setup-team-card" key={team.id}>
            <div className="setup-team-number">{index + 1}</div>
            <div className="setup-team-fields">
              <input
                aria-label={`Bracket ${bracket} team ${index + 1} player 1`}
                value={team.player1.name}
                onChange={(event) =>
                  onTeamNameChange(team.id, "player1", event.target.value)
                }
              />
              <input
                aria-label={`Bracket ${bracket} team ${index + 1} player 2`}
                value={team.player2.name}
                onChange={(event) =>
                  onTeamNameChange(team.id, "player2", event.target.value)
                }
              />
            </div>
            <div className="row-actions">
              <button
                className="icon-button"
                type="button"
                onClick={() => onMoveTeam(team.id, -1)}
                disabled={index === 0}
                aria-label={`Move ${teamLabel(team)} up`}
                title="Move up"
              >
                <ArrowUp size={18} aria-hidden="true" />
              </button>
              <button
                className="icon-button"
                type="button"
                onClick={() => onMoveTeam(team.id, 1)}
                disabled={index === teams.length - 1}
                aria-label={`Move ${teamLabel(team)} down`}
                title="Move down"
              >
                <ArrowDown size={18} aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function TournamentTeamRow({
  team,
  isWinner,
  isLoser
}: {
  team?: TournamentTeam;
  isWinner: boolean;
  isLoser: boolean;
}) {
  return (
    <div
      className={[
        "tournament-team-row",
        isWinner ? "winner" : "",
        isLoser ? "loser" : "",
        team ? "" : "pending"
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span className="team-result-mark">{isWinner ? "✓" : ""}</span>
      <strong>{teamLabel(team)}</strong>
    </div>
  );
}

interface TournamentMatchCardProps {
  tournament: Tournament;
  match: TournamentMatch;
  clock: string;
  prominent?: boolean;
  restWarning?: string;
  helperText?: string;
  onStart: () => void;
  onFinish: () => void;
  onUndo: () => void;
  onChangeResult: () => void;
}

function TournamentMatchCard({
  tournament,
  match,
  clock,
  prominent = false,
  restWarning,
  helperText,
  onStart,
  onFinish,
  onUndo,
  onChangeResult
}: TournamentMatchCardProps) {
  const team1 = tournamentTeamById(tournament, match.team1Id);
  const team2 = tournamentTeamById(tournament, match.team2Id);
  const canStart = tournament.status === "ACTIVE" && match.status === "READY";
  const canFinish = tournament.status === "ACTIVE" && match.status === "PLAYING";
  const elapsedMs = match.startedAt ? millisecondsBetween(match.startedAt, clock) : 0;

  return (
    <article
      className={[
        "tournament-match-card",
        prominent ? "prominent" : "",
        match.status.toLowerCase()
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <header className="tournament-match-header">
        <div>
          <p className="eyebrow">{match.stage.replace("_", " ")}</p>
          <h3>
            {match.stage === "ROUND_ROBIN" && match.scheduledOrder
              ? `Match ${match.scheduledOrder}`
              : match.label}
          </h3>
        </div>
        <span className="tournament-status-pill small">{match.status}</span>
      </header>
      {helperText && <p className="muted compact-copy">{helperText}</p>}
      <div className="tournament-versus">
        <TournamentTeamRow
          team={team1}
          isWinner={match.winnerTeamId === match.team1Id}
          isLoser={Boolean(match.winnerTeamId && match.winnerTeamId !== match.team1Id)}
        />
        <span className="versus">VS</span>
        <TournamentTeamRow
          team={team2}
          isWinner={match.winnerTeamId === match.team2Id}
          isLoser={Boolean(match.winnerTeamId && match.winnerTeamId !== match.team2Id)}
        />
      </div>
      {match.team1Score !== undefined && match.team2Score !== undefined && (
        <div className="tournament-score">
          <span>{match.team1Score}</span>
          <strong>-</strong>
          <span>{match.team2Score}</span>
        </div>
      )}
      {match.status === "PENDING" && (
        <p className="muted compact-copy">Waiting for group stage completion.</p>
      )}
      {restWarning && match.status === "READY" && (
        <p className="warning-copy">{restWarning}</p>
      )}
      {match.status === "PLAYING" && (
        <span className="match-timer tournament-timer">
          <Timer size={17} aria-hidden="true" />
          {formatMatchTimer(elapsedMs)}
        </span>
      )}
      {canStart && (
        <button className="primary full" type="button" onClick={onStart}>
          <Play size={18} aria-hidden="true" />
          Start Match
        </button>
      )}
      {canFinish && (
        <button className="primary full" type="button" onClick={onFinish}>
          <Trophy size={18} aria-hidden="true" />
          Finish Match
        </button>
      )}
      {match.status === "COMPLETED" && (
        <div className="tournament-match-actions">
          <button className="secondary compact" type="button" onClick={onChangeResult}>
            <Trophy size={18} aria-hidden="true" />
            Change Result
          </button>
          <button className="secondary compact" type="button" onClick={onUndo}>
            <RotateCcw size={18} aria-hidden="true" />
            Undo Result
          </button>
        </div>
      )}
    </article>
  );
}

interface TournamentWinnerModalProps {
  tournament: Tournament;
  match: TournamentMatch;
  onClose: () => void;
  onWinner: (winnerTeamId: string, team1Score?: number, team2Score?: number) => void;
}

function TournamentWinnerModal({
  tournament,
  match,
  onClose,
  onWinner
}: TournamentWinnerModalProps) {
  const team1 = tournamentTeamById(tournament, match.team1Id);
  const team2 = tournamentTeamById(tournament, match.team2Id);
  const [team1Score, setTeam1Score] = useState(
    match.team1Score !== undefined ? String(match.team1Score) : ""
  );
  const [team2Score, setTeam2Score] = useState(
    match.team2Score !== undefined ? String(match.team2Score) : ""
  );
  const parsedTeam1Score = team1Score.trim() === "" ? undefined : Number(team1Score);
  const parsedTeam2Score = team2Score.trim() === "" ? undefined : Number(team2Score);
  const hasValidScores =
    Number.isFinite(parsedTeam1Score) &&
    Number.isFinite(parsedTeam2Score) &&
    parsedTeam1Score !== parsedTeam2Score &&
    parsedTeam1Score !== undefined &&
    parsedTeam2Score !== undefined;
  const scoreWinnerId =
    hasValidScores && match.team1Id && match.team2Id
      ? parsedTeam1Score > parsedTeam2Score
        ? match.team1Id
        : match.team2Id
      : undefined;

  return (
    <Modal title="Who Won?" onClose={onClose}>
      <div className="finish-options tournament-finish-options">
        <div className="score-entry">
          <label>
            {teamLabel(team1)}
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={team1Score}
              onChange={(event) => setTeam1Score(event.target.value)}
            />
          </label>
          <label>
            {teamLabel(team2)}
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={team2Score}
              onChange={(event) => setTeam2Score(event.target.value)}
            />
          </label>
          <button
            className="primary full"
            type="button"
            disabled={!scoreWinnerId}
            onClick={() =>
              scoreWinnerId &&
              onWinner(scoreWinnerId, parsedTeam1Score, parsedTeam2Score)
            }
          >
            Confirm Result
          </button>
          {team1Score && team2Score && !hasValidScores && (
            <p className="warning-copy">Tournament matches need a clear winner.</p>
          )}
        </div>
        <p className="eyebrow">Quick Result</p>
        <button
          className="winner-team tournament-winner-button"
          type="button"
          disabled={!match.team1Id}
          onClick={() => match.team1Id && onWinner(match.team1Id)}
        >
          <Trophy size={18} aria-hidden="true" />
          {teamLabel(team1)}
        </button>
        <button
          className="winner-team tournament-winner-button"
          type="button"
          disabled={!match.team2Id}
          onClick={() => match.team2Id && onWinner(match.team2Id)}
        >
          <Trophy size={18} aria-hidden="true" />
          {teamLabel(team2)}
        </button>
        <button className="secondary full" type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
interface FinishMatchModalProps {
  match: Match;
  playerById: Record<string, Player>;
  onClose: () => void;
  onFinish: (matchId: string, winner?: Winner) => void;
}

function FinishMatchModal({ match, playerById, onClose, onFinish }: FinishMatchModalProps) {
  return (
    <Modal title="Who Won?" onClose={onClose}>
      <div className="finish-options">
        <div className="winner-team">
          <TeamLine playerIds={match.teamA} playerById={playerById} label="Team A" />
          <button className="primary" type="button" onClick={() => onFinish(match.id, "TEAM_A")}>
            Team A Won
          </button>
        </div>
        <div className="winner-team">
          <TeamLine playerIds={match.teamB} playerById={playerById} label="Team B" />
          <button className="primary" type="button" onClick={() => onFinish(match.id, "TEAM_B")}>
            Team B Won
          </button>
        </div>
        <button className="secondary full" type="button" onClick={() => onFinish(match.id)}>
          Finish Without Winner
        </button>
      </div>
    </Modal>
  );
}

interface PlayerProfileModalProps {
  player: Player;
  allTimeStats: LeaderboardEntry["stats"];
  sessionStats: LeaderboardEntry["stats"];
  playerById: Record<string, Player>;
  onClose: () => void;
}

function PlayerProfileModal({
  player,
  allTimeStats,
  sessionStats,
  playerById,
  onClose
}: PlayerProfileModalProps) {
  return (
    <Modal title={displayName(player)} onClose={onClose}>
      <div className="profile-header">
        <Avatar player={player} size="lg" />
        <div>
          <p className="rank-pill">{rankBadge(allTimeStats.rank)}</p>
          <h2>{player.name}</h2>
          {player.skillRating && <p>Skill {player.skillRating}</p>}
        </div>
      </div>
      <ProfileStats title="All-Time Record" stats={allTimeStats} playerById={playerById} />
      <ProfileStats title="Current Session" stats={sessionStats} playerById={playerById} />
    </Modal>
  );
}

function ProfileStats({
  title,
  stats,
  playerById
}: {
  title: string;
  stats: LeaderboardEntry["stats"];
  playerById: Record<string, Player>;
}) {
  return (
    <section className="profile-section">
      <h3>{title}</h3>
      <dl className="summary-grid">
        <div>
          <dt>Games</dt>
          <dd>{stats.gamesPlayed}</dd>
        </div>
        <div>
          <dt>Record</dt>
          <dd>{recordText(stats)}</dd>
        </div>
        <div>
          <dt>W-L</dt>
          <dd>{signedDiff(stats.winLossDifference)}</dd>
        </div>
        <div>
          <dt>Win Rate</dt>
          <dd>{formatPercent(stats.winPercentage)}</dd>
        </div>
        <div>
          <dt>Avg Wait</dt>
          <dd>{formatDuration(stats.averageWaitMilliseconds)}</dd>
        </div>
        <div>
          <dt>Avg Match</dt>
          <dd>{formatDuration(stats.averageMatchDurationMilliseconds)}</dd>
        </div>
        <div>
          <dt>Win Streak</dt>
          <dd>{stats.currentWinningStreak}</dd>
        </div>
        <div>
          <dt>Best Streak</dt>
          <dd>{stats.bestWinningStreak}</dd>
        </div>
        <div>
          <dt>Partners</dt>
          <dd>{stats.differentPartners}</dd>
        </div>
        <div>
          <dt>Most Partner</dt>
          <dd>
            {stats.mostFrequentPartnerId
              ? displayName(playerById[stats.mostFrequentPartnerId])
              : "-"}
          </dd>
        </div>
      </dl>
    </section>
  );
}

interface ReplacePlayerModalProps {
  match: Match;
  playerById: Record<string, Player>;
  waitingPlayers: SessionPlayer[];
  onClose: () => void;
  onReplace: (matchId: string, outgoingPlayerId: string, incomingPlayerId: string) => void;
}

function ReplacePlayerModal({
  match,
  playerById,
  waitingPlayers,
  onClose,
  onReplace
}: ReplacePlayerModalProps) {
  const matchPlayers = [...match.teamA, ...match.teamB];
  const [outgoing, setOutgoing] = useState(matchPlayers[0]);
  const [incoming, setIncoming] = useState(waitingPlayers[0]?.playerId ?? "");

  return (
    <Modal title="Replace Player" onClose={onClose}>
      <div className="sheet-form">
        <label>
          On court
          <select value={outgoing} onChange={(event) => setOutgoing(event.target.value)}>
            {matchPlayers.map((playerId) => (
              <option value={playerId} key={playerId}>
                {displayName(playerById[playerId])}
              </option>
            ))}
          </select>
        </label>
        <label>
          From queue
          <select value={incoming} onChange={(event) => setIncoming(event.target.value)}>
            {waitingPlayers.length === 0 && <option value="">No waiting players</option>}
            {waitingPlayers.map((sessionPlayer) => (
              <option value={sessionPlayer.playerId} key={sessionPlayer.playerId}>
                {displayName(playerById[sessionPlayer.playerId])}
              </option>
            ))}
          </select>
        </label>
        <button
          className="primary"
          type="button"
          disabled={!incoming}
          onClick={() => onReplace(match.id, outgoing, incoming)}
        >
          Replace
        </button>
      </div>
    </Modal>
  );
}

interface ReplaceUpNextPlayerModalProps {
  selectedPlayers: SelectedPlayer[];
  playerById: Record<string, Player>;
  waitingPlayers: SessionPlayer[];
  onClose: () => void;
  onReplace: (outgoingPlayerId: string, incomingPlayerId: string) => void;
}

function ReplaceUpNextPlayerModal({
  selectedPlayers,
  playerById,
  waitingPlayers,
  onClose,
  onReplace
}: ReplaceUpNextPlayerModalProps) {
  const selectedIds = selectedPlayers.map(
    (selected) => selected.sessionPlayer.playerId
  );
  const incomingPlayers = waitingPlayers.filter(
    (sessionPlayer) => !selectedIds.includes(sessionPlayer.playerId)
  );
  const [outgoing, setOutgoing] = useState(selectedIds[0] ?? "");
  const [incoming, setIncoming] = useState(incomingPlayers[0]?.playerId ?? "");

  return (
    <Modal title="Replace Up Next" onClose={onClose}>
      <div className="sheet-form">
        <label>
          Up next
          <select value={outgoing} onChange={(event) => setOutgoing(event.target.value)}>
            {selectedIds.map((playerId) => (
              <option value={playerId} key={playerId}>
                {displayName(playerById[playerId])}
              </option>
            ))}
          </select>
        </label>
        <label>
          From waiting
          <select value={incoming} onChange={(event) => setIncoming(event.target.value)}>
            {incomingPlayers.length === 0 && <option value="">No waiting players</option>}
            {incomingPlayers.map((sessionPlayer) => (
              <option value={sessionPlayer.playerId} key={sessionPlayer.playerId}>
                {displayName(playerById[sessionPlayer.playerId])}
              </option>
            ))}
          </select>
        </label>
        <button
          className="primary"
          type="button"
          disabled={!outgoing || !incoming}
          onClick={() => onReplace(outgoing, incoming)}
        >
          <UserPlus size={18} aria-hidden="true" />
          Replace
        </button>
      </div>
    </Modal>
  );
}

export default App;
