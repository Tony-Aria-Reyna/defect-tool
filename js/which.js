// Which version this device opens. Every link and home screen icon stays the same: a device that has switched to the new
// version is sent on to it. index.html?classic always opens this one and switches the device back.
(function () {
  try {
    if (/[?&]classic\b/.test(location.search)) localStorage.setItem('rs-app', 'classic');
    else if (!location.search && localStorage.getItem('rs-app') === 'next') location.replace('next.html' + location.hash);
  } catch (e) {}
})();
