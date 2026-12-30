// Light, dark or as the phone is set. Runs before the page is drawn so it never flashes the wrong way.
(function () { try { var t = localStorage.getItem('rs-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) {} })();
