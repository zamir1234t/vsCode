 // --- Функция проксирования ---
 export const getProxyUrl = (url: string) => {
    // Список сайтов, которые блокируют iframe
    const blocked = ['developer.mozilla.org', 'wikipedia.org', 'google.com', 'w3schools.com', 'geeksforgeeks.org', 'stackoverflow.com'];
    const needsProxy = blocked.some(domain => url.includes(domain));

    // Если ссылка уже содержит прокси, не добавляем его второй раз
    if (url.startsWith('https://corsproxy.io/')) return url;

    return needsProxy ? `https://corsproxy.io/?${encodeURIComponent(url)}` : url;
  };