// Interface strings of the content views (English and Arabic). They live here, not in i18n.js, so the views stay
// self-contained. Render them with createT(ctx) from content-ui.js; T(key, { n }) fills {n}.
// No dashes as punctuation and no emoji in any string.

/** Names of document paths and fields, used to describe where a validation problem is. */
export const FIELD = {
  profile: { en: 'Profile', ar: 'الملف الشخصي' },
  hero: { en: 'Hero', ar: 'الواجهة الرئيسية' },
  nav: { en: 'Navigation', ar: 'التنقل' },
  about: { en: 'About', ar: 'نبذة' },
  contact: { en: 'Contact', ar: 'التواصل' },
  status: { en: 'Status', ar: 'الحالة' },
  titles: { en: 'Section titles', ar: 'عناوين الأقسام' },
  seo: { en: 'Search', ar: 'محركات البحث' },
  sections: { en: 'Sections', ar: 'الأقسام' },
  domains: { en: 'Domains', ar: 'المجالات' },
  skills: { en: 'Skills', ar: 'المهارات' },
  projects: { en: 'Projects', ar: 'المشاريع' },
  log: { en: 'Experience', ar: 'الخبرة' },
  courses: { en: 'Courses', ar: 'الدورات' },
  languages: { en: 'Languages', ar: 'اللغات' },
  services: { en: 'Services', ar: 'الخدمات' },
  ui: { en: 'Site controls', ar: 'عناصر الموقع' },
  themeText: { en: 'Theme texts', ar: 'نصوص التصاميم' },
  name: { en: 'Name', ar: 'الاسم' },
  title: { en: 'Title', ar: 'العنوان' },
  email: { en: 'Email', ar: 'البريد الإلكتروني' },
  phone: { en: 'Phone', ar: 'الهاتف' },
  whatsapp: { en: 'WhatsApp', ar: 'واتساب' },
  github: { en: 'GitHub', ar: 'GitHub' },
  linkedin: { en: 'LinkedIn', ar: 'LinkedIn' },
  site: { en: 'Website', ar: 'الموقع' },
  years: { en: 'Years', ar: 'السنوات' },
  erpApps: { en: 'ERP apps', ar: 'تطبيقات ERP' },
  guidePdf: { en: 'Price guide', ar: 'دليل الأسعار' },
  lede: { en: 'Intro', ar: 'المقدمة' },
  ctaEstimate: { en: 'Estimate button', ar: 'زر التقدير' },
  ctaProjects: { en: 'Projects button', ar: 'زر المشاريع' },
  p1: { en: 'First paragraph', ar: 'الفقرة الأولى' },
  p2: { en: 'Second paragraph', ar: 'الفقرة الثانية' },
  on: { en: 'Shown', ar: 'ظاهر' },
  available: { en: 'Availability', ar: 'التوفر' },
  description: { en: 'Description', ar: 'الوصف' },
  ogImage: { en: 'Share image', ar: 'صورة المشاركة' },
  id: { en: 'Id', ar: 'المعرّف' },
  label: { en: 'Label', ar: 'التسمية' },
  summary: { en: 'Summary', ar: 'الملخص' },
  domain: { en: 'Domain', ar: 'المجال' },
  extra: { en: 'Secondary', ar: 'ثانوية' },
  code: { en: 'Code', ar: 'الرمز' },
  sector: { en: 'Sector', ar: 'القطاع' },
  role: { en: 'Role', ar: 'الدور' },
  highlights: { en: 'Highlights', ar: 'أبرز الأرقام' },
  value: { en: 'Value', ar: 'القيمة' },
  stack: { en: 'Technologies', ar: 'التقنيات' },
  detail: { en: 'Case study', ar: 'دراسة الحالة' },
  context: { en: 'Context', ar: 'السياق' },
  built: { en: 'What was built', ar: 'ما تم بناؤه' },
  engineering: { en: 'Engineering notes', ar: 'الجانب الهندسي' },
  visible: { en: 'Visibility', ar: 'الظهور' },
  from: { en: 'From', ar: 'من' },
  to: { en: 'Until', ar: 'إلى' },
  org: { en: 'Organisation', ar: 'الجهة' },
  points: { en: 'Key points', ar: 'النقاط' },
  edu: { en: 'Education', ar: 'تعليم' },
  head: { en: 'Current role', ar: 'الدور الحالي' },
  en: { en: 'English', ar: 'الإنجليزية' },
  ar: { en: 'Arabic', ar: 'العربية' },
};

export const STR = {};
const s = (key, en, ar) => {
  STR[key] = { en, ar };
};

// ---- problems summary (all views)
s('issues.region', 'Problems in this section', 'مشكلات في هذا القسم');
s('issues.one', '1 problem', 'مشكلة واحدة');
s('issues.two', '2 problems', 'مشكلتان');
s('issues.n', '{n} problems', '{n} مشكلات');
s('issues.note', 'Publishing stays off until these are fixed.', 'لن يمكن النشر قبل إصلاحها.');
s('issues.more', 'and {n} more', 'و{n} أخرى');
s('hints.one', '1 suggestion', 'اقتراح واحد');
s('hints.two', '2 suggestions', 'اقتراحان');
s('hints.n', '{n} suggestions', '{n} اقتراحات');

// ---- profile
s('profile.desc', 'Your name, how people reach you, your links and the numbers shown on the site.', 'اسمك وطرق التواصل معك وروابطك والأرقام التي تظهر في الموقع.');
s('profile.identity', 'Identity', 'الهوية');
s('profile.name', 'Name', 'الاسم');
s('profile.jobTitle', 'Professional title', 'المسمى المهني');
s('profile.jobTitleHint', 'The line under your name, for example Systems Engineer.', 'السطر الذي يظهر تحت اسمك، مثل مهندس أنظمة.');
s('profile.contact', 'Contact details', 'بيانات التواصل');
s('profile.contactDesc', 'Used by the contact buttons and the message form.', 'تُستخدم في أزرار التواصل ونموذج الرسائل.');
s('profile.email', 'Email', 'البريد الإلكتروني');
s('profile.phone', 'Phone', 'الهاتف');
s('profile.whatsapp', 'WhatsApp number', 'رقم واتساب');
s('profile.whatsappHint', 'Digits only, with the country code and no plus sign.', 'أرقام فقط مع رمز الدولة ودون علامة +.');
s('profile.links', 'Links', 'الروابط');
s('profile.site', 'Website address', 'عنوان الموقع');
s('profile.siteHint', 'The full address, starting with https://.', 'العنوان الكامل ويبدأ بـ \u2066https://\u2069.');
s('profile.guide', 'Price guide PDF', 'ملف دليل الأسعار (PDF)');
s('profile.guideHint', 'A path on this site such as /assets/files/guide.pdf, or a full address.', 'مسار داخل الموقع مثل \u2066/assets/files/guide.pdf\u2069 أو عنوان كامل.');
s('profile.numbers', 'Headline numbers', 'الأرقام الرئيسية');
s('profile.numbersDesc', 'Short values shown in the hero and the about section.', 'قيم قصيرة تظهر في الواجهة الرئيسية وقسم النبذة.');
s('profile.years', 'Years of experience', 'سنوات الخبرة');
s('profile.yearsHint', 'Written as you want it shown, for example 2+.', 'تُكتب كما تريد أن تظهر، مثل 2+.');
s('profile.erpApps', 'ERP apps built', 'تطبيقات ERP المنجزة');
s('profile.erpAppsHint', 'For example 18.', 'مثل 18.');

// ---- about
s('about.desc', 'Two paragraphs, each up to {n} characters, in English and in Arabic.', 'فقرتان، كل واحدة حتى {n} حرف، بالإنجليزية والعربية.');
s('about.p1', 'First paragraph', 'الفقرة الأولى');
s('about.p1Desc', 'Who you are and what you build.', 'من أنت وماذا تبني.');
s('about.p2', 'Second paragraph', 'الفقرة الثانية');
s('about.p2Desc', 'How you work, or what clients can expect.', 'طريقة عملك أو ما يتوقعه العملاء.');

// ---- hero
s('hero.desc', 'The first screen visitors see: the headline, the intro, the two buttons and your availability.', 'أول ما يراه الزائر: العنوان والمقدمة والزران وحالة التوفر.');
s('hero.headline', 'Headline and intro', 'العنوان والمقدمة');
s('hero.title', 'Headline', 'العنوان الرئيسي');
s('hero.titleHint', 'One short sentence.', 'جملة قصيرة واحدة.');
s('hero.lede', 'Intro', 'المقدمة');
s('hero.buttons', 'Buttons', 'الأزرار');
s('hero.buttonsDesc', 'The labels of the two main buttons.', 'نصوص الزرين الرئيسيين.');
s('hero.ctaEstimate', 'Estimate button', 'زر تقدير التكلفة');
s('hero.ctaEstimateHint', 'Opens the price estimator.', 'يفتح حاسبة الأسعار.');
s('hero.ctaProjects', 'Projects button', 'زر المشاريع');
s('hero.ctaProjectsHint', 'Scrolls to the projects.', 'ينتقل إلى المشاريع.');
s('hero.availability', 'Availability', 'التوفر');
s('hero.availabilityDesc', 'The small status line with a dot, shown near the hero and in the contact section.', 'سطر الحالة الصغير ذو النقطة، يظهر قرب الواجهة الرئيسية وفي قسم التواصل.');
s('hero.statusOn', 'Show that I am available', 'إظهار أنني متاح للعمل');
s('hero.available', 'Availability line', 'نص التوفر');
s('hero.availableHint', 'For example: Available for projects.', 'مثل: متاح للمشاريع.');
s('hero.read', 'How the text reads', 'كيف يُقرأ النص');
s('hero.readDesc', 'Plain text only. Each theme sets its own fonts and layout.', 'نص مجرد فقط. لكل تصميم خطوطه وتخطيطه.');

// ---- skills and domains
s('skills.desc', 'Domains group your skills. Projects pick their technologies from the skills listed here.', 'المجالات تجمع مهاراتك، وتختار المشاريع تقنياتها من المهارات المدرجة هنا.');
s('skills.domains', 'Domains', 'المجالات');
s('skills.domainsDesc', 'The headings the skills are grouped under. The id is made from the English name and does not change.', 'العناوين التي تُجمع تحتها المهارات. يُنشأ المعرّف من الاسم الإنجليزي ولا يتغير.');
s('skills.noDomains', 'No domains yet. Add one below.', 'لا توجد مجالات بعد. أضف مجالاً أدناه.');
s('skills.domainName', 'Domain name', 'اسم المجال');
s('skills.domainSummary', 'Short description', 'وصف قصير');
s('skills.count', 'Skills: {n}', 'المهارات: {n}');
s('skills.matches', '{n} of {total}', '{n} من {total}');
s('skills.moveBtn', 'Move skills to another domain', 'نقل المهارات إلى مجال آخر');
s('skills.moveTitle', 'Move skills', 'نقل المهارات');
s('skills.moveText', `{n} skills of "{name}" will move to the domain you choose.`, `سيتم نقل {n} من مهارات "{name}" إلى المجال الذي تختاره.`);
s('skills.moveTo', 'Move to', 'النقل إلى');
s('skills.moveAction', 'Move skills', 'نقل المهارات');
s('skills.moved', `Moved {n} skills to "{to}". The empty domain can be deleted now.`, `تم نقل {n} من المهارات إلى "{to}". يمكن الآن حذف المجال الفارغ.`);
s('skills.noOther', 'There is no other domain to move them to. Add another domain first.', 'لا يوجد مجال آخر لنقلها إليه. أضف مجالاً آخر أولاً.');
s('skills.blockedTitle', 'This domain still has skills', 'لا يزال في هذا المجال مهارات');
s('skills.blocked', `"{name}" has {n} skills, so it cannot be deleted yet. Move them to another domain first, then delete it.`, `يحتوي "{name}" على {n} من المهارات، لذلك لا يمكن حذفه الآن. انقلها إلى مجال آخر أولاً ثم احذفه.`);
s('skills.delDomain', 'Delete this domain?', 'حذف هذا المجال؟');
s('skills.delDomainText', `"{name}" has no skills and will be removed.`, `لا يحتوي "{name}" على مهارات وسيُحذف.`);
s('skills.deleted', `"{name}" deleted.`, `تم حذف "{name}".`);
s('skills.deletedFrom', `"{name}" deleted and removed from {n} projects.`, `تم حذف "{name}" وإزالتها من {n} من المشاريع.`);
s('skills.newDomainEn', 'Domain name in English', 'اسم المجال بالإنجليزية');
s('skills.newDomainAr', 'Domain name in Arabic', 'اسم المجال بالعربية');
s('skills.addDomain', 'Add domain', 'إضافة مجال');
s('skills.addedDomain', `Domain "{name}" added. Fill in its description.`, `تمت إضافة المجال "{name}". أكمل وصفه.`);
s('skills.needName', 'Enter the name in English.', 'أدخل الاسم بالإنجليزية.');
s('skills.needBoth', 'Enter the name in English and in Arabic.', 'أدخل الاسم بالإنجليزية وبالعربية.');
s('skills.skills', 'Skills', 'المهارات');
s('skills.skillsDesc', 'Grouped by domain. Change the domain of a skill from its own row.', 'مجمّعة حسب المجال. غيّر مجال أي مهارة من صفها.');
s('skills.filter', 'Filter skills', 'تصفية المهارات');
s('skills.noMatch', 'No skill matches that search.', 'لا توجد مهارة تطابق البحث.');
s('skills.noSkills', 'No skills in this domain yet.', 'لا توجد مهارات في هذا المجال بعد.');
s('skills.name', 'Skill name', 'اسم المهارة');
s('skills.domain', 'Domain', 'المجال');
s('skills.missing', 'missing', 'غير موجود');
s('skills.extra', 'Secondary skill', 'مهارة ثانوية');
s('skills.extraHint', 'Shown as something you also use, after the main skills.', 'تظهر كأداة تستخدمها أيضاً، بعد المهارات الأساسية.');
s('skills.extraBadge', 'Secondary', 'ثانوية');
s('skills.usage', 'Used by', 'مستخدمة في');
s('skills.usedBy', '{n} projects', '{n} من المشاريع');
s('skills.unused', 'No project uses it', 'لا يستخدمها أي مشروع');
s('skills.newSkillEn', 'Skill name in English', 'اسم المهارة بالإنجليزية');
s('skills.newSkillAr', 'Arabic name (optional)', 'الاسم بالعربية (اختياري)');
s('skills.addSkill', 'Add skill', 'إضافة مهارة');
s('skills.addedSkill', `Skill "{name}" added.`, `تمت إضافة المهارة "{name}".`);
s('skills.delSkill', 'Delete this skill?', 'حذف هذه المهارة؟');
s('skills.delSkillUsed', `"{name}" is used by {n} projects ({projects}). Deleting it also removes it from their technologies.`, `تُستخدم "{name}" في {n} من المشاريع ({projects}). حذفها يزيلها أيضاً من تقنيات تلك المشاريع.`);
s('skills.unassigned', 'No domain', 'بلا مجال');
s('skills.unassignedHint', 'These skills point to a domain that does not exist. Choose a domain for each one.', 'تشير هذه المهارات إلى مجال غير موجود. اختر مجالاً لكل واحدة.');

// ---- projects
s('proj.desc', 'Every project on the site. Open one to edit its text, numbers, technologies and case study.', 'كل مشاريع الموقع. افتح أي مشروع لتعديل نصه وأرقامه وتقنياته ودراسة الحالة.');
s('proj.search', 'Search projects', 'ابحث في المشاريع');
s('proj.add', 'Add project', 'إضافة مشروع');
s('proj.added', 'New project added and hidden. Fill it in, then switch it on.', 'تمت إضافة مشروع جديد وهو مخفي. أكمل بياناته ثم فعّل ظهوره.');
s('proj.limit', 'You can have at most {n} projects.', 'الحد الأقصى {n} مشروع.');
s('proj.list', 'Projects', 'المشاريع');
s('proj.none', 'No projects yet', 'لا توجد مشاريع بعد');
s('proj.noneText', 'Add the first project to show it on the site.', 'أضف أول مشروع ليظهر في الموقع.');
s('proj.noMatch', 'No project matches that search.', 'لا يوجد مشروع يطابق البحث.');
s('proj.total', 'Projects: {n}', 'المشاريع: {n}');
s('proj.shown', '{n} of {total} projects', '{n} من {total} مشروع');
s('proj.hidden', 'Hidden', 'مخفي');
s('proj.visible', 'Visible on the site', 'ظاهر في الموقع');
s('proj.visibleHint', 'Hidden projects stay here but visitors do not see them.', 'تبقى المشاريع المخفية هنا ولا يراها الزوار.');
s('proj.edit', 'Edit', 'تعديل');
s('proj.stackCount', 'Technologies: {n}', 'التقنيات: {n}');
s('proj.duplicated', 'Project duplicated. The copy is hidden.', 'تم تكرار المشروع. النسخة مخفية.');
s('proj.delete', 'Delete this project?', 'حذف هذا المشروع؟');
s('proj.deleteText', `"{name}" will be removed from the site. You can undo this.`, `سيُزال "{name}" من الموقع. يمكنك التراجع.`);
s('proj.deleted', `"{name}" deleted.`, `تم حذف "{name}".`);
s('proj.back', 'All projects', 'كل المشاريع');
s('proj.basics', 'Basics', 'الأساسيات');
s('proj.code', 'Project code', 'رمز المشروع');
s('proj.codeHint', 'A short reference such as AA-ERP-01. Some themes show it.', 'مرجع قصير مثل AA-ERP-01. تعرضه بعض التصاميم.');
s('proj.years', 'Years', 'السنوات');
s('proj.yearsHint', 'For example 2024 - or 2022 - 2024.', 'مثل 2024 - أو 2022 - 2024.');
s('proj.name', 'Project name', 'اسم المشروع');
s('proj.sector', 'Sector', 'القطاع');
s('proj.role', 'Your role', 'دورك');
s('proj.summary', 'Summary', 'الملخص');
s('proj.summaryDesc', 'Two sentences at most: what the system does and the result it gave.', 'جملتان على الأكثر: ما يفعله النظام والنتيجة التي حققها.');
s('proj.highlights', 'Highlights', 'أبرز الأرقام');
s('proj.highlightsDesc', 'Up to {n} key numbers, each with a short label.', 'حتى {n} أرقام رئيسية، لكل منها تسمية قصيرة.');
s('proj.highlightsNone', 'No highlights.', 'لا توجد أرقام بارزة.');
s('proj.highlightAdd', 'Add highlight', 'إضافة رقم');
s('proj.hlValue', 'Value', 'القيمة');
s('proj.hlValueHint', 'A short number such as 18 or 99%.', 'رقم قصير مثل 18 أو 99%.');
s('proj.hlLabel', 'Label', 'التسمية');
s('proj.stack', 'Technologies', 'التقنيات');
s('proj.stackHint', 'Pick from the skills list. A technology that is not a skill cannot be added: add it under Skills first.', 'اختر من قائمة المهارات. لا يمكن إضافة تقنية ليست مهارة: أضفها أولاً من صفحة المهارات.');
s('proj.stackPicked', 'Chosen technologies', 'التقنيات المختارة');
s('proj.stackEmpty', 'Nothing chosen yet.', 'لم تختر شيئاً بعد.');
s('proj.stackFilter', 'Filter the skills', 'تصفية المهارات');
s('proj.stackRemove', 'Remove', 'إزالة');
s('proj.stackBad', 'This skill does not exist. Remove it.', 'هذه المهارة غير موجودة. أزلها.');
s('proj.stackUnknown', 'That skill does not exist. Add it under Skills first.', 'هذه المهارة غير موجودة. أضفها أولاً من صفحة المهارات.');
s('proj.stackDup', 'Already chosen.', 'مختارة بالفعل.');
s('proj.stackFull', 'A project can list at most {n} technologies.', 'يمكن للمشروع أن يضم {n} تقنية على الأكثر.');
s('proj.detail', 'Case study', 'دراسة الحالة');
s('proj.detailDesc', 'Shown when a visitor opens the project.', 'تظهر عندما يفتح الزائر المشروع.');
s('proj.context', 'Context', 'السياق');
s('proj.contextHint', 'The situation before the project. Optional.', 'الوضع قبل المشروع. اختياري.');
s('proj.built', 'What was built', 'ما تم بناؤه');
s('proj.builtNone', 'No lines yet.', 'لا توجد بنود بعد.');
s('proj.engineering', 'Engineering notes', 'الجانب الهندسي');
s('proj.engineeringNone', 'No lines yet.', 'لا توجد بنود بعد.');
s('proj.lineAdd', 'Add line', 'إضافة بند');

// ---- timeline
s('tl.desc', 'Experience and education, the courses you completed and the languages you speak.', 'الخبرة والتعليم، والدورات التي أتممتها، واللغات التي تتحدثها.');
s('tl.tabs', 'Timeline sections', 'أقسام المسار المهني');
s('tl.tabLog', 'Experience', 'الخبرة');
s('tl.tabCourses', 'Courses', 'الدورات');
s('tl.tabLanguages', 'Languages', 'اللغات');
s('tl.log', 'Experience and education', 'الخبرة والتعليم');
s('tl.logDesc', 'Newest first. Open an entry to edit it.', 'الأحدث أولاً. افتح أي بند لتعديله.');
s('tl.logNone', 'No entries yet.', 'لا توجد بنود بعد.');
s('tl.add', 'Add entry', 'إضافة بند');
s('tl.limit', 'You can have at most {n} entries.', 'الحد الأقصى {n} بنداً.');
s('tl.from', 'From', 'من');
s('tl.to', 'Until', 'إلى');
s('tl.periodHint', 'A year (2024) or a year and month (2024-11).', 'سنة (2024) أو سنة وشهر (2024-11).');
s('tl.toHint', 'Same format as From.', 'بنفس صيغة حقل من.');
s('tl.ongoing', 'Still ongoing', 'مستمر حتى الآن');
s('tl.title', 'Job or course title', 'المسمى');
s('tl.org', 'Organisation and place', 'الجهة والمكان');
s('tl.head', 'Current role', 'الدور الحالي');
s('tl.headHint', 'Marks the entry as your present position.', 'يعلّم البند بأنه منصبك الحالي.');
s('tl.edu', 'Education', 'تعليم');
s('tl.eduHint', 'Shown as study, not as work.', 'يُعرض كدراسة لا كعمل.');
s('tl.headBadge', 'Current', 'الحالي');
s('tl.eduBadge', 'Education', 'تعليم');
s('tl.points', 'Key points', 'النقاط الرئيسية');
s('tl.pointAdd', 'Add point', 'إضافة نقطة');
s('tl.pointsNone', 'No points.', 'لا توجد نقاط.');
s('tl.range', '{from} to {to}', '{from} إلى {to}');
s('tl.present', 'Present', 'الآن');
s('tl.untitled', 'Untitled entry', 'بند بلا عنوان');
s('tl.delete', 'Delete this entry?', 'حذف هذا البند؟');
s('tl.deleteText', `"{name}" will be removed. You can undo this.`, `سيُحذف "{name}". يمكنك التراجع.`);
s('tl.deleted', 'Entry deleted.', 'تم حذف البند.');
s('tl.courses', 'Courses', 'الدورات');
s('tl.coursesDesc', 'Training you completed, one per row.', 'التدريب الذي أنجزته، دورة في كل صف.');
s('tl.coursesNone', 'No courses yet.', 'لا توجد دورات بعد.');
s('tl.courseAdd', 'Add course', 'إضافة دورة');
s('tl.languages', 'Languages', 'اللغات');
s('tl.languagesDesc', 'Languages you speak, with your level.', 'اللغات التي تتحدثها مع مستواك.');
s('tl.languagesNone', 'No languages yet.', 'لا توجد لغات بعد.');
s('tl.languageAdd', 'Add language', 'إضافة لغة');

// ---- texts
s('tx.desc', 'Every text visitors read outside the main sections: navigation, titles, the contact block and the site controls. A changed text can be reset to its default.', 'كل نص يقرؤه الزائر خارج الأقسام الرئيسية: التنقل والعناوين وقسم التواصل وعناصر الموقع. يمكن إرجاع أي نص معدّل إلى الافتراضي.');
s('tx.tabs', 'Kinds of text', 'أنواع النصوص');
s('tx.tabShared', 'Shared texts', 'النصوص المشتركة');
s('tx.tabThemes', 'Theme texts', 'نصوص التصاميم');
s('tx.search', 'Search texts', 'ابحث في النصوص');
s('tx.key', 'Key', 'المفتاح');
s('tx.reset', 'Reset to default', 'استعادة الافتراضي');
s('tx.resetTitle', 'Reset to the default text', 'استعادة النص الافتراضي');
s('tx.changedCount', '{n} of {total} changed', 'تم تغيير {n} من {total}');
s('tx.noMatch', 'No text matches', 'لا يوجد نص مطابق');
s('tx.noMatchText', 'Try the key, or a word in either language.', 'جرّب المفتاح أو كلمة بأي من اللغتين.');
s('tx.g.nav', 'Navigation labels', 'عناوين التنقل');
s('tx.g.titles', 'Section titles', 'عناوين الأقسام');
s('tx.g.contact', 'Contact block', 'قسم التواصل');
s('tx.g.ui', 'Site controls', 'عناصر الموقع');
s('tx.ui.cmd', 'Command palette', 'لوحة الأوامر');
s('tx.ui.contact', 'Contact labels', 'عناوين التواصل');
s('tx.ui.est', 'Estimator', 'حاسبة الأسعار');
s('tx.ui.lang', 'Language', 'اللغة');
s('tx.ui.log', 'Timeline', 'المسار المهني');
s('tx.ui.message', 'Message form', 'نموذج الرسائل');
s('tx.ui.msg', 'Estimate message', 'رسالة التقدير');
s('tx.ui.nav', 'Navigation', 'التنقل');
s('tx.ui.notice', 'Privacy notice', 'إشعار الخصوصية');
s('tx.ui.privacy', 'Privacy', 'الخصوصية');
s('tx.ui.projects', 'Project details', 'تفاصيل المشروع');
s('tx.ui.services', 'Services', 'الخدمات');
s('tx.ui.skip', 'Skip link', 'رابط التخطي');
s('tx.ui.status', 'Status', 'الحالة');
s('tx.ui.themes', 'Theme switcher', 'مبدّل التصاميم');
s('tx.ui.general', 'General', 'عام');
s('tx.themeTitle', 'Theme interface texts', 'نصوص واجهة التصاميم');
s('tx.themeDesc', 'Each theme has small texts of its own, such as button labels. Leave a box empty to keep the theme text, which is shown inside the box.', 'لكل تصميم نصوصه الصغيرة، مثل تسميات الأزرار. اترك الخانة فارغة لإبقاء نص التصميم، وهو ظاهر داخل الخانة.');
s('tx.theme', 'Theme', 'التصميم');
s('tx.overridden', '{n} of {total} changed', 'تم تخصيص {n} من {total}');
s('tx.clear', 'Clear override', 'مسح التخصيص');
s('tx.clearTitle', 'Back to the theme text', 'العودة إلى نص التصميم');
s('tx.clearAll', 'Clear all overrides', 'مسح كل التخصيصات');
s('tx.clearAllText', `Remove {n} changed texts of "{theme}"? The theme goes back to its own wording.`, `إزالة {n} من النصوص المخصصة في "{theme}"؟ سيعود التصميم إلى صياغته الأصلية.`);
s('tx.themeTable', 'Theme texts', 'نصوص التصميم');
s('tx.themeFail', 'The theme texts could not be loaded.', 'تعذر تحميل نصوص التصاميم.');
s('tx.themeNone', 'No theme texts', 'لا توجد نصوص للتصاميم');
s('tx.themeNoneText', 'The themes do not declare any interface text yet.', 'لم تعلن التصاميم عن أي نص للواجهة بعد.');

// ---- sections
s('sec.desc', 'Choose which sections appear, in what order, and what the navigation calls them.', 'اختر الأقسام التي تظهر وترتيبها وما تسميه قائمة التنقل.');
s('sec.order', 'Page order', 'ترتيب الصفحة');
s('sec.orderDesc', 'Drag, or use the arrows, to reorder. The hero always comes first and the footer last.', 'اسحب أو استخدم الأسهم لإعادة الترتيب. الواجهة الرئيسية أولاً دائماً والتذييل أخيراً.');
s('sec.name.hero', 'Hero', 'الواجهة الرئيسية');
s('sec.name.footer', 'Footer', 'التذييل');
s('sec.name.about', 'About', 'نبذة');
s('sec.name.skills', 'Skills', 'المهارات');
s('sec.name.projects', 'Projects', 'المشاريع');
s('sec.name.log', 'Experience', 'الخبرة');
s('sec.name.services', 'Services', 'الخدمات');
s('sec.name.contact', 'Contact', 'تواصل');
s('sec.first', 'Always first', 'دائماً الأول');
s('sec.last', 'Always last', 'دائماً الأخير');
s('sec.editHero', 'Edit the hero', 'تعديل الواجهة الرئيسية');
s('sec.visible', 'Shown on the site', 'ظاهر في الموقع');
s('sec.hidden', 'Hidden', 'مخفي');
s('sec.navLabel', 'Navigation label', 'عنوان التنقل');
s('sec.navHint', 'The word in the menu.', 'الكلمة التي تظهر في القائمة.');
s('sec.servicesWarn', 'The Services section is hidden. The price list and the price estimator are hidden with it.', 'قسم الخدمات مخفي، وتُخفى معه قائمة الأسعار وحاسبة الأسعار.');
s('sec.servicesNote', 'Hiding Services also hides the price estimator.', 'إخفاء الخدمات يخفي حاسبة الأسعار أيضاً.');
s('sec.restore', 'Restore default order', 'استعادة الترتيب الافتراضي');
s('sec.restored', 'Order and visibility restored.', 'تمت استعادة الترتيب والظهور.');
s('sec.navPreview', 'Navigation preview', 'معاينة التنقل');
s('sec.navPreviewDesc', 'The menu visitors get, in this order and in your current language.', 'القائمة التي يراها الزوار، بهذا الترتيب وبلغتك الحالية.');
s('sec.navEmpty', 'Every section is hidden.', 'كل الأقسام مخفية.');

// ---- seo and contact
s('seo.desc', 'How the site appears in search results and when its link is shared, plus the contact block.', 'كيف يظهر الموقع في نتائج البحث وعند مشاركة رابطه، إضافة إلى قسم التواصل.');
s('seo.listing', 'Search listing', 'ظهور الموقع في البحث');
s('seo.listingDesc', 'The title and description used by search engines and link previews.', 'العنوان والوصف اللذان تستخدمهما محركات البحث ومعاينات الروابط.');
s('seo.title', 'Page title', 'عنوان الصفحة');
s('seo.titleHint', 'Aim for up to {n} characters so it is not cut off.', 'اجعله حتى {n} حرفاً كي لا يُقتطع.');
s('seo.description', 'Page description', 'وصف الصفحة');
s('seo.descriptionHint', 'Aim for up to {n} characters.', 'اجعله حتى {n} حرفاً.');
s('seo.empty', 'Empty', 'فارغ');
s('seo.short', 'A little short', 'قصير بعض الشيء');
s('seo.good', 'Good length', 'طول مناسب');
s('seo.long', 'About {n} too long', 'أطول بنحو {n} حرفاً');
s('seo.ogImage', 'Share image', 'صورة المشاركة');
s('seo.ogHint', 'A path on this site such as /assets/images/share.png, or a full address. 1200 by 630 works best.', 'مسار داخل الموقع مثل \u2066/assets/images/share.png\u2069 أو عنوان كامل. أفضل مقاس \u20661200 × 630\u2069.');
s('seo.google', 'Search result preview', 'معاينة نتيجة البحث');
s('seo.googleDesc', 'An approximation of how a search result looks.', 'تقريب لشكل نتيجة البحث.');
s('seo.previewLang', 'Preview language', 'لغة المعاينة');
s('seo.whatsapp', 'WhatsApp link preview', 'معاينة الرابط في واتساب');
s('seo.whatsappDesc', 'How a chat app shows your link.', 'كيف يعرض تطبيق المحادثة رابطك.');
s('seo.noSite', 'Set the website address in Profile', 'حدّد عنوان الموقع في الملف الشخصي');
s('seo.noTitle', 'No title yet', 'لا يوجد عنوان بعد');
s('seo.noDescription', 'No description yet', 'لا يوجد وصف بعد');
s('seo.imgExternal', 'External image (not shown here)', 'صورة خارجية (لا تُعرض هنا)');
s('seo.imgNone', 'No share image', 'لا توجد صورة مشاركة');
s('seo.contact', 'Contact block', 'قسم التواصل');
s('seo.contactDesc', 'The heading and invitation at the end of the page.', 'العنوان والدعوة في نهاية الصفحة.');
s('seo.contactTitle', 'Heading', 'العنوان');
s('seo.contactLede', 'Invitation text', 'نص الدعوة');
s('seo.mirrors', 'Contact details shown there', 'بيانات التواصل المعروضة هناك');
s('seo.email', 'Email', 'البريد الإلكتروني');
s('seo.phone', 'Phone', 'الهاتف');
s('seo.editProfile', 'Change them in Profile', 'عدّلها من الملف الشخصي');
