export interface QueueAlgorithmConfig {
  waitTimeWeight: number;
  gamesSatOutWeight: number;
  restBonusWeight: number;
  minimumRestMinutes: number;
  consecutiveGamePenalty: number;
  gamesPlayedBalanceWeight: number;
  fifoDominanceMinutes: number;
  previousPartnerPenalty: number;
  repeatedPartnerPenalty: number;
  repeatedOpponentPenalty: number;
  socialPartnerMultiplier: number;
  skillBalanceWeight: number;
}

export const defaultQueueConfig: QueueAlgorithmConfig = {
  waitTimeWeight: 10,
  gamesSatOutWeight: 20,
  restBonusWeight: 3,
  minimumRestMinutes: 8,
  consecutiveGamePenalty: 65,
  gamesPlayedBalanceWeight: 5,
  fifoDominanceMinutes: 5,
  previousPartnerPenalty: 100,
  repeatedPartnerPenalty: 50,
  repeatedOpponentPenalty: 10,
  socialPartnerMultiplier: 1.6,
  skillBalanceWeight: 18
};
