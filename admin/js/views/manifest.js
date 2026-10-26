// The views the admin shows, in no particular order (each view's meta.group and meta.order place it in the rail).
// To add a view: create admin/js/views/<id>.js (export meta and mount, see ../views.js) and append its id here.
// Ids whose file does not exist yet are skipped, so a worker may list its ids before the files land.
//
// meta.group is one of: 'start', 'content', 'site', 'insights', 'system' (unknown groups sort before 'system').
// Planned ids to append: profile, about, hero, skills, projects, timeline, texts, sections, seo, pricing, themes,
// analytics, visitors, messages, privacy.
export default [
  'overview', 'versions',
  'profile', 'about', 'hero', 'skills', 'projects', 'timeline', 'texts', 'sections', 'seo', // Task 9
  'pricing', 'themes', // Task 10
  'analytics', 'visitors', 'messages', 'privacy', // Task 11
];
