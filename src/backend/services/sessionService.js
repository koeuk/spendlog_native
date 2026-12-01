import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { deviceName } from '@/utils/device';
import { supabase } from '@/backend/lib/supabase';
import { paginationParams, paginationMeta } from '@/backend/lib/pagination';

const RECORDED_STORAGE_PREFIX = 'spendlog.session_recorded:';
const GEO_TIMEOUT_MS = 2000;
const inFlightByUser = new Map();

function storageKey(userId) {
    return `${RECORDED_STORAGE_PREFIX}${userId}`;
}

function readRecordedMarker(userId) {
    if (!userId || typeof localStorage === 'undefined') return null;
    try {
        return localStorage.getItem(storageKey(userId));
    } catch {
        return null;
    }
}

function writeRecordedMarker(userId, marker) {
    if (!userId || typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(storageKey(userId), marker || 'active');
    } catch {}
}

/**
 * Validate device_info object to prevent JSONB injection
 * Only allows whitelisted keys: browser, os, device_type, device_name
 */
export function validateDeviceInfo(deviceInfo) {
    if (!deviceInfo || typeof deviceInfo !== 'object') {
        return false;
    }

    const allowedKeys = ['browser', 'os', 'device_type', 'device_name'];
    const keys = Object.keys(deviceInfo);

    if (keys.length !== 4) return false;
    if (!keys.every((k) => allowedKeys.includes(k))) return false;
    if (!Object.values(deviceInfo).every((v) => typeof v === 'string')) return false;

    const validDeviceTypes = ['mobile', 'tablet', 'desktop', 'unknown'];
    if (!validDeviceTypes.includes(deviceInfo.device_type)) return false;

    return true;
}

/**
 * Check if user has exceeded rate limit for session recording
 * Rate limit: max 5 sessions per hour to prevent geolocation quota exhaustion
 */
async function checkRateLimit(userId) {
    try {
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

        const { count, error } = await supabase
            .from('login_sessions')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .gte('created_at', oneHourAgo);

        if (error) {
            console.warn('Rate limit check failed:', error);
            return true;
        }

        return (count || 0) < 5;
    } catch (err) {
        console.warn('Rate limit check error:', err);
        return true;
    }
}

/**
 * Fetch geolocation from IP address using ipapi.co
 * Free tier: 1,000 requests/day, no API key required
 * Returns null values on error to prevent login blocking
 */
async function fetchGeolocation(ip) {
    if (!ip || typeof fetch !== 'function') return { city: null, country: null };

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), GEO_TIMEOUT_MS);

        const response = await fetch(`https://ipapi.co/${ip}/json/`, {
            signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            return { city: null, country: null };
        }

        const data = await response.json();
        return {
            city: data.city || null,
            country: data.country_name || null,
        };
    } catch (err) {
        console.warn('Geolocation fetch failed:', err.message);
        return { city: null, country: null };
    }
}

/**
 * Parse User-Agent string to extract device info
 * Returns browser, OS, device type, and a formatted device name
 */
export function parseUserAgent(ua) {
    if (!ua || typeof ua !== 'string') {
        return {
            browser: 'Unknown',
            os: 'Unknown',
            device_type: 'unknown',
            device_name: 'Unknown Browser on Unknown OS',
        };
    }

    let browser = 'Unknown';
    let os = 'Unknown';
    let device_type = 'desktop';

    // Browser detection (check Edge/Opera/iOS Chrome/Firefox before generic Chrome/Safari)
    if (ua.includes('Edg/') || ua.includes('EdgiOS/') || ua.includes('EdgA/')) {
        browser = 'Edge';
    } else if (ua.includes('OPR/') || ua.includes('Opera/')) {
        browser = 'Opera';
    } else if (ua.includes('Firefox/') && !ua.includes('Seamonkey')) {
        browser = 'Firefox';
    } else if (ua.includes('FxiOS/')) {
        browser = 'Firefox';
    } else if (ua.includes('Seamonkey/')) {
        browser = 'Seamonkey';
    } else if (ua.includes('Chromium/')) {
        browser = 'Chromium';
    } else if (ua.includes('CriOS/') || ua.includes('Chrome/')) {
        browser = 'Chrome';
    } else if (ua.includes('Safari/')) {
        browser = 'Safari';
    }

    // OS & device detection (check mobile OS before desktop strings like "like Mac OS X" or "Linux")
    if (ua.includes('iPad')) {
        os = 'iPadOS';
        device_type = 'tablet';
    } else if (ua.includes('iPhone') || ua.includes('iPod')) {
        os = 'iOS';
        device_type = 'mobile';
    } else if (ua.includes('Android')) {
        os = 'Android';
        device_type = ua.includes('Mobile') ? 'mobile' : 'tablet';
    } else if (ua.includes('Windows NT 10.0')) {
        os = 'Windows 10';
    } else if (ua.includes('Windows NT 6.3')) {
        os = 'Windows 8.1';
    } else if (ua.includes('Windows NT 6.2')) {
        os = 'Windows 8';
    } else if (ua.includes('Windows NT 6.1')) {
        os = 'Windows 7';
    } else if (ua.includes('Windows')) {
        os = 'Windows';
    } else if (ua.includes('CrOS')) {
        os = 'ChromeOS';
    } else if (ua.includes('Mac OS X')) {
        os = 'macOS';
    } else if (ua.includes('Linux')) {
        os = 'Linux';
    }

    if (ua.includes('Tablet')) {
        device_type = 'tablet';
    }

    const device_name = `${browser} on ${os}`;
    return { browser, os, device_type, device_name };
}

/**
 * Get client's public IP address using ipify.org
 */
async function getClientIP() {
    if (typeof fetch !== 'function') return null;

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), GEO_TIMEOUT_MS);

        const response = await fetch('https://api.ipify.org?format=json', {
            signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) return null;

        const data = await response.json();
        return data.ip || null;
    } catch (err) {
        console.warn('IP fetch failed:', err.message);
        return null;
    }
}

/**
 * Mask IP address for privacy
 * IPv4: 192.168.1.100 -> 192.168.1.x
 * IPv6: show first 4 segments, mask the rest
 */
export function maskIP(ip) {
    if (!ip || typeof ip !== 'string') return null;

    const parts = ip.split('.');
    if (parts.length === 4) {
        return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
    }

    const segments = ip.split(':');
    if (segments.length >= 4) {
        return `${segments.slice(0, 4).join(':')}:xxxx:xxxx:xxxx:xxxx`;
    }

    return ip;
}

async function enrichSessionNetworkInfo(sessionRow) {
    if (!sessionRow?.id || !sessionRow?.user_id) return sessionRow;

    try {
        const ip = await getClientIP();
        const ip_masked = maskIP(ip);
        const loc = await fetchGeolocation(ip);
        const location = loc.city || loc.country ? loc : null;

        if (!ip_masked && !location) {
            return sessionRow;
        }

        const updates = {};
        if (ip_masked) updates.ip_masked = ip_masked;
        if (location) updates.location = location;

        const { error } = await supabase
            .from('login_sessions')
            .update(updates)
            .eq('id', sessionRow.id)
            .eq('user_id', sessionRow.user_id);

        if (!error) {
            return { ...sessionRow, ...updates };
        }
    } catch (err) {
        console.warn('Session IP/location enrichment failed:', err);
    }

    return sessionRow;
}

export const sessionService = {
    /**
     * Record a new login session.
     * Coalesces concurrent calls per user and inserts immediately before best-effort IP/geo enrichment.
     */
    async record(userId, { signInAt } = {}) {
        try {
            let resolvedUser = null;
            if (!userId || !signInAt) {
                const { data: { user } } = await supabase.auth.getUser();
                resolvedUser = user;
                if (!userId) {
                    if (!user) {
                        console.warn('Cannot record session: no authenticated user');
                        return null;
                    }
                    userId = user.id;
                }
            }

            if (inFlightByUser.has(userId)) {
                return await inFlightByUser.get(userId);
            }

            const marker = signInAt || resolvedUser?.last_sign_in_at || 'active';

            const task = (async () => {
                const withinLimit = await checkRateLimit(userId);
                if (!withinLimit) {
                    console.warn('Session recording rate limit exceeded (max 5 per hour)');
                    return null;
                }

                // Native (diverges from the web copy): there is no user agent, so describe the device itself.
                const device_info = Platform.OS === 'web'
                    ? parseUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '')
                    : {
                        browser: 'SpendLog app',
                        os: `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Device.osVersion ?? ''}`.trim(),
                        device_type: Device.deviceType === Device.DeviceType.TABLET ? 'tablet' : 'mobile',
                        device_name: Device.modelName ?? deviceName(),
                    };

                if (!validateDeviceInfo(device_info)) {
                    console.warn('Invalid device_info structure, aborting session record');
                    return null;
                }

                const nowIso = new Date().toISOString();
                const { data, error } = await supabase
                    .from('login_sessions')
                    .insert({
                        user_id: userId,
                        login_at: nowIso,
                        ip_masked: null,
                        device_info: {
                            browser: device_info.browser,
                            os: device_info.os,
                            device_type: device_info.device_type,
                            device_name: device_info.device_name,
                        },
                        location: null,
                        is_active: true,
                        last_activity_at: nowIso,
                    })
                    .select()
                    .single();

                if (error) {
                    console.warn('Failed to record login session:', error);
                    return null;
                }

                writeRecordedMarker(userId, marker);
                return await enrichSessionNetworkInfo(data);
            })();

            inFlightByUser.set(userId, task);
            try {
                return await task;
            } finally {
                if (inFlightByUser.get(userId) === task) {
                    inFlightByUser.delete(userId);
                }
            }
        } catch (err) {
            console.warn('Session recording error:', err);
            return null;
        }
    },

    /**
     * Ensure an authenticated session on this browser/device has been recorded once for its sign-in timestamp.
     */
    async ensureRecorded(user = null) {
        try {
            let targetUser = user;
            if (!targetUser?.id) {
                const { data } = await supabase.auth.getUser();
                targetUser = data?.user || null;
            }
            if (!targetUser?.id) return null;

            const marker = targetUser.last_sign_in_at || 'active';
            if (readRecordedMarker(targetUser.id) === marker) {
                return null;
            }

            return await this.record(targetUser.id, { signInAt: marker });
        } catch (err) {
            console.warn('Failed to ensure login session recorded:', err);
            return null;
        }
    },

    /**
     * List login sessions for current user or everyone (admin).
     */
    async list({ page = 1, perPage = 25, scope = 'mine' } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        const params = paginationParams(page, perPage);

        if (!user) {
            return {
                sessions: [],
                pagination: paginationMeta(0, params, '/settings/security', scope === 'all' ? { scope: 'all' } : {}, 0),
                error: null,
            };
        }

        let query = supabase
            .from('login_sessions')
            .select('*', { count: 'exact' });

        if (scope !== 'all') {
            query = query.eq('user_id', user.id);
        }

        query = query
            .order('login_at', { ascending: false })
            .range(params.from, params.to);

        const { data, count, error } = await query;

        if (error) {
            console.error('Error fetching login sessions:', error);
            return {
                sessions: [],
                pagination: paginationMeta(0, params, '/settings/security', scope === 'all' ? { scope: 'all' } : {}, 0),
                error: error.message || 'Unable to load login sessions.',
            };
        }

        let userMap = new Map();
        if (scope === 'all' && data && data.length > 0) {
            const userIds = [...new Set(data.map((s) => s.user_id).filter(Boolean))];
            if (userIds.length > 0) {
                try {
                    const { data: usersData } = await supabase
                        .from('users')
                        .select('id, name, email')
                        .in('id', userIds);
                    (usersData || []).forEach((u) => {
                        userMap.set(u.id, u.name || u.email?.split('@')[0] || 'User');
                    });
                } catch (err) {
                    console.warn('Could not fetch users for sessions:', err);
                }
            }
        }

        const sessions = (data || []).map((row) => ({
            ...row,
            user_name: scope === 'all' ? userMap.get(row.user_id) || 'Unknown' : null,
        }));

        const pagination = paginationMeta(
            count || 0,
            params,
            '/settings/security',
            scope === 'all' ? { scope: 'all' } : {},
            sessions.length
        );

        return { sessions, pagination, error: null };
    },

    /**
     * Count unique devices for current user
     * A "unique device" is defined by browser + OS combination
     */
    async countUniqueDevices() {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return 0;

            const { data, error } = await supabase
                .from('login_sessions')
                .select('device_info')
                .eq('user_id', user.id);

            if (error) {
                console.error('Error counting devices:', error);
                return 0;
            }

            if (!data || data.length === 0) return 0;

            const uniqueDevices = new Set();
            data.forEach((session) => {
                if (session.device_info) {
                    const key = `${session.device_info.browser || 'unknown'}|${session.device_info.os || 'unknown'}`;
                    uniqueDevices.add(key);
                }
            });

            return uniqueDevices.size;
        } catch (err) {
            console.error('Error counting unique devices:', err);
            return 0;
        }
    },
};
