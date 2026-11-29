import { getCanonicalTableKey, extractTableFromAddress } from '../utils/tableUtils';
import { supabase } from '../../lib/supabase';

export interface DiningTableSession {
  tableKey: string;
  tableName?: string;
  token: string;
  createdAt: number;
  status: 'active' | 'settled' | 'revoked';
}

const STORAGE_PREFIX = 'fp_dining_session_';
const SETTLED_PREFIX = 'fp_dining_settled_';

/**
 * Generate a dynamic cryptographic-like session token for a table
 */
export function generateDiningTableSession(tableKey: string, tableName?: string): DiningTableSession {
  const canonical = getCanonicalTableKey(tableKey);
  const now = Date.now();
  
  // Check if active un-revoked session exists for this table
  try {
    const existingRaw = localStorage.getItem(`${STORAGE_PREFIX}${canonical}`);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as DiningTableSession;
      if (parsed && parsed.token && parsed.status === 'active') {
        // If created within last 6 hours and not settled, reuse
        if (now - parsed.createdAt < 6 * 60 * 60 * 1000) {
          return parsed;
        }
      }
    }
  } catch {}

  // Create new session token: tb_sess_<canonical>_<hash>
  const rand = Math.random().toString(36).substring(2, 10);
  const token = `tb_${canonical.replace(/[^a-z0-9]/gi, '')}_${now.toString(36)}_${rand}`;

  const session: DiningTableSession = {
    tableKey: canonical,
    tableName: tableName || tableKey,
    token,
    createdAt: now,
    status: 'active'
  };

  try {
    localStorage.setItem(`${STORAGE_PREFIX}${canonical}`, JSON.stringify(session));
    localStorage.removeItem(`${SETTLED_PREFIX}${canonical}`);
  } catch {}

  // Broadcast new session
  try {
    const ch = new BroadcastChannel('fp_dining_sessions');
    ch.postMessage({ type: 'SESSION_CREATED', session });
    ch.close();
  } catch {}

  return session;
}

/**
 * Validate a table session token
 */
export async function validateDiningTableSession(tableKey: string, token: string): Promise<{
  valid: boolean;
  status: 'active' | 'settled' | 'expired' | 'invalid';
  session?: DiningTableSession;
}> {
  if (!tableKey) {
    return { valid: false, status: 'invalid' };
  }

  const canonical = getCanonicalTableKey(tableKey);

  // 1. Permanent physical table QR code (placed on the 16 tables) is ALWAYS valid and active
  if (!token || token === 'permanent_table_qr' || token.startsWith('tb_') || token.startsWith(`tb_${canonical.replace(/[^a-z0-9]/gi, '')}_`)) {
    // Clear any stale local settled flags so the new guest can order freely
    try {
      localStorage.removeItem(`${SETTLED_PREFIX}${canonical}`);
    } catch {}

    return { 
      valid: true, 
      status: 'active', 
      session: {
        tableKey: canonical,
        token: token || 'permanent_table_qr',
        createdAt: Date.now(),
        status: 'active'
      }
    };
  }

  // 2. Check if explicitly marked as settled/revoked for temporary dynamic sessions
  try {
    const isSettled = localStorage.getItem(`${SETTLED_PREFIX}${canonical}`) === 'true';
    if (isSettled) {
      return { valid: false, status: 'settled' };
    }
  } catch {}

  // 3. Check local stored session
  let localSession: DiningTableSession | null = null;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${canonical}`);
    if (raw) {
      localSession = JSON.parse(raw);
    }
  } catch {}

  if (localSession && localSession.token === token) {
    if (localSession.status === 'settled' || localSession.status === 'revoked') {
      return { valid: false, status: 'settled', session: localSession };
    }
    // Check if older than 12 hours
    if (Date.now() - localSession.createdAt > 12 * 60 * 60 * 1000) {
      return { valid: false, status: 'expired', session: localSession };
    }
    return { valid: true, status: 'active', session: localSession };
  }

  return { valid: false, status: 'invalid' };
}

/**
 * Revoke and close a table session (called on ORDER PAID / TABLE SETTLED)
 */
export function revokeDiningTableSession(tableKey: string): void {
  const canonical = getCanonicalTableKey(tableKey);

  try {
    localStorage.setItem(`${SETTLED_PREFIX}${canonical}`, 'true');
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${canonical}`);
    if (raw) {
      const session = JSON.parse(raw);
      session.status = 'settled';
      localStorage.setItem(`${STORAGE_PREFIX}${canonical}`, JSON.stringify(session));
    }
  } catch {}

  // Broadcast session revoked to all open tabs and devices
  try {
    const ch = new BroadcastChannel('fp_dining_sessions');
    ch.postMessage({ type: 'SESSION_REVOKED', tableKey: canonical, timestamp: Date.now() });
    ch.close();
  } catch {}
}

/**
 * Build shareable QR URL for a table
 */
export function buildDiningQrUrl(tableKey: string, token: string): string {
  if (typeof window === 'undefined') return '';
  let origin = window.location.origin;
  
  // If running in local dev on localhost, replace with local WiFi IP (192.168.1.87)
  // so that physical smartphone cameras scanning the QR code can reach the server!
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    origin = `http://192.168.1.87:${window.location.port || '3000'}`;
  }

  const canonical = getCanonicalTableKey(tableKey);
  return `${origin}/dining?table=${encodeURIComponent(canonical)}&token=${encodeURIComponent(token)}`;
}

/**
 * Self-healing reconciler:
 * Queries Supabase for all active dining orders (status not completed/cancelled/rejected/settled).
 * Automatically purges stale localStorage sessions for tables that have 0 active orders in the database.
 */
export async function reconcileAllDiningTableSessions(
  preloadedOrders?: Array<{ id?: any; address?: string | null; status?: string | null; created_at?: string | null }>
): Promise<Set<string>> {
  try {
    let activeOrders = preloadedOrders;
    if (!activeOrders) {
      const { data, error } = await supabase
        .from('pizza_orders')
        .select('id, address, status, created_at')
        .neq('status', 'completed')
        .neq('status', 'cancelled')
        .neq('status', 'rejected')
        .neq('status', 'settled');

      if (error) return new Set();
      activeOrders = data || [];
    }

    const occupiedTables = new Set<string>();
    const now = Date.now();
    const MAX_ORDER_AGE_MS = 16 * 60 * 60 * 1000; // 16 ore: ignora ordini di turni passati rimasti aperti

    (activeOrders || []).forEach((o: any) => {
      if (o.created_at) {
        const ageMs = now - new Date(o.created_at).getTime();
        if (ageMs > MAX_ORDER_AGE_MS) return;
      }
      const raw = extractTableFromAddress(o.address) || '';
      if (raw) occupiedTables.add(getCanonicalTableKey(raw));
    });

    // Check all tables 1..16: if table has 0 active orders in Supabase, purge stale session
    for (let i = 1; i <= 16; i++) {
      const key = `Tavolo ${i}`;
      if (!occupiedTables.has(key)) {
        try {
          localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
        } catch {}
      }
    }

    return occupiedTables;
  } catch {
    return new Set();
  }
}
