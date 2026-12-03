export const brand = {
  name: 'DARB', ar: 'درب', en: 'DARB', slogan: { ar: 'طريقك يبدأ من هنا', en: 'Find your next bus' },
  logo: '/icon.png', icon: './assets/icon.png', contact: null, legal: null,
  colors: { red: '#D62839', charcoal: '#202124', gray: '#777B83', light: '#F4F4F5', dark: '#111214', white: '#FFFFFF' },
  typography: { web: '"IBM Plex Sans Arabic", Tahoma, Arial, sans-serif', native: 'System' },
} as const;

export type Locale = 'ar' | 'en';
export const direction = (locale: Locale) => locale === 'ar' ? 'rtl' : 'ltr';
export const baghdad = 'Asia/Baghdad';
export const baghdadDay = (value = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: baghdad }).format(value);
export const dateTime = (value: string | Date, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-IQ' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: baghdad,
  }).format(new Date(value));
export const currency = (value: number, locale: Locale) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-IQ' : 'en-IQ', {
    style: 'currency', currency: 'IQD', maximumFractionDigits: 0,
  }).format(value);

export function normalizeIraqiPhone(value: string): string | null {
  const digits = value.trim().replace(/[٠-٩۰-۹]/g, char => String(char.charCodeAt(0) & 15))
    .replace(/[\s().-]/g, '').replace(/^(?:00)?964(?=7)/, '+964').replace(/^0?(?=7)/, '+964');
  return /^\+9647\d{9}$/.test(digits) ? digits : null;
}

export const messages = {
  ar: {
    home: 'الرئيسية', trips: 'رحلاتي', groups: 'كروبات النقل', tickets: 'التذاكر', profile: 'حسابي',
    where: 'وين وجهتك؟', from: 'الصعود من', to: 'النزول في', date: 'تاريخ السفر', search: 'دوّر على رحلة',
    results: 'الرحلات المتوفرة', select: 'اختار المحطة', seats: 'احجز مقعدك', emptyTrips: 'ما لكينا رحلات بهالتاريخ.',
    emptyStops: 'ماكو محطات عليها رحلات مفتوحة هسه.', emptyBookings: 'ما عندك حجوزات لحد هسه.',
    loading: 'لحظة…', unavailable: 'تعذّر الاتصال. جرّب مرة ثانية.', failed: 'تعذّر إكمال الطلب.',
    signIn: 'تسجيل الدخول', register: 'إنشاء حساب', signOut: 'تسجيل الخروج', name: 'الاسم', email: 'البريد الإلكتروني',
    password: 'كلمة المرور', phone: 'رقم الموبايل', code: 'رمز التحقق', hold: 'احجز مؤقتاً', confirm: 'أكّد الحجز',
    holdUntil: 'المقعد إلك لحد', payOnBoard: 'الدفع عند الصعود', ticketReady: 'تذكرتك جاهزة', cancel: 'إلغاء الحجز',
    track: 'وين وصل الباص؟', live: 'الباص بالطريق', stale: 'آخر موقع معروف', offline: 'الموقع غير متاح',
    noGroups: 'ماكو كروبات متاحة هسه.', join: 'انضم للكروب', save: 'حفظ', driver: 'السائق', refresh: 'تحديث',
    receipt: 'مرجع الحجز', departure: 'الانطلاق', seat: 'المقعد', send: 'إرسال', close: 'إغلاق',
    held: 'حجز مؤقت', confirmed: 'مؤكد', boarded: 'صعد للباص', completed: 'مكتمل', cancelled: 'ملغى',
    expired: 'منتهي', payment_pending: 'بانتظار الدفع', verifyEmail: 'فعّل بريدك الإلكتروني',
    verifyPhone: 'فعّل رقم الموبايل', recovery: 'استرجاع الحساب', devices: 'الأجهزة', noTickets: 'ماكو تذاكر محفوظة.',
    retry: 'حاول مرة ثانية', offlineTicket: 'تذكرة محفوظة. يتم التحقق منها عند الصعود.',
    operator: 'بوابة المشغّل', admin: 'الإدارة', language: 'English', noPermission: 'هذا الإجراء يحتاج صلاحية.',
    price: 'الأقل سعراً', soonest: 'أقرب رحلة', report: 'إرسال شكوى', rating: 'تقييم الرحلة',
    newPassword: 'كلمة المرور الجديدة', share: 'التفاصيل', operatorName: 'شركة النقل',
  },
  en: {
    home: 'Home', trips: 'My trips', groups: 'Transport groups', tickets: 'Tickets', profile: 'Profile',
    where: 'Where are you going?', from: 'Boarding stop', to: 'Drop-off stop', date: 'Travel date', search: 'Find a bus',
    results: 'Available trips', select: 'Select a stop', seats: 'Choose your seat', emptyTrips: 'No trips found for that date.',
    emptyStops: 'There are no stops with open trips yet.', emptyBookings: 'You have no bookings yet.',
    loading: 'Loading…', unavailable: 'Couldn’t connect. Please try again.', failed: 'Couldn’t complete the request.',
    signIn: 'Sign in', register: 'Create account', signOut: 'Sign out', name: 'Name', email: 'Email address',
    password: 'Password', phone: 'Mobile number', code: 'Verification code', hold: 'Hold seat', confirm: 'Confirm booking',
    holdUntil: 'Seat held until', payOnBoard: 'Pay on boarding', ticketReady: 'Your ticket is ready', cancel: 'Cancel booking',
    track: 'Where is my bus?', live: 'Bus is on the way', stale: 'Last known location', offline: 'Location unavailable',
    noGroups: 'No transport groups are available yet.', join: 'Join group', save: 'Save', driver: 'Driver', refresh: 'Refresh',
    receipt: 'Booking reference', departure: 'Departure', seat: 'Seat', send: 'Send', close: 'Close',
    held: 'On hold', confirmed: 'Confirmed', boarded: 'Boarded', completed: 'Completed', cancelled: 'Cancelled',
    expired: 'Expired', payment_pending: 'Payment pending', verifyEmail: 'Verify email',
    verifyPhone: 'Verify mobile number', recovery: 'Recover account', devices: 'Devices', noTickets: 'No saved tickets.',
    retry: 'Try again', offlineTicket: 'Saved ticket. It will be validated at boarding.',
    operator: 'Operator portal', admin: 'Administration', language: 'العربية', noPermission: 'You need permission for this action.',
    price: 'Lowest fare', soonest: 'Earliest trip', report: 'Submit complaint', rating: 'Rate trip',
    newPassword: 'New password', share: 'Details', operatorName: 'Operator',
  },
} as const;
