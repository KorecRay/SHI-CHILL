try {
    var t = localStorage.getItem('ntnu.theme');
    var dark = t === 'dark' || ((t === null || t === 'system') && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
} catch (e) { }
