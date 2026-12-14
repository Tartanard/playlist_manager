const $ = (id) => document.getElementById(id);

(async () => {
  const settings = await window.desktop.getSettings();
  $('redirect').textContent = settings.redirectUri;
  $('id').value = settings.spotifyClientId;
  $('secret').value = settings.spotifyClientSecret;
  $('folder').value = settings.downloadDir;
  $('folder').placeholder = settings.defaultDownloadDir;

  $('dashboard').addEventListener('click', () => window.desktop.openExternal('https://developer.spotify.com/dashboard'));
  $('browse').addEventListener('click', async () => {
    const folder = await window.desktop.chooseFolder();
    if (folder) $('folder').value = folder;
  });
  $('save').addEventListener('click', async () => {
    $('save').disabled = true;
    $('error').textContent = '';
    const result = await window.desktop.saveSettings({
      spotifyClientId: $('id').value,
      spotifyClientSecret: $('secret').value,
      downloadDir: $('folder').value,
    });
    if (!result.ok) {
      $('error').textContent = result.error;
      $('save').disabled = false;
    }
  });
})();
