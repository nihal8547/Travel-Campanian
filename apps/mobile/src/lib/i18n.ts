import { I18nManager } from 'react-native';
import { getLocales } from 'expo-localization';

export type Locale = 'en' | 'ar' | 'ml';
const en = {
  hello: 'Marhaba', askWayla: 'Ask Wayla anything…', home: 'Home', wayla: 'Wayla', trip: 'Trip', explore: 'Explore', me: 'Me',
  hereNow: "I'm here now", hereNowSub: 'Ideas around you right now', planWeekend: 'Plan my weekend', flightsHome: 'Flights home', offers: 'Offers', events: 'Events today',
  thinking: 'Wayla is checking live info…', typing: 'Wayla is typing…', listening: 'Listening… tap to stop', send: 'Send', speak: 'Speak',
  steps: (t: number, c: number) => `Thought through ${t} step${t === 1 ? '' : 's'} · ${c} live check${c === 1 ? '' : 's'}`,
  aiLabel: 'AI reply · can make mistakes', report: 'Report', reported: 'Thanks, we will review it',
  sources: 'Sources', approve: 'Approve plan', reverify: 'Re-check now', verified: 'Verified', needsReview: 'Needs your review', planReady: 'Plan created 🎉',
  startTrip: 'Start trip', endTrip: 'End trip', covered: 'Covered', next: 'Next', leaveBy: 'Leave by', undo: 'Undo', noTrip: 'No trip running', noTripSub: 'Approve a plan with Wayla, then start it here.',
  locTitle: 'Use your location?', locBody: 'Wayla uses your location to show places near you, check traffic, and in trip mode to mark stops as covered. Trip mode runs only after you press Start trip, shows a notification while running, and stops when you end the trip. We never sell your location.',
  locAllow: 'Allow location', locManual: 'Choose my area instead',
  consentTitle: 'Before we chat', consentBody: 'Wayla is powered by AI. To answer you, your messages, your approximate location and your preferences are sent to our AI provider (Google Gemini) and to Google Maps services. Voice messages are turned into text and not stored. Chats are deleted after 90 days.', consentAgree: 'I agree', consentLater: 'Not now', privacy: 'Privacy policy',
  weekendDrop: 'Weekend Drop (Thursday deals, max 2 a week)', fareAlerts: 'Fare alerts', language: 'Language', deleteAccount: 'Delete my account', exportData: 'Download my data',
  deleteConfirm: 'This deletes your account, plans and chats for good. Continue?', cancel: 'Cancel', delete: 'Delete', version: 'Version',
  fromWeb: 'From the web, please check before you go', farePriceNote: 'Recent fares from our partner. Prices can change; book on the partner site.',
  to: 'To', month: 'Month', search: 'Search', cheapest: 'Cheapest', seeOnPartner: 'See on partner site',
  onboardTitle: 'What do you enjoy?', onboardSub: 'Pick a few. Wayla uses this to plan for you.', resident: 'I live in Qatar', tourist: 'Visiting Qatar', continue: 'Continue', kids: 'With kids',
  error: 'Something went wrong. Please try again.', offline: 'You seem offline.', meetWayla: 'Meet Wayla', meetSub: 'Your Gen-Z buddy for weekends in Qatar. Ask in your own words, by text or voice.',
};
type Dict = typeof en;
const ar: Partial<Dict> = {
  hello: 'مرحبا', askWayla: 'اسأل وايلا أي شيء…', home: 'الرئيسية', wayla: 'وايلا', trip: 'الرحلة', explore: 'استكشف', me: 'حسابي',
  hereNow: 'أنا هنا الآن', hereNowSub: 'أفكار قريبة منك الآن', planWeekend: 'خطط لعطلتي', flightsHome: 'رحلات إلى الوطن', offers: 'العروض', events: 'فعاليات اليوم',
  thinking: 'وايلا تتحقق من المعلومات الحية…', typing: 'وايلا تكتب…', send: 'إرسال', speak: 'تحدث', aiLabel: 'رد بالذكاء الاصطناعي · قد يخطئ', report: 'إبلاغ', sources: 'المصادر',
  approve: 'اعتماد الخطة', startTrip: 'ابدأ الرحلة', endTrip: 'إنهاء الرحلة', covered: 'تمت الزيارة', next: 'التالي', undo: 'تراجع',
  locAllow: 'السماح بالموقع', locManual: 'اختر منطقتي', consentAgree: 'أوافق', consentLater: 'ليس الآن', privacy: 'سياسة الخصوصية',
  deleteAccount: 'حذف حسابي', exportData: 'تنزيل بياناتي', cancel: 'إلغاء', delete: 'حذف', version: 'الإصدار', continue: 'متابعة', language: 'اللغة',
};
const ml: Partial<Dict> = {
  hello: 'Hai', askWayla: 'Wayla-yodu enthum chodikku…', hereNow: 'Njan ippo ivide und', hereNowSub: 'Aduthulla nalla sthalangal', planWeekend: 'Weekend plan cheyyu', flightsHome: 'Naattilekku flight',
  thinking: 'Wayla live info check cheyyunnu…', typing: 'Wayla type cheyyunnu…', approve: 'Plan OK aakku', startTrip: 'Trip thudangu', endTrip: 'Trip nirthu', covered: 'Kandu',
  consentAgree: 'Sammathichu', consentLater: 'Pinne', continue: 'Munnottu',
};
const DICTS: Record<Locale, Partial<Dict>> = { en, ar, ml };

let current: Locale = 'en';
export function initLocale(saved?: string | null): Locale {
  const sys = getLocales()[0]?.languageCode;
  current = (saved as Locale) ?? (sys === 'ar' ? 'ar' : 'en');
  applyRtl();
  return current;
}
export function setLocale(l: Locale) { current = l; applyRtl(); }
export const locale = () => current;
export const isRtl = () => current === 'ar';
function applyRtl() {
  const rtl = current === 'ar';
  I18nManager.allowRTL(rtl);
  if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl); // takes effect after reload
}
export function t<K extends keyof Dict>(k: K): Dict[K] {
  return ((DICTS[current] as Dict)[k] ?? en[k]) as Dict[K];
}
