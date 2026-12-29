import { COMPANIES, CompanyCode, User } from '../types';
import { getTodayPersianDate, toPersianDigits } from './formatters';

export type UsageEventType =
  | 'login'
  | 'view'
  | 'download'
  | 'upload'
  | 'workflow'
  | 'settings';

export interface UsageEvent {
  id: string;
  timestampMs: number;
  dateFa: string;
  timeFa: string;
  type: UsageEventType;
  label: string;
  section?: string;
  detail?: string;
  personnelCode: string;
  userName: string;
  company?: CompanyCode;
}

export interface ActivePresenceSession {
  sessionId: string;
  personnelCode: string;
  userName: string;
  company?: CompanyCode;
  currentView: string;
  enteredAtMs: number;
  lastSeenMs: number;
  lastSeenTimeFa: string;
}

export interface UsageAnalyticsState {
  totalLogins: number;
  totalViews: number;
  totalDownloads: number;
  totalUploads: number;
  totalWorkflowActions: number;
  viewsBySection: Record<string, number>;
  downloadsByItem: Record<string, number>;
  events: UsageEvent[];
}

const STORAGE_KEY_ANALYTICS = 'mop_usage_analytics_v1';
const STORAGE_KEY_PRESENCE = 'mop_usage_presence_v1';
const INTERNAL_UPDATE_EVENT = 'mop-usage-analytics-updated';
const PRESENCE_CHANNEL_NAME = 'mop_usage_presence_channel';
const MAX_STORED_EVENTS = 400;
const PRESENCE_STALE_MS = 45_000;

let activeUserContext: Pick<User, 'personnelCode' | 'name' | 'company'> | null = null;
let tabSessionId = '';
let presenceChannel: BroadcastChannel | null = null;

function getTabSessionId(): string {
  if (tabSessionId) return tabSessionId;
  try {
    const existing = sessionStorage.getItem('mop_tab_session_id');
    if (existing) {
      tabSessionId = existing;
      return existing;
    }
    const created = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('mop_tab_session_id', created);
    tabSessionId = created;
    return created;
  } catch {
    tabSessionId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return tabSessionId;
  }
}

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!presenceChannel) {
    try {
      presenceChannel = new BroadcastChannel(PRESENCE_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return presenceChannel;
}

function notifyUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(INTERNAL_UPDATE_EVENT));
    getChannel()?.postMessage({ kind: 'updated', ts: Date.now() });
  } catch {
    // ignore
  }
}

function getCurrentTimeFa(): string {
  try {
    return new Date().toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    const now = new Date();
    return toPersianDigits(
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
        now.getSeconds()
      ).padStart(2, '0')}`
    );
  }
}

export function getSectionDisplayLabel(section?: string): string {
  switch (section) {
    case 'home':
      return 'صفحه اصلی';
    case 'positions':
      return 'برنامه‌های جذب و تامین نیرو';
    case 'recruitment_need_bank':
      return 'بانک نیاز استخدامی';
    case 'submission_control':
      return 'مهلت و قفل بارگذاری';
    case 'usage_stats':
      return 'آمار بازدید و استفاده از سامانه';
    case 'user_management':
      return 'مدیریت کاربران و دسترسی‌ها';
    case 'analytics':
      return 'داشبورد سازمان و نیروی انسانی';
    case 'analytical_report':
      return 'گزارش تحلیلی نیروی انسانی';
    case 'smart_report':
      return 'گزارش‌ساز هوشمند';
    case 'workforce_balance':
      return 'تراز کمی، کیفی و ساختاری';
    case 'facilities_map':
      return 'نقشه تاسیسات صنعت نفت';
    case 'career':
      return 'مسیر شغلی و کارراهه شغلی';
    case 'bpmn':
      return 'فرآیند جامع گردش تایید';
    case 'help':
      return 'راهنمای سامانه';
    default:
      return section || 'سایر بخش‌ها';
  }
}

export function getEventTypeLabel(type: UsageEventType): string {
  switch (type) {
    case 'login':
      return 'ورود به سامانه';
    case 'view':
      return 'بازدید بخش';
    case 'download':
      return 'دانلود / خروجی';
    case 'upload':
      return 'بارگذاری فایل';
    case 'workflow':
      return 'اقدام کارتابل';
    case 'settings':
      return 'تغییر تنظیمات';
  }
}

export function setUsageTrackingContext(user: User | null): void {
  if (!user) {
    activeUserContext = null;
    return;
  }
  activeUserContext = {
    personnelCode: user.personnelCode,
    name: user.name,
    company: user.company
  };
}

export function createEmptyUsageState(): UsageAnalyticsState {
  return {
    totalLogins: 0,
    totalViews: 0,
    totalDownloads: 0,
    totalUploads: 0,
    totalWorkflowActions: 0,
    viewsBySection: {},
    downloadsByItem: {},
    events: []
  };
}

export function loadUsageAnalyticsState(): UsageAnalyticsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ANALYTICS);
    if (!raw) return createEmptyUsageState();
    const parsed = JSON.parse(raw) as Partial<UsageAnalyticsState>;
    return {
      totalLogins: Number(parsed.totalLogins) || 0,
      totalViews: Number(parsed.totalViews) || 0,
      totalDownloads: Number(parsed.totalDownloads) || 0,
      totalUploads: Number(parsed.totalUploads) || 0,
      totalWorkflowActions: Number(parsed.totalWorkflowActions) || 0,
      viewsBySection:
        parsed.viewsBySection && typeof parsed.viewsBySection === 'object'
          ? parsed.viewsBySection
          : {},
      downloadsByItem:
        parsed.downloadsByItem && typeof parsed.downloadsByItem === 'object'
          ? parsed.downloadsByItem
          : {},
      events: Array.isArray(parsed.events) ? parsed.events : []
    };
  } catch {
    return createEmptyUsageState();
  }
}

function saveUsageAnalyticsState(state: UsageAnalyticsState): void {
  try {
    localStorage.setItem(STORAGE_KEY_ANALYTICS, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function recordUsageEvent(params: {
  type: UsageEventType;
  label: string;
  section?: string;
  detail?: string;
  user?: Pick<User, 'personnelCode' | 'name' | 'company'> | null;
}): void {
  if (typeof window === 'undefined') return;
  const actor = params.user || activeUserContext;
  if (!actor) return;

  const state = loadUsageAnalyticsState();
  const nowMs = Date.now();

  if (params.type === 'login') {
    state.totalLogins += 1;
  } else if (params.type === 'view') {
    state.totalViews += 1;
    const secKey = params.section || params.label;
    state.viewsBySection[secKey] = (state.viewsBySection[secKey] || 0) + 1;
  } else if (params.type === 'download') {
    state.totalDownloads += 1;
    state.downloadsByItem[params.label] = (state.downloadsByItem[params.label] || 0) + 1;
  } else if (params.type === 'upload') {
    state.totalUploads += 1;
  } else if (params.type === 'workflow') {
    state.totalWorkflowActions += 1;
  }

  const event: UsageEvent = {
    id: `ev-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    timestampMs: nowMs,
    dateFa: getTodayPersianDate(),
    timeFa: getCurrentTimeFa(),
    type: params.type,
    label: params.label,
    section: params.section,
    detail: params.detail,
    personnelCode: actor.personnelCode,
    userName: actor.name,
    company: actor.company
  };

  state.events = [event, ...state.events].slice(0, MAX_STORED_EVENTS);
  saveUsageAnalyticsState(state);
  notifyUpdate();
}

export function recordUsageDownload(label: string, detail?: string): void {
  recordUsageEvent({
    type: 'download',
    label,
    detail
  });
}

function readRawPresence(): Record<string, ActivePresenceSession> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESENCE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ActivePresenceSession>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRawPresence(map: Record<string, ActivePresenceSession>): void {
  try {
    localStorage.setItem(STORAGE_KEY_PRESENCE, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function heartbeatPresence(
  user: Pick<User, 'personnelCode' | 'name' | 'company'>,
  currentView: string
): void {
  if (typeof window === 'undefined') return;
  const sid = getTabSessionId();
  const nowMs = Date.now();
  const map = readRawPresence();

  // Prune stale sessions
  for (const key of Object.keys(map)) {
    if (!map[key] || nowMs - map[key].lastSeenMs > PRESENCE_STALE_MS) {
      delete map[key];
    }
  }

  const existing = map[sid];
  map[sid] = {
    sessionId: sid,
    personnelCode: user.personnelCode,
    userName: user.name,
    company: user.company,
    currentView,
    enteredAtMs: existing?.enteredAtMs || nowMs,
    lastSeenMs: nowMs,
    lastSeenTimeFa: getCurrentTimeFa()
  };

  writeRawPresence(map);
  notifyUpdate();
}

export function removePresenceSession(): void {
  if (typeof window === 'undefined') return;
  const sid = getTabSessionId();
  const map = readRawPresence();
  if (map[sid]) {
    delete map[sid];
    writeRawPresence(map);
    notifyUpdate();
  }
}

export function getActivePresenceSessions(): ActivePresenceSession[] {
  const nowMs = Date.now();
  const map = readRawPresence();
  return Object.values(map)
    .filter(s => s && nowMs - s.lastSeenMs <= PRESENCE_STALE_MS)
    .sort((a, b) => b.lastSeenMs - a.lastSeenMs);
}

export function resetUsageAnalytics(): void {
  saveUsageAnalyticsState(createEmptyUsageState());
  notifyUpdate();
}

export function subscribeUsageAnalytics(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY_ANALYTICS || e.key === STORAGE_KEY_PRESENCE) {
      listener();
    }
  };
  const ch = getChannel();
  const handleChannelMessage = () => listener();

  window.addEventListener(INTERNAL_UPDATE_EVENT, listener);
  window.addEventListener('storage', handleStorage);
  ch?.addEventListener('message', handleChannelMessage);

  return () => {
    window.removeEventListener(INTERNAL_UPDATE_EVENT, listener);
    window.removeEventListener('storage', handleStorage);
    ch?.removeEventListener('message', handleChannelMessage);
  };
}

export function exportUsageAnalyticsCsv(events: UsageEvent[]): void {
  const headers = [
    'تاریخ',
    'ساعت',
    'نوع فعالیت',
    'شرح اقدام',
    'بخش سامانه',
    'کاربر',
    'کد پرسنلی',
    'شرکت',
    'جزئیات'
  ];

  const escapeCsv = (val?: string | number | null) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (str.includes(',') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = events.map(ev =>
    [
      ev.dateFa,
      ev.timeFa,
      getEventTypeLabel(ev.type),
      ev.label,
      ev.section ? getSectionDisplayLabel(ev.section) : '',
      ev.userName,
      ev.personnelCode,
      ev.company ? COMPANIES[ev.company]?.shortName || ev.company : 'معاونت / مدیرکل',
      ev.detail || ''
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csvContent = `\uFEFF${headers.map(escapeCsv).join(',')}\n${rows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'گزارش_بازدید_و_استفاده_از_سامانه.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
