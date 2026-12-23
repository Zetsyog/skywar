/**
 * Error raised by the game rules (not enough resources, tile taken, ...).
 * Reported to the client as a 400 with the message as detail.
 */
export class GameRuleError extends Error {}
