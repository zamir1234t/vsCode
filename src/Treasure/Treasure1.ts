export const getProxyUrl = (url: string, baseOrigin = typeof window !== 'undefined' ? window.location.origin : '') => {
  if (!url) return url;
  const proxyBase = 'https://corsproxy.io/?';

  // Не дублируем прокси
  if (url.startsWith(proxyBase)) return url;

  // Приводим относительные URL к абсолютным
  const absolute = /^https?:\/\//i.test(url) ? url : `${baseOrigin.replace(/\/$/, '')}/${url.replace(/^\//, '')}`;

  // Список доменов учебных ресурсов
  const tutorialDomains = [
    'w3schools.com',
    'tutorialspoint.com',
    'freecodecamp.org',
    'geeksforgeeks.org',
    'codecademy.com',
    'learnjavascript.online',
    'javascript.info',
    'developer.mozilla.org'
  ];

  // Условие: либо в URL встречается 'tutorial'/'tutorials'/'lesson', либо домен в списке
  const lower = absolute.toLowerCase();
  const hasTutorialKeyword = /\\b(tutorial|tutorials|lesson)\\b/.test(lower);
  const domainMatch = tutorialDomains.some(d => lower.includes(d));

  if (hasTutorialKeyword || domainMatch) {
    return `${proxyBase}${encodeURIComponent(absolute)}`;
  }

  return absolute;
};
