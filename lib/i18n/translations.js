export const DEFAULT_LANGUAGE = 'en';
export const SUPPORTED_LANGUAGES = ['en', 'hi'];
export const LANGUAGE_STORAGE_KEY = 'cp_interface_language';

export function normalizeLanguage(value) {
  return String(value || '').toLowerCase() === 'hi' ? 'hi' : 'en';
}

export function translateSemesterLabel(label, lang = 'en') {
  const raw = String(label || '').trim();
  if (!raw || normalizeLanguage(lang) !== 'hi') return raw;
  const match = raw.match(/^Semester\s+(\d+)$/i);
  if (match) {
    return `सेमेस्टर ${match[1]}`;
  }
  return raw;
}

export function translateCategoryLabel(category, lang = 'en') {
  const isPrivate = String(category || '').toLowerCase() === 'private';
  if (normalizeLanguage(lang) === 'hi') {
    return isPrivate ? 'प्राइवेट' : 'रेगुलर';
  }
  return isPrivate ? 'Private' : 'Regular';
}

export function formatBytesLocalized(bytes, lang = 'en') {
  const isHi = normalizeLanguage(lang) === 'hi';
  if (!bytes || bytes === 0) return isHi ? '0 बाइट्स' : '0 Bytes';
  const k = 1024;
  const sizes = isHi ? ['बाइट्स', 'केबी', 'एमबी'] : ['Bytes', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export function translateCampusInstitutionName(name, lang = 'en') {
  const raw = String(name || '').trim();
  if (!raw || normalizeLanguage(lang) !== 'hi') return raw;
  const suffix = '(Teaching Departments / Campus)';
  if (raw.endsWith(suffix)) {
    const base = raw.slice(0, -suffix.length).trim();
    return `${base} (टीचिंग डिपार्टमेंट्स / कैंपस)`;
  }
  return raw;
}

export function translateMetaBadge(metaText, lang = 'en') {
  const raw = String(metaText || '').trim();
  if (!raw || normalizeLanguage(lang) !== 'hi') return raw;
  if (raw === 'Campus') return 'कैंपस';
  if (raw === 'Affiliated Colleges') return 'जुड़े हुए कॉलेज';
  return raw;
}

export const TRANSLATIONS = {
  en: {
    // Header & Navigation
    'nav.home': 'Home',
    'nav.about': 'About',
    'nav.primaryLabel': 'Primary',
    'nav.mobilePrimaryLabel': 'Mobile primary',
    'header.brandAria': 'CollegePapers home',
    'header.savedPyqs': 'Saved Papers',
    'header.savedShort': 'Saved',
    'header.openSavedAria': 'Open Saved Papers ({count} saved)',
    'header.openMenuAria': 'Open navigation menu',
    'header.closeMenuAria': 'Close navigation menu',
    'header.themeAppearance': 'Theme appearance',
    'header.interfaceLanguage': 'Interface language',

    // Language Toggle
    'lang.toggleToHiAria': 'Switch interface language to Hindi',
    'lang.toggleToEnAria': 'Switch interface language to English',
    'lang.toggleToHiTitle': 'Switch to Hindi (हिंदी)',
    'lang.toggleToEnTitle': 'Switch to English',

    // Theme Toggle
    'theme.toLight': 'Switch to Light Mode',
    'theme.toDark': 'Switch to Dark Mode',

    // Footer
    'footer.copyright': '© {year} CollegePapers. All rights reserved.',

    // HomeHero
    'hero.eyebrow': 'Previous Year Question Papers · PRSU Raipur',
    'hero.titleLine1': 'Real exam papers.',
    'hero.titleLine2': 'Zero clutter.',
    'hero.subtitle': 'Previous year question papers and internal exam PDFs collected by students. Free to access.',
    'hero.subtitleDesktop': 'No ads inside the PDFs.',
    'hero.trust1TitleDesktop': 'Collected from real exams',
    'hero.trust1TitleMobile': 'Real Papers',
    'hero.trust1DescDesktop': 'Actual previous year question papers',
    'hero.trust1DescMobile': 'From actual exams',
    'hero.trust2TitleDesktop': '0 ads in PDFs',
    'hero.trust2TitleMobile': '0 Ads',
    'hero.trust2DescDesktop': 'Clean and focused for study',
    'hero.trust2DescMobile': 'Clean PDFs',
    'hero.trust3TitleDesktop': 'Free Open Access',
    'hero.trust3TitleMobile': 'Free Access',
    'hero.trust3DescDesktop': 'Download and prepare anytime',
    'hero.trust3DescMobile': 'Download anytime',

    // Institution Directory
    'directory.heading': 'Select Your University / Institute',
    'directory.subheading': 'Choose your university or college to explore previous year question papers.',
    'directory.error': 'Could not load universities and colleges. Please refresh the page or check your internet connection.',
    'directory.emptyTitle': 'No institutions published yet',
    'directory.emptyText': 'No verified institutions have been added to this catalogue yet.',

    // Breadcrumb & Back
    'back.default': 'Back',
    'breadcrumb.navAria': 'Hierarchical navigation',
    'breadcrumb.homeAria': 'Go to Home',

    // Selectors
    'college.kickerFallback': 'Affiliated Colleges',
    'college.titleFallback': 'Select Institution',
    'college.descriptionFallback': 'Select your college or department to browse available degree programs and question papers.',
    'college.empty': 'No affiliated colleges or degree programmes have been published yet.',

    'course.kickerFallback': 'Question papers by course',
    'course.subtitleFallback': 'Degree Program',
    'course.levelFallback': 'COURSE',
    'course.empty': 'No active programmes have been published for this institution yet.',

    'semester.subjectCountSingular': '{count} subject',
    'semester.subjectCountPlural': '{count} subjects',
    'semester.subtitleFallback': 'Question Papers',
    'semester.heading': '{course} Question Papers',
    'semester.empty': 'No semesters or subjects found for this course yet.',

    'subject.titleFallback': 'Question Papers by Subject',
    'subject.fallbackWord': 'Subject',
    'subject.localElective': ' · Local Elective',
    'subject.subtitleFallback': 'Question Papers',
    'subject.levelText': 'View Papers',
    'subject.empty': 'No subjects found for this semester.',

    // Papers Filter Bar
    'filter.title': 'Find Question Papers',
    'filter.categoryLabel': 'Category',
    'filter.regular': 'Regular',
    'filter.private': 'Private',
    'filter.examTypeLabel': 'Exam Type',
    'filter.selectExamType': 'Select Exam Type',
    'filter.noExamTypes': 'No Exam Types Available',
    'filter.yearLabel': 'Year',
    'filter.selectYear': 'Select Year',
    'filter.noYears': 'No Years Available',
    'filter.seePapers': 'See Papers',
    'filter.stateSelected': 'Selected',
    'filter.stateRequired': 'Optional',
    'filter.stateUnavailable': 'Unavailable',
    'filter.hintUnavailable': 'No papers are available for this category. Try switching Category.',
    'filter.hintNeedBoth': 'All available papers are shown below. Choose Exam Type and Year to narrow the list.',
    'filter.hintNeedType': 'Choose Exam Type, then tap See Papers.',
    'filter.hintNeedYear': 'Choose Year, then tap See Papers.',
    'filter.hintReady': 'Ready — tap See Papers to view matching question papers.',

    // Paper Archive
    'archive.titleSuffix': '{subject} Question Papers',
    'archive.emptyPrivateTitle': 'No Private papers yet',
    'archive.emptyRegularTitle': 'No question papers uploaded for this subject yet.',
    'archive.emptyDesc': 'There are no {category} papers for this subject yet. Try selecting {alternate} above.',
    'archive.noMatch': 'No question papers match your selected filters.',
    'archive.altTitleSingular': '{count} {category}-category paper available',
    'archive.altTitlePlural': '{count} {category}-category papers available',
    'archive.altDescSingular': 'No {currentCategory} papers are listed for {subject}, while {count} {targetCategory} paper is available{years}{types}.',
    'archive.altDescPlural': 'No {currentCategory} papers are listed for {subject}, while {count} {targetCategory} papers are available{years}{types}.',
    'archive.altLink': 'View {targetCategory} papers',

    // Paper Row
    'paper.saveLabel': 'Save',
    'paper.savedLabel': 'Saved',
    'paper.saveTitle': 'Save paper for quick access',
    'paper.removeSaveTitle': 'Remove from Saved Papers',
    'paper.saveAria': 'Save paper',
    'paper.removeSaveAria': 'Remove saved paper',
    'paper.aiLabel': 'AI',
    'paper.aiTitle': 'AI Exam Help',
    'paper.shareLabel': 'Share',
    'paper.shareTitle': 'Copy paper link to share',
    'paper.shareAria': 'Share paper link',
    'paper.download': 'Download',
    'paper.shareCopied': 'Link copied!',

    // Saved Papers Drawer
    'drawer.ariaLabel': 'Saved Papers',
    'drawer.title': 'Saved Papers',
    'drawer.closeAria': 'Close saved papers',
    'drawer.emptyTitle': 'No saved papers yet',
    'drawer.emptyText': 'Tap Save on any question paper to keep it here for quick access and downloads.',
    'drawer.unavailable': 'Unavailable',
    'drawer.removeTitle': 'Remove paper',
    'drawer.removeAria': 'Remove {subject}',
    'drawer.previewLabel': 'Details',
    'drawer.previewTitle': 'View paper details',
    'drawer.previewAria': 'View paper details',
    'drawer.clearAll': 'Clear All Saved Papers',

    // Quick Preview Modal
    'preview.docFallback': 'QUESTION PAPER',
    'preview.closeAria': 'Close details',
    'preview.sessionLabel': 'Exam Session',
    'preview.na': 'Not listed',
    'preview.examTypeLabel': 'Exam Type',
    'preview.schemeLabel': 'Syllabus / Scheme',
    'preview.schemeFallback': 'CBCS / NEP',
    'preview.sizeLabel': 'File Size',
    'preview.share': 'Share',
    'preview.download': 'Download Paper',

    // Exam Intelligence Modal
    'aiModal.title': 'AI Exam Intelligence',
    'aiModal.closeAria': 'Close modal',
    'aiModal.comingSoonLine1': 'AI is coming soon!!',
    'aiModal.comingSoonLine2': 'Specially built for your college syllabus and papers',
    'aiModal.gotIt': 'Got it',

    // Pass Tomorrow Modal
    'passModal.title': 'AI Pass Strategy',
    'passModal.intro': "Let's make the most of the time you have.",
    'passModal.q1': 'When is your exam?',
    'passModal.q1Placeholder': 'e.g. tomorrow morning',
    'passModal.q1Example': '(tomorrow morning, afternoon, evening, in 2 days)',
    'passModal.q2': 'How many hours can you actually study?',
    'passModal.q2Placeholder': 'e.g. 6',
    'passModal.q2Example': 'Enter a number of hours (2, 4, 8, 12)',
    'passModal.q3': 'How much syllabus have you completed?',
    'passModal.q3Placeholder': 'e.g. 25',
    'passModal.q3Example': 'Enter a percentage (0, 25, 50, 75)',
    'passModal.q4': 'What is your goal?',
    'passModal.q4Placeholder': 'e.g. Just pass',
    'passModal.q4Example': '(pass, 60%, 75%, highest possible)',
    'passModal.pressEnter': 'Press Enter ↵',
    'passModal.loading1': 'Understanding your preparation...',
    'passModal.loading2': 'Reading previous papers...',
    'passModal.loading3': 'Finding the fastest path...',
    'passModal.loading4': 'Creating your strategy...',
    'passModal.errorHeading': 'Error generating strategy',
    'passModal.errorFallback': 'Failed to load study strategy',
    'passModal.tryAgain': 'Try Again',
    'passModal.notReadyHeading': 'Study plan not ready yet',
    'passModal.notReadyFallback': 'Pre-computed AI analysis is not ready for this paper yet.',
    'passModal.close': 'Close',
    'passModal.topicsAnalyzed': 'Topics Analyzed',
    'passModal.historicalPapers': 'Historical Papers',
    'passModal.focusFirst': 'FOCUS FIRST',
    'passModal.lowerPriority': 'LOWER PRIORITY',
    'passModal.recurring': 'RECURRING & HIGH-WEIGHT QUESTIONS',
    'passModal.revisionTimeline': 'REVISION TIMELINE',
    'passModal.examHallStrategy': 'EXAM HALL STRATEGY',

    // Coming Soon Notice & Directory Pages
    'comingSoon.heading': 'Coming soon',
    'comingSoon.bodyBefore': 'Coming soon — please contact ',
    'comingSoon.bodyAfter': ' for your institute papers, uploading papers or any query.',
    'comingSoon.defaultCta': 'Browse Universities & Institutes',

    'programs.eyebrow': 'Degree Programs',
    'programs.title': 'Browse by Program',
    'programs.description': 'Cross-institution program filtering is coming soon. Meanwhile, select your university or college first to browse every active degree program, semester, and subject papers.',
    'programs.cta': 'Choose Your Institution',

    'institutionsPage.eyebrow': 'Institutions Directory',
    'institutionsPage.title': 'Universities & Colleges',
    'institutionsPage.description': 'Select an active university or autonomous college below to open its courses, semesters, and previous year question papers. Expanded multi-institute listings are being rolled out.',

    // Shared Paper Page & Errors
    'shared.fallbackEyebrow': 'Question Paper',
    'shared.openButton': 'Open Question Paper',
    'error.unavailableTitle': 'Directory temporarily unavailable',
    'error.unavailableBody': 'Please try again later.',
    'error.backLink': 'Back to institutions',

    // About Page
    'about.eyebrow': 'About CollegePapers',
    'about.titleLine1': 'Real exam papers.',
    'about.titleAccent': 'Zero clutter.',
    'about.intro': 'We built CollegePapers so students can reach verified previous year question papers in seconds without wading through popups, broken redirects, or cluttered ad-heavy PDFs. Papers are collected by students after exams, organized cleanly by university, college, program, semester, and subject, and kept completely free to access.',
    'about.card1Title': 'Collected from real exams',
    'about.card1Body': 'We curate actual previous year question papers across PRSU Raipur and participating institutes so you can study real exam patterns.',
    'about.card2Title': '0 ads inside PDFs',
    'about.card2Body': 'Every file we serve stays clean and distraction-free—no promotional inserts, watermarks blocking questions, or forced delays.',
    'about.card3Title': 'Free open access',
    'about.card3Body': 'We never lock papers behind paywalls or mandatory sign-ups. Bookmark papers locally and download anytime before exams.',
    'about.legalHeading': 'Unofficial Notice & Legal Disclaimer',
    'about.legalP1': 'CollegePapers is an independent, student-run academic archive. We are not affiliated with, endorsed by, or officially connected to Pt. Ravishankar Shukla University (PRSU) or any other university, autonomous college, or examination board. All question papers, curriculum titles, and institutional names are provided strictly for non-commercial student study, exam preparation, and educational reference.',
    'about.legalP2': 'While we work carefully to keep papers accurate and clearly categorized, students should always verify official examination timetables, syllabi, and circulars directly through their university or college notice board.',
    'about.privacyHeading': 'Privacy & Data Practices',
    'about.privacyIntro': 'We respect student privacy and keep data collection minimal. You do not need an account, email address, or login to browse or download papers on CollegePapers.',
    'about.privacyItem1Label': 'Local browser storage:',
    'about.privacyItem1BodyBefore': 'Your bookmarked papers (Saved Papers) and light/dark theme preference are saved locally in your browser via ',
    'about.privacyItem1BodyAfter': ' and can be cleared anytime.',
    'about.privacyItem2Label': 'Aggregated archive metrics:',
    'about.privacyItem2Body': 'We record lightweight, anonymized download and navigation telemetry strictly to keep the archive reliable and understand which subjects need more papers—never to track or profile individual students.',
    'about.privacyItem3Label': 'No third-party ad trackers:',
    'about.privacyItem3Body': 'We do not sell personal data or embed intrusive advertising networks inside question papers.',
    'about.contactHeading': 'Copyright, Takedowns & Paper Submissions',
    'about.contactBefore': 'If you are an institution representative, faculty member, or rights holder requesting correction or removal of a document—or a student who would like to contribute missing exam papers—please contact us at ',
    'about.contactAfter': '. We review all takedown, accuracy, and contribution requests promptly.',
  },

  hi: {
    // Header & Navigation
    'nav.home': 'होम',
    'nav.about': 'हमारे बारे में',
    'nav.primaryLabel': 'मुख्य नेविगेशन',
    'nav.mobilePrimaryLabel': 'मोबाइल नेविगेशन',
    'header.brandAria': 'कॉलेजपेपर्स होम',
    'header.savedPyqs': 'सेव पेपर्स',
    'header.savedShort': 'सेव',
    'header.openSavedAria': 'सेव किए पेपर्स खोलें ({count} सेव)',
    'header.openMenuAria': 'मेनू खोलें',
    'header.closeMenuAria': 'मेनू बंद करें',
    'header.themeAppearance': 'भाषा और थीम',
    'header.interfaceLanguage': 'भाषा चुनें',

    // Language Toggle
    'lang.toggleToHiAria': 'हिंदी में देखें',
    'lang.toggleToEnAria': 'इंग्लिश में देखें',
    'lang.toggleToHiTitle': 'हिंदी में देखें',
    'lang.toggleToEnTitle': 'इंग्लिश में देखें',

    // Theme Toggle
    'theme.toLight': 'लाइट मोड चालू करें',
    'theme.toDark': 'डार्क मोड चालू करें',

    // Footer
    'footer.copyright': '© {year} कॉलेजपेपर्स। सभी अधिकार सुरक्षित।',

    // HomeHero
    'hero.eyebrow': 'पिछले साल के क्वेश्चन पेपर्स · पीआरएसयू रायपुर',
    'hero.titleLine1': 'असली एग्जाम पेपर्स।',
    'hero.titleLine2': 'बिना किसी झंझट के।',
    'hero.subtitle': 'स्टूडेंट्स द्वारा इकट्ठा किए गए पिछले साल और इंटरनल एग्जाम के क्वेश्चन पेपर पीडीएफ। बिल्कुल फ्री।',
    'hero.subtitleDesktop': 'पीडीएफ के अंदर कोई ऐड नहीं।',
    'hero.trust1TitleDesktop': 'असली एग्जाम से लिए गए',
    'hero.trust1TitleMobile': 'असली पेपर्स',
    'hero.trust1DescDesktop': 'पिछले सालों के असली क्वेश्चन पेपर्स',
    'hero.trust1DescMobile': 'असली एग्जाम के पेपर',
    'hero.trust2TitleDesktop': 'पीडीएफ में जीरो ऐड',
    'hero.trust2TitleMobile': 'जीरो ऐड',
    'hero.trust2DescDesktop': 'पढ़ाई के लिए एकदम साफ-सुथरे',
    'hero.trust2DescMobile': 'साफ पीडीएफ',
    'hero.trust3TitleDesktop': 'सबके लिए बिल्कुल फ्री',
    'hero.trust3TitleMobile': 'फ्री एक्सेस',
    'hero.trust3DescDesktop': 'जब चाहें डाउनलोड करें और तैयारी करें',
    'hero.trust3DescMobile': 'कभी भी डाउनलोड करें',

    // Institution Directory
    'directory.heading': 'अपनी यूनिवर्सिटी या कॉलेज चुनें',
    'directory.subheading': 'पिछले साल के क्वेश्चन पेपर्स देखने के लिए अपनी यूनिवर्सिटी या कॉलेज चुनें।',
    'directory.error': 'कॉलेज की लिस्ट लोड नहीं हो पाई। कृपया पेज रिफ्रेश करें या अपना इंटरनेट चेक करें।',
    'directory.emptyTitle': 'अभी कोई कॉलेज या यूनिवर्सिटी नहीं जुड़ी है',
    'directory.emptyText': 'अभी इस लिस्ट में कोई वेरिफाइड कॉलेज या यूनिवर्सिटी नहीं जोड़ी गई है।',

    // Breadcrumb & Back
    'back.default': 'वापस जाएं',
    'breadcrumb.navAria': 'पेज नेविगेशन',
    'breadcrumb.homeAria': 'होम पर जाएं',

    // Selectors
    'college.kickerFallback': 'जुड़े हुए कॉलेज',
    'college.titleFallback': 'संस्थान चुनें',
    'college.descriptionFallback': 'अपने डिग्री प्रोग्राम और पिछले साल के पेपर्स देखने के लिए अपना कॉलेज या डिपार्टमेंट चुनें।',
    'college.empty': 'अभी कोई जुड़ा हुआ कॉलेज या डिग्री प्रोग्राम नहीं डाला गया है।',

    'course.kickerFallback': 'कोर्स के अनुसार क्वेश्चन पेपर्स',
    'course.subtitleFallback': 'डिग्री प्रोग्राम',
    'course.levelFallback': 'कोर्स',
    'course.empty': 'इस कॉलेज के लिए अभी कोई प्रोग्राम नहीं डाला गया है।',

    'semester.subjectCountSingular': '{count} सब्जेक्ट',
    'semester.subjectCountPlural': '{count} सब्जेक्ट्स',
    'semester.subtitleFallback': 'क्वेश्चन पेपर्स',
    'semester.heading': '{course} के क्वेश्चन पेपर्स',
    'semester.empty': 'इस कोर्स के लिए अभी कोई सेमेस्टर या सब्जेक्ट नहीं मिला।',

    'subject.titleFallback': 'सब्जेक्ट के अनुसार क्वेश्चन पेपर्स',
    'subject.fallbackWord': 'सब्जेक्ट',
    'subject.localElective': ' · लोकल इलेक्टिव',
    'subject.subtitleFallback': 'सब्जेक्ट पेपर्स',
    'subject.levelText': 'पेपर्स देखें',
    'subject.empty': 'इस सेमेस्टर के लिए अभी कोई सब्जेक्ट नहीं मिला।',

    // Papers Filter Bar
    'filter.title': 'क्वेश्चन पेपर ढूंढें',
    'filter.categoryLabel': 'कैटेगरी',
    'filter.regular': 'रेगुलर',
    'filter.private': 'प्राइवेट',
    'filter.examTypeLabel': 'एग्जाम टाइप',
    'filter.selectExamType': 'एग्जाम टाइप चुनें',
    'filter.noExamTypes': 'कोई एग्जाम टाइप उपलब्ध नहीं',
    'filter.yearLabel': 'साल',
    'filter.selectYear': 'साल चुनें',
    'filter.noYears': 'कोई साल उपलब्ध नहीं',
    'filter.seePapers': 'पेपर्स देखें',
    'filter.stateSelected': 'चुना हुआ',
    'filter.stateRequired': 'वैकल्पिक',
    'filter.stateUnavailable': 'उपलब्ध नहीं',
    'filter.hintUnavailable': 'इस कैटेगरी में अभी कोई पेपर उपलब्ध नहीं है। ऊपर से कैटेगरी बदलकर देखें।',
    'filter.hintNeedBoth': 'नीचे सभी उपलब्ध पेपर्स देखें। लिस्ट छोटी करने के लिए एग्जाम टाइप और साल चुनें।',
    'filter.hintNeedType': 'एग्जाम टाइप चुनें, फिर "पेपर्स देखें" पर टैप करें।',
    'filter.hintNeedYear': 'साल चुनें, फिर "पेपर्स देखें" पर टैप करें।',
    'filter.hintReady': 'तैयार है — पेपर्स देखने के लिए "पेपर्स देखें" पर टैप करें।',

    // Paper Archive
    'archive.titleSuffix': '{subject} के क्वेश्चन पेपर्स',
    'archive.emptyPrivateTitle': 'प्राइवेट कैटेगरी में अभी कोई पेपर नहीं है',
    'archive.emptyRegularTitle': 'इस सब्जेक्ट के लिए अभी कोई क्वेश्चन पेपर अपलोड नहीं हुआ है।',
    'archive.emptyDesc': 'इस सब्जेक्ट के लिए {category} कैटेगरी में अभी कोई पेपर उपलब्ध नहीं है। ऊपर से {alternate} चुनकर देखें।',
    'archive.noMatch': 'चुने गए फिल्टर से मेल खाने वाला कोई पेपर नहीं मिला।',
    'archive.altTitleSingular': '{count} {category} पेपर उपलब्ध है',
    'archive.altTitlePlural': '{count} {category} पेपर्स उपलब्ध हैं',
    'archive.altDescSingular': '{subject} के लिए कोई {currentCategory} पेपर नहीं है, लेकिन {count} {targetCategory} पेपर उपलब्ध है{years}{types}।',
    'archive.altDescPlural': '{subject} के लिए कोई {currentCategory} पेपर नहीं है, लेकिन {count} {targetCategory} पेपर्स उपलब्ध हैं{years}{types}।',
    'archive.altLink': '{targetCategory} पेपर्स देखें',

    // Paper Row
    'paper.saveLabel': 'सेव करें',
    'paper.savedLabel': 'सेव है',
    'paper.saveTitle': 'जल्दी खोलने के लिए पेपर सेव करें',
    'paper.removeSaveTitle': 'सेव लिस्ट से हटाएं',
    'paper.saveAria': 'पेपर सेव करें',
    'paper.removeSaveAria': 'सेव से हटाएं',
    'paper.aiLabel': 'एआई',
    'paper.aiTitle': 'एआई एग्जाम मदद',
    'paper.shareLabel': 'शेयर',
    'paper.shareTitle': 'पेपर लिंक कॉपी करें',
    'paper.shareAria': 'पेपर लिंक शेयर करें',
    'paper.download': 'डाउनलोड',
    'paper.shareCopied': 'लिंक कॉपी हो गया!',

    // Saved Papers Drawer
    'drawer.ariaLabel': 'सेव किए पेपर्स',
    'drawer.title': 'सेव किए पेपर्स',
    'drawer.closeAria': 'सेव पेपर्स बंद करें',
    'drawer.emptyTitle': 'अभी कोई पेपर सेव नहीं है',
    'drawer.emptyText': 'किसी भी क्वेश्चन पेपर पर "सेव करें" दबाएं, ताकि आप उसे यहां से जल्दी खोल और डाउनलोड कर सकें।',
    'drawer.unavailable': 'उपलब्ध नहीं',
    'drawer.removeTitle': 'पेपर हटाएं',
    'drawer.removeAria': '{subject} हटाएं',
    'drawer.previewLabel': 'जानकारी',
    'drawer.previewTitle': 'पेपर की जानकारी देखें',
    'drawer.previewAria': 'पेपर की जानकारी देखें',
    'drawer.clearAll': 'सभी सेव किए पेपर्स हटाएं',

    // Quick Preview Modal
    'preview.docFallback': 'क्वेश्चन पेपर',
    'preview.closeAria': 'बंद करें',
    'preview.sessionLabel': 'एग्जाम सेशन',
    'preview.na': 'उपलब्ध नहीं',
    'preview.examTypeLabel': 'एग्जाम टाइप',
    'preview.schemeLabel': 'सिलेबस / स्कीम',
    'preview.schemeFallback': 'सीबीसीएस / एनईपी',
    'preview.sizeLabel': 'फाइल साइज',
    'preview.share': 'शेयर करें',
    'preview.download': 'पेपर डाउनलोड करें',

    // Exam Intelligence Modal
    'aiModal.title': 'एआई एग्जाम इंटेलिजेंस',
    'aiModal.closeAria': 'बंद करें',
    'aiModal.comingSoonLine1': 'एआई फीचर जल्द आ रहा है!!',
    'aiModal.comingSoonLine2': 'खास आपके कॉलेज के सिलेबस और पेपर्स के लिए बनाया गया है',
    'aiModal.gotIt': 'ठीक है',

    // Pass Tomorrow Modal
    'passModal.title': 'एआई पास स्ट्रैटेजी',
    'passModal.intro': 'आपके पास जो समय है, उसका सबसे सही इस्तेमाल करते हैं।',
    'passModal.q1': 'आपका एग्जाम कब है?',
    'passModal.q1Placeholder': 'जैसे: कल सुबह',
    'passModal.q1Example': '(कल सुबह, दोपहर, शाम, या 2 दिन बाद)',
    'passModal.q2': 'आप असल में कितने घंटे पढ़ाई कर सकते हैं?',
    'passModal.q2Placeholder': 'जैसे: 6',
    'passModal.q2Example': 'घंटों की संख्या लिखें (2, 4, 8, 12)',
    'passModal.q3': 'आपने कितना सिलेबस पढ़ लिया है?',
    'passModal.q3Placeholder': 'जैसे: 25',
    'passModal.q3Example': 'प्रतिशत लिखें (0, 25, 50, 75)',
    'passModal.q4': 'आपका टारगेट क्या है?',
    'passModal.q4Placeholder': 'जैसे: बस पास होना है',
    'passModal.q4Example': '(पास, 60%, 75%, या सबसे ज्यादा नंबर)',
    'passModal.pressEnter': 'एंटर दबाएं ↵',
    'passModal.loading1': 'आपकी तैयारी समझ रहे हैं...',
    'passModal.loading2': 'पिछले पेपर्स पढ़ रहे हैं...',
    'passModal.loading3': 'सबसे आसान रास्ता ढूंढ रहे हैं...',
    'passModal.loading4': 'आपकी स्ट्रैटेजी बना रहे हैं...',
    'passModal.errorHeading': 'स्ट्रैटेजी बनाने में दिक्कत आई',
    'passModal.errorFallback': 'स्टडी स्ट्रैटेजी लोड नहीं हो पाई',
    'passModal.tryAgain': 'फिर से कोशिश करें',
    'passModal.notReadyHeading': 'स्टडी प्लान अभी तैयार नहीं है',
    'passModal.notReadyFallback': 'इस पेपर के लिए एआई एनालिसिस अभी तैयार नहीं है।',
    'passModal.close': 'बंद करें',
    'passModal.topicsAnalyzed': 'जांचे गए टॉपिक्स',
    'passModal.historicalPapers': 'पिछले पेपर्स',
    'passModal.focusFirst': 'सबसे पहले इन पर ध्यान दें',
    'passModal.lowerPriority': 'कम जरूरी टॉपिक्स',
    'passModal.recurring': 'बार-बार आने वाले और जरूरी सवाल',
    'passModal.revisionTimeline': 'रिवीजन टाइमलाइन',
    'passModal.examHallStrategy': 'एग्जाम हॉल की टिप्स',

    // Coming Soon Notice & Directory Pages
    'comingSoon.heading': 'जल्द आ रहा है',
    'comingSoon.bodyBefore': 'जल्द आ रहा है — अपने कॉलेज के पेपर्स जुड़वाने, पेपर अपलोड करने या किसी भी सवाल के लिए ',
    'comingSoon.bodyAfter': ' पर संपर्क करें।',
    'comingSoon.defaultCta': 'यूनिवर्सिटी और कॉलेज देखें',

    'programs.eyebrow': 'डिग्री प्रोग्राम्स',
    'programs.title': 'कोर्स के हिसाब से देखें',
    'programs.description': 'सभी कॉलेजों के कोर्स एक साथ फिल्टर करने की सुविधा जल्द आ रही है। तब तक, अपने कोर्स, सेमेस्टर और सब्जेक्ट के पेपर्स देखने के लिए पहले अपनी यूनिवर्सिटी या कॉलेज चुनें।',
    'programs.cta': 'अपना कॉलेज / यूनिवर्सिटी चुनें',

    'institutionsPage.eyebrow': 'कॉलेज और यूनिवर्सिटी लिस्ट',
    'institutionsPage.title': 'यूनिवर्सिटी और कॉलेज',
    'institutionsPage.description': 'नीचे से अपनी यूनिवर्सिटी या कॉलेज चुनें और उसके कोर्स, सेमेस्टर और पिछले साल के क्वेश्चन पेपर्स देखें। हम धीरे-धीरे और भी कॉलेज जोड़ रहे हैं।',

    // Shared Paper Page & Errors
    'shared.fallbackEyebrow': 'क्वेश्चन पेपर',
    'shared.openButton': 'क्वेश्चन पेपर खोलें',
    'error.unavailableTitle': 'लिस्ट अभी उपलब्ध नहीं है',
    'error.unavailableBody': 'कृपया थोड़ी देर बाद फिर से कोशिश करें।',
    'error.backLink': 'कॉलेज लिस्ट पर वापस जाएं',

    // About Page
    'about.eyebrow': 'कॉलेजपेपर्स के बारे में',
    'about.titleLine1': 'असली एग्जाम पेपर्स।',
    'about.titleAccent': 'बिना किसी झंझट के।',
    'about.intro': 'हमने कॉलेजपेपर्स इसलिए बनाया ताकि स्टूडेंट्स को पॉप-अप्स, फालतू वेबसाइट्स या ऐड से भरे पीडीएफ में भटके बिना कुछ सेकंड में असली पिछले साल के क्वेश्चन पेपर्स मिल सकें। ये पेपर्स स्टूडेंट्स खुद एग्जाम के बाद इकट्ठा करते हैं, इन्हें यूनिवर्सिटी, कॉलेज, कोर्स, सेमेस्टर और सब्जेक्ट के हिसाब से साफ-सुथरा सजाया जाता है, और सबके लिए बिल्कुल फ्री रखा जाता है।',
    'about.card1Title': 'असली एग्जाम से लिए गए',
    'about.card1Body': 'हम पीआरएसयू रायपुर और जुड़े हुए कॉलेजों के पिछले साल के असली क्वेश्चन पेपर्स इकट्ठा करते हैं, ताकि आप असली एग्जाम पैटर्न समझ कर तैयारी कर सकें।',
    'about.card2Title': 'पीडीएफ में जीरो ऐड',
    'about.card2Body': 'हमारी हर फाइल बिल्कुल साफ और पढ़ाई के लायक रहती है — न कोई फालतू प्रचार, न सवालों के ऊपर वॉटरमार्क, और न डाउनलोड के लिए कोई इंतजार।',
    'about.card3Title': 'सबके लिए बिल्कुल फ्री',
    'about.card3Body': 'हम कभी पेपर्स को पैसों या जरूरी लॉगिन के पीछे नहीं छुपाते। अपने जरूरी पेपर्स यहीं बुकमार्क करें और एग्जाम से पहले कभी भी डाउनलोड करें।',
    'about.legalHeading': 'जरूरी जानकारी और कानूनी सूचना',
    'about.legalP1': 'कॉलेजपेपर्स स्टूडेंट्स द्वारा चलाया जाने वाला एक स्वतंत्र प्लेटफॉर्म है। हम पं. रविशंकर शुक्ल विश्वविद्यालय (पीआरएसयू) या किसी भी अन्य यूनिवर्सिटी, ऑटोनॉमस कॉलेज या एग्जाम बोर्ड से आधिकारिक तौर पर जुड़े नहीं हैं। यहां दिए गए सभी क्वेश्चन पेपर्स, कोर्स के नाम और कॉलेजों के नाम सिर्फ स्टूडेंट्स की पढ़ाई और एग्जाम की तैयारी के लिए हैं।',
    'about.legalP2': 'हम पूरी कोशिश करते हैं कि सभी पेपर्स सही और सही जगह पर हों, फिर भी स्टूडेंट्स को सलाह दी जाती है कि वे ऑफिशियल एग्जाम टाइम-टेबल, सिलेबस और जरूरी नोटिस हमेशा अपनी यूनिवर्सिटी या कॉलेज की वेबसाइट या नोटिस बोर्ड से जरूर कन्फर्म करें।',
    'about.privacyHeading': 'प्राइवेसी और डेटा से जुड़ी जानकारी',
    'about.privacyIntro': 'हम स्टूडेंट्स की प्राइवेसी का पूरा ध्यान रखते हैं और बहुत कम जानकारी सेव करते हैं। कॉलेजपेपर्स पर पेपर देखने या डाउनलोड करने के लिए आपको किसी अकाउंट, ईमेल या लॉगिन की जरूरत नहीं है।',
    'about.privacyItem1Label': 'लोकल ब्राउज़र स्टोरेज:',
    'about.privacyItem1BodyBefore': 'आपके सेव किए गए पेपर्स, भाषा की पसंद और लाइट/डार्क थीम की सेटिंग आपके ही ब्राउज़र में ',
    'about.privacyItem1BodyAfter': ' के जरिए सेव रहती है, जिसे आप जब चाहें साफ कर सकते हैं।',
    'about.privacyItem2Label': 'सिर्फ बेसिक आंकड़े:',
    'about.privacyItem2Body': 'वेबसाइट को बेहतर बनाने और यह समझने के लिए कि किस सब्जेक्ट के और पेपर्स की जरूरत है, हम सिर्फ बिना नाम वाले डाउनलोड और पेज के आंकड़े देखते हैं — किसी स्टूडेंट को अलग से ट्रैक नहीं किया जाता।',
    'about.privacyItem3Label': 'कोई फालतू ऐड ट्रैकर नहीं:',
    'about.privacyItem3Body': 'हम न तो किसी का पर्सनल डेटा बेचते हैं और न ही क्वेश्चन पेपर्स के अंदर कोई विज्ञापन या ट्रैकर लगाते हैं।',
    'about.contactHeading': 'कॉपीराइट, पेपर हटवाना या नए पेपर भेजना',
    'about.contactBefore': 'अगर आप किसी कॉलेज के प्रतिनिधि, टीचर या अधिकार रखने वाले व्यक्ति हैं और किसी फाइल में सुधार या उसे हटवाना चाहते हैं — या आप एक स्टूडेंट हैं और छूटे हुए एग्जाम पेपर्स भेजना चाहते हैं — तो कृपया हमें ',
    'about.contactAfter': ' पर ईमेल करें। हम सभी अनुरोधों पर तुरंत ध्यान देते हैं।',
  },
};

export function translate(lang, key, vars = null) {
  const safeLang = normalizeLanguage(lang);
  const dict = TRANSLATIONS[safeLang] || TRANSLATIONS.en;
  let template = dict[key] ?? TRANSLATIONS.en[key] ?? key;
  if (vars && typeof vars === 'object') {
    for (const [varKey, varVal] of Object.entries(vars)) {
      template = template.replaceAll(`{${varKey}}`, String(varVal ?? ''));
    }
  }
  return template;
}
