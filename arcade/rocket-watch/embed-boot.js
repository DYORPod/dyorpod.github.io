if (/[?&]embed=1/.test(location.search) || window.self !== window.top) document.documentElement.classList.add('embed');
(function () {
  function syncWide() {
    var w = window.innerWidth || 0, h = window.innerHeight || 0;
    document.documentElement.classList.toggle('wide', w >= 700 && h > 0 && w / h > 1.12);
  }
  syncWide();
  window.addEventListener('resize', syncWide);
})();
