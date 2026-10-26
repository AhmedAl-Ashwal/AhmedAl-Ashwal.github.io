/* Broadside Poster - interface strings and editable colour tokens.
   Read through SHELL.ui('key'); the dashboard can override any key per theme (SITE.themeText.broadside). */
window.THEME_UI = {
  /* chrome (also present in SITE.ui; the site value wins, these are the fallbacks) */
  'skip': { en: 'Skip to content', ar: 'تخطَّ إلى المحتوى' },
  'nav.aria': { en: 'Primary', ar: 'التنقل الرئيسي' },
  'lang.switch': { en: 'العربية', ar: 'English' },
  'lang.aria': { en: 'Switch to Arabic', ar: 'التبديل إلى الإنجليزية' },
  'message.button': { en: 'Send a message', ar: 'أرسل رسالة' },
  'msg.subject': { en: 'Project estimate request', ar: 'طلب تقدير مشروع' },
  'est.reset': { en: 'Reset', ar: 'إعادة ضبط' },
  'est.sendEmail': { en: 'Send by email', ar: 'إرسال بالبريد' },
  'est.sendWhatsapp': { en: 'Send on WhatsApp', ar: 'إرسال عبر واتساب' },
  'est.increase': { en: 'Increase', ar: 'زيادة' },
  'est.decrease': { en: 'Decrease', ar: 'إنقاص' },
  'log.courses': { en: 'Courses & certificates', ar: 'الدورات والشهادات' },
  'log.languages': { en: 'Languages', ar: 'اللغات' },
  'log.present': { en: 'Present', ar: 'حتى الآن' },
  'projects.role': { en: 'Role', ar: 'الدور' },
  'projects.stack': { en: 'Stack', ar: 'التقنيات' },
  'projects.close': { en: 'Close', ar: 'إغلاق' },
  'services.guide': { en: 'Download the price guide (PDF)', ar: 'تنزيل دليل الأسعار (PDF)' },

  /* hero and about */
  'hero.repress': { en: 'Pull again', ar: 'اسحب من جديد' },
  'about.years': { en: 'years of experience', ar: 'سنوات من الخبرة' },
  'about.apps': { en: 'custom ERP apps', ar: 'تطبيق ERP مخصص' },

  /* skills */
  'skills.domains': { en: 'domains', ar: 'مجالات' },
  'skills.inDomain': { en: 'Skills in', ar: 'مهارات' },
  'skills.none': { en: 'No skills listed for this domain yet.', ar: 'لا توجد مهارات مدرجة لهذا المجال بعد.' },

  /* projects */
  'projects.discuss': { en: 'Ask about a similar system', ar: 'اسأل عن نظام مشابه' },
  'projects.waMsg': { en: 'Hello Ahmed, I would like to discuss a system like: ', ar: 'مرحباً أحمد، أريد مناقشة نظام مثل: ' },

  /* experience */
  'log.when': { en: 'Dates', ar: 'التاريخ' },
  'log.position': { en: 'Position', ar: 'المنصب' },
  'log.org': { en: 'Organisation', ar: 'الجهة' },
  'log.now': { en: 'Now', ar: 'الآن' },
  'log.edu': { en: 'Education', ar: 'التعليم' },

  /* services and estimator */
  'est.total': { en: 'Estimated total', ar: 'الإجمالي التقريبي' },
  'est.none': { en: 'None', ar: 'بدون' },
  'est.choose': { en: 'Choose one', ar: 'اختر واحداً' },
  'est.requires': { en: 'Needs one of:', ar: 'يتطلب أحد هذه:' },
  'est.send': { en: 'Send this estimate', ar: 'أرسل هذا التقدير' },
  'est.subtotal': { en: 'Subtotal', ar: 'المجموع الفرعي' },
  'est.selection': { en: 'Your selection', ar: 'اختيارك' },

  /* contact and footer */
  'contact.openWa': { en: 'Open a chat', ar: 'افتح محادثة' },
  'contact.wa': { en: 'WhatsApp', ar: 'واتساب' },
  'contact.email': { en: 'Email', ar: 'البريد الإلكتروني' },
  'contact.phone': { en: 'Phone', ar: 'الهاتف' },
  'contact.github': { en: 'GitHub', ar: 'GitHub' },
  'contact.linkedin': { en: 'LinkedIn', ar: 'LinkedIn' },
  'contact.write': { en: 'Write to me here', ar: 'اكتب لي هنا' },
  'foot.top': { en: 'Back to top', ar: 'إلى الأعلى' },
  'title.suffix': { en: 'Broadside Poster', ar: 'ملصق الحروف الضخمة' }
};

window.THEME_TOKENS = [
  { var: '--paper', label: { en: 'Paper', ar: 'لون الورق' }, default: '#ECEEF2' },
  { var: '--ink', label: { en: 'Ink', ar: 'لون الحبر' }, default: '#0A0C10' },
  { var: '--cobalt', label: { en: 'Overprint', ar: 'لون الطبقة الثانية' }, default: '#2F5FD0' },
  { var: '--cobalt-lite', label: { en: 'Overprint on dark', ar: 'الطبقة الثانية على الداكن' }, default: '#7C9DEB' },
  { var: '--mute', label: { en: 'Secondary text', ar: 'النص الثانوي' }, default: '#3A404C' }
];
