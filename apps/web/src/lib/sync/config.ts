/**
 * Sync system configuration constants.
 *
 * Centralizes all tunable parameters for the sync system.
 */

// --- Reconnection ---

/** Initial delay before first reconnect attempt (ms) */
export const RECONNECT_INITIAL_DELAY_MS = 1000;

/** Maximum delay between reconnect attempts (ms) */
export const RECONNECT_MAX_DELAY_MS = 30000;

/** Multiplier for exponential backoff */
export const RECONNECT_BACKOFF_MULTIPLIER = 2;

// --- WebRTC ---

/** Timeout for a WebRTC connection attempt (ms) */
export const WEBRTC_CONNECTION_TIMEOUT_MS = 10000;

/** Delay before retrying a lost WebRTC connection (ms) */
export const WEBRTC_RETRY_DELAY_MS = 1000;

/** WebRTC attempts per peer before giving up */
export const WEBRTC_MAX_ATTEMPTS = 5;

// --- Broadcast Channel ---

/** Interval for sending presence announcements to discover peers (ms) */
export const PRESENCE_INTERVAL_MS = 1000;

/**
 * How long a tab can be quiet before we check on it, then how long it has to answer (ms).
 * Browsers slow down a hidden tab's timers, but not its answers.
 */
export const PRESENCE_TIMEOUT_MS = 3000;

// --- Leader Election ---

/** Interval for leader heartbeat broadcasts (ms) */
export const LEADER_HEARTBEAT_INTERVAL_MS = 100;

/** Time without heartbeat before assuming leader is gone (ms) */
export const LEADER_TIMEOUT_MS = 500;

/** How long a quiet leader has to answer before another tab takes over (ms) */
export const LEADER_ANSWER_TIMEOUT_MS = 1000;

/** Delay before initial leader check on startup (ms) */
export const LEADER_INITIAL_CHECK_DELAY_MS = 150;

// --- Message Deduplication ---

/** Maximum number of message IDs to track for deduplication */
export const MAX_SEEN_MESSAGES = 1000;

// --- Clock Synchronization ---

/** Interval for periodic clock sync with peers (ms) */
export const CLOCK_SYNC_INTERVAL_MS = 30000;

/** Maximum message size that could be a time sync message (bytes) */
export const TIME_SYNC_MAX_MESSAGE_SIZE = 150;

/** Safety buffer added to time offset to account for latency variance (ms) */
export const TIME_SYNC_LATENCY_BUFFER_MS = 50;

// --- Test Instrumentation ---

/** Maximum number of messages to keep in test instrumentation buffer */
export const TEST_MAX_MESSAGES = 100;
