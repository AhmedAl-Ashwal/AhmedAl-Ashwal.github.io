// Strings of the themes view as {en, ar} pairs (render with ctx.t). {name} placeholders are filled by fill().
// In Arabic a "theme" is "تصميم" (a design), as in the rest of the admin.
export const S = {
  title: { en: 'Themes', ar: 'التصاميم' },
  desc: {
    en: 'Choose which designs visitors can use, which one they see first, and adjust the colours of each design. Edits show in the preview and go live when you publish.',
    ar: 'اختر التصاميم المتاحة للزوار، والتصميم الذي يظهر لهم أولًا، وعدّل ألوان كل تصميم. تظهر التعديلات في المعاينة وتُنشر عند الضغط على نشر.',
  },

  // default
  defTitle: { en: 'Default theme', ar: 'التصميم الافتراضي' },
  defLabel: { en: 'The first design a new visitor sees', ar: 'أول تصميم يراه الزائر الجديد' },
  defRandom: { en: 'Random for new visitors (A/B test)', ar: 'عشوائي للزوار الجدد (اختبار A/B)' },
  defOff: { en: '{name} (not enabled)', ar: '{name} (غير مفعّل)' },
  defSpecific: { en: 'Every new visitor starts on {name}. A visitor who picks another design keeps that choice, remembered in a cookie.', ar: 'يبدأ كل زائر جديد بتصميم {name}. ومن يختار تصميمًا آخر يحتفظ باختياره، ويُحفظ في ملف تعريف ارتباط.' },
  defRandomText: { en: 'Each new visitor gets one of the enabled designs at random and keeps it. After a few weeks, compare the numbers below to see which design holds attention best.', ar: 'يحصل كل زائر جديد على أحد التصاميم المفعّلة عشوائيًا ويحتفظ به. بعد أسابيع قارن الأرقام أدناه لتعرف أي تصميم يحافظ على الانتباه أكثر.' },

  // problems (codes from themeSettingsProblems)
  pNone: { en: 'Enable at least one design, or visitors would have nothing to see.', ar: 'فعّل تصميمًا واحدًا على الأقل وإلا فلن يجد الزوار ما يعرض لهم.' },
  pDefaultOff: { en: 'The default design “{name}” is not enabled. Enable it, or choose another default, or Random.', ar: 'التصميم الافتراضي «{name}» غير مفعّل. فعّله أو اختر تصميمًا افتراضيًا آخر أو الخيار العشوائي.' },
  pUnknown: { en: 'Choose a default design.', ar: 'اختر تصميمًا افتراضيًا.' },

  // enabled set
  setTitle: { en: 'Available designs', ar: 'التصاميم المتاحة' },
  setDesc: { en: 'Tick the designs visitors may use. The numbers cover the last 30 days.', ar: 'حدّد التصاميم التي يمكن للزوار استخدامها. الأرقام تغطي آخر 30 يومًا.' },
  isDefault: { en: 'Default', ar: 'افتراضي' },
  enabled: { en: 'Enabled', ar: 'مفعّل' },
  preview: { en: 'Preview', ar: 'معاينة' },
  previewOf: { en: 'Preview {name} in a new tab', ar: 'معاينة {name} في تبويب جديد' },
  colours: { en: 'Colours', ar: 'الألوان' },
  coloursOf: { en: 'Edit the colours of {name}', ar: 'تعديل ألوان {name}' },
  changedN: { en: '{n} colours changed', ar: 'تغيّر {n} ألوان' },
  changedOne: { en: '1 colour changed', ar: 'تغيّر لون واحد' },
  statsLoading: { en: 'Loading visitor numbers', ar: 'جارٍ تحميل أرقام الزوار' },
  statsFail: { en: 'Visitor numbers are not available right now. You can still change everything else.', ar: 'أرقام الزوار غير متاحة حاليًا. يمكنك تعديل كل ما عداها.' },
  statsOff: { en: 'Visitor numbers will appear here once analytics are available on this server.', ar: 'ستظهر أرقام الزوار هنا عندما تتوفر التحليلات على هذا الخادم.' },
  statsNone: { en: 'No visits yet', ar: 'لا زيارات بعد' },
  visits: { en: '{n} visits', ar: '{n} زيارة' },
  visitsOne: { en: '1 visit', ar: 'زيارة واحدة' },
  avg: { en: 'average {t}', ar: 'المتوسط {t}' },
  actions: { en: '{n} actions', ar: '{n} إجراء' },
  share: { en: '{p}% of visits', ar: '{p}% من الزيارات' },

  // switcher
  swTitle: { en: 'Theme switcher', ar: 'مبدّل التصميم' },
  swLabel: { en: 'Show the theme switcher to visitors', ar: 'إظهار مبدّل التصميم للزوار' },
  swHint: { en: 'When off, visitors cannot change the design from the site. The message and commands buttons stay.', ar: 'عند الإيقاف لا يستطيع الزوار تغيير التصميم من الموقع. يبقى زرّا الرسالة والأوامر.' },

  // colours
  colTitle: { en: 'Design colours', ar: 'ألوان التصاميم' },
  colDesc: { en: 'Change the main colours of one design. The check beside each colour shows how readable it is on the page background and against the text colour. AA needs 4.5 to 1 for normal text and 3 to 1 for large text and interface parts. Background and panel colours are meant to sit close to the page background, so check the text and accent colours.', ar: 'غيّر الألوان الرئيسية لتصميم واحد. يوضح الفحص بجانب كل لون مدى وضوحه على خلفية الصفحة وبجانب لون النص. يتطلب مستوى AA نسبة 4.5 إلى 1 للنص العادي و3 إلى 1 للنص الكبير وعناصر الواجهة. ألوان الخلفية واللوحات تكون قريبة من خلفية الصفحة عادةً، لذلك افحص ألوان النص والألوان المميزة.' },
  colPick: { en: 'Design', ar: 'التصميم' },
  colLoading: { en: 'Loading the colour list', ar: 'جارٍ تحميل قائمة الألوان' },
  colFail: { en: 'The colour list could not be loaded.', ar: 'تعذّر تحميل قائمة الألوان.' },
  colNone: { en: 'This design has no editable colours.', ar: 'هذا التصميم ليس فيه ألوان قابلة للتعديل.' },
  colDefault: { en: 'Default {hex}', ar: 'الافتراضي {hex}' },
  colReset: { en: 'Reset', ar: 'إعادة الضبط' },
  colResetOf: { en: 'Reset {name} to its default colour', ar: 'إعادة {name} إلى لونه الافتراضي' },
  colResetAll: { en: 'Reset all colours of this design', ar: 'إعادة كل ألوان هذا التصميم' },
  colResetDone: { en: 'Colours of {name} reset', ar: 'أُعيدت ألوان {name} إلى الافتراضي' },
  undo: { en: 'Undo', ar: 'تراجع' },
  onBg: { en: 'On the page background', ar: 'على خلفية الصفحة' },
  onFg: { en: 'Next to the text colour', ar: 'بجانب لون النص' },
  isBg: { en: 'This is the page background', ar: 'هذا هو لون خلفية الصفحة' },
  isFg: { en: 'This is the text colour', ar: 'هذا هو لون النص' },
  lvAaa: { en: 'AAA', ar: 'AAA' },
  lvAa: { en: 'AA', ar: 'AA' },
  lvLarge: { en: 'Large text only', ar: 'للنص الكبير فقط' },
  lvFail: { en: 'Fails AA', ar: 'لا يحقق AA' },
  lvHintAaa: { en: 'Excellent: 7 to 1 or more.', ar: 'ممتاز: 7 إلى 1 أو أكثر.' },
  lvHintAa: { en: 'Good for all text: 4.5 to 1 or more.', ar: 'جيد لكل النصوص: 4.5 إلى 1 أو أكثر.' },
  lvHintLarge: { en: 'Readable only as large text and interface parts (3 to 1 or more). Too faint for body text.', ar: 'مقروء للنص الكبير وعناصر الواجهة فقط (3 إلى 1 أو أكثر). خافت جدًا لنص المحتوى.' },
  lvHintFail: { en: 'Too faint: below 3 to 1.', ar: 'خافت جدًا: أقل من 3 إلى 1.' },
  livePreview: { en: 'Live preview', ar: 'معاينة مباشرة' },
  liveShow: { en: 'Show live preview', ar: 'إظهار المعاينة المباشرة' },
  liveHide: { en: 'Hide live preview', ar: 'إخفاء المعاينة المباشرة' },
  liveTitle: { en: 'Live preview of {name}', ar: 'معاينة مباشرة لتصميم {name}' },
  openTab: { en: 'Open in a new tab', ar: 'فتح في تبويب جديد' },
  colorOf: { en: '{name} colour', ar: 'لون {name}' },
};

/** Replace {name} placeholders. */
export function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? String(vars[k]) : m));
}
