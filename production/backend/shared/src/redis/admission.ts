/** Atomic expiring leases. Expired individual reservations never strand a counter. */
export const ACQUIRE_CALL_LEASE = `
local nowParts = redis.call("TIME")
local now = tonumber(nowParts[1]) * 1000 + math.floor(tonumber(nowParts[2]) / 1000)
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", now)
if redis.call("ZSCORE", KEYS[1], ARGV[3]) then return 0 end
if redis.call("ZCARD", KEYS[1]) >= tonumber(ARGV[1]) then return 0 end
redis.call("ZADD", KEYS[1], now + tonumber(ARGV[2]) * 1000, ARGV[3])
redis.call("EXPIRE", KEYS[1], ARGV[2])
return 1
`;
export const RELEASE_CALL_LEASE = `return redis.call("ZREM", KEYS[1], ARGV[1])`;

/** Extend an existing lease without recreating a lease that was already released. */
export const REFRESH_CALL_LEASE = `
if not redis.call("ZSCORE", KEYS[1], ARGV[2]) then return 0 end
local nowParts = redis.call("TIME")
local now = tonumber(nowParts[1]) * 1000 + math.floor(tonumber(nowParts[2]) / 1000)
redis.call("ZADD", KEYS[1], now + tonumber(ARGV[1]) * 1000, ARGV[2])
redis.call("EXPIRE", KEYS[1], ARGV[1])
return 1
`;

export const COUNT_CALL_LEASES = `
local nowParts = redis.call("TIME")
local now = tonumber(nowParts[1]) * 1000 + math.floor(tonumber(nowParts[2]) / 1000)
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", now)
return redis.call("ZCARD", KEYS[1])
`;
